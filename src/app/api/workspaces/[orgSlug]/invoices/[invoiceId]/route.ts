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
  if (!isUuid(invoiceId)) return jsonError("Quotation not found.", 404);
  const membership = await workspaceForModuleRequest(orgSlug, "sales");
  if (!membership) return jsonError("Workspace not found, access denied, or module disabled.", 404);

  const [quotation] = await db.select({
    id: invoices.id,
    documentNumber: invoices.documentNumber,
    partyId: invoices.partyId,
    issueDate: invoices.issueDate,
    dueDate: invoices.dueDate,
    placeOfSupplyStateCode: invoices.placeOfSupplyStateCode,
    status: invoices.status,
    notes: invoices.notes,
  }).from(invoices).where(and(
    eq(invoices.id, invoiceId),
    eq(invoices.organizationId, membership.organizationId),
    eq(invoices.type, "quotation"),
  )).limit(1);
  if (!quotation) return jsonError("Quotation not found.", 404);

  const items = await db.select({
    productId: invoiceItems.productId,
    description: invoiceItems.description,
    quantity: invoiceItems.quantity,
    unitPrice: invoiceItems.unitPrice,
    discountAmount: invoiceItems.discountAmount,
  }).from(invoiceItems).where(and(
    eq(invoiceItems.invoiceId, quotation.id),
    eq(invoiceItems.organizationId, membership.organizationId),
  ));

  const [conversion] = await db.select({
    invoiceId: quotationConversions.invoiceId,
  }).from(quotationConversions).where(and(
    eq(quotationConversions.quotationId, quotation.id),
    eq(quotationConversions.organizationId, membership.organizationId),
  )).limit(1);

  return noStoreJson({ quotation: { ...quotation, convertedInvoiceId: conversion?.invoiceId ?? null }, items });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug, invoiceId } = await params;
  if (!isUuid(invoiceId)) return jsonError("Quotation not found.", 404);

  const membership = await workspaceForRequest(orgSlug);
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canWriteBusinessData(membership.role, "sales")) return jsonError("You do not have permission to edit quotations.", 403);
  if (!await workspaceForModuleRequest(orgSlug, "sales")) return jsonError("This business module is disabled for the workspace.", 404);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonError("Invalid request body.");
  const data = body as Record<string, unknown>;
  const partyId = typeof data.partyId === "string" ? data.partyId : "";
  const issueDate = isDate(data.issueDate) ? data.issueDate : null;
  const dueDate = data.dueDate === "" || data.dueDate == null ? null : isDate(data.dueDate) ? data.dueDate : undefined;
  if (!isUuid(partyId)) return jsonError("Choose a customer.");
  if (!issueDate) return jsonError("Enter a valid quotation date.");
  if (dueDate === undefined) return jsonError("Enter a valid validity date.");
  if (dueDate && dueDate < issueDate) return jsonError("Validity date cannot be before the quotation date.");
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
  const rawItems = data.items as Record<string, unknown>[];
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
    lineInputs.push({
      description,
      quantity: Number(raw.quantity),
      unitPrice: raw.unitPrice === undefined || raw.unitPrice === ""
        ? Number(product?.salePrice ?? 0)
        : Number(raw.unitPrice),
      discountAmount: Number(raw.discountAmount ?? 0),
      gstRate: Number(product?.gstRate ?? raw.gstRate ?? 0),
      productId: product?.id ?? null,
      hsnSac: product?.hsnSac ?? (typeof raw.hsnSac === "string" ? raw.hsnSac : null),
      unit: product?.unit ?? (typeof raw.unit === "string" ? raw.unit : "pcs"),
    });
  }

  let totals;
  try {
    totals = calculateGstInvoice(lineInputs, organization.stateCode, placeOfSupplyStateCode);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Invalid quotation line items.");
  }

  try {
    const updated = await db.transaction(async tx => {
      const [quotation] = await tx.select({
        id: invoices.id,
        documentNumber: invoices.documentNumber,
        status: invoices.status,
      }).from(invoices).where(and(
        eq(invoices.id, invoiceId),
        eq(invoices.organizationId, membership.organizationId),
        eq(invoices.type, "quotation"),
      )).limit(1).for("update");
      if (!quotation) throw new Error("QUOTATION_NOT_FOUND");
      if (quotation.status !== "draft") throw new Error("QUOTATION_NOT_DRAFT");

      const [conversion] = await tx.select({ id: quotationConversions.id })
        .from(quotationConversions).where(and(
          eq(quotationConversions.quotationId, quotation.id),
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
        grandTotal: totals.grandTotal,
        notes: typeof data.notes === "string" ? data.notes.trim().slice(0, 2000) : null,
        updatedAt: new Date(),
      }).where(and(
        eq(invoices.id, quotation.id),
        eq(invoices.organizationId, membership.organizationId),
        eq(invoices.status, "draft"),
      )).returning({ id: invoices.id, documentNumber: invoices.documentNumber, grandTotal: invoices.grandTotal });
      if (!result) throw new Error("QUOTATION_NOT_DRAFT");

      await tx.delete(invoiceItems).where(and(
        eq(invoiceItems.invoiceId, quotation.id),
        eq(invoiceItems.organizationId, membership.organizationId),
      ));
      await tx.insert(invoiceItems).values(totals.lines.map(line => ({
        organizationId: membership.organizationId,
        invoiceId: quotation.id,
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
        action: "quotation.draft_updated",
        entityType: "quotation",
        entityId: quotation.id,
        metadata: { documentNumber: quotation.documentNumber },
      });
      return result;
    });

    return noStoreJson({ quotation: updated, totals });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "QUOTATION_NOT_FOUND") return jsonError("Quotation not found.", 404);
    if (message === "QUOTATION_NOT_DRAFT") return jsonError("Only draft quotations can be edited.", 409);
    if (message === "QUOTATION_ALREADY_CONVERTED") return jsonError("This quotation has already been converted.", 409);
    console.error("Quotation update failed.", error);
    return jsonError("Could not update the quotation. No changes were saved.", 500);
  }
}
