import { Router } from 'express';
import { pool, getSettings } from '../db.js';
import { requireAuth } from '../auth.js';
import {
  HttpError,
  asyncHandler,
  cleanString,
  isEmail,
  clampInt,
} from '../utils.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await getSettings());
  })
);

router.put(
  '/',
  asyncHandler(async (req, res) => {
    const current = await getSettings();
    const companyName = cleanString(req.body?.companyName, 120);
    const currency = cleanString(req.body?.currency, 3).toUpperCase();
    const email = cleanString(req.body?.email, 160);
    const phone = cleanString(req.body?.phone, 40);
    const address = cleanString(req.body?.address, 300);
    const taxId = cleanString(req.body?.taxId, 60);
    const fiscalYearStart = clampInt(req.body?.fiscalYearStart, 1, 1, 12);

    if (!companyName) throw new HttpError(400, 'Company name is required');
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new HttpError(400, 'Currency must be a 3-letter code, e.g. KES');
    }
    if (email && !isEmail(email)) {
      throw new HttpError(400, 'Please enter a valid company email');
    }

    await pool.query(
      `UPDATE settings
       SET company_name = $1, currency = $2, email = $3, phone = $4, address = $5,
           tax_id = $6, fiscal_year_start = $7, updated_at = $8
       WHERE id = 1`,
      [
        companyName,
        currency,
        email,
        phone,
        address,
        taxId,
        fiscalYearStart,
        new Date().toISOString(),
      ]
    );

    res.json({ ...current, ...(await getSettings()) });
  })
);

export default router;
