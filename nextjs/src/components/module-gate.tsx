"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useOrganizationModules } from "@/lib/modules/use-organization-modules";

type ModuleGateProps = {
  children: ReactNode;
  moduleKey: string;
  moduleName: string;
  orgSlug: string;
};

export function ModuleGate({
  children,
  moduleKey,
  moduleName,
  orgSlug,
}: ModuleGateProps) {
  const { enabled, isLoaded, loadError } = useOrganizationModules(orgSlug);

  if (!isLoaded) {
    return (
      <p role="status" className="text-sm text-slate-500">
        Loading workspace modules…
      </p>
    );
  }

  if (loadError || !enabled[moduleKey]) {
    return (
      <div
        role={loadError ? "alert" : "status"}
        className="mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white p-6"
      >
        <h1 className="text-xl font-semibold text-slate-900">
          {loadError ? "Module preferences unavailable" : `${moduleName} is turned off`}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {loadError
            ? loadError
            : "Enable this module in workspace settings to open this page."}
        </p>
        <Link
          href={`/workspace/${orgSlug}/settings/modules`}
          className="mt-4 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Open module settings
        </Link>
      </div>
    );
  }

  return children;
}
