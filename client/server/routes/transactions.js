import { Router } from 'express';
import { pool, getSettings } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  HttpError,
  asyncHandler,
  cleanString,
  isValidISODate,
  optionalRange,
  escapeLike,
  clampInt,
  csvCell,
} from '../utils.js';

const router = Router();

router.use(requireAuth);

const SELECT_TRANSACTION = `
  SELECT t.id, t.type, t.amount_cents, t.date, t.category_id, t.service_id, t.description,
         t.vendor, t.reference, t.payment_method, t.notes, t.created_at, t.updated_at,
         COALESCE(c.name, 'Uncategorised') AS category_name,
         COALESCE(c.color, '#94a3b8') AS category_color,
         s.name AS service_name
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN services s ON s.id = t.service_id
`;

async function readTransaction(body) {
  const type = cleanString(body?.type, 10);
  if (!['income', 'expense'].includes(type)) {
    throw new HttpError(400, 'Type must be income or expense');
  }

  let amountCents;
  if (body?.amountCents !== undefined && body?.amountCents !== null) {
    amountCents = Number(body.amountCents);
  } else {
    amountCents = Math.round(Number(body?.amount) * 100);
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new HttpError(400, 'Amount must be greater than zero');
  }
  if (amountCents > 10_000_000_000_000) {
    throw new HttpError(400, 'Amount is too large');
  }

  const date = cleanString(body?.date, 10);
  if (!isValidISODate(date)) throw new HttpError(400, 'Please choose a valid date');

  const description = cleanString(body?.description, 200);
  if (!description) throw new HttpError(400, 'Description is required');

  let categoryId = null;
  if (body?.categoryId !== undefined && body?.categoryId !== null && body?.categoryId !== '') {
    const id = Number(body.categoryId);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid category');
    const { rows } = await pool.query('SELECT id, type FROM categories WHERE id = $1', [id]);
    const category = rows[0];
    if (!category) throw new HttpError(400, 'Category not found');
    if (category.type !== type) {
      throw new HttpError(400, 'Category does not match the transaction type');
    }
    categoryId = id;
  }

  let serviceId = null;
  if (body?.serviceId !== undefined && body?.serviceId !== null && body?.serviceId !== '') {
    const id = Number(body.serviceId);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid service');
    const { rows } = await pool.query('SELECT id FROM services WHERE id = $1', [id]);
    if (!rows[0]) throw new HttpError(400, 'Service not found');
    serviceId = id;
  }

  return {
    type,
    amountCents,
    date,
    categoryId,
    serviceId,
    description,
    vendor: cleanString(body?.vendor, 120),
    reference: cleanString(body?.reference, 60),
    paymentMethod: cleanString(body?.paymentMethod, 40),
    notes: cleanString(body?.notes, 1000),
  };
}

function buildFilters(query = {}) {
  const clauses = [];
  const params = [];
  const add = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (query.type) {
    if (!['income', 'expense'].includes(query.type)) {
      throw new HttpError(400, 'Invalid transaction type');
    }
    clauses.push(`t.type = ${add(query.type)}`);
  }

  if (query.categoryId) {
    const categoryId = Number(query.categoryId);
    if (!Number.isInteger(categoryId)) throw new HttpError(400, 'Invalid category');
    clauses.push(`t.category_id = ${add(categoryId)}`);
  }

  if (query.serviceId) {
    const serviceId = Number(query.serviceId);
    if (!Number.isInteger(serviceId)) throw new HttpError(400, 'Invalid service');
    clauses.push(`t.service_id = ${add(serviceId)}`);
  }

  const range = optionalRange(query);
  if (range) {
    clauses.push(`t.date BETWEEN ${add(range.from)} AND ${add(range.to)}`);
  }

  const search = cleanString(query.q, 120);
  if (search) {
    const like = add(`%${escapeLike(search)}%`);
    clauses.push(
      `(t.description ILIKE ${like} ESCAPE '\\' OR t.vendor ILIKE ${like} ESCAPE '\\'
        OR t.reference ILIKE ${like} ESCAPE '\\' OR t.notes ILIKE ${like} ESCAPE '\\'
        OR c.name ILIKE ${like} ESCAPE '\\')`
    );
  }

  return {
    where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

async function transactionById(id) {
  const { rows } = await pool.query(`${SELECT_TRANSACTION} WHERE t.id = $1`, [id]);
  return rows[0];
}

router.get(
  '/export.csv',
  asyncHandler(async (req, res) => {
    const { where, params } = buildFilters(req.query);
    const { rows } = await pool.query(
      `${SELECT_TRANSACTION} ${where} ORDER BY t.date DESC, t.id DESC`,
      params
    );
    const currency = (await getSettings()).currency;

    const header = [
      'Date',
      'Type',
      'Category',
      'Service',
      'Description',
      'Vendor/Client',
      'Payment method',
      'Reference',
      'Notes',
      'Amount',
      'Currency',
    ];

    const lines = [header.map(csvCell).join(',')];
    for (const row of rows) {
      lines.push(
        [
          row.date,
          row.type === 'income' ? 'Income' : 'Expense',
          row.category_name,
          row.service_name || '',
          row.description,
          row.vendor,
          row.payment_method,
          row.reference,
          row.notes,
          (row.amount_cents / 100).toFixed(2),
          currency,
        ]
          .map(csvCell)
          .join(',')
      );
    }

    const filename = `disafrika-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(`\uFEFF${lines.join('\r\n')}`);
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { where, params } = buildFilters(req.query);
    const page = clampInt(req.query.page, 1, 1, 1_000_000);
    const limit = clampInt(req.query.limit, 20, 1, 100);
    const offset = (page - 1) * limit;

    const countResult = await pool.query(
      `SELECT COUNT(*) AS count FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id ${where}`,
      params
    );
    const total = Number(countResult.rows[0].count);

    const limitPlaceholder = `$${params.length + 1}`;
    const offsetPlaceholder = `$${params.length + 2}`;
    const itemsResult = await pool.query(
      `${SELECT_TRANSACTION} ${where}
       ORDER BY t.date DESC, t.id DESC
       LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
      [...params, limit, offset]
    );

    res.json({
      items: itemsResult.rows,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid transaction');
    const transaction = await transactionById(id);
    if (!transaction) throw new HttpError(404, 'Transaction not found');
    res.json(transaction);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = await readTransaction(req.body);
    const now = new Date().toISOString();
    const { rows } = await pool.query(
      `INSERT INTO transactions
         (type, amount_cents, date, category_id, service_id, description, vendor, reference,
          payment_method, notes, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id`,
      [
        input.type,
        input.amountCents,
        input.date,
        input.categoryId,
        input.serviceId,
        input.description,
        input.vendor,
        input.reference,
        input.paymentMethod,
        input.notes,
        now,
        now,
      ]
    );

    res.status(201).json(await transactionById(rows[0].id));
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid transaction');

    const existing = await pool.query('SELECT id FROM transactions WHERE id = $1', [id]);
    if (!existing.rows[0]) throw new HttpError(404, 'Transaction not found');

    const input = await readTransaction(req.body);
    await pool.query(
      `UPDATE transactions SET
         type = $1, amount_cents = $2, date = $3, category_id = $4, service_id = $5, description = $6,
         vendor = $7, reference = $8, payment_method = $9, notes = $10, updated_at = $11
       WHERE id = $12`,
      [
        input.type,
        input.amountCents,
        input.date,
        input.categoryId,
        input.serviceId,
        input.description,
        input.vendor,
        input.reference,
        input.paymentMethod,
        input.notes,
        new Date().toISOString(),
        id,
      ]
    );

    res.json(await transactionById(id));
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid transaction');
    const result = await pool.query('DELETE FROM transactions WHERE id = $1', [id]);
    if (result.rowCount === 0) throw new HttpError(404, 'Transaction not found');
    res.status(204).end();
  })
);

export default router;
