import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { parties } from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { isValidEmail, isValidIndianGstin, normalizeIndianMobile } from "@/lib/security";
import { canWriteBusinessData, workspaceForModuleRequest, writeAudit } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ orgSlug: string; partyId: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug, partyId } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "customers");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canWriteBusinessData(membership.role, "customers")) return jsonError("You do not have permission to edit parties.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const data = body as Record<string, unknown>;
  const changes: Partial<typeof parties.$inferInsert> = {};

  if ("displayName" in data) {
    if (typeof data.displayName !== "string" || !data.displayName.trim() || data.displayName.trim().length > 220) return jsonError("Enter a valid party name.");
    changes.displayName = data.displayName.trim();
  }
  if ("kind" in data) {
    if (data.kind !== "customer" && data.kind !== "supplier" && data.kind !== "both") return jsonError("Invalid party type.");
    changes.kind = data.kind;
  }
  if ("email" in data) {
    const email = typeof data.email === "string" && data.email.trim() ? data.email.trim().toLowerCase() : null;
    if (email && !isValidEmail(email)) return jsonError("Enter a valid email.");
    changes.email = email;
  }
  if ("phone" in data) {
    const phone = normalizeIndianMobile(data.phone);
    if (!phone) return jsonError("Enter a valid 10-digit Indian mobile number.");
    changes.phone = phone;
  }
  if ("gstin" in data) {
    const gstin = typeof data.gstin === "string" && data.gstin.trim() ? data.gstin.trim().toUpperCase() : null;
    if (gstin && !isValidIndianGstin(gstin)) return jsonError("Enter a valid GSTIN.");
    changes.gstin = gstin;
    if (gstin) changes.stateCode = gstin.slice(0,2);
  }
  if ("stateCode" in data && typeof data.stateCode === "string" && /^\d{2}$/.test(data.stateCode)) changes.stateCode = data.stateCode;
  if ("creditLimit" in data) {
    const amount = Number(data.creditLimit);
    if (!Number.isFinite(amount) || amount < 0) return jsonError("Credit limit must be zero or greater.");
    changes.creditLimit = amount.toFixed(2);
  }
  if ("openingBalance" in data) {
    const amount = Number(data.openingBalance);
    if (!Number.isFinite(amount)) return jsonError("Opening balance must be a valid amount.");
    changes.openingBalance = amount.toFixed(2);
  }
  if ("isActive" in data) {
    if (typeof data.isActive !== "boolean") return jsonError("Invalid active status.");
    changes.isActive = data.isActive;
  }

  changes.updatedAt = new Date();
  const [updated] = await db.update(parties).set(changes)
    .where(and(eq(parties.id, partyId), eq(parties.organizationId, membership.organizationId)))
    .returning({ id: parties.id, displayName: parties.displayName, kind: parties.kind, email: parties.email, phone: parties.phone, gstin: parties.gstin, stateCode: parties.stateCode, creditLimit: parties.creditLimit, openingBalance: parties.openingBalance, isActive: parties.isActive });
  if (!updated) return jsonError("Party not found.", 404);

  await writeAudit(membership.organizationId, membership.userId, "party.updated", "party", partyId, { fields: Object.keys(changes) });
  return noStoreJson({ party: updated });
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug, partyId } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "customers");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (membership.role !== "owner" && membership.role !== "admin" && membership.role !== "manager") return jsonError("You do not have permission to archive parties.", 403);

  const [archived] = await db.update(parties).set({ isActive: false, updatedAt: new Date() })
    .where(and(eq(parties.id, partyId), eq(parties.organizationId, membership.organizationId)))
    .returning({ id: parties.id });
  if (!archived) return jsonError("Party not found.", 404);
  await writeAudit(membership.organizationId, membership.userId, "party.archived", "party", partyId);
  return noStoreJson({ success: true });
}
