"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Archive, CirclePlus, LoaderCircle, Pencil, Search, WalletCards, X } from "lucide-react";
import Image from "next/image";
import { ProductPriceListImporter } from "@/components/product-price-list-importer";
import { apiErrorMessage, readApiResponse } from "@/lib/client-api-response";

type Field = { key: string; label: string; placeholder?: string; kind?: "text" | "email" | "number" | "select"; options?: string[]; required?: boolean; wide?: boolean };
type RecordItem = Record<string, unknown> & { id: string };
type RecordsResponse = { parties?: RecordItem[]; products?: RecordItem[]; error?: string };

const configs = {
  parties: {
    title: "Customers & suppliers",
    singular: "party",
    description: "Keep customer and supplier contact details, GSTINs and credit information in one place.",
    fields: [
      {key:"displayName",label:"Name",placeholder:"Business or contact name",required:true},
      {key:"kind",label:"Type",kind:"select",options:["customer","supplier","both"],required:true},
      {key:"phone",label:"Mobile number",placeholder:"+91 98765 43210",required:true},
      {key:"email",label:"Email",placeholder:"accounts@business.com",kind:"email"},
      {key:"gstin",label:"GSTIN",placeholder:"15-character GSTIN"},
      {key:"stateCode",label:"State code",placeholder:"e.g. 24"},
      {key:"creditLimit",label:"Credit limit (₹)",kind:"number"},
      {key:"openingBalance",label:"Opening balance (₹)",kind:"number"},
    ] as Field[],
    columns: [
      ["displayName","Name"],["kind","Type"],["phone","Phone"],["gstin","GSTIN"],["creditLimit","Credit limit"],
    ] as [string,string][],
  },
  products: {
    title: "Products & services",
    singular: "product",
    description: "Manage SKUs, HSN/SAC, GST rates, prices and whether an item tracks physical stock.",
    fields: [
      {key:"sku",label:"SKU",placeholder:"ITEM-001",required:true},
      {key:"name",label:"Product name",placeholder:"Product or service",required:true},
      {key:"kind",label:"Type",kind:"select",options:["goods","service"],required:true},
      {key:"unit",label:"Unit",placeholder:"pcs, kg, hrs",required:true},
      {key:"hsnSac",label:"HSN / SAC",placeholder:"HSN/SAC code"},
      {key:"gstRate",label:"GST rate (%)",kind:"number"},
      {key:"salePrice",label:"Selling price (₹)",kind:"number"},
      {key:"purchasePrice",label:"Purchase price (₹)",kind:"number"},
    ] as Field[],
    columns: [
      ["imageAssetId","Image"],["sku","SKU"],["name","Name"],["kind","Type"],["unit","Unit"],["gstRate","GST"],["salePrice","Sale price"],
    ] as [string,string][],
  },
} as const;

function emptyForm(kind: "parties" | "products"): Record<string,string> {
  const config = configs[kind];
  const value: Record<string,string> = {};
  for (const field of config.fields) value[field.key] = "";
  if (kind === "parties") value.kind = "customer";
  if (kind === "products") { value.kind = "goods"; value.unit = "pcs"; value.gstRate = "18"; value.salePrice = "0"; value.purchasePrice = "0"; }
  return value;
}

function display(value: unknown, key: string) {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "creditLimit" || key === "salePrice" || key === "purchasePrice" || key === "openingBalance") {
    return "₹" + Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (key === "gstRate") return String(value) + "%";
  return String(value);
}

const rupee = (value: number) => "₹" + value.toLocaleString("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function RecordsManager({ orgSlug, kind }: { orgSlug: string; kind: "parties" | "products" }) {
  const config = configs[kind];
  const endpoint = `/api/workspaces/${encodeURIComponent(orgSlug)}/${kind}`;
  const [rows, setRows] = useState<RecordItem[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string,string>>(() => emptyForm(kind));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [registerParty, setRegisterParty] = useState<RecordItem | null>(null);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerAdjustment, setRegisterAdjustment] = useState("");
  const [registerAdjustmentType, setRegisterAdjustmentType] = useState<"add" | "remove">("add");
  const [registerSaving, setRegisterSaving] = useState(false);
  const [registerData, setRegisterData] = useState<{ invoices: Array<{documentNumber:string;issueDate:string;grandTotal:string;amountPaid:string;partyId:string}>; payments: Array<{id:string;partyId:string;direction:string;amount:string;paymentDate:string;method:string;reference:string|null}> }>({ invoices: [], payments: [] });

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch(endpoint, { credentials:"same-origin", cache:"no-store" });
      const data = await readApiResponse<RecordsResponse>(response, `Loading ${config.title.toLowerCase()}`);
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load records."));
      setRows(data[kind] || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load records.");
    } finally { setBusy(false); }
  }, [endpoint, kind, config.title]);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(row => config.columns.some(([key]) => key !== "imageAssetId" && String(row[key] ?? "").toLowerCase().includes(q)));
  }, [rows, search, config.columns]);

  function openCreate() {
    setEditingId(null);
    setForm(emptyForm(kind));
    setError("");
    setDialog(true);
  }

  function openEdit(row: RecordItem) {
    const values = emptyForm(kind);
    for (const field of config.fields) values[field.key] = row[field.key] == null ? "" : String(row[field.key]);
    setEditingId(row.id);
    setForm(values);
    setError("");
    setDialog(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload: Record<string,unknown> = { ...form };
      for (const key of ["creditLimit","openingBalance","gstRate","salePrice","purchasePrice"]) {
        if (key in payload) payload[key] = form[key] === "" ? 0 : Number(form[key]);
      }
      const response = await fetch(editingId ? `${endpoint}/${editingId}` : endpoint, {
        method: editingId ? "PATCH" : "POST",
        credentials: "same-origin",
        headers: { "Content-Type":"application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not save record.");
      setDialog(false);
      setNotice(editingId ? "Record updated." : "Record created.");
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save record.");
    } finally { setSaving(false); }
  }

  async function archive(row: RecordItem) {
    if (!window.confirm(`Archive ${String(row.displayName || row.name || row.sku)}? This keeps its historical references.`)) return;
    setError("");
    try {
      const response = await fetch(`${endpoint}/${row.id}`, { method:"DELETE", credentials:"same-origin" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not archive record.");
      setNotice("Record archived.");
      await load();
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : "Could not archive record.");
    }
  }

  async function openRegister(row: RecordItem) {
    setRegisterParty(row);
    setRegisterLoading(true);
    try {
      const [invoiceResponse, paymentResponse] = await Promise.all([
        fetch(`/api/workspaces/${encodeURIComponent(orgSlug)}/invoices?type=sales_invoice`, { credentials: "same-origin", cache: "no-store" }),
        fetch(`/api/workspaces/${encodeURIComponent(orgSlug)}/payments`, { credentials: "same-origin", cache: "no-store" }),
      ]);
      const [invoiceData, paymentData] = await Promise.all([invoiceResponse.json(), paymentResponse.json()]);
      if (!invoiceResponse.ok) throw new Error(invoiceData.error || "Could not load invoices.");
      if (!paymentResponse.ok) throw new Error(paymentData.error || "Could not load payments.");
      setRegisterData({
        invoices: (invoiceData.invoices || []).filter((item: {partyId:string}) => item.partyId === row.id),
        payments: (paymentData.payments || []).filter((item: {partyId:string}) => item.partyId === row.id),
      });
    } catch (registerError) {
      setError(registerError instanceof Error ? registerError.message : "Could not load cash register.");
      setRegisterData({ invoices: [], payments: [] });
    } finally {
      setRegisterLoading(false);
    }
  }

  async function saveRegisterAdjustment() {
    if (!registerParty) return;
    const amount = Number(registerAdjustment);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter an adjustment amount greater than zero.");
      return;
    }
    setRegisterSaving(true);
    setError("");
    try {
      const current = Number(registerParty.openingBalance || 0);
      const next = registerAdjustmentType === "add" ? current + amount : current - amount;
      const response = await fetch(`${endpoint}/${registerParty.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ openingBalance: next }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not update cash register.");
      const updated = result.party as RecordItem | undefined;
      if (updated) {
        setRegisterParty((currentParty) => currentParty ? { ...currentParty, ...updated } : currentParty);
        setRows((currentRows) => currentRows.map((row) => row.id === updated.id ? { ...row, ...updated } : row));
      }
      setRegisterAdjustment("");
      setNotice(`${registerAdjustmentType === "add" ? "Funds added to" : "Funds removed from"} ${String(registerParty.displayName)}.`);
    } catch (adjustmentError) {
      setError(adjustmentError instanceof Error ? adjustmentError.message : "Could not update cash register.");
    } finally {
      setRegisterSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm text-slate-500">Business records</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{config.title}</h1><p className="mt-1 text-sm text-slate-500">{config.description}</p></div>
        <div className="flex flex-wrap gap-2">
          {kind === "products" && <ProductPriceListImporter orgSlug={orgSlug} onImported={load}/>}
          <button onClick={openCreate} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"><CirclePlus size={17}/>Add {config.singular}</button>
        </div>
      </div>

      {notice && <div role="status" className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}<button onClick={()=>setNotice("")} aria-label="Dismiss"><X size={15}/></button></div>}
      {error && !dialog && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div className="relative min-w-64 flex-1"><Search size={16} className="absolute left-3 top-3 text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={`Search ${config.title.toLowerCase()}...`} className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-indigo-500"/></div>
          <span className="text-xs text-slate-500">{visible.length} records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-190 text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr>{config.columns.map(([key,label])=><th key={key} className="px-4 py-3 font-semibold">{label}</th>)}<th className="px-4 py-3 text-right font-semibold">Actions</th></tr></thead>
            <tbody>
              {busy ? <tr><td colSpan={config.columns.length+1} className="px-4 py-12 text-center text-slate-500"><LoaderCircle size={18} className="mx-auto mb-2 animate-spin"/>Loading records...</td></tr>
              : visible.length === 0 ? <tr><td colSpan={config.columns.length+1} className="px-4 py-12 text-center text-slate-500">{search ? "No matching records." : `No ${config.title.toLowerCase()} yet. Add your first record.`}</td></tr>
              : visible.map(row=><tr key={row.id} className="border-t border-slate-100 hover:bg-slate-50/60">{config.columns.map(([key])=><td key={key} className={key === "imageAssetId" ? "px-4 py-2" : "max-w-64 truncate px-4 py-3.5 text-slate-700"}>{key === "imageAssetId" ? (row.imageAssetId ? <Image src={`/api/workspaces/${encodeURIComponent(orgSlug)}/products/${encodeURIComponent(row.id)}/image`} alt={`${String(row.name ?? "Product")} thumbnail`} width={40} height={40} unoptimized className="h-10 w-10 rounded-md object-cover"/> : <span className="text-slate-400">—</span>) : display(row[key],key)}</td>)}<td className="px-4 py-3.5"><div className="flex justify-end gap-1">{kind==="parties"&&<button onClick={()=>openRegister(row)} className="rounded-md p-2 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700" aria-label="Open cash register" title="Cash register"><WalletCards size={15}/></button>}<button onClick={()=>openEdit(row)} className="rounded-md p-2 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700" aria-label="Edit"><Pencil size={15}/></button><button onClick={()=>archive(row)} className="rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-700" aria-label="Archive"><Archive size={15}/></button></div></td></tr>)}
            </tbody>
          </table>
        </div>
      </div>

      {dialog && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4" role="presentation">
        <section role="dialog" aria-modal="true" aria-labelledby="record-dialog-title" className="my-8 w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
          <div className="flex items-start justify-between border-b border-slate-100 p-5"><div><h2 id="record-dialog-title" className="text-lg font-bold text-slate-900">{editingId ? "Edit" : "Add"} {config.singular}</h2><p className="mt-1 text-xs text-slate-500">Changes are saved to your workspace database.</p></div><button onClick={()=>setDialog(false)} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button></div>
          <form onSubmit={save} className="grid gap-4 p-5 sm:grid-cols-2">
            {config.fields.map(field=><label key={field.key} className={field.wide ? "sm:col-span-2" : ""}><span className="mb-1.5 block text-sm font-medium text-slate-700">{field.label}</span>{field.kind === "select" ? <select required={field.required} value={form[field.key]} onChange={e=>setForm(v=>({...v,[field.key]:e.target.value}))} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="">Select...</option>{field.options?.map(option=><option key={option} value={option}>{option.charAt(0).toUpperCase()+option.slice(1)}</option>)}</select> : <input required={field.required} type={field.kind || "text"} step={field.kind==="number"?"0.01":undefined} min={field.kind==="number"?"0":undefined} value={form[field.key]} onChange={e=>setForm(v=>({...v,[field.key]:e.target.value}))} placeholder={field.placeholder} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"/>}</label>)}
            {error && <p role="alert" className="sm:col-span-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 sm:col-span-2"><button type="button" onClick={()=>setDialog(false)} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600">Cancel</button><button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving && <LoaderCircle size={15} className="animate-spin"/>}{saving ? "Saving..." : "Save record"}</button></div>
          </form>
        </section>
      </div>}
      {registerParty && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="register-title" className="my-8 w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
          <div className="flex items-start justify-between border-b border-slate-100 p-5">
            <div>
              <h2 id="register-title" className="text-lg font-bold text-slate-900">{String(registerParty.displayName)} — Cash register</h2>
              <p className="mt-1 text-xs text-slate-500">Opening balance, invoice credit and payment records.</p>
            </div>
            <button onClick={()=>setRegisterParty(null)} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button>
          </div>
          {registerLoading ? <div className="p-10 text-center text-sm text-slate-500"><LoaderCircle size={18} className="mx-auto mb-2 animate-spin"/>Loading register...</div> :
          <div className="p-5">
            <div className="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 p-3">
              <div className="flex rounded-lg bg-slate-100 p-1">
                <button type="button" onClick={()=>setRegisterAdjustmentType("add")} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${registerAdjustmentType==="add"?"bg-white text-emerald-700 shadow-sm":"text-slate-500"}`}>Add funds</button>
                <button type="button" onClick={()=>setRegisterAdjustmentType("remove")} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${registerAdjustmentType==="remove"?"bg-white text-red-700 shadow-sm":"text-slate-500"}`}>Remove funds</button>
              </div>
              <input type="number" min="0.01" step="0.01" value={registerAdjustment} onChange={e=>setRegisterAdjustment(e.target.value)} className="w-40 rounded-lg border border-slate-200 px-3 py-2 text-sm" placeholder="Amount (₹)" />
              <button type="button" disabled={registerSaving} onClick={saveRegisterAdjustment} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{registerSaving?"Saving…":"Apply"}</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Opening balance</p><p className="mt-1 font-bold">{rupee(Number(registerParty.openingBalance || 0))}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Invoice credit</p><p className="mt-1 font-bold">{rupee(registerData.invoices.reduce((sum,row)=>sum+Number(row.grandTotal||0)-Number(row.amountPaid||0),0))}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Payments</p><p className="mt-1 font-bold">{rupee(registerData.payments.reduce((sum,row)=>sum+Number(row.amount||0),0))}</p></div>
              <div className="rounded-lg bg-amber-50 p-3"><p className="text-xs text-amber-700">Credit limit</p><p className="mt-1 font-bold text-amber-900">{rupee(Number(registerParty.creditLimit || 0))}</p></div>
            </div>
            <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-155 text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500"><tr>{["Date","Record","Reference","Debit / Credit","Amount"].map(h=><th key={h} className="px-3 py-2.5">{h}</th>)}</tr></thead>
                <tbody>
                  {[
                    ...registerData.invoices.map(row=>({date:row.issueDate,record:"Invoice",reference:row.documentNumber,type:"Credit",amount:Number(row.grandTotal||0)})),
                    ...registerData.payments.map(row=>({date:row.paymentDate,record:row.direction==="receipt"?"Receipt":"Payment",reference:row.reference||row.method,type:"Paid",amount:Number(row.amount||0)})),
                  ].sort((a,b)=>b.date.localeCompare(a.date)).map((row,index)=><tr key={`${row.record}-${index}`} className="border-t border-slate-100"><td className="px-3 py-3 text-slate-500">{row.date}</td><td className="px-3 py-3 font-medium">{row.record}</td><td className="px-3 py-3 text-slate-500">{row.reference}</td><td className="px-3 py-3 text-slate-500">{row.type}</td><td className="px-3 py-3 text-right font-semibold">{rupee(row.amount)}</td></tr>)}
                  {!registerData.invoices.length && !registerData.payments.length && <tr><td colSpan={5} className="px-3 py-10 text-center text-slate-500">No register entries yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>}
        </section>
      </div>}
    </div>
  );
}
