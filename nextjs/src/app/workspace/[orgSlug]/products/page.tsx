import { RecordsManager } from "@/components/records-manager";

export default async function ProductsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  return <RecordsManager orgSlug={orgSlug} kind="products"/>;
}
