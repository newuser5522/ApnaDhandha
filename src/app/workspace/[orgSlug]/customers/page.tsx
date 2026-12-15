import { notFound } from "next/navigation";
import { RecordsManager } from "@/components/records-manager";
import { workspaceForModuleRequest } from "@/lib/workspace-api";

export default async function CustomersPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "customers");
  if (!membership) notFound();
  return <RecordsManager orgSlug={orgSlug} kind="parties"/>;
}
