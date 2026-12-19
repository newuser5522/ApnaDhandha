import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { documentSequences, invoices, invoiceItems, organizations, parties, products, auditLogs, quotationConversions } from "@/lib/db/schema";
import { calculateGstInvoice, type InvoiceLineInput } from "@/lib/gst";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canWriteBusinessData, workspaceForModuleRequest, workspaceForRequest } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ orgSlug: string }> };
const prefixes: Record<string,string> = {
  sales_invoice: "INV", quotation: "QUO", sales_order: "SO",
  purchase_bill: "BILL", purchase_order: "PO",
};

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10) === value;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function financialYear(date: string): string {
  const [year, month] = date.split("-").map(Number);
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

export async function GET(request: Request, { params }: RouteContext) {
  const { orgSlug } = await params;
  const url = new URL(request.url);
  const kind = url.searchParams.get("type") || "sales_invoice";
  if (!["sales_invoice","quotation","sales_order","purchase_bill","purchase_order"].includes(kind)) return jsonError("Invalid document type.");
  const moduleKey = kind.startsWith("purchase") ? "purchases" : "sales";
  const membership = await workspaceForModuleRequest(orgSlug, moduleKey);
  if (!membership) return jsonError("Workspace not found, access denied, or module disabled.", 404);

  const rows = await db.select({
    id: invoices.id,
    documentNumber: invoices.documentNumber,
    type: invoices.type,
    issueDate: invoices.issueDate,
    dueDate: invoices.dueDate,
    status: invoices.status,
    grandTotal: invoices.grandTotal,
    amountPaid: invoices.amountPaid,
    partyId: invoices.partyId,
    partyName: parties.displayName,
  }).from(invoices)
    .innerJoin(parties, and(
      eq(invoices.partyId, parties.id),
      eq(invoices.organizationId, parties.organizationId),
    ))
    .where(and(eq(invoices.organizationId, membership.organizationId), eq(invoices.type, kind as typeof invoices.type.enumValues[number])))
    .orderBy(desc(invoices.createdAt)).limit(500);

  if (kind !== "quotation" || rows.length === 0) return noStoreJson({ invoices: rows });

  const conversions = await db.select({
    quotationId: quotationConversions.quotationId,
    invoiceId: invoices.id,
    invoiceNumber: invoices.documentNumber,
  }).from(quotationConversions)
    .innerJoin(invoices, and(
      eq(quotationConversions.invoiceId, invoices.id),
      eq(quotationConversions.organizationId, invoices.organizationId),
    ))
    .where(and(
      eq(quotationConversions.organizationId, membership.organizationId),
      inArray(quotationConversions.quotationId, rows.map(row => row.id)),
    ));
  const conversionByQuotation = new Map(conversions.map(conversion => [conversion.quotationId, conversion]));
  return noStoreJson({
    invoices: rows.map(row => ({
      ...row,
      convertedInvoiceId: conversionByQuotation.get(row.id)?.invoiceId ?? null,
      convertedInvoiceNumber: conversionByQuotation.get(row.id)?.invoiceNumber ?? null,
    })),
  });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug } = await params;
  const membership = await workspaceForRequest(orgSlug);
  if (!membership) return jsonError("Workspace not found or access denied.", 404);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const data = body as Record<string, unknown>;
  const type = typeof data.type === "string" ? data.type : "sales_invoice";
  if (!["sales_invoice","quotation","sales_order","purchase_bill","purchase_order"].includes(type)) return jsonError("Unsupported document type.");
  const moduleKey = type.startsWith("purchase") ? "purchases" : "sales";
  if (!canWriteBusinessData(membership.role, moduleKey)) return jsonError("You do not have permission to create this document type.", 403);
  const enabledMembership = await workspaceForModuleRequest(orgSlug, moduleKey);
  if (!enabledMembership) return jsonError("This business module is disabled for the workspace.", 404);
  const partyId = typeof data.partyId === "string" ? data.partyId : "";
  if (!partyId) return jsonError("Choose a customer or supplier.");

  const issueDate = isDate(data.issueDate) ? data.issueDate : new Date().toISOString().slice(0,10);
  const dueDate = data.dueDate === "" || data.dueDate == null ? null : isDate(data.dueDate) ? data.dueDate : undefined;
  if (dueDate === undefined) return jsonError("Enter a valid due date.");
  if (dueDate && dueDate < issueDate) return jsonError("Due date cannot be before the document date.");

  const [organization] = await db.select({
    stateCode: organizations.stateCode,
    gstin: organizations.gstin,
  }).from(organizations).where(eq(organizations.id, membership.organizationId)).limit(1);
  if (!organization?.stateCode) return jsonError("Set your business state in workspace settings before creating GST documents.", 409);

  const [party] = await db.select({
    id: parties.id, kind: parties.kind, stateCode: parties.stateCode, gstin: parties.gstin,
  }).from(parties).where(and(
    eq(parties.id, partyId),
    eq(parties.organizationId, membership.organizationId),
    eq(parties.isActive, true),
  )).limit(1);
  if (!party) return jsonError("Customer or supplier not found.", 404);
  if ((type === "sales_invoice" || type === "quotation" || type === "sales_order") && party.kind !== "customer" && party.kind !== "both") {
    return jsonError("Choose a customer for this sales document.");
  }
  if ((type === "purchase_bill" || type === "purchase_order") && party.kind !== "supplier" && party.kind !== "both") {
    return jsonError("Choose a supplier for this purchase document.");
  }

  const placeOfSupplyStateCode = typeof data.placeOfSupplyStateCode === "string" && /^\d{2}$/.test(data.placeOfSupplyStateCode)
    ? data.placeOfSupplyStateCode : party.stateCode || organization.stateCode;
  const transportationCost = Number(data.transportationCost ?? 0);
  if (!Number.isFinite(transportationCost) || transportationCost < 0) return jsonError("Transportation cost must be zero or greater.");
  const transportationCostAmount = transportationCost.toFixed(2);

  if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > 250) return jsonError("Add between 1 and 250 line items.");
  if (data.items.some(item => !item || typeof item !== "object" || Array.isArray(item))) {
    return jsonError("Each document line must be an object.");
  }

  const rawItems = data.items as Record<string, unknown>[];
  if (rawItems.some(item => item.productId != null && typeof item.productId !== "string")) {
    return jsonError("A selected product is invalid.");
  }
  const productIds = [...new Set(rawItems.map(item => typeof item.productId === "string" ? item.productId : "").filter(Boolean))];
  if (productIds.some(productId => !isUuid(productId))) return jsonError("One or more selected products are invalid.");
  const catalog = productIds.length ? await db.select({
    id: products.id, name: products.name, sku: products.sku, unit: products.unit,
    hsnSac: products.hsnSac, gstRate: products.gstRate,
    salePrice: products.salePrice, purchasePrice: products.purchasePrice,
    trackInventory: products.trackInventory,
  }).from(products).where(and(
    eq(products.organizationId, membership.organizationId),
    eq(products.isActive, true),
    inArray(products.id, productIds),
  )) : [];
  if (catalog.length !== productIds.length) return jsonError("One or more selected products are not available in this workspace.", 400);

  const productsById = new Map(catalog.map(item => [item.id,item]));
  const lineInputs: InvoiceLineInput[] = [];
  for (const [index, raw] of rawItems.entries()) {
    const itemProduct = typeof raw.productId === "string" ? productsById.get(raw.productId) : undefined;
    const description = itemProduct?.name ?? (typeof raw.description === "string" ? raw.description.trim() : "");
    const unit = typeof raw.unit === "string" && raw.unit.trim() ? raw.unit.trim() : "pcs";
    const hsnSac = typeof raw.hsnSac === "string" && raw.hsnSac.trim() ? raw.hsnSac.trim().toUpperCase() : null;
    const quantity = Number(raw.quantity);
    const unitPrice = raw.unitPrice === undefined || raw.unitPrice === "" ?
      Number(type === "purchase_bill" || type === "purchase_order" ? itemProduct?.purchasePrice ?? 0 : itemProduct?.salePrice ?? 0)
      : Number(raw.unitPrice);
    const gstRate = itemProduct ? Number(itemProduct.gstRate) : Number(raw.gstRate ?? 0);
    const cessRate = Number(raw.cessRate ?? 0);
    lineInputs.push({
      description,
      quantity,
      unitPrice,
      discountAmount: Number(raw.discountAmount ?? 0),
      gstRate,
      cessRate,
      productId: itemProduct?.id ?? null,
      hsnSac: itemProduct?.hsnSac ?? hsnSac,
      unit: itemProduct?.unit ?? unit,
    });
    if (!description) return jsonError(`Enter a description for line ${index + 1}.`);
    if (unit.length > 24) return jsonError(`Enter a valid unit for line ${index + 1}.`);
    if (hsnSac && !/^[A-Z0-9]{4,12}$/.test(hsnSac)) return jsonError(`Enter a valid HSN/SAC code for line ${index + 1}.`);
  }

  let totals;
  try {
    totals = calculateGstInvoice(lineInputs, organization.stateCode, placeOfSupplyStateCode);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Invalid invoice line items.");
  }
  const grandTotal = (Number(totals.grandTotal) + transportationCost).toFixed(2);

  const prefix = prefixes[type];
  const fy = financialYear(issueDate);

  try {
    const created = await db.transaction(async tx => {
      const [sequence] = await tx.insert(documentSequences).values({
        organizationId: membership.organizationId,
        documentType: type as typeof invoices.type.enumValues[number],
        financialYear: fy,
        prefix,
        nextNumber: 2,
      }).onConflictDoUpdate({
        target: [documentSequences.organizationId, documentSequences.documentType, documentSequences.financialYear],
        set: { nextNumber: sql`${documentSequences.nextNumber} + 1` },
      }).returning({ nextNumber: documentSequences.nextNumber });

      const documentNumber = `${prefix}/${fy}/${String(sequence.nextNumber - 1).padStart(5,"0")}`;
      const [invoice] = await tx.insert(invoices).values({
        organizationId: membership.organizationId,
        partyId,
        type: type as typeof invoices.type.enumValues[number],
        documentNumber,
        issueDate,
        dueDate,
        placeOfSupplyStateCode,
        status: "draft",
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxableTotal: totals.taxableTotal,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        cessTotal: totals.cessTotal,
        roundOff: totals.roundOff,
        transportationCost: transportationCostAmount,
        grandTotal,
        amountPaid: "0.00",
        notes: typeof data.notes === "string" ? data.notes.trim().slice(0,2000) : null,
        createdBy: membership.userId,
      }).returning({
        id: invoices.id, documentNumber: invoices.documentNumber, grandTotal: invoices.grandTotal,
        status: invoices.status, type: invoices.type, issueDate: invoices.issueDate,
      });

      await tx.insert(invoiceItems).values(totals.lines.map(line => ({
        organizationId: membership.organizationId,
        invoiceId: invoice.id,
        productId: line.productId,
        description: line.description,
        hsnSac: line.hsnSac,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountAmount: line.discountAmount,
        taxableValue: line.taxableValue,
        gstRate: line.gstRate,
        cgstAmount: line.cgstAmount,
        sgstAmount: line.sgstAmount,
        igstAmount: line.igstAmount,
        cessAmount: line.cessAmount,
        lineTotal: line.lineTotal,
      })));

      await tx.insert(auditLogs).values({
        organizationId: membership.organizationId,
        actorUserId: membership.userId,
        action: type === "quotation" ? "quotation.draft_created" : "invoice.draft_created",
        entityType: type === "quotation" ? "quotation" : "invoice",
        entityId: invoice.id,
        metadata: { documentNumber, type },
      });
      return invoice;
    });

    return noStoreJson({ invoice: created, totals }, 201);
  } catch (error) {
    console.error("Invoice creation failed.", error);
    return jsonError("Could not create the document. Please retry.", 500);
  }
}
