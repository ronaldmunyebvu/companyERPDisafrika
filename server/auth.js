import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { dataDir } from './db.js';
import { HttpError } from './utils.js';

function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;

  const secretFile = path.join(dataDir, '.jwt-secret');
  try {
    const existing = fs.readFileSync(secretFile, 'utf8').trim();
    if (existing) return existing;
  } catch {
    // Generate below.
  }

  const secret = crypto.randomBytes(48).toString('hex');
  try {
    fs.writeFileSync(secretFile, secret, { mode: 0o600 });
  } catch {
    console.warn(
      'JWT_SECRET is not set and the secret file could not be written. ' +
        'Using an in-memory secret; set JWT_SECRET in production.'
    );
  }
  return secret;
}

export const JWT_SECRET = loadSecret();
export const COOKIE_NAME = 'disafrika_token';
const TOKEN_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: TOKEN_MAX_AGE,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

function readToken(req) {
  if (req.cookies?.[COOKIE_NAME]) return req.cookies[COOKIE_NAME];
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  return null;
}

export function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) return next(new HttpError(401, 'Authentication required'));

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch {
    next(new HttpError(401, 'Your session expired. Please sign in again.'));
  }
}
