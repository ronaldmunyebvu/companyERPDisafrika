import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { requiredRange, previousRange, asyncHandler } from '../utils.js';
import {
  totalsFor,
  monthlyFor,
  byCategoryFor,
  byPaymentMethodFor,
} from '../stats.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const range = requiredRange(req.query);
    const totals = await totalsFor(range);
    const prev = previousRange(range);
    const previous = prev ? await totalsFor(prev) : null;

    res.json({
      range,
      totals: { ...totals, balance: totals.income - totals.expense },
      previous: previous
        ? { ...previous, balance: previous.income - previous.expense, range: prev }
        : null,
      monthly: await monthlyFor(range),
      byCategory: await byCategoryFor(range),
      byPaymentMethod: await byPaymentMethodFor(range),
    });
  })
);

export default router;
