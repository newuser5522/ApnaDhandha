import { notFound } from "next/navigation";
import { PurchasesManager } from "@/components/purchases-manager";
import { workspaceForModuleRequest } from "@/lib/workspace-api";

export default async function PurchasesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "purchases");
  if (!membership) notFound();
  return <PurchasesManager orgSlug={orgSlug}/>;
}
