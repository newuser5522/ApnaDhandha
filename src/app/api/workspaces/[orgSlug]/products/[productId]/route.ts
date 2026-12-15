import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { products } from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canWriteBusinessData, workspaceForModuleRequest, writeAudit } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ orgSlug: string; productId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug, productId } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "products");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canWriteBusinessData(membership.role, "products")) return jsonError("You do not have permission to edit products.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const data = body as Record<string, unknown>;
  const changes: Partial<typeof products.$inferInsert> = {};

  if ("name" in data) {
    if (typeof data.name !== "string" || !data.name.trim() || data.name.trim().length > 220) return jsonError("Enter a valid product name.");
    changes.name = data.name.trim();
  }
  if ("sku" in data) {
    if (typeof data.sku !== "string" || !/^[A-Za-z0-9._/-]{1,80}$/.test(data.sku.trim())) return jsonError("Enter a valid SKU.");
    changes.sku = data.sku.trim().toUpperCase();
  }
  if ("unit" in data) {
    if (typeof data.unit !== "string" || !data.unit.trim() || data.unit.trim().length > 24) return jsonError("Enter a valid unit.");
    changes.unit = data.unit.trim();
  }
  if ("hsnSac" in data) {
    const value = typeof data.hsnSac === "string" && data.hsnSac.trim() ? data.hsnSac.trim().toUpperCase() : null;
    if (value && !/^[A-Z0-9]{4,12}$/.test(value)) return jsonError("Enter a valid HSN/SAC code.");
    changes.hsnSac = value;
  }
  for (const key of ["gstRate", "salePrice", "purchasePrice"] as const) {
    if (key in data) {
      const value = Number(data[key]);
      if (!Number.isFinite(value) || value < 0 || (key === "gstRate" && value > 100)) return jsonError(`Invalid ${key}.`);
      changes[key] = value.toFixed(key === "gstRate" ? 4 : 2);
    }
  }
  if ("trackInventory" in data) {
    if (typeof data.trackInventory !== "boolean") return jsonError("Invalid inventory tracking setting.");
    changes.trackInventory = data.trackInventory;
  }
  if ("isActive" in data) {
    if (typeof data.isActive !== "boolean") return jsonError("Invalid active status.");
    changes.isActive = data.isActive;
  }
  changes.updatedAt = new Date();

  try {
    const [updated] = await db.update(products).set(changes)
      .where(and(eq(products.id, productId), eq(products.organizationId, membership.organizationId)))
      .returning({ id: products.id, sku: products.sku, name: products.name, kind: products.kind, unit: products.unit, hsnSac: products.hsnSac, gstRate: products.gstRate, salePrice: products.salePrice, purchasePrice: products.purchasePrice, trackInventory: products.trackInventory, isActive: products.isActive });
    if (!updated) return jsonError("Product not found.", 404);
    await writeAudit(membership.organizationId, membership.userId, "product.updated", "product", productId, { fields: Object.keys(changes) });
    return noStoreJson({ product: updated });
  } catch (error) {
    console.error("Product update failed.", error);
    return jsonError("Could not update this product. Check for duplicate SKU values.", 409);
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug, productId } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "products");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (membership.role !== "owner" && membership.role !== "admin" && membership.role !== "manager") return jsonError("You do not have permission to archive products.", 403);

  const [archived] = await db.update(products).set({ isActive: false, updatedAt: new Date() })
    .where(and(eq(products.id, productId), eq(products.organizationId, membership.organizationId)))
    .returning({ id: products.id });
  if (!archived) return jsonError("Product not found.", 404);
  await writeAudit(membership.organizationId, membership.userId, "product.archived", "product", productId);
  return noStoreJson({ success: true });
}
