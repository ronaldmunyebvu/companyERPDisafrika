import pg from 'pg';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { getEnvAdmin } from './envAdmin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveDataDir() {
  const preferred = path.join(__dirname, 'data');
  try {
    fs.mkdirSync(preferred, { recursive: true });
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'disafrika-accounts');
    try {
      fs.mkdirSync(fallback, { recursive: true });
    } catch {
      // Writable directories are unavailable; JWT secret must come from env.
    }
    return fallback;
  }
}

export const dataDir = resolveDataDir();

function sanitizeConnectionString(value) {
  let raw = String(value || '').trim();
  if (!raw) return '';
  if (raw.startsWith("psql '") && raw.endsWith("'")) raw = raw.slice(6, -1);
  if (raw.startsWith('psql "') && raw.endsWith('"')) raw = raw.slice(6, -1);
  if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
    raw = raw.slice(1, -1);
  }
  try {
    const url = new URL(raw);
    // node-postgres does not use libpq channel binding; Neon URLs may include it.
    url.searchParams.delete('channel_binding');
    return url.toString();
  } catch {
    return raw;
  }
}

const rawConnectionString = process.env.DATABASE_URL || '';
const connectionString = sanitizeConnectionString(rawConnectionString);

// Return BIGINT (int8) and NUMERIC values as JS numbers so the API keeps
// sending numbers for amount_cents, COUNT(*) and SUM() aggregates.
pg.types.setTypeParser(20, (value) => (value === null ? null : Number(value)));
pg.types.setTypeParser(1700, (value) => (value === null ? null : Number(value)));

function shouldUseSsl(value) {
  return /sslmode=require/i.test(value) || /\.neon\.tech/i.test(value);
}

const realPool = connectionString
  ? new pg.Pool({
      connectionString,
      max: Number(process.env.PGPOOL_MAX) || (process.env.VERCEL ? 3 : 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 20_000,
      ...(shouldUseSsl(rawConnectionString || connectionString)
        ? { ssl: { rejectUnauthorized: true } }
        : {}),
    })
  : null;

if (realPool) {
  realPool.on('error', (error) => {
    console.error('Unexpected Postgres pool error', error);
  });
}

function requirePool() {
  if (!realPool) {
    throw new Error('DATABASE_URL is not set. Add it in Vercel Environment Variables.');
  }
  return realPool;
}

export const pool = {
  query: (...args) => requirePool().query(...args),
  connect: (...args) => requirePool().connect(...args),
  on: (...args) => realPool?.on(...args),
  end: (...args) => realPool?.end(...args),
};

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

  CREATE SEQUENCE IF NOT EXISTS quotation_number_seq;
  CREATE SEQUENCE IF NOT EXISTS invoice_number_seq;

  CREATE TABLE IF NOT EXISTS documents (
    id SERIAL PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('quotation', 'invoice')),
    number TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'draft',
    client_name TEXT NOT NULL,
    client_email TEXT NOT NULL DEFAULT '',
    client_phone TEXT NOT NULL DEFAULT '',
    client_address TEXT NOT NULL DEFAULT '',
    issue_date TEXT NOT NULL,
    valid_until TEXT,
    currency TEXT NOT NULL DEFAULT 'KES',
    tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
    discount_cents BIGINT NOT NULL DEFAULT 0,
    subtotal_cents BIGINT NOT NULL DEFAULT 0,
    tax_cents BIGINT NOT NULL DEFAULT 0,
    total_cents BIGINT NOT NULL DEFAULT 0,
    notes TEXT NOT NULL DEFAULT '',
    terms TEXT NOT NULL DEFAULT '',
    converted_from_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
    converted_to_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
    transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
    paid_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_documents_type ON documents (type);
  CREATE INDEX IF NOT EXISTS idx_documents_status ON documents (status);
  CREATE INDEX IF NOT EXISTS idx_documents_issue_date ON documents (issue_date);
  CREATE INDEX IF NOT EXISTS idx_documents_client ON documents (lower(client_name));

  CREATE TABLE IF NOT EXISTS document_items (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    quantity NUMERIC(12,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price_cents BIGINT NOT NULL DEFAULT 0 CHECK (unit_price_cents >= 0),
    amount_cents BIGINT NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_document_items_document ON document_items (document_id, position);

  CREATE TABLE IF NOT EXISTS services (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    billing_type TEXT NOT NULL CHECK (billing_type IN ('initial', 'monthly', 'initial_monthly')),
    initial_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (initial_amount_cents >= 0),
    monthly_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (monthly_amount_cents >= 0),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clients (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    company_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS client_services (
    id SERIAL PRIMARY KEY,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
    billing_type TEXT NOT NULL CHECK (billing_type IN ('initial', 'monthly', 'initial_monthly')),
    initial_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (initial_amount_cents >= 0),
    monthly_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (monthly_amount_cents >= 0),
    initial_paid BOOLEAN NOT NULL DEFAULT FALSE,
    initial_paid_at TEXT,
    monthly_payment_date TEXT NOT NULL,
    start_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_client_services_client ON client_services (client_id);
  CREATE INDEX IF NOT EXISTS idx_client_services_service ON client_services (service_id);

  CREATE TABLE IF NOT EXISTS service_payments (
    id SERIAL PRIMARY KEY,
    client_service_id INTEGER NOT NULL REFERENCES client_services(id) ON DELETE CASCADE,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
    payment_type TEXT NOT NULL CHECK (payment_type IN ('initial', 'monthly', 'other')),
    amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
    paid_on TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT '',
    reference TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_service_payments_client_service ON service_payments (client_service_id, paid_on DESC);

  CREATE TABLE IF NOT EXISTS projects (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    client_name TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'planning' CHECK (status IN ('planning', 'in_progress', 'development', 'on_hold', 'completed', 'cancelled')),
    expected_start_date TEXT,
    expected_end_date TEXT,
    expected_budget_cents BIGINT NOT NULL DEFAULT 0 CHECK (expected_budget_cents >= 0),
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

export async function initDb() {
  await pool.query(SCHEMA);
  await pool.query(`
    ALTER TABLE client_services ADD COLUMN IF NOT EXISTS monthly_payment_date TEXT;
    UPDATE client_services
    SET monthly_payment_date = COALESCE(monthly_payment_date, start_date, CURRENT_DATE::text)
    WHERE monthly_payment_date IS NULL;
    ALTER TABLE transactions ADD COLUMN IF NOT EXISTS service_id INTEGER REFERENCES services(id) ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS idx_transactions_service ON transactions (service_id);
    ALTER TABLE services DROP CONSTRAINT IF EXISTS services_billing_type_check;
    ALTER TABLE services ADD CONSTRAINT services_billing_type_check CHECK (billing_type IN ('initial', 'monthly', 'initial_monthly'));
    ALTER TABLE client_services DROP CONSTRAINT IF EXISTS client_services_billing_type_check;
    ALTER TABLE client_services ADD CONSTRAINT client_services_billing_type_check CHECK (billing_type IN ('initial', 'monthly', 'initial_monthly'));
    ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_status_check;
    ALTER TABLE projects ADD CONSTRAINT projects_status_check CHECK (status IN ('planning', 'in_progress', 'development', 'on_hold', 'completed', 'cancelled'));
    UPDATE projects SET status = 'planning' WHERE status = 'planned';
  `);

  const now = new Date().toISOString();
  await pool.query(
    `INSERT INTO settings (id, company_name, currency, email, phone, address, tax_id, fiscal_year_start, updated_at)
     VALUES (1, 'Disafrika', 'KES', '', '', '', '', 1, $1)
     ON CONFLICT (id) DO NOTHING`,
    [now]
  );

  await seedEnvAdmin(now);
}

async function seedEnvAdmin(now) {
  const envAdmin = getEnvAdmin();
  if (!envAdmin) return;

  const existing = await pool.query(
    'SELECT id FROM users WHERE lower(email) = lower($1)',
    [envAdmin.email]
  );

  if (existing.rows.length === 0 && envAdmin.password) {
    const passwordHash = envAdmin.password.startsWith('$2')
      ? envAdmin.password
      : await bcrypt.hash(envAdmin.password, 11);

    await pool.query(
      `INSERT INTO users (name, email, password_hash, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $4)
       ON CONFLICT DO NOTHING`,
      [envAdmin.name, envAdmin.email, passwordHash, now]
    );
  }

  const categories = await pool.query('SELECT COUNT(*) AS count FROM categories');
  if (Number(categories.rows[0].count) === 0) {
    for (const category of DEFAULT_CATEGORIES) {
      await pool.query(
        `INSERT INTO categories (name, type, color, created_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (lower(name), type) DO NOTHING`,
        [category.name, category.type, category.color, now]
      );
    }
  }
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
