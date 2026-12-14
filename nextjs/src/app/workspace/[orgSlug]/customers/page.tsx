import { RecordsManager } from "@/components/records-manager";

export default async function CustomersPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  return <RecordsManager orgSlug={orgSlug} kind="parties"/>;
}
