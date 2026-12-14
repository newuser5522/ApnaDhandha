import { PaymentsManager } from "@/components/payments-manager";

export default async function FinancePage({params}:{params:Promise<{orgSlug:string}>}) {
  const {orgSlug}=await params;
  return <PaymentsManager orgSlug={orgSlug}/>;
}
