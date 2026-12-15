-- ApnaDhandha ERP: initial PostgreSQL schema.
-- Apply with: npm run db:migrate
CREATE TYPE user_status AS ENUM ('active','suspended');
CREATE TYPE membership_role AS ENUM ('owner','admin','manager','accountant','sales','inventory','viewer');
CREATE TYPE membership_status AS ENUM ('active','invited','suspended');
CREATE TYPE party_kind AS ENUM ('customer','supplier','both');
CREATE TYPE product_kind AS ENUM ('goods','service');
CREATE TYPE invoice_type AS ENUM ('sales_invoice','purchase_bill','quotation','sales_order','purchase_order','credit_note','debit_note');
CREATE TYPE document_status AS ENUM ('draft','sent','approved','posted','partially_paid','paid','cancelled');
CREATE TYPE payment_direction AS ENUM ('receipt','payment');
CREATE TYPE payment_method AS ENUM ('cash','upi','bank_transfer','cheque','card','other');
CREATE TYPE stock_movement_type AS ENUM ('opening','purchase','sale','adjustment_in','adjustment_out','transfer_in','transfer_out','return_in','return_out');
CREATE TYPE journal_status AS ENUM ('draft','posted','reversed');
CREATE TYPE account_type AS ENUM ('asset','liability','equity','income','expense');

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(180) NOT NULL,
  legal_name varchar(220),
  slug varchar(100) NOT NULL UNIQUE,
  gstin char(15),
  pan char(10),
  state_code char(2),
  currency char(3) NOT NULL DEFAULT 'INR',
  timezone varchar(80) NOT NULL DEFAULT 'Asia/Kolkata',
  country_code char(2) NOT NULL DEFAULT 'IN',
  financial_year_start_month integer NOT NULL DEFAULT 4 CHECK (financial_year_start_month BETWEEN 1 AND 12),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(160) NOT NULL,
  email varchar(254) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  status user_status NOT NULL DEFAULT 'active',
  email_verified_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash char(64) NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_expiry_idx ON sessions(user_id, expires_at);

CREATE TABLE auth_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope varchar(40) NOT NULL,
  subject_hash char(64) NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  window_started_at timestamptz NOT NULL,
  blocked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_rate_limit_scope_subject_uq UNIQUE(scope, subject_hash)
);
CREATE INDEX auth_rate_limit_blocked_idx ON auth_rate_limits(blocked_until);

CREATE TABLE registration_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(254) NOT NULL,
  name varchar(160) NOT NULL,
  organization_name varchar(180) NOT NULL,
  organization_state_code char(2) NOT NULL,
  organization_gstin char(15),
  password_hash text NOT NULL,
  code_hash char(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX registration_challenge_email_idx ON registration_challenges(email, created_at);

CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role membership_role NOT NULL DEFAULT 'viewer',
  status membership_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT membership_org_user_uq UNIQUE(organization_id,user_id),
  CONSTRAINT membership_user_org_uq UNIQUE(user_id,organization_id)
);
CREATE INDEX membership_user_status_idx ON memberships(user_id,status);

CREATE TABLE branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name varchar(140) NOT NULL,
  code varchar(30) NOT NULL,
  gstin char(15),
  state_code char(2),
  address jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branch_org_code_uq UNIQUE(organization_id,code),
  CONSTRAINT branch_id_org_uq UNIQUE(id,organization_id)
);

CREATE TABLE module_catalog (
  key varchar(60) PRIMARY KEY,
  name varchar(120) NOT NULL,
  description text NOT NULL,
  version varchar(30) NOT NULL DEFAULT '1.0.0',
  is_core boolean NOT NULL DEFAULT false,
  dependencies jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE TABLE organization_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  module_key varchar(60) NOT NULL REFERENCES module_catalog(key),
  enabled boolean NOT NULL DEFAULT false,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled_at timestamptz,
  CONSTRAINT org_module_uq UNIQUE(organization_id,module_key)
);

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email varchar(254) NOT NULL,
  role membership_role NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,
  invited_by uuid NOT NULL REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invitation_member_org_fk FOREIGN KEY(invited_by,organization_id) REFERENCES memberships(user_id,organization_id)
);
CREATE INDEX invitations_org_email_idx ON invitations(organization_id,email);

CREATE TABLE parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind party_kind NOT NULL DEFAULT 'customer',
  display_name varchar(220) NOT NULL,
  legal_name varchar(220),
  email varchar(254),
  phone varchar(40),
  gstin char(15),
  pan char(10),
  state_code char(2),
  billing_address jsonb NOT NULL DEFAULT '{}'::jsonb,
  shipping_address jsonb NOT NULL DEFAULT '{}'::jsonb,
  credit_limit numeric(18,2) NOT NULL DEFAULT 0 CHECK(credit_limit >= 0),
  opening_balance numeric(18,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT party_id_org_uq UNIQUE(id,organization_id)
);
CREATE INDEX parties_org_name_idx ON parties(organization_id,display_name);

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  sku varchar(80) NOT NULL,
  name varchar(220) NOT NULL,
  description text,
  kind product_kind NOT NULL DEFAULT 'goods',
  hsn_sac varchar(12),
  unit varchar(24) NOT NULL DEFAULT 'pcs',
  gst_rate numeric(7,4) NOT NULL DEFAULT 0 CHECK(gst_rate BETWEEN 0 AND 100),
  cess_rate numeric(7,4) NOT NULL DEFAULT 0 CHECK(cess_rate BETWEEN 0 AND 100),
  sale_price numeric(18,2) NOT NULL DEFAULT 0 CHECK(sale_price >= 0),
  purchase_price numeric(18,2) NOT NULL DEFAULT 0 CHECK(purchase_price >= 0),
  track_inventory boolean NOT NULL DEFAULT true,
  reorder_level numeric(18,4) NOT NULL DEFAULT 0 CHECK(reorder_level >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT products_org_sku_uq UNIQUE(organization_id,sku),
  CONSTRAINT product_id_org_uq UNIQUE(id,organization_id)
);
CREATE INDEX products_org_name_idx ON products(organization_id,name);

CREATE TABLE warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id uuid,
  name varchar(140) NOT NULL,
  code varchar(30) NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT warehouse_org_code_uq UNIQUE(organization_id,code),
  CONSTRAINT warehouse_id_org_uq UNIQUE(id,organization_id),
  CONSTRAINT warehouse_branch_org_fk FOREIGN KEY(branch_id,organization_id) REFERENCES branches(id,organization_id)
);

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code varchar(30) NOT NULL,
  name varchar(140) NOT NULL,
  type account_type NOT NULL,
  parent_id uuid,
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT accounts_org_code_uq UNIQUE(organization_id,code),
  CONSTRAINT account_id_org_uq UNIQUE(id,organization_id),
  CONSTRAINT account_parent_org_fk FOREIGN KEY(parent_id,organization_id) REFERENCES accounts(id,organization_id)
);

CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id uuid,
  party_id uuid NOT NULL,
  type invoice_type NOT NULL,
  document_number varchar(60) NOT NULL,
  issue_date date NOT NULL,
  due_date date,
  place_of_supply_state_code char(2),
  reverse_charge boolean NOT NULL DEFAULT false,
  status document_status NOT NULL DEFAULT 'draft',
  currency char(3) NOT NULL DEFAULT 'INR',
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  discount_total numeric(18,2) NOT NULL DEFAULT 0,
  taxable_total numeric(18,2) NOT NULL DEFAULT 0,
  cgst_total numeric(18,2) NOT NULL DEFAULT 0,
  sgst_total numeric(18,2) NOT NULL DEFAULT 0,
  igst_total numeric(18,2) NOT NULL DEFAULT 0,
  cess_total numeric(18,2) NOT NULL DEFAULT 0,
  round_off numeric(18,2) NOT NULL DEFAULT 0,
  grand_total numeric(18,2) NOT NULL DEFAULT 0,
  amount_paid numeric(18,2) NOT NULL DEFAULT 0,
  notes text,
  created_by uuid REFERENCES users(id),
  posted_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invoice_org_number_uq UNIQUE(organization_id,document_number),
  CONSTRAINT invoice_id_org_uq UNIQUE(id,organization_id),
  CONSTRAINT invoice_party_org_fk FOREIGN KEY(party_id,organization_id) REFERENCES parties(id,organization_id),
  CONSTRAINT invoice_branch_org_fk FOREIGN KEY(branch_id,organization_id) REFERENCES branches(id,organization_id),
  CONSTRAINT invoice_creator_member_org_fk FOREIGN KEY(created_by,organization_id) REFERENCES memberships(user_id,organization_id),
  CONSTRAINT invoice_due_date_valid CHECK(due_date IS NULL OR due_date >= issue_date),
  CONSTRAINT invoice_amounts_nonnegative CHECK(subtotal >= 0 AND discount_total >= 0 AND taxable_total >= 0 AND cgst_total >= 0 AND sgst_total >= 0 AND igst_total >= 0 AND cess_total >= 0 AND grand_total >= 0 AND amount_paid >= 0)
);
CREATE INDEX invoice_org_date_idx ON invoices(organization_id,issue_date);
CREATE INDEX invoice_org_party_idx ON invoices(organization_id,party_id);

CREATE TABLE invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL,
  product_id uuid,
  description text NOT NULL,
  hsn_sac varchar(12),
  unit varchar(24) NOT NULL DEFAULT 'pcs',
  quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
  unit_price numeric(18,2) NOT NULL CHECK(unit_price >= 0),
  discount_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK(discount_amount >= 0),
  taxable_value numeric(18,2) NOT NULL CHECK(taxable_value >= 0),
  gst_rate numeric(7,4) NOT NULL DEFAULT 0,
  cgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  sgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  igst_amount numeric(18,2) NOT NULL DEFAULT 0,
  cess_amount numeric(18,2) NOT NULL DEFAULT 0,
  line_total numeric(18,2) NOT NULL,
  CONSTRAINT invoice_item_invoice_org_fk FOREIGN KEY(invoice_id,organization_id) REFERENCES invoices(id,organization_id),
  CONSTRAINT invoice_item_product_org_fk FOREIGN KEY(product_id,organization_id) REFERENCES products(id,organization_id)
);
CREATE INDEX invoice_items_org_invoice_idx ON invoice_items(organization_id,invoice_id);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  party_id uuid NOT NULL,
  direction payment_direction NOT NULL,
  amount numeric(18,2) NOT NULL CHECK(amount > 0),
  payment_date date NOT NULL,
  method payment_method NOT NULL,
  reference varchar(120),
  notes text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_party_org_fk FOREIGN KEY(party_id,organization_id) REFERENCES parties(id,organization_id),
  CONSTRAINT payment_id_org_uq UNIQUE(id,organization_id),
  CONSTRAINT payment_creator_member_org_fk FOREIGN KEY(created_by,organization_id) REFERENCES memberships(user_id,organization_id)
);
CREATE INDEX payments_org_date_idx ON payments(organization_id,payment_date);

CREATE TABLE payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  amount numeric(18,2) NOT NULL CHECK(amount > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_alloc_payment_org_fk FOREIGN KEY(payment_id,organization_id) REFERENCES payments(id,organization_id),
  CONSTRAINT payment_alloc_invoice_org_fk FOREIGN KEY(invoice_id,organization_id) REFERENCES invoices(id,organization_id)
);
CREATE INDEX payment_allocations_invoice_idx ON payment_allocations(organization_id,invoice_id);

CREATE TABLE stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  warehouse_id uuid NOT NULL,
  movement_type stock_movement_type NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK(quantity > 0),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK(unit_cost >= 0),
  reference_type varchar(40),
  reference_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users(id),
  CONSTRAINT stock_product_org_fk FOREIGN KEY(product_id,organization_id) REFERENCES products(id,organization_id),
  CONSTRAINT stock_warehouse_org_fk FOREIGN KEY(warehouse_id,organization_id) REFERENCES warehouses(id,organization_id),
  CONSTRAINT stock_creator_member_org_fk FOREIGN KEY(created_by,organization_id) REFERENCES memberships(user_id,organization_id)
);
CREATE INDEX stock_ledger_org_product_idx ON stock_movements(organization_id,product_id,occurred_at);
CREATE INDEX stock_ledger_org_warehouse_idx ON stock_movements(organization_id,warehouse_id,occurred_at);

CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id uuid,
  party_id uuid,
  category varchar(80) NOT NULL,
  description text NOT NULL,
  amount numeric(18,2) NOT NULL CHECK(amount >= 0),
  gst_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK(gst_amount >= 0),
  expense_date date NOT NULL,
  payment_method payment_method NOT NULL DEFAULT 'bank_transfer',
  reference varchar(120),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expense_branch_org_fk FOREIGN KEY(branch_id,organization_id) REFERENCES branches(id,organization_id),
  CONSTRAINT expense_party_org_fk FOREIGN KEY(party_id,organization_id) REFERENCES parties(id,organization_id),
  CONSTRAINT expense_creator_member_org_fk FOREIGN KEY(created_by,organization_id) REFERENCES memberships(user_id,organization_id)
);
CREATE INDEX expenses_org_date_idx ON expenses(organization_id,expense_date);

CREATE TABLE journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  entry_number varchar(60) NOT NULL,
  entry_date date NOT NULL,
  memo text,
  status journal_status NOT NULL DEFAULT 'draft',
  source_type varchar(40),
  source_id uuid,
  created_by uuid REFERENCES users(id),
  posted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT journal_org_number_uq UNIQUE(organization_id,entry_number),
  CONSTRAINT journal_id_org_uq UNIQUE(id,organization_id),
  CONSTRAINT journal_creator_member_org_fk FOREIGN KEY(created_by,organization_id) REFERENCES memberships(user_id,organization_id)
);
CREATE INDEX journal_org_date_idx ON journal_entries(organization_id,entry_date);

CREATE TABLE journal_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  journal_entry_id uuid NOT NULL,
  account_id uuid NOT NULL,
  debit numeric(18,2) NOT NULL DEFAULT 0 CHECK(debit >= 0),
  credit numeric(18,2) NOT NULL DEFAULT 0 CHECK(credit >= 0),
  description varchar(220),
  CONSTRAINT journal_line_entry_org_fk FOREIGN KEY(journal_entry_id,organization_id) REFERENCES journal_entries(id,organization_id),
  CONSTRAINT journal_line_account_org_fk FOREIGN KEY(account_id,organization_id) REFERENCES accounts(id,organization_id),
  CONSTRAINT journal_line_one_sided CHECK(NOT (debit > 0 AND credit > 0))
);
CREATE INDEX journal_lines_entry_idx ON journal_lines(organization_id,journal_entry_id);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id),
  action varchar(100) NOT NULL,
  entity_type varchar(80) NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT audit_actor_member_org_fk FOREIGN KEY(actor_user_id,organization_id) REFERENCES memberships(user_id,organization_id)
);
CREATE INDEX audit_org_created_idx ON audit_logs(organization_id,created_at);

CREATE TABLE document_sequences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  document_type invoice_type NOT NULL,
  financial_year varchar(9) NOT NULL,
  prefix varchar(20) NOT NULL,
  next_number integer NOT NULL DEFAULT 1 CHECK(next_number > 0),
  CONSTRAINT document_sequence_org_type_fy_uq UNIQUE(organization_id,document_type,financial_year)
);
