import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  accounts,
  auditLogs,
  branches,
  invitations,
  memberships,
  moduleCatalog,
  organizationModules,
  organizations,
  registrationChallenges,
  warehouses,
  users,
} from "@/lib/db/schema";
import { createSession } from "@/lib/auth";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { hashEmailCode, isValidEmail, normalizeEmail, safeEqualHex, slugify } from "@/lib/security";
import { moduleCatalog as moduleDefinitions } from "@/lib/modules/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const defaultAccounts = [
  ["1000", "Cash", "asset"], ["1010", "Bank", "asset"],
  ["1100", "Accounts receivable", "asset"], ["1200", "Inventory", "asset"],
  ["1300", "GST input control", "asset"], ["1310", "Input CGST", "asset"],
  ["1320", "Input SGST", "asset"], ["1330", "Input IGST", "asset"],
  ["1340", "Input cess", "asset"],
  ["2000", "Accounts payable", "liability"], ["2100", "GST payable control", "liability"],
  ["2110", "CGST payable", "liability"], ["2120", "SGST payable", "liability"],
  ["2130", "IGST payable", "liability"], ["2140", "Cess payable", "liability"],
  ["3000", "Owner capital", "equity"], ["3100", "Opening balance equity", "equity"], ["4000", "Sales revenue", "income"],
  ["4100", "Other income", "income"], ["5000", "Cost of goods sold", "expense"],
  ["5100", "Purchases and expenses", "expense"], ["6000", "Operating expenses", "expense"],
] as const;

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const input = body as Record<string, unknown>;
  if (!isValidEmail(input.email) || typeof input.code !== "string" || !/^\d{6}$/.test(input.code)) {
    return jsonError("Enter the email address and the six-digit verification code.");
  }

  const email = normalizeEmail(input.email);
  const verificationCode = input.code as string; // validated as a six-digit string above
  const verification = await db.transaction(async (tx) => {
    // Serialize verification attempts and code consumption for this email.
    const [challenge] = await tx.select().from(registrationChallenges)
      .where(eq(registrationChallenges.email, email))
      .limit(1)
      .for("update");

    if (!challenge || challenge.expiresAt <= new Date() || challenge.attempts >= 5) {
      if (challenge) await tx.delete(registrationChallenges).where(eq(registrationChallenges.id, challenge.id));
      return { status: "expired" as const };
    }

    const actualHash = hashEmailCode(email, verificationCode);
    if (!safeEqualHex(actualHash, challenge.codeHash)) {
      const attempts = challenge.attempts + 1;
      if (attempts >= 5) {
        await tx.delete(registrationChallenges).where(eq(registrationChallenges.id, challenge.id));
        return { status: "expired" as const };
      }
      await tx.update(registrationChallenges)
        .set({ attempts })
        .where(eq(registrationChallenges.id, challenge.id));
      return { status: "invalid" as const };
    }

    const [existing] = await tx.select({ id: users.id }).from(users)
      .where(eq(users.email, email)).limit(1);
    if (existing) {
      await tx.delete(registrationChallenges).where(eq(registrationChallenges.id, challenge.id));
      return { status: "existing" as const };
    }

    const orgBase = slugify(challenge.organizationName) || "business";
    const orgSlug = `${orgBase}-${randomBytes(3).toString("hex")}`;

    const [organization] = await tx.insert(organizations).values({
      name: challenge.organizationName,
      slug: orgSlug,
      stateCode: challenge.organizationStateCode,
      gstin: challenge.organizationGstin,
    }).returning({ id: organizations.id, name: organizations.name, slug: organizations.slug });

    const [user] = await tx.insert(users).values({
      name: challenge.name,
      email,
      passwordHash: challenge.passwordHash,
      emailVerifiedAt: new Date(),
    }).returning({ id: users.id, name: users.name, email: users.email });

    await tx.insert(memberships).values({
      organizationId: organization.id,
      userId: user.id,
      role: "owner",
      status: "active",
    });

    const [headOffice] = await tx.insert(branches).values({
      organizationId: organization.id,
      name: "Head office",
      code: "HQ",
      stateCode: challenge.organizationStateCode,
      gstin: challenge.organizationGstin,
    }).returning({ id: branches.id });

    await tx.insert(warehouses).values({
      organizationId: organization.id,
      branchId: headOffice.id,
      name: "Main warehouse",
      code: "MAIN",
    });

    await tx.insert(moduleCatalog).values(moduleDefinitions.map((module) => ({
      key: module.key,
      name: module.name,
      description: module.description,
      isCore: module.group === "Core",
      dependencies: module.dependencies,
    }))).onConflictDoNothing();

    await tx.insert(organizationModules).values(moduleDefinitions.map((module) => ({
      organizationId: organization.id,
      moduleKey: module.key,
      enabled: module.defaultEnabled,
      enabledAt: module.defaultEnabled ? new Date() : null,
    })));

    await tx.insert(accounts).values(defaultAccounts.map(([code, name, type]) => ({
      organizationId: organization.id,
      code,
      name,
      type,
      isSystem: true,
    })));

    await tx.insert(auditLogs).values({
      organizationId: organization.id,
      actorUserId: user.id,
      action: "organization.created",
      entityType: "organization",
      entityId: organization.id,
      metadata: { source: "self_service_registration" },
    });

    await tx.delete(registrationChallenges)
      .where(eq(registrationChallenges.id, challenge.id));

    return { status: "created" as const, organization, user };
  });

  if (verification.status === "expired") {
    return jsonError("The verification code has expired or reached its attempt limit. Request a new one.", 410);
  }
  if (verification.status === "invalid") return jsonError("The verification code is incorrect.", 400);
  if (verification.status === "existing") {
    return jsonError("An account with this email already exists. Sign in instead.", 409);
  }

  await createSession(verification.user.id);
  return noStoreJson({
    user: verification.user,
    organization: verification.organization,
    redirectTo: `/workspace/${verification.organization.slug}/dashboard`,
  }, 201);
}
