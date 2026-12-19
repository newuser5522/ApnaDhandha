import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  auditLogs,
  invoiceItems,
  invoices,
  organizations,
  parties,
  products,
  quotationConversions,
} from "@/lib/db/schema";
import { calculateGstInvoice, type InvoiceLineInput } from "@/lib/gst";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canWriteBusinessData, workspaceForModuleRequest, workspaceForRequest } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ orgSlug: string; invoiceId: string }> };

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { orgSlug, invoiceId } = await params;
  if (!isUuid(invoiceId)) return jsonError("Sales document not found.", 404);
  const membership = await workspaceForModuleRequest(orgSlug, "sales");
  if (!membership) return jsonError("Workspace not found, access denied, or module disabled.", 404);

  const [row] = await db.select({
    id: invoices.id,
    documentNumber: invoices.documentNumber,
    type: invoices.type,
    partyId: invoices.partyId,
    issueDate: invoices.issueDate,
    dueDate: invoices.dueDate,
    placeOfSupplyStateCode: invoices.placeOfSupplyStateCode,
    status: invoices.status,
    currency: invoices.currency,
    subtotal: invoices.subtotal,
    discountTotal: invoices.discountTotal,
    taxableTotal: invoices.taxableTotal,
    cgstTotal: invoices.cgstTotal,
    sgstTotal: invoices.sgstTotal,
    igstTotal: invoices.igstTotal,
    cessTotal: invoices.cessTotal,
    roundOff: invoices.roundOff,
    transportationCost: invoices.transportationCost,
    grandTotal: invoices.grandTotal,
    notes: invoices.notes,
    organizationName: organizations.name,
    organizationLegalName: organizations.legalName,
    organizationGstin: organizations.gstin,
    organizationStateCode: organizations.stateCode,
    partyName: parties.displayName,
    partyLegalName: parties.legalName,
    partyGstin: parties.gstin,
    partyStateCode: parties.stateCode,
    partyPhone: parties.phone,
    partyEmail: parties.email,
    partyBillingAddress: parties.billingAddress,
  }).from(invoices)
    .innerJoin(parties, and(
      eq(invoices.partyId, parties.id),
      eq(invoices.organizationId, parties.organizationId),
    ))
    .innerJoin(organizations, eq(invoices.organizationId, organizations.id))
    .where(and(
      eq(invoices.id, invoiceId),
      eq(invoices.organizationId, membership.organizationId),
    )).limit(1);
  if (!row || (row.type !== "quotation" && row.type !== "sales_invoice")) {
    return jsonError("Sales document not found.", 404);
  }

  const items = await db.select({
    productId: invoiceItems.productId,
    description: invoiceItems.description,
    hsnSac: invoiceItems.hsnSac,
    unit: invoiceItems.unit,
    quantity: invoiceItems.quantity,
    unitPrice: invoiceItems.unitPrice,
    discountAmount: invoiceItems.discountAmount,
    taxableValue: invoiceItems.taxableValue,
    gstRate: invoiceItems.gstRate,
    cgstAmount: invoiceItems.cgstAmount,
    sgstAmount: invoiceItems.sgstAmount,
    igstAmount: invoiceItems.igstAmount,
    cessAmount: invoiceItems.cessAmount,
    lineTotal: invoiceItems.lineTotal,
  }).from(invoiceItems).where(and(
    eq(invoiceItems.invoiceId, row.id),
    eq(invoiceItems.organizationId, membership.organizationId),
  ));

  const document = {
    id: row.id,
    documentNumber: row.documentNumber,
    type: row.type,
    partyId: row.partyId,
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    placeOfSupplyStateCode: row.placeOfSupplyStateCode,
    status: row.status,
    currency: row.currency,
    subtotal: row.subtotal,
    discountTotal: row.discountTotal,
    taxableTotal: row.taxableTotal,
    cgstTotal: row.cgstTotal,
    sgstTotal: row.sgstTotal,
    igstTotal: row.igstTotal,
    cessTotal: row.cessTotal,
    roundOff: row.roundOff,
    transportationCost: row.transportationCost,
    grandTotal: row.grandTotal,
    notes: row.notes,
  };
  const organization = {
    name: row.organizationName,
    legalName: row.organizationLegalName,
    gstin: row.organizationGstin,
    stateCode: row.organizationStateCode,
  };
  const party = {
    name: row.partyName,
    legalName: row.partyLegalName,
    gstin: row.partyGstin,
    stateCode: row.partyStateCode,
    phone: row.partyPhone,
    email: row.partyEmail,
    billingAddress: row.partyBillingAddress,
  };

  if (row.type === "quotation") {
    const [conversion] = await db.select({
      invoiceId: quotationConversions.invoiceId,
    }).from(quotationConversions).where(and(
      eq(quotationConversions.quotationId, row.id),
      eq(quotationConversions.organizationId, membership.organizationId),
    )).limit(1);
    return noStoreJson({
      document,
      organization,
      party,
      items,
      quotation: {
        id: document.id,
        documentNumber: document.documentNumber,
        partyId: document.partyId,
        issueDate: document.issueDate,
        dueDate: document.dueDate,
        placeOfSupplyStateCode: document.placeOfSupplyStateCode,
        status: document.status,
        notes: document.notes,
        transportationCost: document.transportationCost,
        convertedInvoiceId: conversion?.invoiceId ?? null,
      },
    });
  }

  return noStoreJson({ document, organization, party, items });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug, invoiceId } = await params;
  if (!isUuid(invoiceId)) return jsonError("Sales document not found.", 404);

  const membership = await workspaceForRequest(orgSlug);
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canWriteBusinessData(membership.role, "sales")) return jsonError("You do not have permission to edit sales documents.", 403);
  if (!await workspaceForModuleRequest(orgSlug, "sales")) return jsonError("This business module is disabled for the workspace.", 404);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonError("Invalid request body.");
  const data = body as Record<string, unknown>;
  const documentType = data.type;
  if (documentType !== "quotation" && documentType !== "sales_invoice") return jsonError("Invalid sales document type.");
  const partyId = typeof data.partyId === "string" ? data.partyId : "";
  const issueDate = isDate(data.issueDate) ? data.issueDate : null;
  const dueDate = data.dueDate === "" || data.dueDate == null ? null : isDate(data.dueDate) ? data.dueDate : undefined;
  if (!isUuid(partyId)) return jsonError("Choose a customer.");
  if (!issueDate) return jsonError("Enter a valid document date.");
  if (dueDate === undefined) return jsonError("Enter a valid due date.");
  if (dueDate && dueDate < issueDate) return jsonError("Due date cannot be before the document date.");
  if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > 250) {
    return jsonError("Add between 1 and 250 line items.");
  }
  if (data.items.some(item => !item || typeof item !== "object" || Array.isArray(item))) {
    return jsonError("Each quotation line must be an object.");
  }

  const [organization] = await db.select({ stateCode: organizations.stateCode })
    .from(organizations).where(eq(organizations.id, membership.organizationId)).limit(1);
  if (!organization?.stateCode) return jsonError("Set your business state in workspace settings before creating GST documents.", 409);

  const [party] = await db.select({
    id: parties.id,
    kind: parties.kind,
    stateCode: parties.stateCode,
  }).from(parties).where(and(
    eq(parties.id, partyId),
    eq(parties.organizationId, membership.organizationId),
    eq(parties.isActive, true),
  )).limit(1);
  if (!party || (party.kind !== "customer" && party.kind !== "both")) return jsonError("Choose an active customer.", 404);

  const placeOfSupplyStateCode = typeof data.placeOfSupplyStateCode === "string" && /^\d{2}$/.test(data.placeOfSupplyStateCode)
    ? data.placeOfSupplyStateCode
    : party.stateCode || organization.stateCode;
  const transportationCost = Number(data.transportationCost ?? 0);
  if (!Number.isFinite(transportationCost) || transportationCost < 0) return jsonError("Transportation cost must be zero or greater.");
  const transportationCostAmount = transportationCost.toFixed(2);
  const rawItems = data.items as Record<string, unknown>[];
  if (rawItems.some(item => item.productId != null && typeof item.productId !== "string")) {
    return jsonError("A selected product is invalid.");
  }
  const productIds = [...new Set(rawItems.map(item => typeof item.productId === "string" ? item.productId : "").filter(Boolean))];
  if (productIds.some(productId => !isUuid(productId))) return jsonError("One or more selected products are invalid.");
  const catalog = productIds.length ? await db.select({
    id: products.id,
    name: products.name,
    unit: products.unit,
    hsnSac: products.hsnSac,
    gstRate: products.gstRate,
    salePrice: products.salePrice,
  }).from(products).where(and(
    eq(products.organizationId, membership.organizationId),
    eq(products.isActive, true),
    inArray(products.id, productIds),
  )) : [];
  if (catalog.length !== productIds.length) return jsonError("One or more selected products are not available in this workspace.", 400);

  const productsById = new Map(catalog.map(product => [product.id, product]));
  const lineInputs: InvoiceLineInput[] = [];
  for (const [index, raw] of rawItems.entries()) {
    const product = typeof raw.productId === "string" ? productsById.get(raw.productId) : undefined;
    const description = product?.name ?? (typeof raw.description === "string" ? raw.description.trim() : "");
    if (!description) return jsonError(`Enter a description for line ${index + 1}.`);
    const unit = typeof raw.unit === "string" && raw.unit.trim() ? raw.unit.trim() : "pcs";
    const hsnSac = typeof raw.hsnSac === "string" && raw.hsnSac.trim() ? raw.hsnSac.trim().toUpperCase() : null;
    if (unit.length > 24) return jsonError(`Enter a valid unit for line ${index + 1}.`);
    if (hsnSac && !/^[A-Z0-9]{4,12}$/.test(hsnSac)) return jsonError(`Enter a valid HSN/SAC code for line ${index + 1}.`);
    lineInputs.push({
      description,
      quantity: Number(raw.quantity),
      unitPrice: raw.unitPrice === undefined || raw.unitPrice === ""
        ? Number(product?.salePrice ?? 0)
        : Number(raw.unitPrice),
      discountAmount: Number(raw.discountAmount ?? 0),
      gstRate: Number(product?.gstRate ?? raw.gstRate ?? 0),
      productId: product?.id ?? null,
      hsnSac: product?.hsnSac ?? hsnSac,
      unit: product?.unit ?? unit,
    });
  }

  let totals;
  try {
    totals = calculateGstInvoice(lineInputs, organization.stateCode, placeOfSupplyStateCode);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Invalid quotation line items.");
  }
  const grandTotal = (Number(totals.grandTotal) + transportationCost).toFixed(2);

  try {
    const updated = await db.transaction(async tx => {
      const [document] = await tx.select({
        id: invoices.id,
        documentNumber: invoices.documentNumber,
        type: invoices.type,
        status: invoices.status,
      }).from(invoices).where(and(
        eq(invoices.id, invoiceId),
        eq(invoices.organizationId, membership.organizationId),
        eq(invoices.type, documentType),
      )).limit(1).for("update");
      if (!document) throw new Error("DOCUMENT_NOT_FOUND");
      if (document.status !== "draft") throw new Error("DOCUMENT_NOT_DRAFT");

      const [conversion] = await tx.select({ id: quotationConversions.id })
        .from(quotationConversions).where(and(
          eq(quotationConversions.quotationId, document.id),
          eq(quotationConversions.organizationId, membership.organizationId),
        )).limit(1);
      if (conversion) throw new Error("QUOTATION_ALREADY_CONVERTED");

      const [result] = await tx.update(invoices).set({
        partyId,
        issueDate,
        dueDate,
        placeOfSupplyStateCode,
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
        notes: typeof data.notes === "string" ? data.notes.trim().slice(0, 2000) : null,
        updatedAt: new Date(),
      }).where(and(
        eq(invoices.id, document.id),
        eq(invoices.organizationId, membership.organizationId),
        eq(invoices.status, "draft"),
      )).returning({ id: invoices.id, documentNumber: invoices.documentNumber, grandTotal: invoices.grandTotal });
      if (!result) throw new Error("DOCUMENT_NOT_DRAFT");

      await tx.delete(invoiceItems).where(and(
        eq(invoiceItems.invoiceId, document.id),
        eq(invoiceItems.organizationId, membership.organizationId),
      ));
      await tx.insert(invoiceItems).values(totals.lines.map(line => ({
        organizationId: membership.organizationId,
        invoiceId: document.id,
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
        action: documentType === "quotation" ? "quotation.draft_updated" : "sales_invoice.draft_updated",
        entityType: documentType,
        entityId: document.id,
        metadata: { documentNumber: document.documentNumber },
      });
      return result;
    });

    return noStoreJson(documentType === "sales_invoice"
      ? { invoice: updated, totals }
      : { quotation: updated, totals });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "DOCUMENT_NOT_FOUND") return jsonError("Sales document not found.", 404);
    if (message === "DOCUMENT_NOT_DRAFT") return jsonError("Only draft invoices and quotations can be edited.", 409);
    if (message === "QUOTATION_ALREADY_CONVERTED") return jsonError("This quotation has already been converted.", 409);
    console.error("Sales document update failed.", error);
    return jsonError("Could not update the sales document. No changes were saved.", 500);
  }
}
