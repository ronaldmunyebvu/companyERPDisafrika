import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../auth.js';
import { HttpError, asyncHandler, cleanString } from '../utils.js';

const router = Router();

router.use(requireAuth);

const CATEGORY_QUERY = `
  SELECT c.id, c.name, c.type, c.color, c.created_at,
         COUNT(t.id) AS usage,
         COALESCE(SUM(t.amount_cents), 0) AS total
  FROM categories c
  LEFT JOIN transactions t ON t.category_id = c.id
  GROUP BY c.id
  ORDER BY CASE c.type WHEN 'expense' THEN 0 ELSE 1 END, lower(c.name)
`;

function readCategory(body) {
  const name = cleanString(body?.name, 60);
  const type = cleanString(body?.type, 10);
  const color = cleanString(body?.color, 7) || '#64748b';

  if (!name) throw new HttpError(400, 'Category name is required');
  if (!['income', 'expense'].includes(type)) {
    throw new HttpError(400, 'Category type must be income or expense');
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
    throw new HttpError(400, 'Color must be a hex value like #10b981');
  }

  return { name, type, color };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(CATEGORY_QUERY);
    res.json(rows);
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { name, type, color } = readCategory(req.body);
    const now = new Date().toISOString();

    try {
      const { rows } = await pool.query(
        `INSERT INTO categories (name, type, color, created_at)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [name, type, color, now]
      );
      res.status(201).json({ ...rows[0], usage: 0, total: 0 });
    } catch (error) {
      if (error.code === '23505') {
        throw new HttpError(409, 'A category with that name already exists');
      }
      throw error;
    }
  })
);

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid category');

    const existingResult = await pool.query('SELECT * FROM categories WHERE id = $1', [id]);
    const existing = existingResult.rows[0];
    if (!existing) throw new HttpError(404, 'Category not found');

    const { name, type, color } = readCategory({
      ...req.body,
      type: req.body?.type || existing.type,
    });

    if (type !== existing.type) {
      const used = await pool.query(
        'SELECT COUNT(*) AS count FROM transactions WHERE category_id = $1',
        [id]
      );
      if (Number(used.rows[0].count) > 0) {
        throw new HttpError(
          409,
          'This category is used by transactions. Change their type first.'
        );
      }
    }

    try {
      await pool.query(
        'UPDATE categories SET name = $1, type = $2, color = $3 WHERE id = $4',
        [name, type, color, id]
      );
    } catch (error) {
      if (error.code === '23505') {
        throw new HttpError(409, 'A category with that name already exists');
      }
      throw error;
    }

    const { rows } = await pool.query(
      `SELECT c.id, c.name, c.type, c.color, c.created_at,
              COUNT(t.id) AS usage,
              COALESCE(SUM(t.amount_cents), 0) AS total
       FROM categories c
       LEFT JOIN transactions t ON t.category_id = c.id
       WHERE c.id = $1
       GROUP BY c.id`,
      [id]
    );
    res.json(rows[0]);
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid category');

    const existingResult = await pool.query('SELECT * FROM categories WHERE id = $1', [id]);
    if (!existingResult.rows[0]) throw new HttpError(404, 'Category not found');

    const used = await pool.query(
      'SELECT COUNT(*) AS count FROM transactions WHERE category_id = $1',
      [id]
    );
    if (Number(used.rows[0].count) > 0) {
      throw new HttpError(
        409,
        `This category is used by ${used.rows[0].count} transaction(s). Reassign them before deleting.`
      );
    }

    await pool.query('DELETE FROM categories WHERE id = $1', [id]);
    res.status(204).end();
  })
);

export default router;
