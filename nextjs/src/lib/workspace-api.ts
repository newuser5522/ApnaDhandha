import { and, eq } from "drizzle-orm";
import { getWorkspaceMembership, type WorkspaceMembership } from "@/lib/auth";
import { db } from "@/lib/db";
import { auditLogs, organizationModules } from "@/lib/db/schema";

export async function workspaceForRequest(orgSlug: string): Promise<WorkspaceMembership | null> {
  return getWorkspaceMembership(orgSlug);
}

export async function workspaceForModuleRequest(
  orgSlug: string,
  moduleKey: string,
): Promise<WorkspaceMembership | null> {
  const membership = await getWorkspaceMembership(orgSlug);
  if (!membership) return null;
  const [module] = await db.select({ enabled: organizationModules.enabled })
    .from(organizationModules)
    .where(and(
      eq(organizationModules.organizationId, membership.organizationId),
      eq(organizationModules.moduleKey, moduleKey),
    ))
    .limit(1);
  return module?.enabled ? membership : null;
}

export async function writeAudit(
  organizationId: string,
  actorUserId: string,
  action: string,
  entityType: string,
  entityId?: string,
  metadata: Record<string, unknown> = {},
) {
  await db.insert(auditLogs).values({
    organizationId,
    actorUserId,
    action,
    entityType,
    entityId,
    metadata,
  });
}

export type WritableBusinessModule =
  | "customers"
  | "products"
  | "inventory"
  | "sales"
  | "purchases"
  | "finance";

const roleWriteModules: Record<Exclude<WorkspaceMembership["role"], "owner" | "admin">, readonly WritableBusinessModule[]> = {
  manager: ["customers", "products", "inventory", "sales", "purchases", "finance"],
  accountant: ["customers", "sales", "purchases", "finance"],
  sales: ["customers", "sales"],
  inventory: ["products", "inventory"],
  viewer: [],
};

export function canWriteBusinessData(
  role: WorkspaceMembership["role"],
  moduleKey: WritableBusinessModule,
): boolean {
  if (role === "owner" || role === "admin") return true;
  return roleWriteModules[role].includes(moduleKey);
}

export function canManageWorkspace(role: WorkspaceMembership["role"]): boolean {
  return role === "owner" || role === "admin";
}

export function parsePositiveAmount(value: unknown, allowZero = true): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || (!allowZero && amount === 0)) return null;
  return amount;
}
