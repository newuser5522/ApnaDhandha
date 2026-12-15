"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, FilePlus2, LoaderCircle, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import { calculateGstInvoice } from "@/lib/gst";

type Supplier={id:string;displayName:string;kind:string;stateCode:string|null};
type Product={id:string;sku:string;name:string;unit:string;hsnSac:string|null;gstRate:string;salePrice:string;purchasePrice:string;trackInventory:boolean};
type Bill={id:string;documentNumber:string;issueDate:string;dueDate:string|null;status:string;grandTotal:string;amountPaid:string;partyId:string;partyName:string};
type Line={productId:string;quantity:string;unitPrice:string;discountAmount:string};
const rupees=(v:number)=>"₹"+v.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});

export function PurchasesManager({orgSlug}:{orgSlug:string}){
  const base=`/api/workspaces/${encodeURIComponent(orgSlug)}`;
  const [suppliers,setSuppliers]=useState<Supplier[]>([]);
  const [products,setProducts]=useState<Product[]>([]);
  const [bills,setBills]=useState<Bill[]>([]);
  const [businessState,setBusinessState]=useState("");
  const [loading,setLoading]=useState(true);
  const [open,setOpen]=useState(false);
  const [saving,setSaving]=useState(false);
  const [posting,setPosting]=useState("");
  const [supplierId,setSupplierId]=useState("");
  const [issueDate,setIssueDate]=useState(new Date().toISOString().slice(0,10));
  const [dueDate,setDueDate]=useState("");
  const [placeOfSupply,setPlaceOfSupply]=useState("");
  const [notes,setNotes]=useState("");
  const [items,setItems]=useState<Line[]>([{productId:"",quantity:"1",unitPrice:"",discountAmount:"0"}]);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const [partyRes,productRes,billRes,profileRes]=await Promise.all([
        fetch(`${base}/parties?kind=supplier`,{cache:"no-store"}),
        fetch(`${base}/products`,{cache:"no-store"}),
        fetch(`${base}/invoices?type=purchase_bill`,{cache:"no-store"}),
        fetch(`${base}/profile`,{cache:"no-store"}),
      ]);
      const [partyData,productData,billData,profileData]=await Promise.all([partyRes.json(),productRes.json(),billRes.json(),profileRes.json()]);
      if(!partyRes.ok||!productRes.ok||!billRes.ok||!profileRes.ok)throw new Error(partyData.error||productData.error||billData.error||profileData.error||"Could not load purchasing data.");
      setSuppliers(partyData.parties||[]);setProducts(productData.products||[]);setBills(billData.invoices||[]);setBusinessState(profileData.organization?.stateCode||"");
      setSupplierId(current=>current||partyData.parties?.[0]?.id||"");
    }catch(e){setError(e instanceof Error?e.message:"Could not load purchase bills.");}
    finally{setLoading(false);}
  },[base]);
  useEffect(()=>{load();},[load]);
  const selectedSupplier=suppliers.find(p=>p.id===supplierId);
  useEffect(()=>{if(selectedSupplier?.stateCode)setPlaceOfSupply(selectedSupplier.stateCode);else if(businessState)setPlaceOfSupply(businessState);},[selectedSupplier,businessState]);

  const preview=useMemo(()=>{
    try{
      const lines=items.map(line=>{
        const product=products.find(p=>p.id===line.productId);
        return {description:product?.name||"",quantity:Number(line.quantity),unitPrice:Number(line.unitPrice===""?product?.purchasePrice||0:line.unitPrice),discountAmount:Number(line.discountAmount||0),gstRate:Number(product?.gstRate||0),productId:product?.id||null,hsnSac:product?.hsnSac||null,unit:product?.unit||"pcs"};
      }).filter(x=>x.description);
      if(!lines.length||!businessState||!placeOfSupply)return null;
      return calculateGstInvoice(lines,businessState,placeOfSupply);
    }catch{return null;}
  },[items,products,businessState,placeOfSupply]);

  function updateLine(index:number,changes:Partial<Line>){setItems(current=>current.map((line,i)=>i===index?{...line,...changes}:line));}
  async function createBill(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setSaving(true);setError("");setNotice("");
    try{
      if(!supplierId)throw new Error("Add a supplier before creating a purchase bill.");
      if(!businessState)throw new Error("Set your business state in settings first.");
      const response=await fetch(`${base}/invoices`,{
        method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          type:"purchase_bill",partyId:supplierId,issueDate,dueDate,placeOfSupplyStateCode:placeOfSupply,notes,
          items:items.map(line=>{
            const product=products.find(p=>p.id===line.productId);
            if(!product)throw new Error("Choose a product for every purchase line.");
            return {productId:product.id,quantity:Number(line.quantity),unitPrice:line.unitPrice===""?undefined:Number(line.unitPrice),discountAmount:Number(line.discountAmount||0)};
          }),
        }),
      });
      const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not create purchase bill.");
      setNotice(`Draft ${data.invoice.documentNumber} created for ${rupees(Number(data.invoice.grandTotal))}.`);
      setOpen(false);setItems([{productId:"",quantity:"1",unitPrice:"",discountAmount:"0"}]);setNotes("");setDueDate("");await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not create purchase bill.");}
    finally{setSaving(false);}
  }

  async function postBill(bill:Bill){
    if(!window.confirm(`Post ${bill.documentNumber}? This updates supplier payables, stock and accounting ledgers.`))return;
    setPosting(bill.id);setError("");setNotice("");
    try{
      const response=await fetch(`${base}/invoices/${bill.id}/post`,{method:"POST",credentials:"same-origin"});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not post purchase bill.");
      setNotice(`${data.invoice.documentNumber} posted. Journal entry: ${data.journalNumber}.`);await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not post purchase bill.");}
    finally{setPosting("");}
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">Purchasing workspace</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Purchase bills</h1><p className="mt-1 text-sm text-slate-500">Record supplier bills, calculate input GST and post inventory/payables.</p></div><button onClick={()=>{setError("");setOpen(true);}} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"><FilePlus2 size={17}/>New purchase bill</button></div>
    {notice&&<div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><span className="flex items-center gap-2"><CheckCircle2 size={16}/>{notice}</span></div>}
    {error&&!open&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    <div className="grid gap-3 sm:grid-cols-3">{[["Bills",bills.length],["Drafts",bills.filter(x=>x.status==="draft").length],["Posted",bills.filter(x=>x.status!=="draft").length]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{loading?"—":value}</p></div>)}</div>
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold text-slate-900">Supplier bills</h2><p className="mt-1 text-xs text-slate-500">Posted bills update inventory and accounts payable.</p></div><button onClick={load} disabled={loading} aria-label="Refresh bills" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><RefreshCw size={16}/></button></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["Bill","Supplier","Date","Due","Total","Status","Action"].map(x=><th key={x} className="px-4 py-3 font-semibold">{x}</th>)}</tr></thead><tbody>
        {loading?<tr><td colSpan={7} className="px-4 py-12 text-center text-slate-400"><LoaderCircle size={18} className="mx-auto animate-spin"/></td></tr>
        :bills.length===0?<tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">No purchase bills yet.</td></tr>
        :bills.map(b=><tr key={b.id} className="border-t border-slate-100"><td className="px-4 py-3.5 font-semibold">{b.documentNumber}</td><td className="px-4 py-3.5">{b.partyName}</td><td className="px-4 py-3.5 text-slate-500">{b.issueDate}</td><td className="px-4 py-3.5 text-slate-500">{b.dueDate||"—"}</td><td className="px-4 py-3.5 font-semibold tabular-nums">{rupees(Number(b.grandTotal))}</td><td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-xs capitalize ${b.status==="posted"?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700"}`}>{b.status}</span></td><td className="px-4 py-3.5">{b.status==="draft"?<button disabled={posting===b.id} onClick={()=>postBill(b)} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 disabled:opacity-50">{posting===b.id?<LoaderCircle size={13} className="animate-spin"/>:<Send size={13}/>}Post</button>:<span className="text-xs text-slate-400">In ledger</span>}</td></tr>)}
      </tbody></table></div>
    </div>
    {open&&<div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-3 sm:p-6"><section role="dialog" aria-modal="true" aria-labelledby="purchase-dialog-title" className="my-6 w-full max-w-4xl rounded-2xl bg-white shadow-2xl">
      <div className="border-b border-slate-100 p-5"><h2 id="purchase-dialog-title" className="text-lg font-bold text-slate-900">Create purchase bill</h2><p className="mt-1 text-xs text-slate-500">Draft first; posting creates inventory, input-GST and supplier ledger entries.</p></div>
      <form onSubmit={createBill} className="space-y-5 p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="lg:col-span-2"><span className="mb-1.5 block text-sm font-medium">Supplier</span><select required value={supplierId} onChange={e=>setSupplierId(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="">Choose supplier</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.displayName}</option>)}</select></label>
          <label><span className="mb-1.5 block text-sm font-medium">Bill date</span><input required type="date" value={issueDate} onChange={e=>setIssueDate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
          <label><span className="mb-1.5 block text-sm font-medium">Due date</span><input type="date" min={issueDate} value={dueDate} onChange={e=>setDueDate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
          <label><span className="mb-1.5 block text-sm font-medium">Place of supply</span><input required maxLength={2} pattern="\d{2}" value={placeOfSupply} onChange={e=>setPlaceOfSupply(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" placeholder="State code"/></label>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["Product","Qty","Unit cost (₹)","Discount (₹)","GST","Line total",""].map(x=><th key={x} className="px-3 py-3 font-semibold">{x}</th>)}</tr></thead><tbody>
          {items.map((line,index)=>{const product=products.find(p=>p.id===line.productId);const qty=Number(line.quantity||0);const price=Number(line.unitPrice===""?product?.purchasePrice||0:line.unitPrice);const taxable=Math.max(0,qty*price-Number(line.discountAmount||0));return <tr key={index} className="border-t border-slate-100"><td className="w-[38%] px-3 py-2"><select required value={line.productId} onChange={e=>updateLine(index,{productId:e.target.value,unitPrice:""})} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2"><option value="">Select product/service</option>{products.map(p=><option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}</select></td><td className="w-24 px-2 py-2"><input required type="number" min="0.0001" step="0.0001" value={line.quantity} onChange={e=>updateLine(index,{quantity:e.target.value})} className="w-full rounded-lg border border-slate-200 px-2 py-2"/></td><td className="w-32 px-2 py-2"><input required type="number" min="0" step="0.01" value={line.unitPrice===""?(product?.purchasePrice||""):line.unitPrice} onChange={e=>updateLine(index,{unitPrice:e.target.value})} className="w-full rounded-lg border border-slate-200 px-2 py-2"/></td><td className="w-28 px-2 py-2"><input type="number" min="0" step="0.01" value={line.discountAmount} onChange={e=>updateLine(index,{discountAmount:e.target.value})} className="w-full rounded-lg border border-slate-200 px-2 py-2"/></td><td className="px-2 py-2 text-slate-500">{product?Number(product.gstRate)+"%":"—"}</td><td className="px-3 py-2 font-medium">{product?rupees(taxable*(1+Number(product.gstRate)/100)):"—"}</td><td className="px-2 py-2"><button type="button" disabled={items.length===1} onClick={()=>setItems(current=>current.filter((_,i)=>i!==index))} aria-label="Remove item" className="rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"><Trash2 size={15}/></button></td></tr>;})}
        </tbody></table></div>
        <button type="button" onClick={()=>setItems(current=>[...current,{productId:"",quantity:"1",unitPrice:"",discountAmount:"0"}])} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600"><Plus size={15}/>Add line</button>
        <label className="block"><span className="mb-1.5 block text-sm font-medium">Notes</span><textarea rows={2} maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">{preview?<div className="ml-auto max-w-sm space-y-2 text-sm"><div className="flex justify-between text-slate-500"><span>Taxable value</span><span>{rupees(Number(preview.taxableTotal))}</span></div>{preview.cgstTotal!=="0.00"&&<><div className="flex justify-between text-slate-500"><span>Input CGST</span><span>{rupees(Number(preview.cgstTotal))}</span></div><div className="flex justify-between text-slate-500"><span>Input SGST</span><span>{rupees(Number(preview.sgstTotal))}</span></div></>}{preview.igstTotal!=="0.00"&&<div className="flex justify-between text-slate-500"><span>Input IGST</span><span>{rupees(Number(preview.igstTotal))}</span></div>}<div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold"><span>Bill total</span><span>{rupees(Number(preview.grandTotal))}</span></div></div>:<p className="text-sm text-slate-500">Choose products and place of supply to preview input GST.</p>}</div>
        {error&&<p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={()=>setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm text-slate-600">Cancel</button><button disabled={saving||!preview||!suppliers.length||!products.length} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving&&<LoaderCircle size={15} className="animate-spin"/>}Create purchase draft</button></div>
      </form>
    </section></div>}
  </div>;
}
