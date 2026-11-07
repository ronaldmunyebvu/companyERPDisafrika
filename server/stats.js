import { pool } from './db.js';

export async function totalsFor(range) {
  const { rows } = await pool.query(
    `SELECT
       COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income,
       COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense,
       COUNT(*) AS count
     FROM transactions
     WHERE date BETWEEN $1 AND $2`,
    [range.from, range.to]
  );
  return rows[0];
}

export async function monthlyFor(range) {
  const { rows } = await pool.query(
    `SELECT
       left(date, 7) AS month,
       COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income,
       COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense
     FROM transactions
     WHERE date BETWEEN $1 AND $2
     GROUP BY left(date, 7)
     ORDER BY left(date, 7)`,
    [range.from, range.to]
  );
  return rows;
}

export async function byCategoryFor(range) {
  const { rows } = await pool.query(
    `SELECT
       c.id AS category_id,
       COALESCE(c.name, 'Uncategorised') AS name,
       COALESCE(c.color, '#94a3b8') AS color,
       t.type AS type,
       SUM(t.amount_cents) AS amount,
       COUNT(*) AS count
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.date BETWEEN $1 AND $2
     GROUP BY c.id, c.name, c.color, t.type
     ORDER BY amount DESC`,
    [range.from, range.to]
  );
  return rows;
}

export async function byPaymentMethodFor(range) {
  const { rows } = await pool.query(
    `SELECT
       COALESCE(NULLIF(payment_method, ''), 'Unspecified') AS method,
       COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0) AS income,
       COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0) AS expense,
       COUNT(*) AS count
     FROM transactions
     WHERE date BETWEEN $1 AND $2
     GROUP BY COALESCE(NULLIF(payment_method, ''), 'Unspecified')
     ORDER BY SUM(amount_cents) DESC`,
    [range.from, range.to]
  );
  return rows;
}

export async function recentFor(limit = 6) {
  const { rows } = await pool.query(
    `SELECT t.*, COALESCE(c.name, 'Uncategorised') AS category_name,
            COALESCE(c.color, '#94a3b8') AS category_color
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     ORDER BY t.date DESC, t.id DESC
     LIMIT $1`,
    [limit]
  );
  return rows;
}
