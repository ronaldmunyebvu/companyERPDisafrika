import { Router } from 'express';
import { pool } from '../db.js';
import { requireAuth } from '../auth.js';
import { asyncHandler, optionalRange } from '../utils.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(async (req, res) => {
  const range = optionalRange(req.query);
  const params = [];
  const where = [];
  if (range) {
    params.push(range.from, range.to);
    where.push(`t.date BETWEEN $1 AND $2`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT t.id, t.date, t.type, t.amount_cents, t.description, t.vendor, t.reference, t.payment_method, t.notes,
            t.service_id,
            COALESCE(c.name, 'Uncategorised') AS category_name,
            COALESCE(c.color, '#94a3b8') AS category_color,
            s.name AS service_name
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     LEFT JOIN services s ON s.id = t.service_id
     ${whereSql}
     ORDER BY t.date DESC, t.id DESC`,
    params
  );

  let running = 0;
  const ordered = [...rows].reverse().map((row) => {
    running += row.type === 'income' ? Number(row.amount_cents) : -Number(row.amount_cents);
    return { ...row, running_balance_cents: running };
  }).reverse();

  const totals = rows.reduce((acc, row) => {
    const amount = Number(row.amount_cents);
    if (row.type === 'income') acc.moneyIn += amount; else acc.moneyOut += amount;
    return acc;
  }, { moneyIn: 0, moneyOut: 0 });

  const incomeByCategory = {};
  const expenseByCategory = {};
  const incomeByService = {};
  const expenseByService = {};
  for (const row of rows) {
    const amount = Number(row.amount_cents);
    const catBucket = row.type === 'income' ? incomeByCategory : expenseByCategory;
    const catKey = row.category_name || 'Uncategorised';
    catBucket[catKey] = (catBucket[catKey] || 0) + amount;
    const svcBucket = row.type === 'income' ? incomeByService : expenseByService;
    const svcKey = row.service_name || 'Unassigned service';
    svcBucket[svcKey] = (svcBucket[svcKey] || 0) + amount;
  }

  const toList = (obj) => Object.entries(obj).map(([name, amount_cents]) => ({ name, amount_cents })).sort((a,b)=>b.amount_cents-a.amount_cents);

  res.json({
    range,
    totals: {
      money_in_cents: totals.moneyIn,
      money_out_cents: totals.moneyOut,
      balance_cents: totals.moneyIn - totals.moneyOut,
      count: rows.length,
    },
    money_in_sources: toList(incomeByCategory),
    money_out_sources: toList(expenseByCategory),
    money_in_services: toList(incomeByService),
    money_out_services: toList(expenseByService),
    items: ordered,
  });
}));

export default router;
