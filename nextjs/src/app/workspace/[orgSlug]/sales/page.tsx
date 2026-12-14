import { notFound } from "next/navigation";
import { SalesManager } from "@/components/sales-manager";
import { workspaceForModuleRequest } from "@/lib/workspace-api";

export default async function SalesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "sales");
  if (!membership) notFound();
  return <SalesManager orgSlug={orgSlug}/>;
}
