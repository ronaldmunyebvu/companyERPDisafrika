import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { pool, getSettings, publicUser, DEFAULT_CATEGORIES } from '../db.js';
import {
  setAuthCookie,
  clearAuthCookie,
  requireAuth,
  signToken,
} from '../auth.js';
import {
  HttpError,
  asyncHandler,
  cleanString,
  isEmail,
} from '../utils.js';
import { getEnvAdmin, verifyEnvPassword } from '../envAdmin.js';

const router = Router();

async function userCount() {
  const { rows } = await pool.query('SELECT COUNT(*) AS count FROM users');
  return Number(rows[0].count);
}

async function findUserByEmail(email) {
  const { rows } = await pool.query(
    'SELECT * FROM users WHERE lower(email) = lower($1)',
    [email]
  );
  return rows[0];
}

async function findUserById(id) {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0];
}

async function authPayload(user) {
  return { user: publicUser(user), settings: await getSettings() };
}

async function ensureEnvUser(envAdmin, password) {
  const existing = await findUserByEmail(envAdmin.email);
  if (existing) return existing;

  const passwordHash = await bcrypt.hash(password, 11);
  const now = new Date().toISOString();

  try {
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [envAdmin.name, envAdmin.email, passwordHash, now, now]
    );
    return rows[0];
  } catch (error) {
    if (error.code === '23505') {
      const user = await findUserByEmail(envAdmin.email);
      if (user) return user;
    }
    throw error;
  }
}

router.get(
  '/setup-status',
  asyncHandler(async (req, res) => {
    const envAdmin = getEnvAdmin();
    res.json({ needsSetup: (await userCount()) === 0 && !envAdmin });
  })
);

router.post(
  '/setup',
  asyncHandler(async (req, res) => {
    if (getEnvAdmin()) {
      throw new HttpError(409, 'The administrator account is managed by environment variables. Please sign in.');
    }
    if ((await userCount()) > 0) {
      throw new HttpError(409, 'Setup has already been completed. Please sign in.');
    }

    const name = cleanString(req.body?.name, 80);
    const email = cleanString(req.body?.email, 160).toLowerCase();
    const password = String(req.body?.password || '');
    const companyName = cleanString(req.body?.companyName, 120) || 'Disafrika';
    let currency = cleanString(req.body?.currency, 3).toUpperCase() || 'KES';

    if (!name) throw new HttpError(400, 'Please enter your name');
    if (!isEmail(email)) throw new HttpError(400, 'Please enter a valid email address');
    if (password.length < 8) {
      throw new HttpError(400, 'Password must be at least 8 characters');
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new HttpError(400, 'Currency must be a 3-letter code, e.g. KES');
    }
    if (await findUserByEmail(email)) {
      throw new HttpError(409, 'That email is already registered');
    }

    const passwordHash = await bcrypt.hash(password, 11);
    const now = new Date().toISOString();

    const client = await pool.connect();
    let userId;
    try {
      await client.query('BEGIN');

      const result = await client.query(
        `INSERT INTO users (name, email, password_hash, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [name, email, passwordHash, now, now]
      );
      userId = result.rows[0].id;

      await client.query(
        `UPDATE settings SET company_name = $1, currency = $2, updated_at = $3 WHERE id = 1`,
        [companyName, currency, now]
      );

      for (const category of DEFAULT_CATEGORIES) {
        await client.query(
          `INSERT INTO categories (name, type, color, created_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (lower(name), type) DO NOTHING`,
          [category.name, category.type, category.color, now]
        );
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    const user = await findUserById(userId);
    setAuthCookie(res, signToken(user));
    res.status(201).json(await authPayload(user));
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const email = cleanString(req.body?.email, 160).toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      throw new HttpError(400, 'Email and password are required');
    }

    const envAdmin = getEnvAdmin();
    if (envAdmin && email === envAdmin.email) {
      const valid = await verifyEnvPassword(password, envAdmin.password);
      if (!valid) throw new HttpError(401, 'Invalid email or password');

      const envUser = await ensureEnvUser(envAdmin, password);
      setAuthCookie(res, signToken(envUser));
      res.json(await authPayload(envUser));
      return;
    }

    const user = await findUserByEmail(email);
    const valid = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!valid) throw new HttpError(401, 'Invalid email or password');

    setAuthCookie(res, signToken(user));
    res.json(await authPayload(user));
  })
);

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await findUserById(req.user.id);
    if (!user) throw new HttpError(401, 'Account not found');
    res.json(await authPayload(user));
  })
);

router.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (newPassword.length < 8) {
      throw new HttpError(400, 'New password must be at least 8 characters');
    }
    if (currentPassword === newPassword) {
      throw new HttpError(400, 'Choose a different new password');
    }

    const user = await findUserById(req.user.id);
    if (!user) throw new HttpError(401, 'Account not found');

    const envAdmin = getEnvAdmin();
    if (envAdmin && envAdmin.email === user.email.toLowerCase()) {
      throw new HttpError(
        400,
        'This password is managed by the ADMIN_PASSWORD environment variable and cannot be changed here.'
      );
    }

    const valid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!valid) throw new HttpError(400, 'Current password is incorrect');

    const hash = await bcrypt.hash(newPassword, 11);
    await pool.query(
      'UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3',
      [hash, new Date().toISOString(), user.id]
    );

    res.json({ ok: true });
  })
);

export default router;
