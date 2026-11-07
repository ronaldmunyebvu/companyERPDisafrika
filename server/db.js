import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error(
    'DATABASE_URL is not set. Copy .env.example to .env and add your Neon connection string.'
  );
}

// Return BIGINT (int8) and NUMERIC values as JS numbers so the API keeps
// sending numbers for amount_cents, COUNT(*) and SUM() aggregates.
pg.types.setTypeParser(20, (value) => (value === null ? null : Number(value)));
pg.types.setTypeParser(1700, (value) => (value === null ? null : Number(value)));

export const pool = new pg.Pool({
  connectionString,
  max: Number(process.env.PGPOOL_MAX) || 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on('error', (error) => {
  console.error('Unexpected Postgres pool error', error);
});

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (lower(email));

  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    company_name TEXT NOT NULL DEFAULT 'Disafrika',
    currency TEXT NOT NULL DEFAULT 'KES',
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    tax_id TEXT NOT NULL DEFAULT '',
    fiscal_year_start INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    color TEXT NOT NULL DEFAULT '#64748b',
    created_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX IF NOT EXISTS categories_name_type_lower_idx
    ON categories (lower(name), type);

  CREATE TABLE IF NOT EXISTS transactions (
    id SERIAL PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
    date TEXT NOT NULL,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    description TEXT NOT NULL,
    vendor TEXT NOT NULL DEFAULT '',
    reference TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions (date);
  CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions (type);
  CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions (category_id);
`;

export async function initDb() {
  await pool.query(SCHEMA);

  const now = new Date().toISOString();
  await pool.query(
    `INSERT INTO settings (id, company_name, currency, email, phone, address, tax_id, fiscal_year_start, updated_at)
     VALUES (1, 'Disafrika', 'KES', '', '', '', '', 1, $1)
     ON CONFLICT (id) DO NOTHING`,
    [now]
  );
}

export const DEFAULT_CATEGORIES = [
  { name: 'Rent', type: 'expense', color: '#ef4444' },
  { name: 'Salaries', type: 'expense', color: '#f97316' },
  { name: 'Utilities', type: 'expense', color: '#eab308' },
  { name: 'Transport', type: 'expense', color: '#14b8a6' },
  { name: 'Supplies', type: 'expense', color: '#8b5cf6' },
  { name: 'Marketing', type: 'expense', color: '#ec4899' },
  { name: 'Taxes', type: 'expense', color: '#64748b' },
  { name: 'Other expenses', type: 'expense', color: '#94a3b8' },
  { name: 'Sales', type: 'income', color: '#10b981' },
  { name: 'Services', type: 'income', color: '#059669' },
  { name: 'Grants', type: 'income', color: '#0ea5e9' },
  { name: 'Other income', type: 'income', color: '#6366f1' },
];

export async function getSettings() {
  const { rows } = await pool.query('SELECT * FROM settings WHERE id = 1');
  return rows[0];
}

export function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
}
