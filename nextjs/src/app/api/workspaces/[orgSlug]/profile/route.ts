import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { organizations } from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { isValidIndianGstin } from "@/lib/security";
import { canManageWorkspace, workspaceForRequest, writeAudit } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ orgSlug: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { orgSlug } = await params;
  const membership = await workspaceForRequest(orgSlug);
  if (!membership) return jsonError("Workspace not found or access denied.", 404);

  const [organization] = await db.select({
    id: organizations.id,
    name: organizations.name,
    legalName: organizations.legalName,
    slug: organizations.slug,
    gstin: organizations.gstin,
    pan: organizations.pan,
    stateCode: organizations.stateCode,
    currency: organizations.currency,
    timezone: organizations.timezone,
    financialYearStartMonth: organizations.financialYearStartMonth,
  }).from(organizations).where(eq(organizations.id, membership.organizationId)).limit(1);

  return noStoreJson({ organization, role: membership.role });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug } = await params;
  const membership = await workspaceForRequest(orgSlug);
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canManageWorkspace(membership.role)) return jsonError("Only owners and admins can edit business settings.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const data = body as Record<string, unknown>;
  const changes: Partial<typeof organizations.$inferInsert> = {};

  if ("name" in data) {
    if (typeof data.name !== "string" || !data.name.trim() || data.name.trim().length > 180) return jsonError("Enter a valid business name.");
    changes.name = data.name.trim();
  }
  if ("legalName" in data) {
    if (typeof data.legalName !== "string" || data.legalName.trim().length > 220) return jsonError("Legal name is too long.");
    changes.legalName = data.legalName.trim() || null;
  }
  if ("stateCode" in data) {
    if (typeof data.stateCode !== "string" || !/^\d{2}$/.test(data.stateCode)) return jsonError("Choose a valid Indian state code.");
    changes.stateCode = data.stateCode;
  }
  if ("gstin" in data) {
    const gstin = typeof data.gstin === "string" && data.gstin.trim() ? data.gstin.trim().toUpperCase() : null;
    if (gstin && !isValidIndianGstin(gstin)) return jsonError("Enter a valid 15-character GSTIN.");
    const effectiveState = changes.stateCode ?? (await db.select({ stateCode: organizations.stateCode }).from(organizations).where(eq(organizations.id,membership.organizationId)).limit(1))[0]?.stateCode;
    if (gstin && gstin.slice(0,2) !== effectiveState) return jsonError("GSTIN state prefix must match the business registration state.");
    changes.gstin = gstin;
  }
  changes.updatedAt = new Date();

  const [organization] = await db.update(organizations).set(changes)
    .where(eq(organizations.id, membership.organizationId))
    .returning({ id: organizations.id, name: organizations.name, legalName: organizations.legalName, gstin: organizations.gstin, stateCode: organizations.stateCode });
  await writeAudit(membership.organizationId, membership.userId, "organization.settings_updated", "organization", membership.organizationId, { fields: Object.keys(changes) });
  return noStoreJson({ organization });
}
