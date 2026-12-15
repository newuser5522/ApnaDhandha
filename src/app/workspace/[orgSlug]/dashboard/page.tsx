"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowDownRight, ArrowUpRight, CircleAlert, Clock3, IndianRupee, LoaderCircle,
  Package, Plus, ReceiptText, Users,
} from "lucide-react";

type DashboardData = {
  date: string;
  metrics: {
    customers: number;
    products: number;
    salesThisMonth: number;
    invoicesThisMonth: number;
    receivables: number;
    unpaidInvoices: number;
    overdueInvoices: number;
  };
  recent: Array<{
    id: string;
    documentNumber: string;
    issueDate: string;
    status: string;
    grandTotal: string;
    partyName: string;
    type: string;
  }>;
};

const money = (value: number) => "₹" + value.toLocaleString("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export default function DashboardPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const [orgSlug, setOrgSlug] = useState("");
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => { params.then(p => setOrgSlug(p.orgSlug)); }, [params]);
  useEffect(() => {
    if (!orgSlug) return;
    let active = true;
    fetch(`/api/workspaces/${encodeURIComponent(orgSlug)}/dashboard`, {
      credentials: "same-origin", cache: "no-store",
    }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load dashboard.");
      return result as DashboardData;
    }).then(result => { if (active) { setData(result); setError(""); } })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : "Could not load dashboard."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [orgSlug]);

  const metrics = data?.metrics;
  const cards = [
    {label:"Sales this month",value:money(metrics?.salesThisMonth || 0),note:`${metrics?.invoicesThisMonth || 0} posted invoices`,Icon:IndianRupee},
    {label:"Receivables",value:money(metrics?.receivables || 0),note:`${metrics?.unpaidInvoices || 0} unpaid invoices`,Icon:Clock3},
    {label:"Customers",value:String(metrics?.customers ?? 0),note:"Active customer accounts",Icon:Users},
    {label:"Products & services",value:String(metrics?.products ?? 0),note:"Active catalogue items",Icon:Package},
  ];

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-sm text-slate-500">Business overview · {data?.date || "Today"}</p><h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Your business at a glance</h1><p className="mt-1 text-sm text-slate-500">Live figures from this workspace’s records.</p></div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/workspace/${orgSlug}/customers`} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Users size={16}/>Add customer</Link>
          <Link href={`/workspace/${orgSlug}/sales`} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"><Plus size={16}/>Create invoice</Link>
        </div>
      </div>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({label,value,note,Icon})=><div key={label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">{label}</span><span className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-50 text-indigo-600"><Icon size={18}/></span></div>
          <p className="mt-4 text-2xl font-bold tabular-nums text-slate-900">{loading ? "—" : value}</p>
          <p className="mt-2 text-xs text-slate-400">{loading ? "Loading..." : note}</p>
        </div>)}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold text-slate-900">Recent documents</h2><p className="mt-1 text-xs text-slate-500">The latest invoices, quotes and orders</p></div><ReceiptText size={18} className="text-slate-400"/></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr>{["Document","Party","Date","Amount","Status"].map(x=><th key={x} className="px-4 py-3 font-semibold">{x}</th>)}</tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={5} className="px-4 py-12 text-center text-slate-400"><LoaderCircle size={18} className="mx-auto animate-spin"/></td></tr>
                : !data?.recent.length ? <tr><td colSpan={5} className="px-4 py-12 text-center text-slate-500">No documents yet. Create your first invoice to see activity here.</td></tr>
                : data.recent.map(row=><tr key={row.id} className="border-t border-slate-100"><td className="px-4 py-3.5 font-semibold text-slate-800">{row.documentNumber}</td><td className="px-4 py-3.5 text-slate-600">{row.partyName}</td><td className="px-4 py-3.5 text-slate-500">{row.issueDate}</td><td className="px-4 py-3.5 font-medium">{money(Number(row.grandTotal))}</td><td className="px-4 py-3.5"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize text-slate-600">{row.status.replace("_"," ")}</span></td></tr>)}
              </tbody>
            </table>
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5">
            <div className="flex items-center gap-2 text-amber-800"><CircleAlert size={18}/><h2 className="font-semibold">Needs attention</h2></div>
            <div className="mt-4 space-y-4">
              <div><p className="text-2xl font-bold tabular-nums text-slate-900">{loading ? "—" : metrics?.overdueInvoices ?? 0}</p><p className="mt-1 text-sm font-medium text-slate-700">Overdue invoices</p><p className="mt-1 text-xs text-slate-500">Posted invoices past due with an outstanding balance.</p></div>
              <div className="h-px bg-amber-200"/>
              <div><p className="text-2xl font-bold tabular-nums text-slate-900">{loading ? "—" : metrics?.unpaidInvoices ?? 0}</p><p className="mt-1 text-sm font-medium text-slate-700">Open receivables</p><p className="mt-1 text-xs text-slate-500">Review collections and record received payments.</p></div>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Quick links</h2>
            <div className="mt-3 space-y-2">
              {[[Users,"Customers & suppliers","customers"],[Package,"Products & services","products"],[ReceiptText,"Sales & invoices","sales"]].map(([Icon,label,key]: any)=><Link key={key} href={`/workspace/${orgSlug}/${key}`} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-50"><Icon size={17} className="text-indigo-600"/>{label}<span className="ml-auto text-slate-300">→</span></Link>)}
            </div>
          </div>
        </div>
      </section>
      <p className="text-center text-xs text-slate-400">Metrics include posted business documents only. Profit is not estimated; it will be reported from posted accounting entries.</p>
    </div>
  );
}
