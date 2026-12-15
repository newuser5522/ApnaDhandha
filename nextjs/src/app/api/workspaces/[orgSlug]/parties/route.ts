import { and, asc, eq, ilike, inArray, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { parties } from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { isValidEmail, isValidIndianGstin } from "@/lib/security";
import { canWriteBusinessData, workspaceForModuleRequest, writeAudit } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ orgSlug: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "customers");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);

  const url = new URL(request.url);
  const search = (url.searchParams.get("q") || "").trim().slice(0, 100);
  const kind = url.searchParams.get("kind");

  const filters = [eq(parties.organizationId, membership.organizationId), eq(parties.isActive, true)];
  if (search) filters.push(or(
    ilike(parties.displayName, `%${search}%`),
    ilike(parties.email, `%${search}%`),
    ilike(parties.phone, `%${search}%`),
  )!);
  if (kind === "customer") filters.push(inArray(parties.kind, ["customer", "both"]));
  if (kind === "supplier") filters.push(inArray(parties.kind, ["supplier", "both"]));
  if (kind === "both") filters.push(eq(parties.kind, "both"));

  const rows = await db.select({
    id: parties.id,
    kind: parties.kind,
    displayName: parties.displayName,
    email: parties.email,
    phone: parties.phone,
    gstin: parties.gstin,
    stateCode: parties.stateCode,
    billingAddress: parties.billingAddress,
    creditLimit: parties.creditLimit,
    openingBalance: parties.openingBalance,
    createdAt: parties.createdAt,
  }).from(parties).where(and(...filters)).orderBy(asc(parties.displayName)).limit(500);

  return noStoreJson({ parties: rows });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "customers");
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canWriteBusinessData(membership.role, "customers")) return jsonError("You do not have permission to add parties.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const data = body as Record<string, unknown>;
  const displayName = typeof data.displayName === "string" ? data.displayName.trim() : "";
  const kind = data.kind;
  if (!displayName || displayName.length > 220) return jsonError("Enter a party name up to 220 characters.");
  if (kind !== "customer" && kind !== "supplier" && kind !== "both") return jsonError("Choose customer, supplier or both.");

  const email = typeof data.email === "string" && data.email.trim() ? data.email.trim().toLowerCase() : null;
  if (email && !isValidEmail(email)) return jsonError("Enter a valid email address.");
  const phone = typeof data.phone === "string" && data.phone.trim() ? data.phone.trim() : null;
  if (phone && (phone.length > 40 || !/^[+()\d\s.-]{7,40}$/.test(phone))) return jsonError("Enter a valid contact number.");

  const gstin = typeof data.gstin === "string" && data.gstin.trim() ? data.gstin.trim().toUpperCase() : null;
  if (gstin && !isValidIndianGstin(gstin)) return jsonError("Enter a valid 15-character GSTIN.");
  const stateCode = typeof data.stateCode === "string" && /^\d{2}$/.test(data.stateCode) ? data.stateCode : gstin?.slice(0, 2) ?? null;

  const creditLimit = data.creditLimit === undefined || data.creditLimit === "" ? "0" : Number(data.creditLimit);
  if (typeof creditLimit === "number" && (!Number.isFinite(creditLimit) || creditLimit < 0)) return jsonError("Credit limit must be zero or greater.");
  const openingBalance = data.openingBalance === undefined || data.openingBalance === "" ? "0" : Number(data.openingBalance);
  if (typeof openingBalance === "number" && !Number.isFinite(openingBalance)) return jsonError("Opening balance must be a valid amount.");

  const address = typeof data.address === "object" && data.address !== null && !Array.isArray(data.address)
    ? data.address as Record<string, string> : {};

  try {
    const [created] = await db.insert(parties).values({
      organizationId: membership.organizationId,
      kind,
      displayName,
      email,
      phone,
      gstin,
      stateCode,
      billingAddress: address,
      creditLimit: String(creditLimit),
      openingBalance: String(openingBalance),
    }).returning({
      id: parties.id, kind: parties.kind, displayName: parties.displayName,
      email: parties.email, phone: parties.phone, gstin: parties.gstin,
      stateCode: parties.stateCode, billingAddress: parties.billingAddress,
      creditLimit: parties.creditLimit, openingBalance: parties.openingBalance,
      createdAt: parties.createdAt,
    });

    await writeAudit(membership.organizationId, membership.userId, "party.created", "party", created.id, { kind });
    return noStoreJson({ party: created }, 201);
  } catch (error) {
    console.error("Party creation failed.", error);
    return jsonError("Could not save this party. Check for duplicate or invalid values.", 409);
  }
}
