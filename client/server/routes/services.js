import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../auth.js';
import { HttpError, asyncHandler, cleanString } from '../utils.js';

const router = Router();
router.use(requireAuth);

function readService(body) {
  const name = cleanString(body?.name, 120);
  const description = cleanString(body?.description, 1000);
  const billingType = cleanString(body?.billingType, 20);
  const initialAmountCents = Math.round(Number(body?.initialAmountCents ?? (Number(body?.initialAmount || 0) * 100)));
  const monthlyAmountCents = Math.round(Number(body?.monthlyAmountCents ?? (Number(body?.monthlyAmount || 0) * 100)));
  const active = body?.active !== false;

  if (!name) throw new HttpError(400, 'Service name is required');
  if (!['initial', 'monthly', 'initial_monthly'].includes(billingType)) {
    throw new HttpError(400, 'Billing type must be initial, monthly or initial_monthly');
  }
  if (!Number.isSafeInteger(monthlyAmountCents) || monthlyAmountCents < 0) {
    throw new HttpError(400, 'Monthly subscription amount is invalid');
  }
  if (!Number.isSafeInteger(initialAmountCents) || initialAmountCents < 0) {
    throw new HttpError(400, 'Initial payment amount is invalid');
  }
  if (billingType === 'initial' && initialAmountCents <= 0) {
    throw new HttpError(400, 'Initial fee amount must be greater than zero');
  }
  if (billingType === 'monthly' && monthlyAmountCents <= 0) {
    throw new HttpError(400, 'Monthly subscription amount must be greater than zero');
  }
  if (billingType === 'initial_monthly' && (initialAmountCents <= 0 || monthlyAmountCents <= 0)) {
    throw new HttpError(400, 'Initial fee and monthly subscription amounts must be greater than zero');
  }
  return {
    name,
    description,
    billingType,
    initialAmountCents: ['initial', 'initial_monthly'].includes(billingType) ? initialAmountCents : 0,
    monthlyAmountCents: ['monthly', 'initial_monthly'].includes(billingType) ? monthlyAmountCents : 0,
    active,
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT s.*,
            COUNT(cs.id)::int AS client_count
     FROM services s
     LEFT JOIN client_services cs ON cs.service_id = s.id
     GROUP BY s.id
     ORDER BY s.active DESC, lower(s.name)`
  );
  res.json(rows);
}));

router.post('/', asyncHandler(async (req, res) => {
  const input = readService(req.body);
  const now = new Date().toISOString();
  const { rows } = await pool.query(
    `INSERT INTO services
      (name, description, billing_type, initial_amount_cents, monthly_amount_cents, active, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$7)
     RETURNING *`,
    [input.name, input.description, input.billingType, input.initialAmountCents, input.monthlyAmountCents, input.active, now]
  );
  res.status(201).json({ ...rows[0], client_count: 0 });
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid service');
  const existing = await pool.query('SELECT * FROM services WHERE id = $1', [id]);
  if (!existing.rows[0]) throw new HttpError(404, 'Service not found');
  const input = readService(req.body);
  const now = new Date().toISOString();
  const { rows } = await pool.query(
    `UPDATE services SET
      name=$1, description=$2, billing_type=$3, initial_amount_cents=$4, monthly_amount_cents=$5, active=$6, updated_at=$7
     WHERE id=$8 RETURNING *`,
    [input.name, input.description, input.billingType, input.initialAmountCents, input.monthlyAmountCents, input.active, now, id]
  );
  const count = await pool.query('SELECT COUNT(*)::int AS client_count FROM client_services WHERE service_id=$1', [id]);
  res.json({ ...rows[0], client_count: count.rows[0].client_count });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid service');
  const used = await pool.query('SELECT COUNT(*)::int AS count FROM client_services WHERE service_id=$1', [id]);
  if (used.rows[0].count > 0) throw new HttpError(409, 'Cannot delete a service assigned to clients. Mark it inactive instead.');
  const result = await pool.query('DELETE FROM services WHERE id=$1', [id]);
  if (result.rowCount === 0) throw new HttpError(404, 'Service not found');
  res.status(204).end();
}));

export default router;
