# ApnaDhandha Next.js foundation

A new Next.js ERP foundation is added alongside the existing Vite app; the original app remains untouched.

## Run

```bash
cd nextjs
npm install
cp .env.example .env.local
# Set DATABASE_URL before using database commands
npm run dev
```

Open http://localhost:3000. For Vercel, set the project Root Directory to `nextjs`.

## Included
- Next.js App Router, TypeScript, Tailwind CSS v4
- Responsive workspace shell and dashboard preview
- Module catalog and dependency-aware enable/disable UI
- Drizzle/PostgreSQL schema starter for organizations, users, memberships, roles, branches, modules, parties, products, warehouses, stock ledger, invoices, payments and audit logs

## Not production-ready yet
Dashboard figures are illustrative. Module toggles use browser localStorage. Authentication, server-side tenant authorization, transactional APIs, accounting posting, complete migrations, and live operational screens still need implementation. Do not enter real financial/customer data in this preview.
