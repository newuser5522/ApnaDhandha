import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  accounts,
  auditLogs,
  invoices,
  organizationModules,
  invoiceItems,
  journalEntries,
  journalLines,
  products,
  stockMovements,
  warehouses,
} from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canWriteBusinessData, workspaceForRequest } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ orgSlug: string; invoiceId: string }> };


function fyFor(date: string) {
  const [year, month] = date.split("-").map(Number);
  const start = month >= 4 ? year : year - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

function roundMoney(value: number) {
  return (Math.round(value * 100) / 100).toFixed(2);
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug, invoiceId } = await params;
  const membership = await workspaceForRequest(orgSlug);
  if (!membership) return jsonError("Workspace not found or access denied.", 404);

  try {
    const result = await db.transaction(async tx => {
      const [invoice] = await tx.select().from(invoices).where(and(
        eq(invoices.id, invoiceId),
        eq(invoices.organizationId, membership.organizationId),
      )).limit(1).for("update");

      if (!invoice) throw new Error("INVOICE_NOT_FOUND");
      if (invoice.type !== "sales_invoice" && invoice.type !== "purchase_bill") throw new Error("ONLY_BILLS_CAN_POST");
      const moduleKey = invoice.type === "sales_invoice" ? "sales" : "purchases";
      if (!canWriteBusinessData(membership.role, moduleKey)) throw new Error("ROLE_CANNOT_POST");
      const [enabledModule] = await tx.select({ enabled: organizationModules.enabled })
        .from(organizationModules)
        .where(and(
          eq(organizationModules.organizationId, membership.organizationId),
          eq(organizationModules.moduleKey, moduleKey),
        ))
        .limit(1);
      if (!enabledModule?.enabled) throw new Error("MODULE_DISABLED");
      if (invoice.status !== "draft") throw new Error("INVOICE_NOT_DRAFT");

      const items = await tx.select().from(invoiceItems).where(and(
        eq(invoiceItems.invoiceId, invoiceId),
        eq(invoiceItems.organizationId, membership.organizationId),
      ));
      if (!items.length) throw new Error("INVOICE_EMPTY");

      const itemProductIds = [...new Set(items.map(item => item.productId).filter((id): id is string => Boolean(id)))];
      const catalog = itemProductIds.length ? await tx.select({
        id: products.id,
        name: products.name,
        kind: products.kind,
        trackInventory: products.trackInventory,
        purchasePrice: products.purchasePrice,
      }).from(products).where(and(
        eq(products.organizationId, membership.organizationId),
        inArray(products.id, itemProductIds),
      )).orderBy(products.id).for("update") : [];
      const productById = new Map(catalog.map(item => [item.id, item]));
      if (catalog.length !== itemProductIds.length) throw new Error("PRODUCT_NOT_FOUND");

      const [warehouse] = await tx.select({ id: warehouses.id }).from(warehouses).where(and(
        eq(warehouses.organizationId, membership.organizationId),
        eq(warehouses.code, "MAIN"),
        eq(warehouses.isActive, true),
      )).limit(1);

      const accountCodes = invoice.type === "sales_invoice"
        ? ["1100","1200","2110","2120","2130","2140","4000","5000"]
        : ["1200","2000","1310","1320","1330","1340","5100"];
      const ledgerAccounts = await tx.select({
        id: accounts.id,
        code: accounts.code,
      }).from(accounts).where(and(
        eq(accounts.organizationId, membership.organizationId),
        inArray(accounts.code, accountCodes),
        eq(accounts.isActive, true),
      ));
      const accountByCode = new Map(ledgerAccounts.map(account => [account.code, account.id]));
      for (const code of accountCodes) {
        if (!accountByCode.has(code)) throw new Error(`ACCOUNT_MISSING:${code}`);
      }

      const lines: Array<{ accountId: string; debit: string; credit: string; description: string }> = [];
      const addLine = (code: string, debit: number, credit: number, description: string) => {
        if (debit === 0 && credit === 0) return;
        const accountId = accountByCode.get(code);
        if (!accountId) throw new Error(`ACCOUNT_MISSING:${code}`);
        lines.push({ accountId, debit: roundMoney(debit), credit: roundMoney(credit), description });
      };

      let costOfGoodsSold = 0;
      const movements: Array<{
        productId: string;
        movementType: "sale" | "purchase";
        quantity: string;
        unitCost: string;
      }> = [];

      if (invoice.type === "sales_invoice") {
        const requiredByProduct = new Map<string, number>();
        for (const item of items) {
          if (!item.productId) continue;
          const product = productById.get(item.productId);
          if (!product?.trackInventory) continue;
          if (!warehouse) throw new Error("MAIN_WAREHOUSE_MISSING");
          requiredByProduct.set(
            item.productId,
            (requiredByProduct.get(item.productId) ?? 0) + Number(item.quantity),
          );
        }

        for (const [productId, required] of requiredByProduct) {
          const product = productById.get(productId);
          if (!product) throw new Error("PRODUCT_NOT_FOUND");
          const [balance] = await tx.select({
            quantity: sql<string>`coalesce(sum(case when ${stockMovements.movementType} in ('opening','purchase','adjustment_in','transfer_in','return_in') then ${stockMovements.quantity}::numeric else -${stockMovements.quantity}::numeric end),0)`,
            value: sql<string>`coalesce(sum(case when ${stockMovements.movementType} in ('opening','purchase','adjustment_in','transfer_in','return_in') then (${stockMovements.quantity}::numeric * ${stockMovements.unitCost}::numeric) else -(${stockMovements.quantity}::numeric * ${stockMovements.unitCost}::numeric) end),0)`,
          }).from(stockMovements).where(and(
            eq(stockMovements.organizationId, membership.organizationId),
            eq(stockMovements.productId, productId),
            eq(stockMovements.warehouseId, warehouse.id),
            sql`(${stockMovements.occurredAt} AT TIME ZONE 'Asia/Kolkata')::date <= ${invoice.issueDate}::date`,
          ));

          const available = Number(balance.quantity);
          if (!Number.isFinite(available) || available + 0.0000001 < required) {
            throw new Error(`INSUFFICIENT_STOCK:${product.name}:${available.toFixed(4)}:${required.toFixed(4)}`);
          }
          const averageCost = available > 0 ? Number(balance.value) / available : 0;
          costOfGoodsSold += required * averageCost;
          movements.push({
            productId,
            movementType: "sale",
            quantity: required.toFixed(4),
            unitCost: averageCost.toFixed(4),
          });
        }
        addLine("1100", Number(invoice.grandTotal), 0, "Trade receivables");
        addLine("4000", 0, Number(invoice.taxableTotal), "Sales revenue");
        addLine("2110", 0, Number(invoice.cgstTotal), "Output CGST");
        addLine("2120", 0, Number(invoice.sgstTotal), "Output SGST");
        addLine("2130", 0, Number(invoice.igstTotal), "Output IGST");
        addLine("2140", 0, Number(invoice.cessTotal), "Output cess");
        if (costOfGoodsSold > 0) {
          addLine("5000", costOfGoodsSold, 0, "Cost of goods sold");
          addLine("1200", 0, costOfGoodsSold, "Inventory issued");
        }
      } else {
        let inventoryValue = 0;
        let purchaseExpense = 0;
        for (const item of items) {
          if (!item.productId) {
            purchaseExpense += Number(item.taxableValue);
            continue;
          }
          const product = productById.get(item.productId);
          if (product?.trackInventory) {
            if (!warehouse) throw new Error("MAIN_WAREHOUSE_MISSING");
            const lineValue = Number(item.taxableValue);
            inventoryValue += lineValue;
            const quantityValue = Number(item.quantity);
            const averageUnitCost = quantityValue > 0 ? lineValue / quantityValue : 0;
            movements.push({
              productId: product.id,
              movementType: "purchase",
              quantity: item.quantity,
              unitCost: averageUnitCost.toFixed(4),
            });
          } else {
            purchaseExpense += Number(item.taxableValue);
          }
        }

        addLine("1200", inventoryValue, 0, "Inventory purchased");
        addLine("5100", purchaseExpense, 0, "Purchases and expenses");
        addLine("1310", Number(invoice.cgstTotal), 0, "Input CGST");
        addLine("1320", Number(invoice.sgstTotal), 0, "Input SGST");
        addLine("1330", Number(invoice.igstTotal), 0, "Input IGST");
        addLine("1340", Number(invoice.cessTotal), 0, "Input cess");
        addLine("2000", 0, Number(invoice.grandTotal), "Trade payables");
      }

      const debitTotal = lines.reduce((sum,line) => sum + Number(line.debit),0);
      const creditTotal = lines.reduce((sum,line) => sum + Number(line.credit),0);
      if (Math.round(debitTotal * 100) !== Math.round(creditTotal * 100)) {
        throw new Error("JOURNAL_NOT_BALANCED");
      }

      if (movements.length && !warehouse) throw new Error("MAIN_WAREHOUSE_MISSING");

      const journalId = randomUUID();
      const journalNumber = `JE/${fyFor(invoice.issueDate)}/${randomBytes(4).toString("hex").toUpperCase()}`;
      await tx.insert(journalEntries).values({
        id: journalId,
        organizationId: membership.organizationId,
        entryNumber: journalNumber,
        entryDate: invoice.issueDate,
        memo: `${invoice.documentNumber} posting`,
        status: "posted",
        sourceType: invoice.type,
        sourceId: invoice.id,
        createdBy: membership.userId,
        postedAt: new Date(),
      });
      await tx.insert(journalLines).values(lines.map(line => ({
        organizationId: membership.organizationId,
        journalEntryId: journalId,
        accountId: line.accountId,
        debit: line.debit,
        credit: line.credit,
        description: line.description,
      })));

      if (movements.length && warehouse) {
        await tx.insert(stockMovements).values(movements.map(movement => ({
          organizationId: membership.organizationId,
          productId: movement.productId,
          warehouseId: warehouse.id,
          movementType: movement.movementType,
          quantity: movement.quantity,
          unitCost: movement.unitCost,
          referenceType: invoice.type,
          referenceId: invoice.id,
          occurredAt: new Date(invoice.issueDate + "T12:00:00.000Z"),
          createdBy: membership.userId,
        })));
      }

      const [updated] = await tx.update(invoices).set({
        status: "posted",
        postedAt: new Date(),
        updatedAt: new Date(),
      }).where(and(
        eq(invoices.id, invoice.id),
        eq(invoices.organizationId, membership.organizationId),
        eq(invoices.status, "draft"),
      )).returning({
        id: invoices.id,
        documentNumber: invoices.documentNumber,
        status: invoices.status,
        grandTotal: invoices.grandTotal,
      });
      if (!updated) throw new Error("INVOICE_STATE_CHANGED");

      await tx.insert(auditLogs).values({
        organizationId: membership.organizationId,
        actorUserId: membership.userId,
        action: invoice.type === "sales_invoice" ? "invoice.posted" : "purchase_bill.posted",
        entityType: "invoice",
        entityId: invoice.id,
        metadata: { journalId, journalNumber, costOfGoodsSold: roundMoney(costOfGoodsSold) },
      });

      return { invoice: updated, journalNumber };
    });

    return noStoreJson(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "INVOICE_NOT_FOUND") return jsonError("Invoice not found.", 404);
    if (message === "MODULE_DISABLED") return jsonError("This business module is disabled for the workspace.", 404);
    if (message === "ROLE_CANNOT_POST") return jsonError("You do not have permission to post this document type.", 403);
    if (message === "ONLY_BILLS_CAN_POST") return jsonError("Only sales invoices and purchase bills can be posted.", 400);
    if (message === "INVOICE_NOT_DRAFT") return jsonError("Only draft documents can be posted.", 409);
    if (message === "INVOICE_EMPTY") return jsonError("An invoice with no lines cannot be posted.", 400);
    if (message === "PRODUCT_NOT_FOUND") return jsonError("A product on this document is no longer available.", 409);
    if (message === "MAIN_WAREHOUSE_MISSING") return jsonError("Set up a main warehouse before posting stock documents.", 409);
    if (message === "JOURNAL_NOT_BALANCED") return jsonError("Accounting validation failed. No changes were saved.", 500);
    if (message === "INVOICE_STATE_CHANGED") return jsonError("This document was changed by another user. Refresh and try again.", 409);
    if (message.startsWith("INSUFFICIENT_STOCK:")) {
      const [,name,available,required] = message.split(":");
      return jsonError(`Insufficient stock for ${name}. Available: ${available}; required: ${required}.`, 409);
    }
    if (message.startsWith("ACCOUNT_MISSING:")) return jsonError(`Missing chart-of-accounts code ${message.split(":")[1]}. Run the account setup migration.`, 409);
    console.error("Invoice posting failed.", error);
    return jsonError("Could not post the document. No accounting or stock changes were committed.", 500);
  }
}
