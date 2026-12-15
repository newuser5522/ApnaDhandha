"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, FileCheck2, FilePlus2, LoaderCircle, Pencil, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import { calculateGstInvoice } from "@/lib/gst";

type Party = { id:string; displayName:string; kind:string; stateCode:string|null };
type Product = { id:string; sku:string; name:string; kind:string; unit:string; hsnSac:string|null; gstRate:string; salePrice:string; purchasePrice:string; trackInventory:boolean };
type Invoice = { id:string; documentNumber:string; issueDate:string; dueDate:string|null; status:string; grandTotal:string; amountPaid:string; partyId:string; partyName:string; convertedInvoiceId?:string|null; convertedInvoiceNumber?:string|null };
type Line = { productId:string; quantity:string; unitPrice:string; discountAmount:string };

const rupees=(value:number)=>"₹"+value.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});

export function SalesManager({orgSlug}:{orgSlug:string}) {
  const base=`/api/workspaces/${encodeURIComponent(orgSlug)}`;
  const [parties,setParties]=useState<Party[]>([]);
  const [products,setProducts]=useState<Product[]>([]);
  const [invoices,setInvoices]=useState<Invoice[]>([]);
  const [quotations,setQuotations]=useState<Invoice[]>([]);
  const [activeDocument,setActiveDocument]=useState<"sales_invoice"|"quotation">("sales_invoice");
  const [businessState,setBusinessState]=useState("24");
  const [loading,setLoading]=useState(true);
  const [loadingQuotation,setLoadingQuotation]=useState("");
  const [saving,setSaving]=useState(false);
  const [posting,setPosting]=useState("");
  const [converting,setConverting]=useState("");
  const [open,setOpen]=useState(false);
  const [editingQuotationId,setEditingQuotationId]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [partyId,setPartyId]=useState("");
  const [issueDate,setIssueDate]=useState(new Date().toISOString().slice(0,10));
  const [dueDate,setDueDate]=useState("");
  const [placeOfSupply,setPlaceOfSupply]=useState("");
  const [notes,setNotes]=useState("");
  const [items,setItems]=useState<Line[]>([{productId:"",quantity:"1",unitPrice:"",discountAmount:"0"}]);
  const preservePlaceOfSupply=useRef(false);

  const load=useCallback(async()=>{
    setLoading(true);
    setError("");
    try{
      const [partyResponse,productResponse,invoiceResponse,quotationResponse,profileResponse]=await Promise.all([
        fetch(`${base}/parties?kind=customer`,{cache:"no-store"}),
        fetch(`${base}/products`,{cache:"no-store"}),
        fetch(`${base}/invoices?type=sales_invoice`,{cache:"no-store"}),
        fetch(`${base}/invoices?type=quotation`,{cache:"no-store"}),
        fetch(`${base}/profile`,{cache:"no-store"}),
      ]);
      const [partyData,productData,invoiceData,quotationData,profileData]=await Promise.all([
        partyResponse.json(),productResponse.json(),invoiceResponse.json(),quotationResponse.json(),profileResponse.json()
      ]);
      for(const [response,data] of [[partyResponse,partyData],[productResponse,productData],[invoiceResponse,invoiceData],[quotationResponse,quotationData],[profileResponse,profileData]] as const){
        if(!response.ok) throw new Error(data.error||"Could not load sales workspace.");
      }
      setParties(partyData.parties||[]);
      setProducts(productData.products||[]);
      setInvoices(invoiceData.invoices||[]);
      setQuotations(quotationData.invoices||[]);
      setBusinessState(profileData.organization?.stateCode||"");
      setPartyId(current=>current||partyData.parties?.[0]?.id||"");
    }catch(e){setError(e instanceof Error?e.message:"Could not load sales workspace.");}
    finally{setLoading(false);}
  },[base]);
  useEffect(()=>{load();},[load]);

  const selectedParty=parties.find(p=>p.id===partyId);
  useEffect(()=>{
    if(preservePlaceOfSupply.current){preservePlaceOfSupply.current=false;return;}
    if(selectedParty?.stateCode)setPlaceOfSupply(selectedParty.stateCode);
    else if(businessState)setPlaceOfSupply(businessState);
  },[selectedParty,businessState]);

  const preview=useMemo(()=>{
    try{
      const lines=items.map(line=>{
        const product=products.find(p=>p.id===line.productId);
        return {
          description:product?.name||"",
          quantity:Number(line.quantity),
          unitPrice:line.unitPrice===""?Number(product?.salePrice||0):Number(line.unitPrice),
          discountAmount:Number(line.discountAmount||0),
          gstRate:Number(product?.gstRate||0),
          productId:product?.id||null,
          hsnSac:product?.hsnSac||null,
          unit:product?.unit||"pcs",
        };
      }).filter(x=>x.description);
      if(!lines.length||!businessState||!placeOfSupply)return null;
      return calculateGstInvoice(lines,businessState,placeOfSupply);
    }catch{return null;}
  },[items,products,businessState,placeOfSupply]);

  function updateLine(index:number,changes:Partial<Line>){
    setItems(current=>current.map((line,i)=>i===index?{...line,...changes}:line));
  }

  function openNewDocument(){
    setEditingQuotationId("");
    setIssueDate(new Date().toISOString().slice(0,10));
    setDueDate("");
    setNotes("");
    setItems([{productId:"",quantity:"1",unitPrice:"",discountAmount:"0"}]);
    setError("");
    setOpen(true);
  }

  async function editQuotation(quotation:Invoice){
    setLoadingQuotation(quotation.id);setError("");setNotice("");
    try{
      const response=await fetch(`${base}/invoices/${quotation.id}`,{cache:"no-store"});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Could not load quotation.");
      preservePlaceOfSupply.current=quotation.partyId!==partyId;
      setEditingQuotationId(quotation.id);
      setPartyId(result.quotation.partyId);
      setIssueDate(result.quotation.issueDate);
      setDueDate(result.quotation.dueDate||"");
      setPlaceOfSupply(result.quotation.placeOfSupplyStateCode||businessState);
      setNotes(result.quotation.notes||"");
      setItems(result.items.map((item:Record<string,string|null>)=>({
        productId:item.productId||"",
        quantity:String(item.quantity||"1"),
        unitPrice:String(item.unitPrice||""),
        discountAmount:String(item.discountAmount||"0"),
      })));
      setOpen(true);
    }catch(e){setError(e instanceof Error?e.message:"Could not load quotation.");}
    finally{setLoadingQuotation("");}
  }

  async function saveDocument(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setSaving(true);setError("");setNotice("");
    try{
      if(!partyId)throw new Error("Add a customer before creating this document.");
      if(!businessState)throw new Error("Set your business state in settings first.");
      const payload={
        type:activeDocument,partyId,issueDate,dueDate,placeOfSupplyStateCode:placeOfSupply,notes,
        items:items.map(line=>{
          const product=products.find(p=>p.id===line.productId);
          if(!product)throw new Error("Choose a product for each line.");
          return {productId:product.id,quantity:Number(line.quantity),unitPrice:line.unitPrice===""?undefined:Number(line.unitPrice),discountAmount:Number(line.discountAmount||0)};
        }),
      };
      const url=editingQuotationId?`${base}/invoices/${editingQuotationId}`:`${base}/invoices`;
      const response=await fetch(url,{
        method:editingQuotationId?"PATCH":"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload),
        credentials:"same-origin",
      });
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Could not save document.");
      const document=result.invoice||result.quotation;
      setNotice(`${activeDocument==="quotation"?"Quotation":"Draft"} ${document.documentNumber} ${editingQuotationId?"updated":"created"} for ${rupees(Number(document.grandTotal))}.`);
      setOpen(false);
      setEditingQuotationId("");
      setItems([{productId:"",quantity:"1",unitPrice:"",discountAmount:"0"}]);
      setNotes("");setDueDate("");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not save document.");}
    finally{setSaving(false);}
  }

  async function convertQuotation(quotation:Invoice){
    if(!window.confirm(`Convert ${quotation.documentNumber} to a draft invoice? The quotation will no longer be editable.`))return;
    setConverting(quotation.id);setError("");setNotice("");
    try{
      const response=await fetch(`${base}/invoices/${quotation.id}/convert`,{method:"POST",credentials:"same-origin"});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Could not convert quotation.");
      setActiveDocument("sales_invoice");
      setNotice(`${quotation.documentNumber} converted to draft invoice ${result.invoice.documentNumber}. Review and post it when ready.`);
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not convert quotation.");}
    finally{setConverting("");}
  }

  async function postInvoice(invoice:Invoice){
    if(!window.confirm(`Post ${invoice.documentNumber}? This creates accounting and stock ledger entries and cannot be edited as a draft afterward.`))return;
    setPosting(invoice.id);setError("");setNotice("");
    try{
      const response=await fetch(`${base}/invoices/${invoice.id}/post`,{method:"POST",credentials:"same-origin"});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Could not post invoice.");
      setNotice(`${result.invoice.documentNumber} posted. Journal entry: ${result.journalNumber}.`);
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not post invoice.");}
    finally{setPosting("");}
  }

  const documents=activeDocument==="quotation"?quotations:invoices;
  const drafts=documents.filter(x=>x.status==="draft").length;
  const completed=activeDocument==="quotation"
    ?quotations.filter(x=>x.convertedInvoiceId).length
    :invoices.filter(x=>x.status!=="draft").length;
  const documentLabel=activeDocument==="quotation"?"quotation":"invoice";

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-sm text-slate-500">Sales workspace</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Sales</h1><p className="mt-1 text-sm text-slate-500">Prepare quotations, convert them to invoices, and manage posting.</p></div>
      <button onClick={openNewDocument} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"><FilePlus2 size={17}/>New {documentLabel}</button>
    </div>
    {notice&&<div role="status" className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><span className="flex items-center gap-2"><CheckCircle2 size={16}/>{notice}</span><button onClick={()=>setNotice("")}>Dismiss</button></div>}
    {error&&!open&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    <div role="tablist" aria-label="Sales documents" className="flex gap-2 border-b border-slate-200">
      {([["sales_invoice","Invoices"],["quotation","Quotations"]] as const).map(([type,label])=><button
        key={type}
        role="tab"
        aria-selected={activeDocument===type}
        onClick={()=>{setActiveDocument(type);setError("");setNotice("");}}
        className={`border-b-2 px-4 py-2.5 text-sm font-semibold ${activeDocument===type?"border-indigo-600 text-indigo-700":"border-transparent text-slate-500 hover:text-slate-700"}`}
      >{label}</button>)}
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      {[["Total "+(activeDocument==="quotation"?"quotations":"invoices"),documents.length],["Drafts",drafts],[activeDocument==="quotation"?"Converted":"Posted",completed]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{loading?"—":value}</p></div>)}
    </div>
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold text-slate-900">All {activeDocument==="quotation"?"quotations":"invoices"}</h2><p className="mt-1 text-xs text-slate-500">{activeDocument==="quotation"?"Edit draft quotations, then convert them into draft invoices.":"Only posted invoices affect accounting reports."}</p></div><button onClick={load} disabled={loading} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Refresh"><RefreshCw size={16}/></button></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500"><tr>{[activeDocument==="quotation"?"Quotation":"Invoice","Customer","Date",activeDocument==="quotation"?"Valid until":"Due date","Total","Status","Action"].map(h=><th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody>
          {loading?<tr><td colSpan={7} className="px-4 py-12 text-center text-slate-400"><LoaderCircle size={18} className="mx-auto animate-spin"/></td></tr>
          :documents.length===0?<tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">No {activeDocument==="quotation"?"quotations":"invoices"} yet. Create your first {activeDocument==="quotation"?"quotation":"GST invoice"}.</td></tr>
          :documents.map(document=><tr key={document.id} className="border-t border-slate-100">
            <td className="px-4 py-3.5 font-semibold text-slate-800">{document.documentNumber}</td>
            <td className="px-4 py-3.5 text-slate-600">{document.partyName}</td>
            <td className="px-4 py-3.5 text-slate-500">{document.issueDate}</td>
            <td className="px-4 py-3.5 text-slate-500">{document.dueDate||"—"}</td>
            <td className="px-4 py-3.5 font-medium tabular-nums">{rupees(Number(document.grandTotal))}</td>
            <td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-xs capitalize ${document.status==="posted"||document.convertedInvoiceId?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700"}`}>{document.convertedInvoiceNumber?"converted":document.status}</span></td>
            <td className="px-4 py-3.5">{activeDocument==="quotation"
              ?document.convertedInvoiceNumber?<span className="text-xs text-emerald-700">Invoice {document.convertedInvoiceNumber}</span>
                :document.status==="draft"?<div className="flex gap-2">
                  <button disabled={loadingQuotation===document.id||Boolean(converting)} onClick={()=>editQuotation(document)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{loadingQuotation===document.id?<LoaderCircle size={13} className="animate-spin"/>:<Pencil size={13}/>}Edit</button>
                  <button disabled={converting===document.id||Boolean(loadingQuotation)} onClick={()=>convertQuotation(document)} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{converting===document.id?<LoaderCircle size={13} className="animate-spin"/>:<FileCheck2 size={13}/>}Convert</button>
                </div>:<span className="text-xs text-slate-400">{document.status}</span>
              :document.status==="draft"?<button disabled={posting===document.id} onClick={()=>postInvoice(document)} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{posting===document.id?<LoaderCircle size={13} className="animate-spin"/>:<Send size={13}/>}Post</button>:<span className="text-xs text-slate-400">In ledger</span>}
            </td>
          </tr>)}
        </tbody>
      </table></div>
    </div>

    {open&&<div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-3 sm:p-6">
      <section role="dialog" aria-modal="true" aria-labelledby="invoice-dialog-title" className="my-6 w-full max-w-4xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 p-5"><div><h2 id="invoice-dialog-title" className="text-lg font-bold text-slate-900">{editingQuotationId?"Edit quotation":activeDocument==="quotation"?"Create quotation":"Create sales invoice"}</h2><p className="mt-1 text-xs text-slate-500">{activeDocument==="quotation"?"Quotation drafts can be edited until they are converted.":"This creates a draft. Posting is a separate confirmation."}</p></div><button onClick={()=>setOpen(false)} className="rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100">Close</button></div>
        <form onSubmit={saveDocument} className="space-y-5 p-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="lg:col-span-2"><span className="mb-1.5 block text-sm font-medium text-slate-700">Customer</span><select required value={partyId} onChange={e=>setPartyId(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="">Select customer</option>{parties.map(p=><option value={p.id} key={p.id}>{p.displayName}</option>)}</select></label>
            <label><span className="mb-1.5 block text-sm font-medium text-slate-700">{activeDocument==="quotation"?"Quotation date":"Invoice date"}</span><input required type="date" value={issueDate} onChange={e=>setIssueDate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
            <label><span className="mb-1.5 block text-sm font-medium text-slate-700">{activeDocument==="quotation"?"Valid until":"Due date"}</span><input type="date" min={issueDate} value={dueDate} onChange={e=>setDueDate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
            <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Place of supply</span><input required maxLength={2} pattern="\d{2}" value={placeOfSupply} onChange={e=>setPlaceOfSupply(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" placeholder="State code"/></label>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr>{["Product","Qty","Unit price (₹)","Discount (₹)","GST","Line total",""].map(h=><th key={h} className="px-3 py-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody>{items.map((line,index)=>{
                const product=products.find(p=>p.id===line.productId);
                const qty=Number(line.quantity||0),price=Number(line.unitPrice===""?product?.salePrice||0:line.unitPrice),discount=Number(line.discountAmount||0);
                const taxable=Math.max(0,qty*price-discount);
                const lineTotal=taxable*(1+Number(product?.gstRate||0)/100);
                return <tr key={index} className="border-t border-slate-100">
                  <td className="w-[34%] px-3 py-2"><select required value={line.productId} onChange={e=>updateLine(index,{productId:e.target.value,unitPrice:""})} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2"><option value="">Select product</option>{products.map(p=><option key={p.id} value={p.id}>{p.sku} — {p.name}</option>)}</select></td>
                  <td className="w-24 px-2 py-2"><input required min="0.0001" step="0.0001" type="number" value={line.quantity} onChange={e=>updateLine(index,{quantity:e.target.value})} className="w-full rounded-lg border border-slate-200 px-2 py-2"/></td>
                  <td className="w-32 px-2 py-2"><input required min="0" step="0.01" type="number" value={line.unitPrice===""?(product?.salePrice||""):line.unitPrice} onChange={e=>updateLine(index,{unitPrice:e.target.value})} className="w-full rounded-lg border border-slate-200 px-2 py-2"/></td>
                  <td className="w-28 px-2 py-2"><input min="0" step="0.01" type="number" value={line.discountAmount} onChange={e=>updateLine(index,{discountAmount:e.target.value})} className="w-full rounded-lg border border-slate-200 px-2 py-2"/></td>
                  <td className="px-2 py-2 text-slate-500">{product?Number(product.gstRate)+"%":"—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-medium">{product?rupees(lineTotal):"—"}</td>
                  <td className="px-2 py-2"><button type="button" disabled={items.length===1} onClick={()=>setItems(current=>current.filter((_,i)=>i!==index))} className="rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30" aria-label="Remove line"><Trash2 size={15}/></button></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
          <button type="button" onClick={()=>setItems(current=>[...current,{productId:"",quantity:"1",unitPrice:"",discountAmount:"0"}])} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"><Plus size={15}/>Add line item</button>

          <label className="block"><span className="mb-1.5 block text-sm font-medium text-slate-700">Notes (optional)</span><textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={2} maxLength={2000} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" placeholder="Payment terms, delivery details..."/></label>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            {preview?<div className="ml-auto max-w-sm space-y-2 text-sm">
              <div className="flex justify-between text-slate-500"><span>Subtotal</span><span>{rupees(Number(preview.subtotal))}</span></div>
              <div className="flex justify-between text-slate-500"><span>Discount</span><span>−{rupees(Number(preview.discountTotal))}</span></div>
              <div className="flex justify-between text-slate-500"><span>Taxable value</span><span>{rupees(Number(preview.taxableTotal))}</span></div>
              {preview.cgstTotal!=="0.00"&&<><div className="flex justify-between text-slate-500"><span>CGST</span><span>{rupees(Number(preview.cgstTotal))}</span></div><div className="flex justify-between text-slate-500"><span>SGST</span><span>{rupees(Number(preview.sgstTotal))}</span></div></>}
              {preview.igstTotal!=="0.00"&&<div className="flex justify-between text-slate-500"><span>IGST</span><span>{rupees(Number(preview.igstTotal))}</span></div>}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900"><span>{activeDocument==="quotation"?"Quotation total":"Invoice total"}</span><span>{rupees(Number(preview.grandTotal))}</span></div>
            </div>:<p className="text-sm text-slate-500">Select a product and place of supply to preview GST totals.</p>}
          </div>
          {error&&<p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={()=>{setOpen(false);setEditingQuotationId("");}} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600">Cancel</button><button disabled={saving||!preview||parties.length===0||products.length===0} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving?<LoaderCircle size={16} className="animate-spin"/>:<ArrowRight size={16}/>} {editingQuotationId?"Save changes":activeDocument==="quotation"?"Save quotation":"Create draft"}</button></div>
        </form>
      </section>
    </div>}
  </div>;
}
