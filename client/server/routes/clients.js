import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../auth.js';
import { HttpError, asyncHandler, cleanString, isValidISODate } from '../utils.js';

const router = Router();
router.use(requireAuth);

function readClient(body) {
  const name = cleanString(body?.name, 120);
  if (!name) throw new HttpError(400, 'Client name is required');
  return {
    name,
    companyName: cleanString(body?.companyName, 160),
    email: cleanString(body?.email, 160),
    phone: cleanString(body?.phone, 60),
    address: cleanString(body?.address, 300),
    notes: cleanString(body?.notes, 1000),
  };
}

async function readAssignment(body) {
  const serviceId = Number(body?.serviceId);
  if (!Number.isInteger(serviceId)) throw new HttpError(400, 'Please select a service');
  const serviceRes = await pool.query('SELECT * FROM services WHERE id=$1', [serviceId]);
  const service = serviceRes.rows[0];
  if (!service) throw new HttpError(400, 'Selected service was not found');

  const billingType = cleanString(body?.billingType, 20) || service.billing_type;
  if (!['initial', 'monthly', 'initial_monthly'].includes(billingType)) throw new HttpError(400, 'Invalid billing type');

  const initialAmountCents = Math.round(Number(body?.initialAmountCents ?? (body?.initialAmount !== undefined ? Number(body.initialAmount) * 100 : service.initial_amount_cents)));
  const monthlyAmountCents = Math.round(Number(body?.monthlyAmountCents ?? (body?.monthlyAmount !== undefined ? Number(body.monthlyAmount) * 100 : service.monthly_amount_cents)));
  const startDate = cleanString(body?.startDate, 10) || cleanString(body?.monthlyPaymentDate, 10);
  const monthlyPaymentDate = cleanString(body?.monthlyPaymentDate, 10) || startDate;
  const initialPaid = ['initial', 'initial_monthly'].includes(billingType) ? Boolean(body?.initialPaid) : false;
  const notes = cleanString(body?.notes, 1000);

  if (!isValidISODate(startDate)) throw new HttpError(400, 'Start date is invalid');
  if (!isValidISODate(monthlyPaymentDate)) throw new HttpError(400, 'Monthly payment date is invalid');
  if (!Number.isSafeInteger(monthlyAmountCents) || monthlyAmountCents < 0) throw new HttpError(400, 'Monthly subscription amount is invalid');
  if (!Number.isSafeInteger(initialAmountCents) || initialAmountCents < 0) throw new HttpError(400, 'Initial payment amount is invalid');
  if (billingType === 'initial' && initialAmountCents <= 0) throw new HttpError(400, 'Initial fee must be greater than zero');
  if (billingType === 'monthly' && monthlyAmountCents <= 0) throw new HttpError(400, 'Monthly subscription amount must be greater than zero');
  if (billingType === 'initial_monthly' && (initialAmountCents <= 0 || monthlyAmountCents <= 0)) throw new HttpError(400, 'Initial fee and monthly subscription must be greater than zero');

  return {
    serviceId,
    billingType,
    initialAmountCents: ['initial', 'initial_monthly'].includes(billingType) ? initialAmountCents : 0,
    monthlyAmountCents: ['monthly', 'initial_monthly'].includes(billingType) ? monthlyAmountCents : 0,
    monthlyPaymentDate,
    startDate,
    initialPaid,
    notes,
  };
}

const CLIENT_SELECT = `
  SELECT c.*,
    COALESCE(cs.service_count, 0)::int AS service_count,
    COALESCE(cs.monthly_total_cents, 0)::bigint AS monthly_total_cents,
    COALESCE(cs.balance_cents, 0)::bigint AS balance_cents
  FROM clients c
  LEFT JOIN (
    SELECT client_id,
      COUNT(*) AS service_count,
      COALESCE(SUM(monthly_amount_cents), 0) AS monthly_total_cents,
      COALESCE(SUM(CASE WHEN billing_type IN ('initial','initial_monthly') AND NOT initial_paid THEN initial_amount_cents ELSE 0 END), 0) AS balance_cents
    FROM client_services
    WHERE status='active'
    GROUP BY client_id
  ) cs ON cs.client_id = c.id
`;

router.get('/', asyncHandler(async (req, res) => {
  const { rows } = await pool.query(`${CLIENT_SELECT} ORDER BY lower(c.name)`);
  res.json(rows);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid client');
  const clientRes = await pool.query(`${CLIENT_SELECT} WHERE c.id=$1`, [id]);
  const client = clientRes.rows[0];
  if (!client) throw new HttpError(404, 'Client not found');

  const services = await pool.query(
    `SELECT cs.*, s.name AS service_name, s.description AS service_description,
            COALESCE(p.paid_total_cents,0)::bigint AS paid_total_cents
     FROM client_services cs
     JOIN services s ON s.id = cs.service_id
     LEFT JOIN (
       SELECT client_service_id, SUM(amount_cents) AS paid_total_cents
       FROM service_payments GROUP BY client_service_id
     ) p ON p.client_service_id = cs.id
     WHERE cs.client_id=$1
     ORDER BY cs.created_at DESC`,
    [id]
  );
  const payments = await pool.query(
    `SELECT sp.*, s.name AS service_name
     FROM service_payments sp
     JOIN services s ON s.id = sp.service_id
     WHERE sp.client_id=$1
     ORDER BY sp.paid_on DESC, sp.id DESC
     LIMIT 100`,
    [id]
  );
  res.json({ ...client, services: services.rows, payments: payments.rows });
}));

router.post('/', asyncHandler(async (req, res) => {
  const input = readClient(req.body);
  const now = new Date().toISOString();
  const clientResult = await pool.query(
    `INSERT INTO clients (name, company_name, email, phone, address, notes, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$7) RETURNING *`,
    [input.name, input.companyName, input.email, input.phone, input.address, input.notes, now]
  );
  const client = clientResult.rows[0];

  const serviceIds = Array.isArray(req.body?.services) ? req.body.services : [];
  for (const item of serviceIds) {
    const assignment = await readAssignment(item);
    await pool.query(
      `INSERT INTO client_services
        (client_id, service_id, billing_type, initial_amount_cents, monthly_amount_cents, initial_paid, initial_paid_at, monthly_payment_date, start_date, status, notes, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active',$10,$11,$11)`,
      [
        client.id,
        assignment.serviceId,
        assignment.billingType,
        assignment.initialAmountCents,
        assignment.monthlyAmountCents,
        assignment.initialPaid,
        assignment.initialPaid ? now : null,
        assignment.monthlyPaymentDate,
        assignment.startDate,
        assignment.notes,
        now,
      ]
    );
  }
  res.status(201).json(client);
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid client');
  const existing = await pool.query('SELECT id FROM clients WHERE id=$1', [id]);
  if (!existing.rows[0]) throw new HttpError(404, 'Client not found');
  const input = readClient(req.body);
  const now = new Date().toISOString();
  const { rows } = await pool.query(
    `UPDATE clients SET name=$1, company_name=$2, email=$3, phone=$4, address=$5, notes=$6, updated_at=$7
     WHERE id=$8 RETURNING *`,
    [input.name, input.companyName, input.email, input.phone, input.address, input.notes, now, id]
  );
  res.json(rows[0]);
}));

router.post('/:id/services', asyncHandler(async (req, res) => {
  const clientId = Number(req.params.id);
  if (!Number.isInteger(clientId)) throw new HttpError(400, 'Invalid client');
  const client = await pool.query('SELECT id FROM clients WHERE id=$1', [clientId]);
  if (!client.rows[0]) throw new HttpError(404, 'Client not found');
  const assignment = await readAssignment(req.body);
  const now = new Date().toISOString();
  const { rows } = await pool.query(
    `INSERT INTO client_services
      (client_id, service_id, billing_type, initial_amount_cents, monthly_amount_cents, initial_paid, initial_paid_at, monthly_payment_date, start_date, status, notes, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active',$10,$11,$11)
     RETURNING *`,
    [
      clientId,
      assignment.serviceId,
      assignment.billingType,
      assignment.initialAmountCents,
      assignment.monthlyAmountCents,
      assignment.initialPaid,
      assignment.initialPaid ? now : null,
      assignment.monthlyPaymentDate,
      assignment.startDate,
      assignment.notes,
      now,
    ]
  );
  res.status(201).json(rows[0]);
}));

router.put('/:id/services/:serviceId', asyncHandler(async (req, res) => {
  const clientId = Number(req.params.id);
  const serviceRowId = Number(req.params.serviceId);
  if (!Number.isInteger(clientId) || !Number.isInteger(serviceRowId)) throw new HttpError(400, 'Invalid request');
  const existing = await pool.query('SELECT * FROM client_services WHERE id=$1 AND client_id=$2', [serviceRowId, clientId]);
  if (!existing.rows[0]) throw new HttpError(404, 'Client service not found');
  const base = existing.rows[0];
  const assignment = await readAssignment({
    serviceId: req.body?.serviceId ?? base.service_id,
    billingType: req.body?.billingType ?? base.billing_type,
    initialAmountCents: req.body?.initialAmountCents ?? (req.body?.initialAmount !== undefined ? Number(req.body.initialAmount) * 100 : base.initial_amount_cents),
    monthlyAmountCents: req.body?.monthlyAmountCents ?? (req.body?.monthlyAmount !== undefined ? Number(req.body.monthlyAmount) * 100 : base.monthly_amount_cents),
    monthlyPaymentDate: req.body?.monthlyPaymentDate ?? base.monthly_payment_date ?? base.start_date,
    startDate: req.body?.startDate ?? base.start_date,
    initialPaid: req.body?.initialPaid ?? base.initial_paid,
    notes: req.body?.notes ?? base.notes,
  });
  const status = ['active','inactive'].includes(cleanString(req.body?.status, 20)) ? cleanString(req.body?.status, 20) : base.status;
  const now = new Date().toISOString();
  const initialPaid = ['initial', 'initial_monthly'].includes(assignment.billingType) ? Boolean(assignment.initialPaid) : false;
  const { rows } = await pool.query(
    `UPDATE client_services SET
      service_id=$1, billing_type=$2, initial_amount_cents=$3, monthly_amount_cents=$4, initial_paid=$5,
      initial_paid_at=$6, monthly_payment_date=$7, start_date=$8, status=$9, notes=$10, updated_at=$11
     WHERE id=$12 AND client_id=$13 RETURNING *`,
    [
      assignment.serviceId,
      assignment.billingType,
      assignment.initialAmountCents,
      assignment.monthlyAmountCents,
      initialPaid,
      initialPaid ? (base.initial_paid_at || now) : null,
      assignment.monthlyPaymentDate,
      assignment.startDate,
      status,
      assignment.notes,
      now,
      serviceRowId,
      clientId,
    ]
  );
  res.json(rows[0]);
}));

router.post('/:id/services/:serviceId/payments', asyncHandler(async (req, res) => {
  const clientId = Number(req.params.id);
  const serviceRowId = Number(req.params.serviceId);
  if (!Number.isInteger(clientId) || !Number.isInteger(serviceRowId)) throw new HttpError(400, 'Invalid request');
  const csRes = await pool.query('SELECT * FROM client_services WHERE id=$1 AND client_id=$2', [serviceRowId, clientId]);
  const cs = csRes.rows[0];
  if (!cs) throw new HttpError(404, 'Client service not found');

  const paymentType = cleanString(req.body?.paymentType, 20);
  if (!['initial', 'monthly', 'other'].includes(paymentType)) throw new HttpError(400, 'Invalid payment type');
  const amountCents = Math.round(Number(req.body?.amountCents ?? (Number(req.body?.amount || 0) * 100)));
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new HttpError(400, 'Amount must be greater than zero');
  const paidOn = cleanString(req.body?.paidOn, 10);
  if (!isValidISODate(paidOn)) throw new HttpError(400, 'Payment date is invalid');
  const method = cleanString(req.body?.method, 40);
  const reference = cleanString(req.body?.reference, 80);
  const notes = cleanString(req.body?.notes, 500);
  const now = new Date().toISOString();

  const { rows } = await pool.query(
    `INSERT INTO service_payments
      (client_service_id, client_id, service_id, payment_type, amount_cents, paid_on, method, reference, notes, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [cs.id, clientId, cs.service_id, paymentType, amountCents, paidOn, method, reference, notes, now]
  );

  if (paymentType === 'initial' && ['initial', 'initial_monthly'].includes(cs.billing_type)) {
    await pool.query('UPDATE client_services SET initial_paid=true, initial_paid_at=COALESCE(initial_paid_at,$1), updated_at=$1 WHERE id=$2', [now, cs.id]);
  }

  res.status(201).json(rows[0]);
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid client');
  const result = await pool.query('DELETE FROM clients WHERE id=$1', [id]);
  if (result.rowCount === 0) throw new HttpError(404, 'Client not found');
  res.status(204).end();
}));

export default router;
