import { InventoryManager } from "@/components/inventory-manager";

export default async function InventoryPage({params}:{params:Promise<{orgSlug:string}>}) {
  const {orgSlug}=await params;
  return <InventoryManager orgSlug={orgSlug}/>;
}
