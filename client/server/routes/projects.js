import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../auth.js';
import { HttpError, asyncHandler, cleanString, isValidISODate } from '../utils.js';

const router = Router();
router.use(requireAuth);

function readProject(body) {
  const name = cleanString(body?.name, 160);
  if (!name) throw new HttpError(400, 'Project name is required');
  const status = cleanString(body?.status, 20) || 'planning';
  if (!['planning', 'in_progress', 'development', 'on_hold', 'completed', 'cancelled'].includes(status)) {
    throw new HttpError(400, 'Invalid project status');
  }
  const expectedStartDate = cleanString(body?.expectedStartDate, 10);
  const expectedEndDate = cleanString(body?.expectedEndDate, 10);
  if (expectedStartDate && !isValidISODate(expectedStartDate)) throw new HttpError(400, 'Expected start date is invalid');
  if (expectedEndDate && !isValidISODate(expectedEndDate)) throw new HttpError(400, 'Expected end date is invalid');
  if (expectedStartDate && expectedEndDate && expectedStartDate > expectedEndDate) {
    throw new HttpError(400, 'Expected start date must be before end date');
  }
  const expectedBudgetCents = Math.round(Number(body?.expectedBudgetCents ?? (Number(body?.expectedBudget || 0) * 100)));
  if (!Number.isSafeInteger(expectedBudgetCents) || expectedBudgetCents < 0) throw new HttpError(400, 'Expected budget is invalid');
  return {
    name,
    clientName: cleanString(body?.clientName, 160),
    description: cleanString(body?.description, 2000),
    status,
    expectedStartDate: expectedStartDate || null,
    expectedEndDate: expectedEndDate || null,
    expectedBudgetCents,
    notes: cleanString(body?.notes, 2000),
  };
}

router.get('/', asyncHandler(async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM projects ORDER BY CASE status WHEN \'in_progress\' THEN 0 WHEN \'development\' THEN 1 WHEN \'planning\' THEN 2 WHEN \'on_hold\' THEN 3 WHEN \'completed\' THEN 4 ELSE 5 END, created_at DESC');
  res.json(rows);
}));

router.post('/', asyncHandler(async (req, res) => {
  const input = readProject(req.body);
  const now = new Date().toISOString();
  const { rows } = await pool.query(
    `INSERT INTO projects (name, client_name, description, status, expected_start_date, expected_end_date, expected_budget_cents, notes, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9) RETURNING *`,
    [input.name, input.clientName, input.description, input.status, input.expectedStartDate, input.expectedEndDate, input.expectedBudgetCents, input.notes, now]
  );
  res.status(201).json(rows[0]);
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid project');
  const existing = await pool.query('SELECT id FROM projects WHERE id=$1', [id]);
  if (!existing.rows[0]) throw new HttpError(404, 'Project not found');
  const input = readProject(req.body);
  const now = new Date().toISOString();
  const { rows } = await pool.query(
    `UPDATE projects SET name=$1, client_name=$2, description=$3, status=$4, expected_start_date=$5, expected_end_date=$6, expected_budget_cents=$7, notes=$8, updated_at=$9
     WHERE id=$10 RETURNING *`,
    [input.name, input.clientName, input.description, input.status, input.expectedStartDate, input.expectedEndDate, input.expectedBudgetCents, input.notes, now, id]
  );
  res.json(rows[0]);
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid project');
  const result = await pool.query('DELETE FROM projects WHERE id=$1', [id]);
  if (result.rowCount === 0) throw new HttpError(404, 'Project not found');
  res.status(204).end();
}));

export default router;
