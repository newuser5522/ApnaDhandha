import { and, asc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { products } from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canWriteBusinessData, workspaceForModuleRequest, writeAudit } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ orgSlug: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "products");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);

  const url = new URL(request.url);
  const search = (url.searchParams.get("q") || "").trim().slice(0, 100);
  const filters = [eq(products.organizationId, membership.organizationId), eq(products.isActive, true)];
  if (search) filters.push(or(ilike(products.name, `%${search}%`), ilike(products.sku, `%${search}%`))!);

  const rows = await db.select({
    id: products.id,
    imageAssetId: products.imageAssetId,
    sku: products.sku,
    name: products.name,
    kind: products.kind,
    hsnSac: products.hsnSac,
    unit: products.unit,
    gstRate: products.gstRate,
    salePrice: products.salePrice,
    purchasePrice: products.purchasePrice,
    trackInventory: products.trackInventory,
    isActive: products.isActive,
    createdAt: products.createdAt,
  }).from(products).where(and(...filters)).orderBy(asc(products.name)).limit(1000);

  return noStoreJson({ products: rows });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "products");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canWriteBusinessData(membership.role, "products")) return jsonError("You do not have permission to add products.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const data = body as Record<string, unknown>;
  const sku = typeof data.sku === "string" ? data.sku.trim().toUpperCase() : "";
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const kind = data.kind === "service" ? "service" : data.kind === "goods" ? "goods" : null;
  const unit = typeof data.unit === "string" ? data.unit.trim() : "pcs";
  const hsnSac = typeof data.hsnSac === "string" && data.hsnSac.trim() ? data.hsnSac.trim().toUpperCase() : null;
  const gstRate = Number(data.gstRate ?? 0);
  const salePrice = Number(data.salePrice ?? 0);
  const purchasePrice = Number(data.purchasePrice ?? 0);
  const trackInventory = kind === "goods" && data.trackInventory !== false;

  if (!sku || sku.length > 80 || !/^[A-Z0-9._/-]+$/.test(sku)) return jsonError("Enter a valid SKU using letters, numbers, dots, dashes or slashes.");
  if (!name || name.length > 220) return jsonError("Enter a product name up to 220 characters.");
  if (!kind) return jsonError("Choose goods or service.");
  if (!unit || unit.length > 24) return jsonError("Enter a valid unit.");
  if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) return jsonError("GST rate must be between 0 and 100.");
  if (!Number.isFinite(salePrice) || salePrice < 0 || !Number.isFinite(purchasePrice) || purchasePrice < 0) return jsonError("Prices must be zero or greater.");
  if (hsnSac && !/^[A-Z0-9]{4,12}$/.test(hsnSac)) return jsonError("Enter a valid HSN/SAC code.");

  try {
    const [created] = await db.insert(products).values({
      organizationId: membership.organizationId,
      sku, name, kind, unit, hsnSac,
      gstRate: gstRate.toFixed(4),
      salePrice: salePrice.toFixed(2),
      purchasePrice: purchasePrice.toFixed(2),
      trackInventory,
    }).returning({
      id: products.id, sku: products.sku, name: products.name, kind: products.kind,
      unit: products.unit, hsnSac: products.hsnSac, gstRate: products.gstRate,
      salePrice: products.salePrice, purchasePrice: products.purchasePrice,
      trackInventory: products.trackInventory,
    });

    await writeAudit(membership.organizationId, membership.userId, "product.created", "product", created.id, { sku });
    return noStoreJson({ product: created }, 201);
  } catch (error) {
    console.error("Product creation failed.", error);
    return jsonError("This SKU may already exist, or the product could not be saved.", 409);
  }
}
