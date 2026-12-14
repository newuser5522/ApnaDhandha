import { SalesManager } from "@/components/sales-manager";

export default async function SalesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  return <SalesManager orgSlug={orgSlug}/>;
}
