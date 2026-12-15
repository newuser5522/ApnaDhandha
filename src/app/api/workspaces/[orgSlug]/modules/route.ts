import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { moduleCatalog, organizationModules } from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canManageWorkspace, workspaceForRequest, writeAudit } from "@/lib/workspace-api";
import { moduleCatalog as definitions } from "@/lib/modules/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ orgSlug: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const { orgSlug } = await params;
  const membership = await workspaceForRequest(orgSlug);
  if (!membership) return jsonError("Workspace not found or access denied.", 404);

  const rows = await db.select({
    key: moduleCatalog.key,
    name: moduleCatalog.name,
    description: moduleCatalog.description,
    group: moduleCatalog.key,
    enabled: organizationModules.enabled,
    dependencies: moduleCatalog.dependencies,
    isCore: moduleCatalog.isCore,
  }).from(moduleCatalog)
    .leftJoin(organizationModules, and(
      eq(organizationModules.moduleKey, moduleCatalog.key),
      eq(organizationModules.organizationId, membership.organizationId),
    ));

  const byKey = new Map(rows.map(row => [row.key, row]));
  return noStoreJson({
    modules: definitions.map(definition => {
      const row = byKey.get(definition.key);
      return {
        key: definition.key,
        name: definition.name,
        description: definition.description,
        group: definition.group,
        dependencies: definition.dependencies,
        isCore: definition.group === "Core",
        enabled: row?.enabled ?? definition.defaultEnabled,
      };
    }),
  });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!isSameOriginMutation(request)) return jsonError("Request origin rejected.", 403);
  const { orgSlug } = await params;
  const membership = await workspaceForRequest(orgSlug);
  if (!membership) return jsonError("Workspace not found or access denied.", 404);
  if (!canManageWorkspace(membership.role)) return jsonError("Only workspace owners and admins can change modules.", 403);

  let body: unknown;
  try { body = await request.json(); } catch { return jsonError("Invalid request body."); }
  if (!body || typeof body !== "object") return jsonError("Invalid request body.");
  const { key, enabled } = body as Record<string, unknown>;
  if (typeof key !== "string" || typeof enabled !== "boolean") return jsonError("Choose a module and enabled status.");

  const definition = definitions.find(item => item.key === key);
  if (!definition) return jsonError("Unknown module.", 404);
  if (definition.group === "Core" && !enabled) return jsonError("Core modules cannot be disabled.");

  const currentRows = await db.select({ key: organizationModules.moduleKey, enabled: organizationModules.enabled })
    .from(organizationModules)
    .where(eq(organizationModules.organizationId, membership.organizationId));
  const current = new Map(currentRows.map(row => [row.key, row.enabled]));
  for (const module of definitions) if (!current.has(module.key)) current.set(module.key, module.defaultEnabled);

  if (enabled) {
    const missing = definition.dependencies.filter(dependency => !current.get(dependency));
    if (missing.length) return jsonError(`Enable dependencies first: ${missing.join(", ")}.`);
  } else {
    const blockers = definitions.filter(module => current.get(module.key) && module.dependencies.includes(key));
    if (blockers.length) return jsonError(`Disable dependent modules first: ${blockers.map(module => module.name).join(", ")}.`);
  }

  await db.insert(moduleCatalog).values({
    key: definition.key, name: definition.name, description: definition.description,
    isCore: definition.group === "Core", dependencies: definition.dependencies,
  }).onConflictDoNothing();

  await db.insert(organizationModules).values({
    organizationId: membership.organizationId,
    moduleKey: key,
    enabled,
    enabledAt: enabled ? new Date() : null,
  }).onConflictDoUpdate({
    target: [organizationModules.organizationId, organizationModules.moduleKey],
    set: { enabled, enabledAt: enabled ? new Date() : null },
  });

  await writeAudit(membership.organizationId, membership.userId, enabled ? "module.enabled" : "module.disabled", "module", undefined, { key });
  return noStoreJson({ key, enabled });
}
