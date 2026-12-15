import { notFound } from "next/navigation";
import { ArrowRight, Construction } from "lucide-react";
import { ModuleGate } from "@/components/module-gate";
import { moduleCatalog } from "@/lib/modules/catalog";

const copy: Record<string, string> = {
  customers: "Create and manage customers, suppliers, contact details and balances.",
  products: "Maintain your service and product catalogue, SKUs, units and pricing.",
  inventory: "Track stock levels, warehouses, adjustments and transfers.",
  sales: "Create quotations, sales orders, GST invoices and track collections.",
  purchases: "Manage supplier purchase orders, bills and payments.",
  finance: "Review cash flow, expenses, ledgers and financial reports.",
  crm: "Capture leads, manage opportunities and schedule follow-ups.",
  pos: "A streamlined checkout for counter sales and receipts.",
  hr: "Manage employees, attendance, leave and payroll.",
  projects: "Plan work, assign tasks and track project delivery.",
  manufacturing: "Manage bills of materials, production jobs and material consumption.",
  reports: "Explore business performance and operational reports.",
};

export default async function ModulePage({
  params,
}: {
  params: Promise<{ orgSlug: string; section: string }>;
}) {
  const { orgSlug, section } = await params;
  const moduleDefinition = moduleCatalog.find((item) => item.key === section);
  if (!moduleDefinition || section === "dashboard") notFound();

  return (
    <ModuleGate
      orgSlug={orgSlug}
      moduleKey={moduleDefinition.key}
      moduleName={moduleDefinition.name}
    >
      <div className="mx-auto max-w-4xl">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 md:p-10">
          <div className="grid h-12 w-12 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
            <Construction size={23} />
          </div>
          <p className="mt-6 text-xs font-semibold uppercase tracking-wider text-indigo-600">
            {moduleDefinition.group} module
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            {moduleDefinition.name}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-500">
            {copy[section] ?? moduleDefinition.description}
          </p>
          <div className="mt-8 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5">
            <h2 className="font-semibold text-slate-800">
              Module foundation created
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              This workspace route is ready for its operational screens. The
              next implementation step is to connect it to authenticated,
              organization-scoped database services and build its create, edit,
              list and reporting workflows.
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs font-medium text-slate-500">
              <ArrowRight size={14} />
              Planned for the next delivery milestone
            </div>
          </div>
        </div>
      </div>
    </ModuleGate>
  );
}
