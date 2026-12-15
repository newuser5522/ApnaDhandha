"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, Users, Package, Boxes, Receipt, ShoppingCart, Wallet, Target,
  Store, ContactRound, FolderKanban, Factory, ChartNoAxesCombined, Settings, Layers3,
  LogOut,
} from "lucide-react";

const links = [
  ["dashboard","Overview",LayoutDashboard], ["customers","Customers & suppliers",Users],
  ["products","Products",Package], ["inventory","Inventory",Boxes], ["sales","Sales",Receipt],
  ["purchases","Purchases",ShoppingCart], ["finance","Finance",Wallet], ["crm","CRM",Target],
  ["pos","Point of sale",Store], ["hr","HR & payroll",ContactRound],
  ["projects","Projects",FolderKanban], ["manufacturing","Manufacturing",Factory],
  ["reports","Reports & analytics",ChartNoAxesCombined],
] as const;

export function Sidebar({ orgSlug, organizationName, enabledModules, canManage }: { orgSlug: string; organizationName: string; enabledModules: string[]; canManage: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const base = "/workspace/" + orgSlug;

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-[250px] md:border-b-0 md:border-r">
      <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-5">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-600 text-white"><Layers3 size={19}/></div>
        <div><p className="font-bold tracking-tight text-slate-900">ApnaDhandha</p><p className="text-[11px] text-slate-500">Business workspace</p></div>
      </div>
      <div className="px-4 py-4"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Current business</p><p className="mt-1 truncate text-sm font-semibold text-slate-800">{organizationName}</p></div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-y-auto">
        {links.filter(([key]) => enabledModules.includes(key)).map(([key,label,Icon]) => {
          const href = key === "dashboard" ? base + "/dashboard" : base + "/" + key;
          const active = path === href || path.startsWith(href + "/");
          return <Link key={key} href={href} className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${active ? "bg-indigo-50 font-semibold text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`}><Icon size={17}/>{label}</Link>;
        })}
      </nav>
      <div className="hidden border-t border-slate-100 p-3 md:block">
        {canManage && <Link href={base + "/settings/modules"} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-50"><Settings size={17}/>Settings & modules</Link>}
        <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-slate-600 hover:bg-slate-50"><LogOut size={17}/>Sign out</button>
      </div>
      <button onClick={logout} className="flex items-center gap-3 border-t border-slate-100 px-6 py-3 text-left text-sm text-slate-500 md:hidden"><LogOut size={17}/>Sign out</button>
    </aside>
  );
}
