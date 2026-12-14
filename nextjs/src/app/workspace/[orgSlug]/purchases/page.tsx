import { PurchasesManager } from "@/components/purchases-manager";

export default async function PurchasesPage({params}:{params:Promise<{orgSlug:string}>}) {
  const {orgSlug}=await params;
  return <PurchasesManager orgSlug={orgSlug}/>;
}
