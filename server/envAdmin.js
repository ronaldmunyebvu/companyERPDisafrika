import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export function getEnvAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !password) return null;

  const name = (process.env.ADMIN_NAME || '').trim();
  return { email, password, name: name || 'Administrator' };
}

export async function verifyEnvPassword(password, stored) {
  if (stored.startsWith('$2')) {
    return bcrypt.compare(password, stored);
  }

  const given = crypto.createHash('sha256').update(password).digest();
  const expected = crypto.createHash('sha256').update(stored).digest();
  return crypto.timingSafeEqual(given, expected);
}
