import { Router } from 'express';
import { pool, getSettings } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  HttpError,
  asyncHandler,
  cleanString,
  isValidISODate,
  isEmail,
  optionalRange,
  escapeLike,
  clampInt,
  todayISO,
  addDays,
  csvCell,
} from '../utils.js';

const router = Router();

router.use(requireAuth);

const TYPES = ['quotation', 'invoice'];

const STATUSES = {
  quotation: ['draft', 'sent', 'accepted', 'declined', 'expired'],
  invoice: ['draft', 'sent', 'paid', 'overdue', 'cancelled'],
};

const SELECT_DOCUMENT = `
  SELECT d.id, d.type, d.number, d.status, d.client_name, d.client_email,
         d.client_phone, d.client_address, d.issue_date, d.valid_until,
         d.currency, d.tax_rate, d.discount_cents, d.subtotal_cents,
         d.tax_cents, d.total_cents, d.notes, d.terms, d.converted_from_id,
         d.converted_to_id, d.transaction_id, d.paid_at, d.created_at,
         d.updated_at,
         (SELECT COUNT(*)::int FROM document_items i WHERE i.document_id = d.id) AS item_count
  FROM documents d
`;

function readType(value) {
  const type = cleanString(value, 20);
  if (!TYPES.includes(type)) throw new HttpError(400, 'Type must be quotation or invoice');
  return type;
}

function numberPrefix(type) {
  return type === 'quotation' ? 'QT' : 'INV';
}

function numberSequence(type) {
  return type === 'quotation' ? 'quotation_number_seq' : 'invoice_number_seq';
}

async function nextNumber(type, issueDate, db = pool) {
  const { rows } = await db.query(`SELECT nextval($1::regclass) AS value`, [
    numberSequence(type),
  ]);
  const year = issueDate.slice(0, 4);
  return `${numberPrefix(type)}-${year}-${String(rows[0].value).padStart(4, '0')}`;
}

function readItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, 'Add at least one line item');
  }
  if (items.length > 200) throw new HttpError(400, 'Too many line items');

  return items.map((item, index) => {
    const description = cleanString(item?.description, 200);
    if (!description) throw new HttpError(400, `Line ${index + 1} needs a description`);

    const quantity = Number(item?.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new HttpError(400, `Line ${index + 1} needs a quantity greater than zero`);
    }
    if (quantity > 1_000_000) throw new HttpError(400, `Line ${index + 1} quantity is too large`);

    let unitPriceCents;
    if (item?.unitPriceCents !== undefined && item?.unitPriceCents !== null) {
      unitPriceCents = Number(item.unitPriceCents);
    } else {
      unitPriceCents = Math.round(Number(item?.unitPrice) * 100);
    }
    if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0) {
      throw new HttpError(400, `Line ${index + 1} needs a valid unit price`);
    }
    if (unitPriceCents > 10_000_000_000_000) {
      throw new HttpError(400, `Line ${index + 1} price is too large`);
    }

    return {
      description,
      quantity: Math.round(quantity * 100) / 100,
      unitPriceCents,
      amountCents: Math.round(quantity * unitPriceCents),
      position: index,
    };
  });
}

async function readDocument(body, type) {
  const clientName = cleanString(body?.clientName, 160);
  if (!clientName) throw new HttpError(400, 'Client name is required');

  const clientEmail = cleanString(body?.clientEmail, 160);
  if (clientEmail && !isEmail(clientEmail)) {
    throw new HttpError(400, 'Please enter a valid client email');
  }

  const issueDate = cleanString(body?.issueDate, 10);
  if (!isValidISODate(issueDate)) throw new HttpError(400, 'Please choose a valid issue date');

  const validUntil = cleanString(body?.validUntil, 10) || null;
  if (validUntil) {
    if (!isValidISODate(validUntil)) {
      throw new HttpError(400, 'Please choose a valid expiry/due date');
    }
    if (validUntil < issueDate) {
      throw new HttpError(400, 'Expiry/due date cannot be before the issue date');
    }
  }

  const status = cleanString(body?.status, 20) || 'draft';
  if (!STATUSES[type].includes(status)) {
    throw new HttpError(400, `Invalid status for this ${type}`);
  }

  const items = readItems(body?.items);
  const subtotalCents = items.reduce((sum, item) => sum + item.amountCents, 0);

  let discountCents;
  if (body?.discountCents !== undefined && body?.discountCents !== null) {
    discountCents = Number(body.discountCents);
  } else {
    discountCents = Math.round(Number(body?.discount || 0) * 100);
  }
  if (!Number.isSafeInteger(discountCents) || discountCents < 0) {
    throw new HttpError(400, 'Discount must be zero or greater');
  }
  if (discountCents > subtotalCents) {
    throw new HttpError(400, 'Discount cannot be greater than the subtotal');
  }

  const taxRate = Number(body?.taxRate || 0);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
    throw new HttpError(400, 'Tax rate must be between 0 and 100');
  }

  const taxable = subtotalCents - discountCents;
  const taxCents = Math.round((taxable * taxRate) / 100);
  const totalCents = taxable + taxCents;

  const settings = await getSettings();

  return {
    type,
    status,
    clientName,
    clientEmail,
    clientPhone: cleanString(body?.clientPhone, 40),
    clientAddress: cleanString(body?.clientAddress, 300),
    issueDate,
    validUntil,
    currency: cleanString(body?.currency, 3).toUpperCase() || settings.currency,
    taxRate: Math.round(taxRate * 100) / 100,
    discountCents,
    subtotalCents,
    taxCents,
    totalCents,
    notes: cleanString(body?.notes, 2000),
    terms: cleanString(body?.terms, 2000),
    items,
  };
}

async function documentById(id) {
  const { rows } = await pool.query(`${SELECT_DOCUMENT} WHERE d.id = $1`, [id]);
  const document = rows[0];
  if (!document) return null;

  const itemsResult = await pool.query(
    `SELECT id, description, quantity, unit_price_cents, amount_cents, position
     FROM document_items WHERE document_id = $1 ORDER BY position, id`,
    [id]
  );

  return { ...document, items: itemsResult.rows };
}

async function insertDocument(db, input, extra = {}) {
  const number = extra.number || (await nextNumber(input.type, input.issueDate, db));
  const now = new Date().toISOString();

  const { rows } = await db.query(
    `INSERT INTO documents
       (type, number, status, client_name, client_email, client_phone, client_address,
        issue_date, valid_until, currency, tax_rate, discount_cents, subtotal_cents,
        tax_cents, total_cents, notes, terms, converted_from_id, converted_to_id,
        created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
             $16, $17, $18, $19, $20, $20)
     RETURNING id`,
    [
      input.type,
      number,
      input.status,
      input.clientName,
      input.clientEmail,
      input.clientPhone,
      input.clientAddress,
      input.issueDate,
      input.validUntil,
      input.currency,
      input.taxRate,
      input.discountCents,
      input.subtotalCents,
      input.taxCents,
      input.totalCents,
      input.notes,
      input.terms,
      extra.convertedFromId || null,
      extra.convertedToId || null,
      now,
    ]
  );

  const documentId = rows[0].id;
  await insertItems(db, documentId, input.items, now);
  return documentId;
}

async function insertItems(db, documentId, items, now = new Date().toISOString()) {
  for (const item of items) {
    await db.query(
      `INSERT INTO document_items
         (document_id, description, quantity, unit_price_cents, amount_cents, position, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        documentId,
        item.description,
        item.quantity,
        item.unitPriceCents,
        item.amountCents,
        item.position,
        now,
      ]
    );
  }
}

function buildFilters(query = {}, type) {
  const clauses = ['d.type = $1'];
  const params = [type];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  const status = cleanString(query.status, 20);
  if (status) {
    if (!STATUSES[type].includes(status)) throw new HttpError(400, 'Invalid status filter');
    clauses.push(`d.status = ${add(status)}`);
  }

  const range = optionalRange(query);
  if (range) {
    clauses.push(`d.issue_date BETWEEN ${add(range.from)} AND ${add(range.to)}`);
  }

  const search = cleanString(query.q, 120);
  if (search) {
    const like = add(`%${escapeLike(search)}%`);
    clauses.push(
      `(d.client_name ILIKE ${like} ESCAPE '\\' OR d.number ILIKE ${like} ESCAPE '\\'
        OR d.client_email ILIKE ${like} ESCAPE '\\' OR d.notes ILIKE ${like} ESCAPE '\\')`
    );
  }

  return { where: `WHERE ${clauses.join(' AND ')}`, params };
}

router.get(
  '/export.csv',
  asyncHandler(async (req, res) => {
    const type = readType(req.query.type);
    const { where, params } = buildFilters(req.query, type);
    const { rows } = await pool.query(
      `${SELECT_DOCUMENT} ${where} ORDER BY d.issue_date DESC, d.id DESC`,
      params
    );

    const header = [
      'Number',
      'Type',
      'Status',
      'Client',
      'Client email',
      'Issued',
      type === 'quotation' ? 'Valid until' : 'Due date',
      'Subtotal',
      'Discount',
      'Tax',
      'Total',
      'Currency',
    ];

    const lines = [header.map(csvCell).join(',')];
    for (const row of rows) {
      lines.push(
        [
          row.number,
          row.type === 'quotation' ? 'Quotation' : 'Invoice',
          row.status,
          row.client_name,
          row.client_email,
          row.issue_date,
          row.valid_until || '',
          (row.subtotal_cents / 100).toFixed(2),
          (row.discount_cents / 100).toFixed(2),
          (row.tax_cents / 100).toFixed(2),
          (row.total_cents / 100).toFixed(2),
          row.currency,
        ]
          .map(csvCell)
          .join(',')
      );
    }

    const filename = `${type}s-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(`\uFEFF${lines.join('\r\n')}`);
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const type = readType(req.query.type);
    const { where, params } = buildFilters(req.query, type);
    const page = clampInt(req.query.page, 1, 1, 1_000_000);
    const limit = clampInt(req.query.limit, 20, 1, 100);
    const offset = (page - 1) * limit;

    const countResult = await pool.query(
      `SELECT COUNT(*) AS count FROM documents d ${where}`,
      params
    );
    const total = Number(countResult.rows[0].count);

    const itemsResult = await pool.query(
      `${SELECT_DOCUMENT} ${where}
       ORDER BY d.issue_date DESC, d.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );

    const summaryResult = await pool.query(
      `SELECT COUNT(*)::int AS count,
              COALESCE(SUM(total_cents), 0) AS total,
              COALESCE(SUM(CASE WHEN status = 'paid' THEN total_cents ELSE 0 END), 0) AS paid,
              COALESCE(SUM(CASE WHEN status IN ('draft', 'sent', 'overdue') THEN total_cents ELSE 0 END), 0) AS outstanding,
              COALESCE(SUM(CASE WHEN status = 'accepted' THEN total_cents ELSE 0 END), 0) AS accepted,
              COALESCE(SUM(CASE WHEN status = 'draft' THEN total_cents ELSE 0 END), 0) AS draft
       FROM documents WHERE type = $1`,
      [type]
    );

    res.json({
      items: itemsResult.rows,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      summary: summaryResult.rows[0],
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid document');
    const document = await documentById(id);
    if (!document) throw new HttpError(404, 'Document not found');
    res.json(document);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const type = readType(req.body?.type);
    const input = await readDocument({ ...req.body, status: 'draft' }, type);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const id = await insertDocument(client, input);
      await client.query('COMMIT');
      res.status(201).json(await documentById(id));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid document');

    const existingResult = await pool.query('SELECT * FROM documents WHERE id = $1', [id]);
    const existing = existingResult.rows[0];
    if (!existing) throw new HttpError(404, 'Document not found');
    if (existing.status === 'paid') {
      throw new HttpError(409, 'Paid invoices cannot be edited');
    }
    if (existing.converted_to_id) {
      throw new HttpError(409, 'Converted quotations cannot be edited');
    }

    const input = await readDocument({ ...req.body, status: existing.status }, existing.type);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE documents SET
           status = $1, client_name = $2, client_email = $3, client_phone = $4,
           client_address = $5, issue_date = $6, valid_until = $7, currency = $8,
           tax_rate = $9, discount_cents = $10, subtotal_cents = $11, tax_cents = $12,
           total_cents = $13, notes = $14, terms = $15, updated_at = $16
         WHERE id = $17`,
        [
          input.status,
          input.clientName,
          input.clientEmail,
          input.clientPhone,
          input.clientAddress,
          input.issueDate,
          input.validUntil,
          input.currency,
          input.taxRate,
          input.discountCents,
          input.subtotalCents,
          input.taxCents,
          input.totalCents,
          input.notes,
          input.terms,
          new Date().toISOString(),
          id,
        ]
      );
      await client.query('DELETE FROM document_items WHERE document_id = $1', [id]);
      await insertItems(client, id, input.items);
      await client.query('COMMIT');
      res.json(await documentById(id));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  })
);

router.put(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid document');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existingResult = await client.query(
        'SELECT * FROM documents WHERE id = $1 FOR UPDATE',
        [id]
      );
      const existing = existingResult.rows[0];
      if (!existing) throw new HttpError(404, 'Document not found');

      const status = cleanString(req.body?.status, 20);
      if (!STATUSES[existing.type].includes(status)) {
        throw new HttpError(400, `Invalid status for this ${existing.type}`);
      }
      if (existing.status === 'paid' && status !== 'paid') {
        throw new HttpError(409, 'A paid invoice cannot be reopened');
      }

      const now = new Date().toISOString();
      const paidAt = status === 'paid' ? existing.paid_at || now : existing.paid_at;

      await client.query(
        'UPDATE documents SET status = $1, paid_at = $2, updated_at = $3 WHERE id = $4',
        [status, paidAt, now, id]
      );

      if (existing.type === 'invoice' && status === 'paid' && !existing.transaction_id) {
        const categoryResult = await client.query(
          `SELECT id FROM categories WHERE type = 'income'
           ORDER BY CASE WHEN lower(name) = 'sales' THEN 0 ELSE 1 END, id LIMIT 1`
        );
        const transactionResult = await client.query(
          `INSERT INTO transactions
             (type, amount_cents, date, category_id, description, vendor, reference,
              payment_method, notes, created_at, updated_at)
           VALUES ('income', $1, $2, $3, $4, $5, $6, $7, $8, $9, $9)
           RETURNING id`,
          [
            existing.total_cents,
            todayISO(),
            categoryResult.rows[0]?.id || null,
            `Invoice ${existing.number} — ${existing.client_name}`,
            existing.client_name,
            existing.number,
            cleanString(req.body?.paymentMethod, 40),
            'Created automatically when the invoice was marked paid.',
            now,
          ]
        );
        await client.query('UPDATE documents SET transaction_id = $1 WHERE id = $2', [
          transactionResult.rows[0].id,
          id,
        ]);
      }

      await client.query('COMMIT');
      res.json(await documentById(id));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  })
);

router.post(
  '/:id/convert',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid document');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const quoteResult = await client.query(
        'SELECT * FROM documents WHERE id = $1 FOR UPDATE',
        [id]
      );
      const quote = quoteResult.rows[0];
      if (!quote) throw new HttpError(404, 'Quotation not found');
      if (quote.type !== 'quotation') throw new HttpError(400, 'Only quotations can be converted');
      if (quote.converted_to_id) {
        throw new HttpError(409, 'This quotation has already been converted to an invoice');
      }

      const itemsResult = await client.query(
        `SELECT description, quantity, unit_price_cents, amount_cents, position
         FROM document_items WHERE document_id = $1 ORDER BY position, id`,
        [id]
      );

      const issueDate = todayISO();
      const invoiceInput = {
        type: 'invoice',
        status: 'draft',
        clientName: quote.client_name,
        clientEmail: quote.client_email,
        clientPhone: quote.client_phone,
        clientAddress: quote.client_address,
        issueDate,
        validUntil: addDays(issueDate, 14),
        currency: quote.currency,
        taxRate: Number(quote.tax_rate),
        discountCents: Number(quote.discount_cents),
        subtotalCents: Number(quote.subtotal_cents),
        taxCents: Number(quote.tax_cents),
        totalCents: Number(quote.total_cents),
        notes: quote.notes,
        terms: quote.terms,
        items: itemsResult.rows.map((item) => ({
          description: item.description,
          quantity: Number(item.quantity),
          unitPriceCents: Number(item.unit_price_cents),
          amountCents: Number(item.amount_cents),
          position: item.position,
        })),
      };

      const invoiceId = await insertDocument(client, invoiceInput, { convertedFromId: quote.id });
      await client.query(
        `UPDATE documents SET status = 'accepted', converted_to_id = $1, updated_at = $2
         WHERE id = $3`,
        [invoiceId, new Date().toISOString(), id]
      );
      await client.query('COMMIT');
      res.status(201).json(await documentById(invoiceId));
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid document');

    const existingResult = await pool.query('SELECT * FROM documents WHERE id = $1', [id]);
    const existing = existingResult.rows[0];
    if (!existing) throw new HttpError(404, 'Document not found');
    if (existing.status === 'paid') {
      throw new HttpError(409, 'Paid invoices cannot be deleted');
    }

    await pool.query('DELETE FROM documents WHERE id = $1', [id]);
    res.status(204).end();
  })
);

export default router;
