"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  ChartNoAxesCombined,
  ContactRound,
  Factory,
  FolderKanban,
  Layers3,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Store,
  Target,
  Users,
  Wallet,
} from "lucide-react";
import { defaultModules } from "@/lib/modules/catalog";
import { useOrganizationModules } from "@/lib/modules/use-organization-modules";

const links = [
  ["dashboard", "Overview", LayoutDashboard],
  ["customers", "Customers", Users],
  ["products", "Products", Package],
  ["inventory", "Inventory", Boxes],
  ["sales", "Sales", Receipt],
  ["purchases", "Purchases", ShoppingCart],
  ["finance", "Finance", Wallet],
  ["crm", "CRM", Target],
  ["pos", "Point of sale", Store],
  ["hr", "HR & payroll", ContactRound],
  ["projects", "Projects", FolderKanban],
  ["manufacturing", "Manufacturing", Factory],
  ["reports", "Reports", ChartNoAxesCombined],
] as const;

export function Sidebar({ orgSlug }: { orgSlug: string }) {
  const path = usePathname();
  const base = `/workspace/${orgSlug}`;
  const { enabled, isLoaded, loadError } = useOrganizationModules(orgSlug);
  const visibleModules = isLoaded ? enabled : defaultModules;

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-[250px] md:border-b-0 md:border-r">
      <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-5">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-600 text-white">
          <Layers3 size={19} />
        </div>
        <div>
          <p className="font-bold tracking-tight text-slate-900">ApnaDhandha</p>
          <p className="text-[11px] text-slate-500">Business workspace</p>
        </div>
      </div>

      <div className="px-4 py-4">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Current business
        </p>
        <p className="mt-1 text-sm font-semibold text-slate-800">My Business</p>
      </div>

      <nav
        aria-label="Workspace navigation"
        className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-y-auto"
      >
        {links
          .filter(([key]) => visibleModules[key])
          .map(([key, label, Icon]) => {
            const href = key === "dashboard" ? `${base}/dashboard` : `${base}/${key}`;
            const active = path === href || path.startsWith(`${href}/`);

            return (
              <Link
                key={key}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                  active
                    ? "bg-indigo-50 font-semibold text-indigo-700"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Icon size={17} />
                {label}
              </Link>
            );
          })}
      </nav>

      <div className="border-t border-slate-100 p-3">
        <Link
          href={`${base}/settings/modules`}
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-600 hover:bg-slate-50"
        >
          <Settings size={17} />
          Settings & modules
        </Link>
        {loadError ? (
          <p role="alert" className="px-3 pt-2 text-xs text-amber-700">
            Module preferences could not be loaded.
          </p>
        ) : (
          <p className="px-3 pt-3 text-[11px] text-slate-400">Preview build</p>
        )}
      </div>
    </aside>
  );
}
