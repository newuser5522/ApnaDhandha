import { notFound } from "next/navigation";
import { canManageWorkspace, workspaceForRequest } from "@/lib/workspace-api";
import ModulesClient from "./modules-client";

export default async function ModulesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const membership = await workspaceForRequest(orgSlug);
  if (!membership || !canManageWorkspace(membership.role)) notFound();
  return <ModulesClient orgSlug={orgSlug} />;
}
