import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { auditLogs, productImageAssets, products } from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canWriteBusinessData, workspaceForModuleRequest } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ orgSlug: string }> };
type ProductInput = {
  sku: string;
  name: string;
  hsnSac: string | null;
  unit: string;
  gstRate: number;
  salePrice: number;
  purchasePrice: number;
  imageKey: string | null;
};

export async function POST(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "products");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canWriteBusinessData(membership.role, "products")) return jsonError("You do not have permission to add products.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object" || !Array.isArray((body as { items?: unknown }).items)) {
    return jsonError("Provide a list of products to import.");
  }
  const rawItems = (body as { items: unknown[] }).items;
  if (rawItems.length === 0) return jsonError("Add at least one product to import.");

  const rawImages = (body as { images?: unknown }).images;
  if (rawImages !== undefined && (!rawImages || typeof rawImages !== "object" || Array.isArray(rawImages))) {
    return jsonError("Product images must be provided as a keyed object.");
  }
  const imageAssets = new Map<string, { mimeType: string; base64Data: string }>();
  for (const [imageKey, rawImage] of Object.entries((rawImages ?? {}) as Record<string, unknown>)) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(imageKey)) {
      return jsonError("An imported product image has an invalid identifier.");
    }
    if (typeof rawImage !== "string" || rawImage.length > 200_000) {
      return jsonError("A product image is too large or invalid.");
    }
    const match = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/.exec(rawImage);
    if (!match || match[2].length % 4 !== 0) return jsonError("A product image has an unsupported format.");
    imageAssets.set(imageKey, { mimeType: match[1], base64Data: match[2] });
  }

  const items: ProductInput[] = [];
  const seenSkus = new Set<string>();
  for (const [index, raw] of rawItems.entries()) {
    if (!raw || typeof raw !== "object") return jsonError(`Row ${index + 1} is invalid.`);
    const data = raw as Record<string, unknown>;
    const sku = typeof data.sku === "string" ? data.sku.trim().toUpperCase() : "";
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const unit = typeof data.unit === "string" ? data.unit.trim() : "";
    const hsnSac = typeof data.hsnSac === "string" && data.hsnSac.trim() ? data.hsnSac.trim().toUpperCase() : null;
    const gstRate = Number(data.gstRate);
    const salePrice = Number(data.salePrice);
    const purchasePrice = Number(data.purchasePrice);
    const imageKey = typeof data.imageKey === "string" ? data.imageKey : null;

    if (!sku || sku.length > 80 || !/^[A-Z0-9._/-]+$/.test(sku)) return jsonError(`Row ${index + 1}: enter a valid SKU.`);
    if (seenSkus.has(sku)) return jsonError(`Row ${index + 1}: SKU ${sku} appears more than once in this import.`);
    seenSkus.add(sku);
    if (!name || name.length > 220) return jsonError(`Row ${index + 1}: enter a product name up to 220 characters.`);
    if (!unit || unit.length > 24) return jsonError(`Row ${index + 1}: enter a valid unit.`);
    if (hsnSac && !/^[A-Z0-9]{4,12}$/.test(hsnSac)) return jsonError(`Row ${index + 1}: enter a valid HSN/SAC code.`);
    if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) return jsonError(`Row ${index + 1}: GST must be between 0 and 100.`);
    if (!Number.isFinite(salePrice) || salePrice < 0 || !Number.isFinite(purchasePrice) || purchasePrice < 0) {
      return jsonError(`Row ${index + 1}: prices must be zero or greater.`);
    }
    if (data.imageKey !== undefined && (!imageKey || !imageAssets.has(imageKey))) {
      return jsonError(`Row ${index + 1}: product image is missing or invalid.`);
    }

    items.push({ sku, name, unit, hsnSac, gstRate, salePrice, purchasePrice, imageKey });
  }

  const skuList = items.map(item => item.sku);
  const imageKeyBySku = new Map(items.map(item => [item.sku, item.imageKey]));
  for (let offset = 0; offset < skuList.length; offset += 500) {
    const existing = await db.select({ sku: products.sku }).from(products).where(and(
      eq(products.organizationId, membership.organizationId),
      inArray(products.sku, skuList.slice(offset, offset + 500)),
    ));
    if (existing.length) {
      return jsonError(`These SKUs already exist: ${existing.map(item => item.sku).join(", ")}. Edit the rows and try again.`, 409);
    }
  }

  try {
    let imported = 0;
    await db.transaction(async tx => {
      const referencedImages = new Set(items.flatMap(item => item.imageKey ? [item.imageKey] : []));
      const imageRows = [...referencedImages].flatMap(id => {
        const image = imageAssets.get(id);
        return image ? [{
          id,
          organizationId: membership.organizationId,
          mimeType: image.mimeType,
          base64Data: image.base64Data,
        }] : [];
      });
      for (let offset = 0; offset < imageRows.length; offset += 500) {
        await tx.insert(productImageAssets).values(imageRows.slice(offset, offset + 500));
      }

      for (let offset = 0; offset < items.length; offset += 500) {
        const rows = await tx.insert(products).values(items.slice(offset, offset + 500).map(item => ({
          organizationId: membership.organizationId,
          imageAssetId: item.imageKey,
          sku: item.sku,
          name: item.name,
          kind: "goods" as const,
          unit: item.unit,
          hsnSac: item.hsnSac,
          gstRate: item.gstRate.toFixed(4),
          salePrice: item.salePrice.toFixed(2),
          purchasePrice: item.purchasePrice.toFixed(2),
          trackInventory: true,
        }))).returning({ id: products.id, sku: products.sku });

        await tx.insert(auditLogs).values(rows.map(row => ({
          organizationId: membership.organizationId,
          actorUserId: membership.userId,
          action: "product.imported",
          entityType: "product",
          entityId: row.id,
          metadata: { sku: row.sku, imageIncluded: Boolean(imageKeyBySku.get(row.sku)) },
        })));
        imported += rows.length;
      }
    });
    return noStoreJson({ imported }, 201);
  } catch (error) {
    console.error("Product price-list import failed.", error);
    return jsonError("Import failed without adding products. Check for duplicate SKUs and try again.", 409);
  }
}
