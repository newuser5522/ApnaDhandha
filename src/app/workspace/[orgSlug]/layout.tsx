import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { organizationModules } from "@/lib/db/schema";
import { Sidebar } from "@/components/sidebar";
import { getWorkspaceMembership } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const membership = await getWorkspaceMembership(orgSlug);
  if (!membership) redirect("/login");

  const enabledRows = await db.select({ key: organizationModules.moduleKey })
    .from(organizationModules)
    .where(and(
      eq(organizationModules.organizationId, membership.organizationId),
      eq(organizationModules.enabled, true),
    ));
  const enabledModules = enabledRows.map(row => row.key);

  return (
    <div className="min-h-screen bg-[#f7f8fa] md:flex">
      <Sidebar
        orgSlug={orgSlug}
        organizationName={membership.organizationName}
        enabledModules={enabledModules}
        canManage={membership.role === "owner" || membership.role === "admin"}
      />
      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-5 backdrop-blur md:px-8">
          <div>
            <p className="text-xs text-slate-500">Business workspace</p>
            <p className="font-semibold text-slate-800">{membership.organizationName}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-500 sm:block">INR · India</span>
            <div className="grid h-9 w-9 place-items-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
              {membership.userName.trim().slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>
        <div className="mx-auto max-w-360 p-5 md:p-8">{children}</div>
      </main>
    </div>
  );
}
