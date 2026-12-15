# ApnaDhandha

ApnaDhandha is an India-first, multi-organization ERP application built with Next.js, TypeScript, PostgreSQL and Drizzle ORM.

## Stack

- Next.js App Router, React and TypeScript
- PostgreSQL with Drizzle ORM
- Server-side sessions with HTTP-only, secure cookies and hashed session tokens
- Organization-scoped records, memberships and role checks
- INR accounting foundation and India GST calculations
- Vercel deployment target

## Local setup

Use Node.js 24 or later.

```bash
npm install
cp .env.example .env.local
```

Configure these values in `.env.local`:

- `DATABASE_URL`: PostgreSQL connection string.
- `AUTH_SECRET`: at least 32 random characters. Generate with `openssl rand -base64 48`.
- `RESEND_API_KEY` and `EMAIL_FROM`: Resend API key and sender from a verified domain. Registration requires email verification and fails closed if email is not configured.
- `DISABLE_EMAIL_VERIFICATION=true`: optional emergency setting for Vercel Production only. It lets anyone create an account without proving control of the email address. Remove this variable after configuring email verification; do not enable it for Preview or local development.
- `NEXT_PUBLIC_APP_URL`: canonical application origin.

Apply the versioned schema migration and start the app:

```bash
npm run db:migrate
npm run dev
```

Open http://localhost:3000.

## Quality checks

```bash
npm run typecheck
npm test
npm run build
```

GitHub Actions runs these checks on pushes and pull requests targeting `main`.

## Implemented workflows

- Email-verified account registration and sign-in.
- Organization creation, owner membership, default head-office branch, main warehouse and chart of accounts.
- Secure server-side sessions and database-backed login throttling.
- Organization-scoped customers and suppliers with create, edit, search and archive.
- Organization-scoped product and service catalogue with create, edit, search and archive.
- Persisted organization module settings with dependency checks.
- Live dashboard metrics from business documents; no fabricated profit figures.
- GST calculation using paise-based arithmetic: intra-state CGST/SGST and inter-state IGST.
- Editable sales quotation drafts with conversion to invoice drafts.
- Sales invoice drafts, financial-year document numbering and posting.
- Purchase bill posting API.
- Stock opening balances and adjustments with journal entries.
- Customer receipts and supplier payments allocated to posted invoices/bills.
- Transactional journal and stock-ledger writes with balance checks.
- Audit events for important business mutations.

## Production limitations

This is an active ERP implementation, not a certified accounting or statutory-compliance product. Do not use it as the sole books of account or submit statutory returns until it has been reviewed by an Indian chartered accountant and independently tested against applicable GST and accounting cases.

The current implementation does not yet include full purchase-bill UI, sales-order fulfilment, GST e-invoice/IRN or e-way bill integrations, GSTR-1/3B filing, bank reconciliation, complete trial balance/P&L/balance-sheet reporting, multi-warehouse transfers, barcode/serial/batch tracking, returns/credit notes, payroll, HR, POS, manufacturing, CRM workflows, approvals, file attachments, automated backups/restore tests or a complete permission matrix.

Posted accounting entries are intended to be immutable; reversal and correction workflows are still required before production accounting use. Validate tax rates, HSN/SAC, place of supply, invoice series, rounding rules and input-tax-credit treatment with an accountant for the applicable business and transaction type.

## Vercel configuration

The Vercel project root directory must be the repository root. Configure these environment variables separately for Preview and Production:

- `DATABASE_URL`
- `AUTH_SECRET`
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `NEXT_PUBLIC_APP_URL`

Apply versioned migrations to the intended database before enabling registration. Keep preview deployments protected. Do not run schema-push commands against production.

When `DISABLE_EMAIL_VERIFICATION=true` is enabled in the Vercel Production environment, new signups are immediately active and their email remains unverified. Disable the bypass by removing the variable (or setting it to `false`) and redeploying.
