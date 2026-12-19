import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  auditLogs,
  documentSequences,
  invoiceItems,
  invoices,
  quotationConversions,
} from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canWriteBusinessData, workspaceForModuleRequest, workspaceForRequest } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ orgSlug: string; invoiceId: string }> };

function financialYear(date: string): string {
  const [year, month] = date.split("-").map(Number);
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug, invoiceId } = await params;
  if (!isUuid(invoiceId)) return jsonError("Quotation not found.", 404);

  const membership = await workspaceForRequest(orgSlug);
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canWriteBusinessData(membership.role, "sales")) return jsonError("You do not have permission to convert quotations.", 403);
  if (!await workspaceForModuleRequest(orgSlug, "sales")) return jsonError("This business module is disabled for the workspace.", 404);

  try {
    const result = await db.transaction(async tx => {
      const [quotation] = await tx.select().from(invoices).where(and(
        eq(invoices.id, invoiceId),
        eq(invoices.organizationId, membership.organizationId),
        eq(invoices.type, "quotation"),
      )).limit(1).for("update");
      if (!quotation) throw new Error("QUOTATION_NOT_FOUND");
      if (quotation.status !== "draft") throw new Error("QUOTATION_NOT_DRAFT");

      const [existingConversion] = await tx.select({ id: quotationConversions.id })
        .from(quotationConversions).where(and(
          eq(quotationConversions.quotationId, quotation.id),
          eq(quotationConversions.organizationId, membership.organizationId),
        )).limit(1);
      if (existingConversion) throw new Error("QUOTATION_ALREADY_CONVERTED");

      const items = await tx.select().from(invoiceItems).where(and(
        eq(invoiceItems.invoiceId, quotation.id),
        eq(invoiceItems.organizationId, membership.organizationId),
      ));
      if (!items.length) throw new Error("QUOTATION_EMPTY");

      const invoiceDate = new Date().toISOString().slice(0, 10);
      const year = financialYear(invoiceDate);
      const [sequence] = await tx.insert(documentSequences).values({
        organizationId: membership.organizationId,
        documentType: "sales_invoice",
        financialYear: year,
        prefix: "INV",
        nextNumber: 2,
      }).onConflictDoUpdate({
        target: [documentSequences.organizationId, documentSequences.documentType, documentSequences.financialYear],
        set: { nextNumber: sql`${documentSequences.nextNumber} + 1` },
      }).returning({ nextNumber: documentSequences.nextNumber });
      const documentNumber = `INV/${year}/${String(sequence.nextNumber - 1).padStart(5, "0")}`;

      const [invoice] = await tx.insert(invoices).values({
        organizationId: membership.organizationId,
        branchId: quotation.branchId,
        partyId: quotation.partyId,
        type: "sales_invoice",
        documentNumber,
        issueDate: invoiceDate,
        dueDate: null,
        placeOfSupplyStateCode: quotation.placeOfSupplyStateCode,
        status: "draft",
        currency: quotation.currency,
        subtotal: quotation.subtotal,
        discountTotal: quotation.discountTotal,
        taxableTotal: quotation.taxableTotal,
        cgstTotal: quotation.cgstTotal,
        sgstTotal: quotation.sgstTotal,
        igstTotal: quotation.igstTotal,
        cessTotal: quotation.cessTotal,
        roundOff: quotation.roundOff,
        transportationCost: quotation.transportationCost,
        grandTotal: quotation.grandTotal,
        amountPaid: "0.00",
        notes: quotation.notes,
        createdBy: membership.userId,
      }).returning({
        id: invoices.id,
        documentNumber: invoices.documentNumber,
        grandTotal: invoices.grandTotal,
        status: invoices.status,
        type: invoices.type,
      });

      await tx.insert(invoiceItems).values(items.map(item => ({
        organizationId: membership.organizationId,
        invoiceId: invoice.id,
        productId: item.productId,
        description: item.description,
        hsnSac: item.hsnSac,
        unit: item.unit,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountAmount: item.discountAmount,
        taxableValue: item.taxableValue,
        gstRate: item.gstRate,
        cgstAmount: item.cgstAmount,
        sgstAmount: item.sgstAmount,
        igstAmount: item.igstAmount,
        cessAmount: item.cessAmount,
        lineTotal: item.lineTotal,
      })));

      await tx.insert(quotationConversions).values({
        organizationId: membership.organizationId,
        quotationId: quotation.id,
        invoiceId: invoice.id,
        convertedBy: membership.userId,
      });
      await tx.update(invoices).set({ status: "approved", updatedAt: new Date() })
        .where(and(
          eq(invoices.id, quotation.id),
          eq(invoices.organizationId, membership.organizationId),
          eq(invoices.status, "draft"),
        ));
      await tx.insert(auditLogs).values({
        organizationId: membership.organizationId,
        actorUserId: membership.userId,
        action: "quotation.converted_to_invoice",
        entityType: "quotation",
        entityId: quotation.id,
        metadata: { quotationNumber: quotation.documentNumber, invoiceId: invoice.id, invoiceNumber: invoice.documentNumber },
      });

      return {
        quotation: { id: quotation.id, documentNumber: quotation.documentNumber, status: "approved" },
        invoice,
      };
    });

    return noStoreJson(result, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "QUOTATION_NOT_FOUND") return jsonError("Quotation not found.", 404);
    if (message === "QUOTATION_NOT_DRAFT") return jsonError("Only draft quotations can be converted.", 409);
    if (message === "QUOTATION_ALREADY_CONVERTED") return jsonError("This quotation has already been converted.", 409);
    if (message === "QUOTATION_EMPTY") return jsonError("An empty quotation cannot be converted.", 400);
    console.error("Quotation conversion failed.", error);
    return jsonError("Could not convert the quotation. No changes were saved.", 500);
  }
}
