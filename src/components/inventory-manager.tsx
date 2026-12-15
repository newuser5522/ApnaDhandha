"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Boxes, CirclePlus, LoaderCircle, RefreshCw, Warehouse } from "lucide-react";

type WarehouseRow={id:string;name:string;code:string};
type StockRow={productId:string;sku:string;name:string;unit:string;reorderLevel:number;warehouseId:string;warehouse:string;quantity:number;stockValue:number;lowStock:boolean};
type ProductRow={id:string;sku:string;name:string;unit:string;kind:string;trackInventory:boolean;purchasePrice:string};

const rupees=(v:number)=>"₹"+v.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});

export function InventoryManager({orgSlug}:{orgSlug:string}){
  const base=`/api/workspaces/${encodeURIComponent(orgSlug)}`;
  const [stock,setStock]=useState<StockRow[]>([]);
  const [warehouses,setWarehouses]=useState<WarehouseRow[]>([]);
  const [products,setProducts]=useState<ProductRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [open,setOpen]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [form,setForm]=useState({productId:"",warehouseId:"",movementType:"opening",quantity:"",unitCost:"",date:new Date().toISOString().slice(0,10),description:""});

  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const [stockRes,productsRes]=await Promise.all([
        fetch(`${base}/inventory`,{cache:"no-store"}),
        fetch(`${base}/products`,{cache:"no-store"}),
      ]);
      const [stockData,productData]=await Promise.all([stockRes.json(),productsRes.json()]);
      if(!stockRes.ok)throw new Error(stockData.error||"Could not load inventory.");
      if(!productsRes.ok)throw new Error(productData.error||"Could not load products.");
      setStock(stockData.stock||[]);setWarehouses(stockData.warehouses||[]);
      setProducts((productData.products||[]).filter((p:ProductRow)=>p.trackInventory&&p.kind==="goods"));
      setForm(f=>({...f,warehouseId:f.warehouseId||stockData.warehouses?.[0]?.id||""}));
    }catch(e){setError(e instanceof Error?e.message:"Could not load inventory.");}
    finally{setLoading(false);}
  },[base]);
  useEffect(()=>{load();},[load]);

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setSaving(true);setError("");setNotice("");
    try{
      const response=await fetch(`${base}/inventory`,{
        method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...form,quantity:Number(form.quantity),unitCost:Number(form.unitCost||0)}),
      });
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Could not save stock movement.");
      setNotice(`Stock saved. Accounting journal: ${data.journalNumber}.`);
      setOpen(false);setForm(f=>({...f,quantity:"",unitCost:"",description:""}));
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not save stock.");}
    finally{setSaving(false);}
  }

  const lowCount=stock.filter(x=>x.lowStock).length;
  const totalValue=stock.reduce((s,x)=>s+x.stockValue,0);

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-sm text-slate-500">Stock control</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Inventory</h1><p className="mt-1 text-sm text-slate-500">Live stock by product and warehouse, backed by the movement ledger.</p></div>
      <button onClick={()=>{setError("");setOpen(true);}} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"><CirclePlus size={17}/>Opening / adjustment</button>
    </div>
    {notice&&<div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
    {error&&!open&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    <section className="grid gap-3 sm:grid-cols-3">
      {[["Tracked stock lines",stock.length],["Low stock lines",lowCount],["Ledger stock value",rupees(totalValue)]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{loading?"—":value}</p></div>)}
    </section>
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold text-slate-900">Stock on hand</h2><p className="mt-1 text-xs text-slate-500">Balances are calculated from stock movements.</p></div><button onClick={load} disabled={loading} aria-label="Refresh inventory" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><RefreshCw size={16}/></button></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500"><tr>{["SKU","Product","Warehouse","On hand","Reorder level","Stock value","Status"].map(x=><th key={x} className="px-4 py-3 font-semibold">{x}</th>)}</tr></thead>
        <tbody>
          {loading?<tr><td colSpan={7} className="px-4 py-12 text-center text-slate-400"><LoaderCircle size={18} className="mx-auto animate-spin"/></td></tr>
          :stock.length===0?<tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">No inventory items yet. Add a tracked product, then enter opening stock.</td></tr>
          :stock.map((row,index)=><tr key={row.productId+row.warehouseId+index} className="border-t border-slate-100"><td className="px-4 py-3.5 font-medium">{row.sku}</td><td className="px-4 py-3.5">{row.name}</td><td className="px-4 py-3.5 text-slate-500">{row.warehouse}</td><td className="px-4 py-3.5 font-semibold tabular-nums">{row.quantity.toLocaleString("en-IN",{maximumFractionDigits:4})} {row.unit}</td><td className="px-4 py-3.5 text-slate-500">{row.reorderLevel} {row.unit}</td><td className="px-4 py-3.5 tabular-nums">{rupees(row.stockValue)}</td><td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-xs ${row.lowStock?"bg-amber-50 text-amber-700":"bg-emerald-50 text-emerald-700"}`}>{row.lowStock?"Low stock":"Available"}</span></td></tr>)}
        </tbody>
      </table></div>
    </div>
    <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4"><div className="flex items-center gap-2 text-sm font-semibold text-blue-900"><Warehouse size={17}/>Inventory accounting</div><p className="mt-1 text-xs leading-5 text-blue-800">Opening stock debits Inventory and credits Opening Balance Equity. Stock adjustments create balanced journals. Sales invoices will only post when sufficient tracked stock is available.</p></div>
    {open&&<div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="stock-dialog-title" className="my-6 w-full max-w-xl rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-slate-100 p-5"><h2 id="stock-dialog-title" className="text-lg font-bold text-slate-900">Opening stock / adjustment</h2><p className="mt-1 text-xs text-slate-500">This action creates both a stock movement and a balanced journal entry.</p></div>
        <form onSubmit={save} className="grid gap-4 p-5 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className="mb-1.5 block text-sm font-medium">Product</span><select required value={form.productId} onChange={e=>{const product=products.find(p=>p.id===e.target.value);setForm(f=>({...f,productId:e.target.value,unitCost:product?.purchasePrice||""}));}} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="">Choose tracked product</option>{products.map(p=><option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}</select></label>
          <label className="sm:col-span-2"><span className="mb-1.5 block text-sm font-medium">Warehouse</span><select required value={form.warehouseId} onChange={e=>setForm(f=>({...f,warehouseId:e.target.value}))} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm">{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <label><span className="mb-1.5 block text-sm font-medium">Movement</span><select value={form.movementType} onChange={e=>setForm(f=>({...f,movementType:e.target.value}))} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="opening">Opening stock</option><option value="adjustment_in">Adjustment in</option><option value="adjustment_out">Adjustment out</option></select></label>
          <label><span className="mb-1.5 block text-sm font-medium">Date</span><input required type="date" value={form.date} onChange={e=>setForm(f=>({...f,date:e.target.value}))} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
          <label><span className="mb-1.5 block text-sm font-medium">Quantity</span><input required type="number" min="0.0001" step="0.0001" value={form.quantity} onChange={e=>setForm(f=>({...f,quantity:e.target.value}))} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
          <label><span className="mb-1.5 block text-sm font-medium">Unit cost (₹)</span><input required type="number" min="0" step="0.0001" value={form.unitCost} onChange={e=>setForm(f=>({...f,unitCost:e.target.value}))} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
          <label className="sm:col-span-2"><span className="mb-1.5 block text-sm font-medium">Reason / reference (optional)</span><input maxLength={220} value={form.description} onChange={e=>setForm(f=>({...f,description:e.target.value}))} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" placeholder="Opening balance as at start of financial year"/></label>
          {error&&<p role="alert" className="sm:col-span-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 sm:col-span-2"><button type="button" onClick={()=>setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm text-slate-600">Cancel</button><button disabled={saving||!products.length||!warehouses.length} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving&&<LoaderCircle size={15} className="animate-spin"/>}Save stock</button></div>
        </form>
      </section>
    </div>}
  </div>;
}
