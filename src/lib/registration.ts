import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  accounts,
  auditLogs,
  branches,
  memberships,
  moduleCatalog,
  organizationModules,
  organizations,
  users,
  warehouses,
} from "@/lib/db/schema";
import { moduleCatalog as moduleDefinitions } from "@/lib/modules/catalog";
import { slugify } from "@/lib/security";

type RegistrationTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type RegistrationInput = {
  name: string;
  email: string;
  organizationName: string;
  organizationStateCode: string;
  organizationGstin: string | null;
  passwordHash: string;
};

export function isEmailVerificationDisabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.DISABLE_EMAIL_VERIFICATION === "true" && env.VERCEL_ENV === "production";
}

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

export async function createRegisteredWorkspace(
  tx: RegistrationTransaction,
  input: RegistrationInput,
  emailVerifiedAt: Date | null,
) {
  const [user] = await tx.insert(users).values({
    name: input.name,
    email: input.email,
    passwordHash: input.passwordHash,
    emailVerifiedAt,
  }).onConflictDoNothing({ target: users.email })
    .returning({ id: users.id, name: users.name, email: users.email });

  if (!user) return { status: "existing" as const };

  const orgBase = slugify(input.organizationName) || "business";
  const orgSlug = `${orgBase}-${randomBytes(3).toString("hex")}`;
  const [organization] = await tx.insert(organizations).values({
    name: input.organizationName,
    slug: orgSlug,
    stateCode: input.organizationStateCode,
    gstin: input.organizationGstin,
  }).returning({ id: organizations.id, name: organizations.name, slug: organizations.slug });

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
    stateCode: input.organizationStateCode,
    gstin: input.organizationGstin,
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

  return { status: "created" as const, organization, user };
}
