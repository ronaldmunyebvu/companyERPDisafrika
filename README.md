

# Disafrika Accounts

A simple, self-hosted accounts website for **Disafrika** to record income and
expenses, organise them by category, and see how the business is doing.

Built with **React (Vite)** on the front end and **Node.js (Express)** on the
back end. Data is stored in a **PostgreSQL** database — this project is set up
for [Neon](https://neon.tech), but any Postgres server works.

## Features

- First-run setup: create the admin account, company name and currency
- Secure sign-in with hashed passwords and an HTTP-only session cookie
- Dashboard: income, expenses, net balance, transaction count, monthly trend and
  category breakdown
- Transactions ledger with search, type/category filters, date ranges, editing
  and deletion
- Income and expense categories with colours and usage counts
- Reports: monthly summary, category share and payment-method breakdown
- CSV export for any filtered period
- Company settings: name, currency, contact details, tax number, fiscal year
  start and password change
- Fully responsive UI (desktop, tablet and phone)

## Requirements

- Node.js **22.13+** (built and tested with Node 24)
- npm
- A PostgreSQL database (e.g. a free [Neon](https://neon.tech) project)

## Getting started

Install dependencies for both the server and the React client:

```bash
npm run setup
```

Create a `.env` file with your database connection string (copy
`.env.example` and fill it in):

```bash
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
JWT_SECRET=some-long-random-string
```

Start the development servers:

```bash
npm run dev
```

- App: http://localhost:5173
- API: http://localhost:4000

The tables are created automatically on first start. On first launch you will
see a setup screen. Create the administrator account, confirm the company name
and choose the currency. Categories are seeded automatically.

## Environment variables

| Variable         | Required | Purpose                                                        |
| ---------------- | -------- | -------------------------------------------------------------- |
| `DATABASE_URL`   | Yes      | Postgres connection string                                     |
| `JWT_SECRET`     | Prod     | Secret used to sign session cookies                            |
| `ADMIN_EMAIL`    | Optional | Email for the admin account seeded on first run                |
| `ADMIN_PASSWORD` | Optional | Initial admin password, plain text or bcrypt hash (`$2...`)    |
| `ADMIN_NAME`     | Optional | Display name for the seeded admin (defaults to Administrator)  |

When `ADMIN_EMAIL` and `ADMIN_PASSWORD` are set, the first request creates that
administrator account and the default categories, skipping the setup screen. The
password is stored (hashed) in the database, so you can change it anytime under
**Settings → Change password**; the env values are only used to seed the account
when it does not already exist.

## Deploy on Vercel

The project ships with `vercel.json` and an `api/index.js` serverless entrypoint
that runs the Express API, while the Vite client is served as a static build.

1. Import the GitHub repo at [vercel.com/new](https://vercel.com/new).
2. In **Settings → Environment Variables** add:
   - `DATABASE_URL` — your Postgres/Neon connection string
   - `JWT_SECRET` — a long random string
   - `ADMIN_EMAIL` — e.g. your email address
   - `ADMIN_PASSWORD` — your login password (plain text or bcrypt hash)
   - `ADMIN_NAME` — optional display name
3. Deploy. The build command is `npm --prefix client run build` and the output
   directory is `client/dist`.

### Vercel troubleshooting

This is a monorepo: the repo root holds `vercel.json`, `api/` and `server/`,
while the React app lives in `client/`. Vercel must therefore build from the
**repository root**, not from the `client` folder.

- Set **Settings → General → Root Directory** to **empty** (the repo root). Do
  not select `client`.
- Leave **Install Command**, **Build Command** and **Output Directory** on
  "Use from `vercel.json`" — do not copy them into the dashboard overrides.

If Root Directory is set to `client`, the install step runs inside
`/client` and `npm --prefix client install` resolves to `client/client`, which
fails with:

```
npm error path /vercel/path0/client/client/package.json
npm error enoent Could not read package.json: .../client/client/package.json
Error: [BUILD_UTILS_SPAWN_254] Command "npm install && npm --prefix client install" exited with 254
```

Fix it by clearing the Root Directory as described above, then redeploy
(Deployments → ⋯ → Redeploy). Also make sure `DATABASE_URL` and `JWT_SECRET`
are set for every environment, or the API function returns 503 at runtime.

## Production

Build the React app and start the Node server:

```bash
npm run build
npm start
```

The server then serves both the API and the built app at
http://localhost:4000.

Set `DATABASE_URL` and `JWT_SECRET` in the environment (or `.env`). For a
different port, copy `.env.example` to `.env` and edit `PORT`.

## Data and backups

All data lives in your Postgres database. Neon provides automatic backups and
point-in-time restore from its dashboard. To export a copy, use `pg_dump` with
your `DATABASE_URL`.

To start over with a completely empty installation, drop the `users`,
`settings`, `categories` and `transactions` tables (or point `DATABASE_URL` at
a fresh database). **This permanently removes all accounts and transactions.**

The signing secret is read from the `JWT_SECRET` environment variable. If it is
not set, a random secret is generated at `server/data/.jwt-secret` (fine for
local use; set `JWT_SECRET` explicitly in production).

## Scripts

| Command          | Description                                      |
| ---------------- | ------------------------------------------------ |
| `npm run setup`  | Install server and client dependencies           |
| `npm run dev`    | Run API (watch mode) and Vite dev server         |
| `npm run build`  | Build the React app into `client/dist`           |
| `npm start`      | Run the Express API and serve the built app      |

## Project structure

```
accountingsystem/
├── server/
│   ├── index.js            Express app, static hosting, error handling
│   ├── db.js               Postgres pool, schema, defaults and settings helpers
│   ├── auth.js             JWT cookie auth
│   ├── stats.js            Shared dashboard/report queries
│   ├── utils.js            Validation and date helpers
│   ├── routes/             auth, settings, categories, transactions,
│   │                       dashboard and reports endpoints
│   └── data/               Fallback JWT secret (created at runtime)
└── client/
    ├── src/
    │   ├── pages/          Login, Dashboard, Transactions, Categories,
    │   │                   Reports, Settings
    │   ├── components/     Layout, forms, charts, modal, stat cards
    │   ├── auth.jsx        Authentication and company settings context
    │   ├── api.js          Fetch wrapper
    │   └── styles.css      Full design system
    └── dist/               Built app (after npm run build)
```

## API overview

All API routes are under `/api` and require an authenticated cookie (except
setup/login/health).

| Method | Route                        | Purpose                                  |
| ------ | ---------------------------- | ---------------------------------------- |
| GET    | `/api/health`                | Health check                             |
| GET    | `/api/auth/setup-status`     | Whether first-run setup is needed        |
| POST   | `/api/auth/setup`            | Create first admin, company and categories |
| POST   | `/api/auth/login`            | Sign in                                  |
| POST   | `/api/auth/logout`           | Sign out                                 |
| GET    | `/api/auth/me`               | Current user and company settings        |
| POST   | `/api/auth/change-password`  | Change the admin password                |
| GET    | `/api/settings`              | Company settings                         |
| PUT    | `/api/settings`              | Update company settings                  |
| GET    | `/api/categories`            | List categories with usage totals        |
| POST   | `/api/categories`            | Create a category                        |
| PUT    | `/api/categories/:id`        | Update a category                        |
| DELETE | `/api/categories/:id`        | Delete an unused category                |
| GET    | `/api/transactions`          | Paginated, filterable ledger             |
| POST   | `/api/transactions`          | Add a transaction                        |
| GET    | `/api/transactions/:id`      | Single transaction                       |
| PUT    | `/api/transactions/:id`      | Update a transaction                     |
| DELETE | `/api/transactions/:id`      | Delete a transaction                     |
| GET    | `/api/transactions/export.csv` | Export filtered transactions to CSV    |
| GET    | `/api/dashboard`             | Dashboard totals, chart and breakdowns   |
| GET    | `/api/reports`               | Report totals and breakdowns             |

Amounts are stored in integer cents to avoid floating-point rounding errors.

## Notes

- This is a single-admin application intended for local or private-network use.
  If you expose it to the internet, put it behind HTTPS (for example with a
  reverse proxy) and set a strong `JWT_SECRET`. When serving over HTTPS, set
  `NODE_ENV=production` so the session cookie is marked `Secure`.
- There is no forgot-password flow. If the admin password is lost, reset it by
  updating the `users` table directly, or drop the tables to start over (which
  also deletes all records).
