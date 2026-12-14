"use client";

import { useEffect, useMemo, useState } from "react";
import { notFound } from "next/navigation";
import { canManageWorkspace, workspaceForRequest } from "@/lib/workspace-api";
import { Boxes, Check, LockKeyhole, Search, Sparkles, ToggleLeft, ToggleRight, LoaderCircle } from "lucide-react";

type ModuleItem = {
  key: string; name: string; description: string; group: "Core" | "Business" | "Growth";
  dependencies: string[]; isCore: boolean; enabled: boolean;
};

export default async function ModulesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug: authorizedOrgSlug } = await params;
  const membership = await workspaceForRequest(authorizedOrgSlug);
  if (!membership || !canManageWorkspace(membership.role)) notFound();
  return <ModulesClient orgSlug={authorizedOrgSlug}/>;
}

function ModulesClient({ orgSlug: authorizedOrgSlug }: { orgSlug: string }) {
  const [orgSlug] = useState(authorizedOrgSlug);
  const [modules, setModules] = useState<ModuleItem[]>([]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");

  useEffect(() => {
    if (!orgSlug) return;
    let active = true;
    fetch(`/api/workspaces/${encodeURIComponent(orgSlug)}/modules`, { credentials:"same-origin", cache:"no-store" })
      .then(async r => { const body=await r.json(); if(!r.ok) throw new Error(body.error||"Could not load modules."); return body.modules as ModuleItem[]; })
      .then(items => { if(active) setModules(items); })
      .catch(e => { if(active) setError(e instanceof Error ? e.message : "Could not load modules."); })
      .finally(() => { if(active) setLoading(false); });
    return () => { active=false; };
  }, [orgSlug]);

  const visible = useMemo(() => modules.filter(m => (m.name+" "+m.description).toLowerCase().includes(query.toLowerCase())), [modules,query]);
  const enabledCount = modules.filter(m=>m.enabled).length;

  async function toggle(module: ModuleItem) {
    setSaving(module.key); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/workspaces/${encodeURIComponent(orgSlug)}/modules`, {
        method:"PATCH", credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({key:module.key,enabled:!module.enabled}),
      });
      const body=await response.json();
      if(!response.ok) throw new Error(body.error||"Could not update module.");
      setModules(current=>current.map(item=>item.key===module.key?{...item,enabled:body.enabled}:item));
      setNotice(`${module.name} ${body.enabled?"enabled":"disabled"}.`);
    } catch(e) { setError(e instanceof Error ? e.message : "Could not update module."); }
    finally { setSaving(""); }
  }

  return <div className="mx-auto max-w-5xl space-y-7">
    <div><div className="flex items-center gap-2 text-sm font-medium text-indigo-600"><Sparkles size={16}/>Workspace customization</div><h1 className="mt-2 text-2xl font-bold text-slate-900">Modules & features</h1><p className="mt-1 text-sm text-slate-500">Choose the capabilities your business uses. Changes are saved for this organization.</p></div>
    <div className="grid gap-3 sm:grid-cols-3">
      {[["Available modules",modules.length],["Enabled",enabledCount],["Optional modules",modules.filter(m=>m.group==="Growth").length]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold">{loading?"—":value}</p></div>)}
    </div>
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"><Search size={17} className="text-slate-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a module..." className="w-full bg-transparent text-sm outline-none"/></div>
    {notice&&<div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
    {error&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    {loading?<div className="flex justify-center py-12 text-slate-400"><LoaderCircle className="animate-spin"/></div>:(
      (["Core","Business","Growth"] as const).map(group=><section key={group} className="space-y-3">
        <div><h2 className="font-semibold text-slate-900">{group} modules</h2><p className="text-xs text-slate-500">{group==="Core"?"Essential workspace capabilities":group==="Business"?"Everyday business operations":"Add capabilities as you grow"}</p></div>
        <div className="grid gap-3 md:grid-cols-2">
          {visible.filter(m=>m.group===group).map(module=><div key={module.key} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-slate-100 text-slate-600"><Boxes size={19}/></div>
            <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><h3 className="text-sm font-semibold">{module.name}</h3>{module.isCore&&<LockKeyhole size={13} className="text-slate-400"/>}</div><p className="mt-1 text-xs leading-5 text-slate-500">{module.description}</p>{module.dependencies.length>0&&<p className="mt-2 text-[11px] text-slate-400">Needs: {module.dependencies.map(d=>modules.find(x=>x.key===d)?.name||d).join(", ")}</p>}</div>
            <button disabled={module.isCore||saving===module.key} aria-label={`${module.enabled?"Disable":"Enable"} ${module.name}`} aria-pressed={module.enabled} onClick={()=>toggle(module)} className="shrink-0 disabled:cursor-not-allowed disabled:opacity-50"><span className={module.enabled?"text-indigo-600":"text-slate-300"}>{saving===module.key?<LoaderCircle size={28} className="animate-spin"/>:module.enabled?<ToggleRight size={30}/>:<ToggleLeft size={30}/>}</span></button>
          </div>)}
        </div>
      </section>)
    )}
    <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Check size={17} className="text-emerald-600"/>Organization-level settings</div><p className="mt-1 text-xs leading-5 text-slate-500">Module choices are stored in PostgreSQL and shared with workspace members. Disabling a module hides its navigation entry; it does not delete business records.</p></div>
  </div>;
}
