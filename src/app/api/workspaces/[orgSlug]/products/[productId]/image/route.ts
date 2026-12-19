import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { productImageAssets, products } from "@/lib/db/schema";
import { jsonError } from "@/lib/http";
import { workspaceForModuleRequest } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ orgSlug: string; productId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { orgSlug, productId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId)) {
    return jsonError("Product not found.", 404);
  }
  const membership = await workspaceForModuleRequest(orgSlug, "products");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);

  const [image] = await db.select({
    mimeType: productImageAssets.mimeType,
    base64Data: productImageAssets.base64Data,
  }).from(products)
    .innerJoin(productImageAssets, and(
      eq(products.imageAssetId, productImageAssets.id),
      eq(products.organizationId, productImageAssets.organizationId),
    ))
    .where(and(
      eq(products.id, productId),
      eq(products.organizationId, membership.organizationId),
      eq(products.isActive, true),
    ))
    .limit(1);
  if (!image) return jsonError("Product image not found.", 404);

  return new Response(Buffer.from(image.base64Data, "base64"), {
    headers: {
      "Content-Type": image.mimeType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
