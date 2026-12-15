"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  Boxes,
  Check,
  LockKeyhole,
  Search,
  Sparkles,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { moduleCatalog } from "@/lib/modules/catalog";
import { useOrganizationModules } from "@/lib/modules/use-organization-modules";

export default function ModulesPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const { enabled, save, isLoaded, loadError } =
    useOrganizationModules(orgSlug);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");

  const visible = useMemo(
    () =>
      moduleCatalog.filter((module) =>
        `${module.name} ${module.description}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [query],
  );

  const persist = (settings: Record<string, boolean>, message: string) => {
    try {
      save(settings);
      setNotice(message);
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "Unknown browser storage error.";
      setNotice(`Could not save module preferences: ${reason}`);
    }
  };

  const toggle = (key: string) => {
    const moduleDefinition = moduleCatalog.find((item) => item.key === key);
    if (!moduleDefinition) return;

    if (moduleDefinition.group === "Core") {
      setNotice("Core modules are always enabled.");
      return;
    }

    if (enabled[key]) {
      const blockers = moduleCatalog.filter(
        (item) => enabled[item.key] && item.dependencies.includes(key),
      );
      if (blockers.length > 0) {
        setNotice(
          `Turn off dependent modules first: ${blockers
            .map((item) => item.name)
            .join(", ")}`,
        );
        return;
      }
      persist(
        { ...enabled, [key]: false },
        `${moduleDefinition.name} turned off. Existing data is preserved.`,
      );
      return;
    }

    const missing = moduleDefinition.dependencies.filter(
      (dependency) => !enabled[dependency],
    );
    if (missing.length > 0) {
      setNotice(
        `Enable these dependencies first: ${missing
          .map(
            (dependency) =>
              moduleCatalog.find((item) => item.key === dependency)?.name ??
              dependency,
          )
          .join(", ")}`,
      );
      return;
    }
    persist(
      { ...enabled, [key]: true },
      `${moduleDefinition.name} enabled.`,
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <div>
        <div className="flex items-center gap-2 text-sm font-medium text-indigo-600">
          <Sparkles size={16} />
          Workspace customization
        </div>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          Modules & features
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Turn on only the capabilities your business needs.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Available modules", moduleCatalog.length],
          ["Enabled", Object.values(enabled).filter(Boolean).length],
          [
            "Optional modules",
            moduleCatalog.filter((module) => module.group === "Growth").length,
          ],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold">{value}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <Search size={17} className="text-slate-400" />
        <label className="sr-only" htmlFor="module-search">
          Search modules
        </label>
        <input
          id="module-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a module..."
          className="w-full bg-transparent text-sm outline-none"
        />
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {loadError}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-800"
        >
          {notice}
          <button
            type="button"
            onClick={() => setNotice("")}
            className="float-right font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {(["Core", "Business", "Growth"] as const).map((group) => (
        <section key={group} className="space-y-3">
          <div>
            <h2 className="font-semibold text-slate-900">{group} modules</h2>
            <p className="text-xs text-slate-500">
              {group === "Core"
                ? "Essential workspace capabilities"
                : group === "Business"
                  ? "Everyday business operations"
                  : "Add capabilities as you grow"}
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {visible
              .filter((module) => module.group === group)
              .map((module) => (
                <div
                  key={module.key}
                  className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="grid h-10 w-10 place-items-center rounded-lg bg-slate-100 text-slate-600">
                    <Boxes size={19} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold">{module.name}</h3>
                      {module.group === "Core" && (
                        <LockKeyhole size={13} className="text-slate-400" />
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {module.description}
                    </p>
                    {module.dependencies.length > 0 && (
                      <p className="mt-2 text-[11px] text-slate-400">
                        Needs:{" "}
                        {module.dependencies
                          .map(
                            (dependency) =>
                              moduleCatalog.find(
                                (item) => item.key === dependency,
                              )?.name ?? dependency,
                          )
                          .join(", ")}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Toggle ${module.name}`}
                    aria-pressed={!!enabled[module.key]}
                    disabled={!isLoaded}
                    onClick={() => toggle(module.key)}
                    className={`shrink-0 disabled:cursor-not-allowed disabled:opacity-50 ${
                      enabled[module.key] ? "text-indigo-600" : "text-slate-300"
                    }`}
                  >
                    {enabled[module.key] ? (
                      <ToggleRight size={30} />
                    ) : (
                      <ToggleLeft size={30} />
                    )}
                  </button>
                </div>
              ))}
          </div>
        </section>
      ))}

      <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
          <Check size={17} />
          Your data stays safe
        </div>
        <p className="mt-1 text-xs leading-5 text-emerald-800">
          Turning a module off hides its entry; it does not delete records. This
          UI preview stores module preferences in this browser. Organization-wide
          persistence will use PostgreSQL.
        </p>
      </div>
    </div>
  );
}
