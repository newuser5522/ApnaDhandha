import { and, count, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { invoices, parties, products } from "@/lib/db/schema";
import { jsonError, noStoreJson } from "@/lib/http";
import { workspaceForModuleRequest } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "dashboard");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const monthStart = today.slice(0, 7) + "-01";
  const [year, month] = today.slice(0, 7).split("-").map(Number);
  const nextMonthStart = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  const activeStatuses = ["posted", "partially_paid", "paid"] as const;

  const [partyCount] = await db.select({ value: count() }).from(parties)
    .where(and(eq(parties.organizationId, membership.organizationId), eq(parties.isActive, true), inArray(parties.kind, ["customer", "both"])));
  const [productCount] = await db.select({ value: count() }).from(products)
    .where(and(eq(products.organizationId, membership.organizationId), eq(products.isActive, true)));
  const [salesThisMonth] = await db.select({
    total: sql<string>`coalesce(sum(${invoices.grandTotal}), 0)`,
    count: count(),
  }).from(invoices).where(and(
    eq(invoices.organizationId, membership.organizationId),
    eq(invoices.type, "sales_invoice"),
    inArray(invoices.status, [...activeStatuses]),
    gte(invoices.issueDate, monthStart),
    lt(invoices.issueDate, nextMonthStart),
  ));
  const [receivables] = await db.select({
    total: sql<string>`coalesce(sum(greatest(${invoices.grandTotal}::numeric - ${invoices.amountPaid}::numeric, 0)), 0)`,
    count: count(),
  }).from(invoices).where(and(
    eq(invoices.organizationId, membership.organizationId),
    eq(invoices.type, "sales_invoice"),
    inArray(invoices.status, [...activeStatuses]),
    sql`${invoices.grandTotal}::numeric > ${invoices.amountPaid}::numeric`,
  ));
  const [overdue] = await db.select({ count: count() }).from(invoices).where(and(
    eq(invoices.organizationId, membership.organizationId),
    eq(invoices.type, "sales_invoice"),
    inArray(invoices.status, [...activeStatuses]),
    lt(invoices.dueDate, today),
    sql`${invoices.grandTotal}::numeric > ${invoices.amountPaid}::numeric`,
  ));
  const recent = await db.select({
    id: invoices.id,
    documentNumber: invoices.documentNumber,
    issueDate: invoices.issueDate,
    status: invoices.status,
    grandTotal: invoices.grandTotal,
    partyName: parties.displayName,
    type: invoices.type,
  }).from(invoices)
    .innerJoin(parties, and(
      eq(invoices.partyId, parties.id),
      eq(invoices.organizationId, parties.organizationId),
    ))
    .where(eq(invoices.organizationId, membership.organizationId))
    .orderBy(desc(invoices.createdAt)).limit(8);

  return noStoreJson({
    date: today,
    metrics: {
      customers: partyCount.value,
      products: productCount.value,
      salesThisMonth: Number(salesThisMonth.total),
      invoicesThisMonth: salesThisMonth.count,
      receivables: Number(receivables.total),
      unpaidInvoices: receivables.count,
      overdueInvoices: overdue.count,
    },
    recent,
  });
}
