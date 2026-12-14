# ApnaDhandha ERP

ApnaDhandha is an India-first, multi-organization ERP application. The Next.js application lives in this directory so the original Vite/Express app on the repository's `main` branch remains untouched while the ERP is built.

## Stack

- Next.js App Router, React and TypeScript
- PostgreSQL with Drizzle ORM
- Server-side sessions (HTTP-only, secure cookies; hashed session tokens)
- Organization-scoped records, memberships and role checks
- INR accounting foundation and India GST calculations
- Vercel deployment target

## Local setup

Use Node.js 24 or later.

```bash
cd nextjs
npm install
cp .env.example .env.local
```

Set the following values in `.env.local`:

- `DATABASE_URL`: a PostgreSQL connection string.
- `AUTH_SECRET`: at least 32 random characters. Generate one with `openssl rand -base64 48`.
- `RESEND_API_KEY` and `EMAIL_FROM`: a Resend API key and sender from a verified sending domain. Account registration is deliberately email-verified and will fail closed when email is not configured.
- `NEXT_PUBLIC_APP_URL`: the canonical origin used by the app.

Then create the database schema:

```bash
npm run db:migrate
npm run dev
```

Open http://localhost:3000.

## CI checks

```bash
npm run typecheck
npm test
npm run build
```

The GitHub Actions workflow runs these checks for pushes and pull requests against `erp-production`.

## Implemented workflows

- Email-verified account registration and sign-in.
- Organization creation, owner membership, default head-office branch, main warehouse and chart of accounts.
- Secure server-side sessions and database-backed login throttling.
- Organization-scoped customers and suppliers with create, edit, search and archive.
- Organization-scoped product and service catalogue with create, edit, search and archive.
- Persisted organization module settings with dependency checks.
- Live dashboard metrics from business documents; no fabricated profit figures.
- GST calculation using paise-based arithmetic: intra-state CGST/SGST and inter-state IGST.
- Sales invoice drafts, financial-year document numbering and posting.
- Purchase bill posting API.
- Stock opening balances and adjustments with journal entries.
- Customer receipts and supplier payments allocated to posted invoices/bills.
- Journal and stock-ledger writes are transactional; the API checks the resulting journal balances before commit.
- Audit events for important business mutations.

## Important limitations before production use

This is an active ERP implementation branch, not a certified accounting or statutory-compliance product. Do not use it as the sole books of account or submit statutory returns until it has been reviewed with an Indian chartered accountant and independently tested against the business's GST/accounting cases.

The current slice does **not** yet include full purchase-bill UI, quotations/order fulfilment, GST e-invoice/IRN or e-way bill integrations, GSTR-1/3B filing, bank reconciliation, complete trial balance/P&L/balance-sheet reporting, multi-warehouse transfers, barcode/serial/batch tracking, returns/credit notes, payroll, HR, POS, manufacturing, CRM workflows, approvals, file attachments, automated backups/restore tests or a complete permission matrix.

The first migration is version-controlled in `drizzle/0001_initial.sql`. Take a database backup before applying future schema migrations. Do not manually edit production data or run schema-push commands against a production database.

## Vercel deployment configuration

Set the project Root Directory to `nextjs` and configure these environment variables separately for Preview and Production:

- `DATABASE_URL`
- `AUTH_SECRET`
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `NEXT_PUBLIC_APP_URL`

Apply the versioned migration to the production database before enabling registration. Keep SSO/deployment protection enabled for private previews; configure a verified custom domain and the intended access policy before opening the application to customers.

## Data and finance safety

Documents are created as drafts. Only supported posting actions create journal entries and stock movements. Posted accounting entries are intended to be immutable; reversal and correction workflows are still required before production accounting use. Validate tax rates, HSN/SAC, place of supply, invoice series, rounding rules and input-tax-credit treatment with an accountant for the applicable business and transaction type.
