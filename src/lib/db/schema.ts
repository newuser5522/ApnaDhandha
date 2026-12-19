import {
  boolean,
  char,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const userStatus = pgEnum("user_status", ["active", "suspended"]);
export const membershipRole = pgEnum("membership_role", [
  "owner", "admin", "manager", "accountant", "sales", "inventory", "viewer",
]);
export const membershipStatus = pgEnum("membership_status", ["active", "invited", "suspended"]);
export const partyKind = pgEnum("party_kind", ["customer", "supplier", "both"]);
export const productKind = pgEnum("product_kind", ["goods", "service"]);
export const invoiceType = pgEnum("invoice_type", [
  "sales_invoice", "purchase_bill", "quotation", "sales_order",
  "purchase_order", "credit_note", "debit_note",
]);
export const documentStatus = pgEnum("document_status", [
  "draft", "sent", "approved", "posted", "partially_paid", "paid", "cancelled",
]);
export const paymentDirection = pgEnum("payment_direction", ["receipt", "payment"]);
export const paymentMethod = pgEnum("payment_method", [
  "cash", "upi", "bank_transfer", "cheque", "card", "other",
]);
export const stockMovementType = pgEnum("stock_movement_type", [
  "opening", "purchase", "sale", "adjustment_in", "adjustment_out",
  "transfer_in", "transfer_out", "return_in", "return_out",
]);
export const journalStatus = pgEnum("journal_status", ["draft", "posted", "reversed"]);
export const accountType = pgEnum("account_type", [
  "asset", "liability", "equity", "income", "expense",
]);

export const organizations = pgTable("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 180 }).notNull(),
  legalName: varchar("legal_name", { length: 220 }),
  slug: varchar("slug", { length: 100 }).notNull().unique(),
  gstin: char("gstin", { length: 15 }),
  pan: char("pan", { length: 10 }),
  stateCode: char("state_code", { length: 2 }),
  currency: char("currency", { length: 3 }).notNull().default("INR"),
  timezone: varchar("timezone", { length: 80 }).notNull().default("Asia/Kolkata"),
  countryCode: char("country_code", { length: 2 }).notNull().default("IN"),
  financialYearStartMonth: integer("financial_year_start_month").notNull().default(4),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  email: varchar("email", { length: 254 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  status: userStatus("status").notNull().default("active"),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  tokenHash: char("token_hash", { length: 64 }).notNull().unique(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("sessions_user_expiry_idx").on(t.userId, t.expiresAt)]);

export const authRateLimits = pgTable("auth_rate_limits", {
  id: uuid("id").defaultRandom().primaryKey(),
  scope: varchar("scope", { length: 40 }).notNull(),
  subjectHash: char("subject_hash", { length: 64 }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
  blockedUntil: timestamp("blocked_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("auth_rate_limit_scope_subject_uq").on(t.scope, t.subjectHash),
  index("auth_rate_limit_blocked_idx").on(t.blockedUntil),
]);

export const registrationChallenges = pgTable("registration_challenges", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 254 }).notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  organizationName: varchar("organization_name", { length: 180 }).notNull(),
  organizationStateCode: char("organization_state_code", { length: 2 }).notNull(),
  organizationGstin: char("organization_gstin", { length: 15 }),
  passwordHash: text("password_hash").notNull(),
  codeHash: char("code_hash", { length: 64 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("registration_challenge_email_idx").on(t.email, t.createdAt)]);

export const memberships = pgTable("memberships", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: membershipRole("role").notNull().default("viewer"),
  status: membershipStatus("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("membership_org_user_uq").on(t.organizationId, t.userId),
  uniqueIndex("membership_user_org_uq").on(t.userId, t.organizationId),
  index("membership_user_status_idx").on(t.userId, t.status),
]);

export const invitations = pgTable("invitations", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  email: varchar("email", { length: 254 }).notNull(),
  role: membershipRole("role").notNull(),
  tokenHash: char("token_hash", { length: 64 }).notNull().unique(),
  invitedBy: uuid("invited_by").notNull().references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("invitations_org_email_idx").on(t.organizationId, t.email),
  foreignKey({ columns: [t.invitedBy, t.organizationId], foreignColumns: [memberships.userId, memberships.organizationId], name: "invitation_member_org_fk" }),
]);

export const branches = pgTable("branches", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 140 }).notNull(),
  code: varchar("code", { length: 30 }).notNull(),
  gstin: char("gstin", { length: 15 }),
  stateCode: char("state_code", { length: 2 }),
  address: jsonb("address").$type<Record<string, string>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("branch_org_code_uq").on(t.organizationId, t.code),
  uniqueIndex("branch_id_org_uq").on(t.id, t.organizationId),
]);

export const moduleCatalog = pgTable("module_catalog", {
  key: varchar("key", { length: 60 }).primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description").notNull(),
  version: varchar("version", { length: 30 }).notNull().default("1.0.0"),
  isCore: boolean("is_core").notNull().default(false),
  dependencies: jsonb("dependencies").$type<string[]>().notNull().default([]),
});

export const organizationModules = pgTable("organization_modules", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  moduleKey: varchar("module_key", { length: 60 }).notNull().references(() => moduleCatalog.key),
  enabled: boolean("enabled").notNull().default(false),
  config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
  enabledAt: timestamp("enabled_at", { withTimezone: true }),
}, (t) => [uniqueIndex("org_module_uq").on(t.organizationId, t.moduleKey)]);

export const parties = pgTable("parties", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  kind: partyKind("kind").notNull().default("customer"),
  displayName: varchar("display_name", { length: 220 }).notNull(),
  legalName: varchar("legal_name", { length: 220 }),
  email: varchar("email", { length: 254 }),
  phone: varchar("phone", { length: 40 }),
  gstin: char("gstin", { length: 15 }),
  pan: char("pan", { length: 10 }),
  stateCode: char("state_code", { length: 2 }),
  billingAddress: jsonb("billing_address").$type<Record<string, string>>().notNull().default({}),
  shippingAddress: jsonb("shipping_address").$type<Record<string, string>>().notNull().default({}),
  creditLimit: numeric("credit_limit", { precision: 18, scale: 2 }).notNull().default("0"),
  openingBalance: numeric("opening_balance", { precision: 18, scale: 2 }).notNull().default("0"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("parties_org_name_idx").on(t.organizationId, t.displayName),
  uniqueIndex("party_id_org_uq").on(t.id, t.organizationId),
]);

export const productImageAssets = pgTable("product_image_assets", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  mimeType: varchar("mime_type", { length: 40 }).notNull(),
  base64Data: text("base64_data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("product_image_asset_id_org_uq").on(t.id, t.organizationId),
]);

export const products = pgTable("products", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  imageAssetId: uuid("image_asset_id"),
  sku: varchar("sku", { length: 80 }).notNull(),
  name: varchar("name", { length: 220 }).notNull(),
  description: text("description"),
  kind: productKind("kind").notNull().default("goods"),
  hsnSac: varchar("hsn_sac", { length: 12 }),
  unit: varchar("unit", { length: 24 }).notNull().default("pcs"),
  gstRate: numeric("gst_rate", { precision: 7, scale: 4 }).notNull().default("0"),
  cessRate: numeric("cess_rate", { precision: 7, scale: 4 }).notNull().default("0"),
  salePrice: numeric("sale_price", { precision: 18, scale: 2 }).notNull().default("0"),
  purchasePrice: numeric("purchase_price", { precision: 18, scale: 2 }).notNull().default("0"),
  trackInventory: boolean("track_inventory").notNull().default(true),
  reorderLevel: numeric("reorder_level", { precision: 18, scale: 4 }).notNull().default("0"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("products_org_sku_uq").on(t.organizationId, t.sku),
  uniqueIndex("product_id_org_uq").on(t.id, t.organizationId),
  index("products_org_name_idx").on(t.organizationId, t.name),
  index("products_image_asset_idx").on(t.imageAssetId),
  foreignKey({
    columns: [t.imageAssetId, t.organizationId],
    foreignColumns: [productImageAssets.id, productImageAssets.organizationId],
    name: "products_image_asset_org_fk",
  }),
]);

export const warehouses = pgTable("warehouses", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  branchId: uuid("branch_id"),
  name: varchar("name", { length: 140 }).notNull(),
  code: varchar("code", { length: 30 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("warehouse_org_code_uq").on(t.organizationId, t.code),
  uniqueIndex("warehouse_id_org_uq").on(t.id, t.organizationId),
  foreignKey({ columns: [t.branchId, t.organizationId], foreignColumns: [branches.id, branches.organizationId], name: "warehouse_branch_org_fk" }),
]);

export const invoices = pgTable("invoices", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  branchId: uuid("branch_id"),
  partyId: uuid("party_id").notNull(),
  type: invoiceType("type").notNull(),
  documentNumber: varchar("document_number", { length: 60 }).notNull(),
  issueDate: date("issue_date").notNull(),
  dueDate: date("due_date"),
  placeOfSupplyStateCode: char("place_of_supply_state_code", { length: 2 }),
  reverseCharge: boolean("reverse_charge").notNull().default(false),
  status: documentStatus("status").notNull().default("draft"),
  currency: char("currency", { length: 3 }).notNull().default("INR"),
  subtotal: numeric("subtotal", { precision: 18, scale: 2 }).notNull().default("0"),
  discountTotal: numeric("discount_total", { precision: 18, scale: 2 }).notNull().default("0"),
  taxableTotal: numeric("taxable_total", { precision: 18, scale: 2 }).notNull().default("0"),
  cgstTotal: numeric("cgst_total", { precision: 18, scale: 2 }).notNull().default("0"),
  sgstTotal: numeric("sgst_total", { precision: 18, scale: 2 }).notNull().default("0"),
  igstTotal: numeric("igst_total", { precision: 18, scale: 2 }).notNull().default("0"),
  cessTotal: numeric("cess_total", { precision: 18, scale: 2 }).notNull().default("0"),
  roundOff: numeric("round_off", { precision: 18, scale: 2 }).notNull().default("0"),
  transportationCost: numeric("transportation_cost", { precision: 18, scale: 2 }).notNull().default("0"),
  grandTotal: numeric("grand_total", { precision: 18, scale: 2 }).notNull().default("0"),
  amountPaid: numeric("amount_paid", { precision: 18, scale: 2 }).notNull().default("0"),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => users.id),
  postedAt: timestamp("posted_at", { withTimezone: true }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("invoice_org_number_uq").on(t.organizationId, t.documentNumber),
  uniqueIndex("invoice_id_org_uq").on(t.id, t.organizationId),
  index("invoice_org_date_idx").on(t.organizationId, t.issueDate),
  index("invoice_org_party_idx").on(t.organizationId, t.partyId),
  foreignKey({ columns: [t.partyId, t.organizationId], foreignColumns: [parties.id, parties.organizationId], name: "invoice_party_org_fk" }),
  foreignKey({ columns: [t.branchId, t.organizationId], foreignColumns: [branches.id, branches.organizationId], name: "invoice_branch_org_fk" }),
  foreignKey({ columns: [t.createdBy, t.organizationId], foreignColumns: [memberships.userId, memberships.organizationId], name: "invoice_creator_member_org_fk" }),
]);

export const invoiceItems = pgTable("invoice_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  invoiceId: uuid("invoice_id").notNull(),
  productId: uuid("product_id"),
  description: text("description").notNull(),
  hsnSac: varchar("hsn_sac", { length: 12 }),
  unit: varchar("unit", { length: 24 }).notNull().default("pcs"),
  quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(),
  unitPrice: numeric("unit_price", { precision: 18, scale: 2 }).notNull(),
  discountAmount: numeric("discount_amount", { precision: 18, scale: 2 }).notNull().default("0"),
  taxableValue: numeric("taxable_value", { precision: 18, scale: 2 }).notNull(),
  gstRate: numeric("gst_rate", { precision: 7, scale: 4 }).notNull().default("0"),
  cgstAmount: numeric("cgst_amount", { precision: 18, scale: 2 }).notNull().default("0"),
  sgstAmount: numeric("sgst_amount", { precision: 18, scale: 2 }).notNull().default("0"),
  igstAmount: numeric("igst_amount", { precision: 18, scale: 2 }).notNull().default("0"),
  cessAmount: numeric("cess_amount", { precision: 18, scale: 2 }).notNull().default("0"),
  lineTotal: numeric("line_total", { precision: 18, scale: 2 }).notNull(),
}, (t) => [
  foreignKey({ columns: [t.invoiceId, t.organizationId], foreignColumns: [invoices.id, invoices.organizationId], name: "invoice_item_invoice_org_fk" }),
  foreignKey({ columns: [t.productId, t.organizationId], foreignColumns: [products.id, products.organizationId], name: "invoice_item_product_org_fk" }),
  index("invoice_items_org_invoice_idx").on(t.organizationId, t.invoiceId),
]);

export const quotationConversions = pgTable("quotation_conversions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  quotationId: uuid("quotation_id").notNull(),
  invoiceId: uuid("invoice_id").notNull(),
  convertedBy: uuid("converted_by").notNull(),
  convertedAt: timestamp("converted_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("quotation_conversion_org_quote_uq").on(t.organizationId, t.quotationId),
  uniqueIndex("quotation_conversion_org_invoice_uq").on(t.organizationId, t.invoiceId),
  foreignKey({ columns: [t.quotationId, t.organizationId], foreignColumns: [invoices.id, invoices.organizationId], name: "quotation_conversion_quote_org_fk" }),
  foreignKey({ columns: [t.invoiceId, t.organizationId], foreignColumns: [invoices.id, invoices.organizationId], name: "quotation_conversion_invoice_org_fk" }),
  foreignKey({ columns: [t.convertedBy, t.organizationId], foreignColumns: [memberships.userId, memberships.organizationId], name: "quotation_conversion_actor_member_org_fk" }),
]);

export const payments = pgTable("payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  partyId: uuid("party_id").notNull(),
  direction: paymentDirection("direction").notNull(),
  amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
  paymentDate: date("payment_date").notNull(),
  method: paymentMethod("method").notNull(),
  reference: varchar("reference", { length: 120 }),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  foreignKey({ columns: [t.partyId, t.organizationId], foreignColumns: [parties.id, parties.organizationId], name: "payment_party_org_fk" }),
  uniqueIndex("payment_id_org_uq").on(t.id, t.organizationId),
  index("payments_org_date_idx").on(t.organizationId, t.paymentDate),
  foreignKey({ columns: [t.createdBy, t.organizationId], foreignColumns: [memberships.userId, memberships.organizationId], name: "payment_creator_member_org_fk" }),
]);

export const paymentAllocations = pgTable("payment_allocations", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  paymentId: uuid("payment_id").notNull(),
  invoiceId: uuid("invoice_id").notNull(),
  amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  foreignKey({ columns: [t.paymentId, t.organizationId], foreignColumns: [payments.id, payments.organizationId], name: "payment_alloc_payment_org_fk" }),
  foreignKey({ columns: [t.invoiceId, t.organizationId], foreignColumns: [invoices.id, invoices.organizationId], name: "payment_alloc_invoice_org_fk" }),
  index("payment_allocations_invoice_idx").on(t.organizationId, t.invoiceId),
]);

export const stockMovements = pgTable("stock_movements", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull(),
  warehouseId: uuid("warehouse_id").notNull(),
  movementType: stockMovementType("movement_type").notNull(),
  quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(),
  unitCost: numeric("unit_cost", { precision: 18, scale: 4 }).notNull().default("0"),
  referenceType: varchar("reference_type", { length: 40 }),
  referenceId: uuid("reference_id"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
  createdBy: uuid("created_by").references(() => users.id),
}, (t) => [
  foreignKey({ columns: [t.productId, t.organizationId], foreignColumns: [products.id, products.organizationId], name: "stock_product_org_fk" }),
  foreignKey({ columns: [t.warehouseId, t.organizationId], foreignColumns: [warehouses.id, warehouses.organizationId], name: "stock_warehouse_org_fk" }),
  index("stock_ledger_org_product_idx").on(t.organizationId, t.productId, t.occurredAt),
  index("stock_ledger_org_warehouse_idx").on(t.organizationId, t.warehouseId, t.occurredAt),
  foreignKey({ columns: [t.createdBy, t.organizationId], foreignColumns: [memberships.userId, memberships.organizationId], name: "stock_creator_member_org_fk" }),
]);

export const expenses = pgTable("expenses", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  branchId: uuid("branch_id"),
  partyId: uuid("party_id"),
  category: varchar("category", { length: 80 }).notNull(),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
  gstAmount: numeric("gst_amount", { precision: 18, scale: 2 }).notNull().default("0"),
  expenseDate: date("expense_date").notNull(),
  paymentMethod: paymentMethod("payment_method").notNull().default("bank_transfer"),
  reference: varchar("reference", { length: 120 }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  foreignKey({ columns: [t.branchId, t.organizationId], foreignColumns: [branches.id, branches.organizationId], name: "expense_branch_org_fk" }),
  foreignKey({ columns: [t.partyId, t.organizationId], foreignColumns: [parties.id, parties.organizationId], name: "expense_party_org_fk" }),
  index("expenses_org_date_idx").on(t.organizationId, t.expenseDate),
  foreignKey({ columns: [t.createdBy, t.organizationId], foreignColumns: [memberships.userId, memberships.organizationId], name: "expense_creator_member_org_fk" }),
]);

export const accounts = pgTable("accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  code: varchar("code", { length: 30 }).notNull(),
  name: varchar("name", { length: 140 }).notNull(),
  type: accountType("type").notNull(),
  parentId: uuid("parent_id"),
  isSystem: boolean("is_system").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
}, (t) => [
  uniqueIndex("accounts_org_code_uq").on(t.organizationId, t.code),
  uniqueIndex("account_id_org_uq").on(t.id, t.organizationId),
  foreignKey({ columns: [t.parentId, t.organizationId], foreignColumns: [t.id, t.organizationId], name: "account_parent_org_fk" }),
]);

export const journalEntries = pgTable("journal_entries", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  entryNumber: varchar("entry_number", { length: 60 }).notNull(),
  entryDate: date("entry_date").notNull(),
  memo: text("memo"),
  status: journalStatus("status").notNull().default("draft"),
  sourceType: varchar("source_type", { length: 40 }),
  sourceId: uuid("source_id"),
  createdBy: uuid("created_by").references(() => users.id),
  postedAt: timestamp("posted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("journal_org_number_uq").on(t.organizationId, t.entryNumber),
  uniqueIndex("journal_id_org_uq").on(t.id, t.organizationId),
  index("journal_org_date_idx").on(t.organizationId, t.entryDate),
  foreignKey({ columns: [t.createdBy, t.organizationId], foreignColumns: [memberships.userId, memberships.organizationId], name: "journal_creator_member_org_fk" }),
]);

export const journalLines = pgTable("journal_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  journalEntryId: uuid("journal_entry_id").notNull(),
  accountId: uuid("account_id").notNull(),
  debit: numeric("debit", { precision: 18, scale: 2 }).notNull().default("0"),
  credit: numeric("credit", { precision: 18, scale: 2 }).notNull().default("0"),
  description: varchar("description", { length: 220 }),
}, (t) => [
  foreignKey({ columns: [t.journalEntryId, t.organizationId], foreignColumns: [journalEntries.id, journalEntries.organizationId], name: "journal_line_entry_org_fk" }),
  foreignKey({ columns: [t.accountId, t.organizationId], foreignColumns: [accounts.id, accounts.organizationId], name: "journal_line_account_org_fk" }),
  index("journal_lines_entry_idx").on(t.organizationId, t.journalEntryId),
]);

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  actorUserId: uuid("actor_user_id").references(() => users.id),
  action: varchar("action", { length: 100 }).notNull(),
  entityType: varchar("entity_type", { length: 80 }).notNull(),
  entityId: uuid("entity_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("audit_org_created_idx").on(t.organizationId, t.createdAt),
  foreignKey({ columns: [t.actorUserId, t.organizationId], foreignColumns: [memberships.userId, memberships.organizationId], name: "audit_actor_member_org_fk" }),
]);

export const documentSequences = pgTable("document_sequences", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  documentType: invoiceType("document_type").notNull(),
  financialYear: varchar("financial_year", { length: 9 }).notNull(),
  prefix: varchar("prefix", { length: 20 }).notNull(),
  nextNumber: integer("next_number").notNull().default(1),
}, (t) => [uniqueIndex("document_sequence_org_type_fy_uq").on(t.organizationId, t.documentType, t.financialYear)]);
