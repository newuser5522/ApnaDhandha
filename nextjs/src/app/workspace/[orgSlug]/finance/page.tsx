import { notFound } from "next/navigation";
import { PaymentsManager } from "@/components/payments-manager";
import { workspaceForModuleRequest } from "@/lib/workspace-api";

export default async function FinancePage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const membership = await workspaceForModuleRequest(orgSlug, "finance");
  if (!membership) notFound();
  return <PaymentsManager orgSlug={orgSlug}/>;
}
