ALTER TABLE "invoices"
ADD COLUMN IF NOT EXISTS "transportation_cost" numeric(18, 2) NOT NULL DEFAULT '0';
