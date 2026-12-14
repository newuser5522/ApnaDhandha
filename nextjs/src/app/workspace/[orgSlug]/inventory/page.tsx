import { notFound } from "next/navigation";
import { InventoryManager } from "@/components/inventory-manager";
import { workspaceForModuleRequest } from "@/lib/workspace-api";

export default async function InventoryPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "inventory");
  if (!membership) notFound();
  return <InventoryManager orgSlug={orgSlug}/>;
}
