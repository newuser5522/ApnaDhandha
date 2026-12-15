import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CircleAlert,
  Clock3,
  IndianRupee,
  Package,
  Plus,
  ShoppingBag,
  Users,
} from "lucide-react";

const stats = [
  {
    label: "Sales this month",
    value: "₹4,85,000",
    delta: "+12.8%",
    note: "Compared to last month",
    up: true,
    Icon: IndianRupee,
  },
  {
    label: "Outstanding",
    value: "₹68,400",
    delta: "8 invoices",
    note: "Awaiting payment",
    up: false,
    Icon: Clock3,
  },
  {
    label: "Active customers",
    value: "248",
    delta: "+18",
    note: "New this month",
    up: true,
    Icon: Users,
  },
  {
    label: "Products in stock",
    value: "1,284",
    delta: "12 low stock",
    note: "Across warehouses",
    up: false,
    Icon: Package,
  },
];

const rows = [
  ["INV-2026-041", "Aarav Enterprises", "₹24,500", "Paid"],
  ["QT-2026-018", "Shree Traders", "₹18,200", "Sent"],
  ["INV-2026-040", "Mehta Retail", "₹8,750", "Pending"],
  ["PO-2026-012", "National Supplies", "₹42,000", "Received"],
];

export default async function Dashboard({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const workspaceBase = `/workspace/${orgSlug}`;
  const quickActions = [
    { Icon: Plus, label: "New invoice", href: `${workspaceBase}/sales` },
    { Icon: Users, label: "Add customer", href: `${workspaceBase}/customers` },
    { Icon: Package, label: "Add product", href: `${workspaceBase}/products` },
    { Icon: ShoppingBag, label: "New purchase", href: `${workspaceBase}/purchases` },
  ];

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">Your business workspace</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
            Good morning 👋
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Here’s what’s happening in your business today.
          </p>
        </div>
        <Link
          href={`${workspaceBase}/sales`}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"
        >
          <Plus size={16} />
          Create sale
        </Link>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, delta, note, up, Icon }) => (
          <div
            key={label}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">{label}</span>
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                <Icon size={18} />
              </span>
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{value}</p>
            <div className="mt-2 flex items-center gap-1.5 text-xs">
              <span
                className={
                  up
                    ? "font-semibold text-emerald-600"
                    : "font-semibold text-amber-600"
                }
              >
                {up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}{" "}
                {delta}
              </span>
              <span className="text-slate-400">{note}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex justify-between">
            <div>
              <h2 className="font-semibold">Sales overview</h2>
              <p className="mt-1 text-xs text-slate-500">
                Illustrative activity over the last 7 days
              </p>
            </div>
            <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
              +8.4%
            </span>
          </div>
          <div className="mt-7 flex h-48 items-end gap-3 border-b border-slate-100 px-2">
            {[42, 58, 48, 76, 62, 91, 70].map((height, index) => (
              <div
                key={index}
                className="flex flex-1 flex-col items-center gap-2"
              >
                <div
                  className="w-full max-w-12 rounded-t-md bg-indigo-500"
                  style={{ height: `${height}%` }}
                />
                <span className="text-[11px] text-slate-400">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][index]}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-between text-xs text-slate-400">
            <span>₹0</span>
            <span>₹25k</span>
            <span>₹50k</span>
            <span>₹75k</span>
            <span>₹1L</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Quick actions</h2>
          <p className="mt-1 text-xs text-slate-500">
            Common tasks, one click away
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {quickActions.map(({ Icon, label, href }) => (
              <Link
                href={href}
                key={label}
                className="rounded-lg border border-slate-200 p-3 hover:border-indigo-200 hover:bg-indigo-50/50"
              >
                <Icon size={18} className="text-indigo-600" />
                <p className="mt-3 text-xs font-semibold text-slate-700">
                  {label}
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold">Recent activity</h2>
            <p className="mt-1 text-xs text-slate-500">
              Sample records to demonstrate the workspace
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  {["Document", "Party", "Amount", "Status"].map((heading) => (
                    <th key={heading} className="px-5 py-3 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row[0]} className="border-t border-slate-100">
                    <td className="whitespace-nowrap px-5 py-3.5 font-medium">
                      {row[0]}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-slate-500">
                      {row[1]}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">{row[2]}</td>
                    <td className="px-5 py-3.5">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs">
                        {row[3]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5">
          <div className="flex items-center gap-2 text-amber-800">
            <CircleAlert size={18} />
            <h2 className="font-semibold">Needs attention</h2>
          </div>
          <div className="mt-4 space-y-4">
            <div>
              <p className="text-sm font-semibold">12 products running low</p>
              <p className="mt-1 text-xs text-slate-500">
                Review stock and reorder.
              </p>
            </div>
            <div className="h-px bg-amber-200" />
            <div>
              <p className="text-sm font-semibold">3 invoices overdue</p>
              <p className="mt-1 text-xs text-slate-500">
                Follow up with customers.
              </p>
            </div>
            <Link
              href={`${workspaceBase}/inventory`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800"
            >
              Review alerts <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </section>

      <p className="text-center text-xs text-slate-400">
        Demo data only · Connect PostgreSQL and authentication before real
        business use.
      </p>
    </div>
  );
}
