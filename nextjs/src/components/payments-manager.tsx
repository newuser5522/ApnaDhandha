"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, CirclePlus, LoaderCircle, RefreshCw, WalletCards } from "lucide-react";

type DocumentRow={id:string;documentNumber:string;issueDate:string;dueDate:string|null;status:string;grandTotal:string;amountPaid:string;partyId:string;partyName:string};
type PaymentRow={id:string;direction:string;amount:string;paymentDate:string;method:string;reference:string|null;partyName:string;documentNumber:string|null};

const rupees=(value:number)=>"₹"+value.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});

export function PaymentsManager({orgSlug}:{orgSlug:string}){
  const base=`/api/workspaces/${encodeURIComponent(orgSlug)}`;
  const [sales,setSales]=useState<DocumentRow[]>([]);
  const [purchases,setPurchases]=useState<DocumentRow[]>([]);
  const [payments,setPayments]=useState<PaymentRow[]>([]);
  const [loading,setLoading]=useState(true);
  const [open,setOpen]=useState(false);
  const [saving,setSaving]=useState(false);
  const [direction,setDirection]=useState<"receipt"|"payment">("receipt");
  const [invoiceId,setInvoiceId]=useState("");
  const [amount,setAmount]=useState("");
  const [paymentDate,setPaymentDate]=useState(new Date().toISOString().slice(0,10));
  const [method,setMethod]=useState("bank_transfer");
  const [reference,setReference]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const [salesRes,purchaseRes,paymentRes]=await Promise.all([
        fetch(`${base}/invoices?type=sales_invoice`,{cache:"no-store"}),
        fetch(`${base}/invoices?type=purchase_bill`,{cache:"no-store"}),
        fetch(`${base}/payments`,{cache:"no-store"}),
      ]);
      const [salesData,purchaseData,paymentData]=await Promise.all([salesRes.json(),purchaseRes.json(),paymentRes.json()]);
      if(!salesRes.ok||!purchaseRes.ok||!paymentRes.ok)throw new Error(salesData.error||purchaseData.error||paymentData.error||"Could not load finance data.");
      setSales(salesData.invoices||[]);setPurchases(purchaseData.invoices||[]);setPayments(paymentData.payments||[]);
    }catch(e){setError(e instanceof Error?e.message:"Could not load finance data.");}
    finally{setLoading(false);}
  },[base]);
  useEffect(()=>{load();},[load]);

  const documents=(direction==="receipt"?sales:purchases).filter(d=>(d.status==="posted"||d.status==="partially_paid")&&Number(d.grandTotal)>Number(d.amountPaid));
  const selected=documents.find(d=>d.id===invoiceId);
  const setMode=(mode:"receipt"|"payment")=>{setDirection(mode);setInvoiceId("");setAmount("");setError("");};
  const openDialog=()=>{setMode("receipt");setOpen(true);};

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setSaving(true);setError("");setNotice("");
    try{
      const response=await fetch(`${base}/payments`,{
        method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({direction,invoiceId,amount:Number(amount),paymentDate,method,reference}),
      });
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Could not save payment.");
      setNotice(`${direction==="receipt"?"Receipt":"Payment"} saved for ${result.documentNumber}. Outstanding: ${rupees(Number(result.outstanding))}. Journal ${result.journalNumber}.`);
      setOpen(false);setAmount("");setReference("");await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not save payment.");}
    finally{setSaving(false);}
  }

  const receipts=payments.filter(p=>p.direction==="receipt").reduce((sum,p)=>sum+Number(p.amount),0);
  const paymentsOut=payments.filter(p=>p.direction==="payment").reduce((sum,p)=>sum+Number(p.amount),0);
  const totalOutstanding=sales.filter(d=>d.status==="posted"||d.status==="partially_paid").reduce((sum,d)=>sum+Math.max(0,Number(d.grandTotal)-Number(d.amountPaid)),0);

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">Finance workspace</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Payments & collections</h1><p className="mt-1 text-sm text-slate-500">Record customer receipts and supplier payments against posted documents.</p></div><button onClick={openDialog} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"><CirclePlus size={17}/>Record payment</button></div>
    {notice&&<div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
    {error&&!open&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    <section className="grid gap-3 sm:grid-cols-3">
      {[["Customer receipts",receipts],["Supplier payments",paymentsOut],["Open customer balance",totalOutstanding]].map(([label,value])=><div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{loading?"—":rupees(Number(value))}</p></div>)}
    </section>
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold text-slate-900">Payment register</h2><p className="mt-1 text-xs text-slate-500">Each payment is allocated and posted to cash/bank and party control accounts.</p></div><button onClick={load} disabled={loading} aria-label="Refresh" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><RefreshCw size={16}/></button></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["Date","Type","Party","Document","Method","Reference","Amount"].map(h=><th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead><tbody>
        {loading?<tr><td colSpan={7} className="px-4 py-12 text-center text-slate-400"><LoaderCircle size={18} className="mx-auto animate-spin"/></td></tr>
        :payments.length===0?<tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">No payments recorded yet.</td></tr>
        :payments.map(p=><tr key={p.id} className="border-t border-slate-100"><td className="px-4 py-3.5 text-slate-500">{p.paymentDate}</td><td className="px-4 py-3.5"><span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${p.direction==="receipt"?"bg-emerald-50 text-emerald-700":"bg-blue-50 text-blue-700"}`}>{p.direction==="receipt"?<ArrowDownLeft size={12}/>:<ArrowUpRight size={12}/ >}{p.direction==="receipt"?"Receipt":"Payment"}</span></td><td className="px-4 py-3.5">{p.partyName}</td><td className="px-4 py-3.5">{p.documentNumber||"—"}</td><td className="px-4 py-3.5 capitalize text-slate-500">{p.method.replace("_"," ")}</td><td className="px-4 py-3.5 text-slate-500">{p.reference||"—"}</td><td className="px-4 py-3.5 font-semibold tabular-nums">{rupees(Number(p.amount))}</td></tr>)}
      </tbody></table></div>
    </div>
    {open&&<div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4"><section role="dialog" aria-modal="true" aria-labelledby="payment-title" className="my-6 w-full max-w-xl rounded-2xl bg-white shadow-2xl">
      <div className="border-b border-slate-100 p-5"><div className="flex items-center gap-2"><WalletCards size={19} className="text-indigo-600"/><h2 id="payment-title" className="text-lg font-bold text-slate-900">Record payment</h2></div><p className="mt-1 text-xs text-slate-500">Payment posting is atomic with document allocation and accounting.</p></div>
      <form onSubmit={save} className="grid gap-4 p-5">
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1"><button type="button" onClick={()=>setMode("receipt")} className={`rounded-md px-3 py-2 text-sm font-semibold ${direction==="receipt"?"bg-white text-emerald-700 shadow-sm":"text-slate-500"}`}>Customer receipt</button><button type="button" onClick={()=>setMode("payment")} className={`rounded-md px-3 py-2 text-sm font-semibold ${direction==="payment"?"bg-white text-indigo-700 shadow-sm":"text-slate-500"}`}>Supplier payment</button></div>
        <label><span className="mb-1.5 block text-sm font-medium text-slate-700">{direction==="receipt"?"Posted sales invoice":"Posted purchase bill"}</span><select required value={invoiceId} onChange={e=>{setInvoiceId(e.target.value);setAmount("");}} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="">Choose document</option>{documents.map(d=><option key={d.id} value={d.id}>{d.documentNumber} · {d.partyName} · Due {rupees(Number(d.grandTotal)-Number(d.amountPaid))}</option>)}</select></label>
        {selected&&<div className="rounded-lg bg-slate-50 p-3 text-sm"><div className="flex justify-between text-slate-500"><span>Document total</span><span>{rupees(Number(selected.grandTotal))}</span></div><div className="mt-1 flex justify-between text-slate-500"><span>Already paid</span><span>{rupees(Number(selected.amountPaid))}</span></div><div className="mt-2 flex justify-between border-t border-slate-200 pt-2 font-semibold"><span>Outstanding</span><span>{rupees(Number(selected.grandTotal)-Number(selected.amountPaid))}</span></div></div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Amount (₹)</span><input required type="number" min="0.01" max={selected?Number(selected.grandTotal)-Number(selected.amountPaid):undefined} step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
          <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Payment date</span><input required type="date" value={paymentDate} onChange={e=>setPaymentDate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"/></label>
          <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Method</span><select value={method} onChange={e=>setMethod(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="bank_transfer">Bank transfer</option><option value="upi">UPI</option><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="card">Card</option><option value="other">Other</option></select></label>
          <label><span className="mb-1.5 block text-sm font-medium text-slate-700">Reference</span><input value={reference} onChange={e=>setReference(e.target.value)} maxLength={120} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" placeholder="UTR / transaction ID"/></label>
        </div>
        {error&&<p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
        {!documents.length&&<p className="rounded-lg bg-amber-50 px-3 py-2.5 text-xs text-amber-800">No posted documents with an outstanding balance are available for this payment type.</p>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={()=>setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm text-slate-600">Cancel</button><button disabled={saving||!selected} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving&&<LoaderCircle size={15} className="animate-spin"/>}Save payment</button></div>
      </form>
    </section></div>}
  </div>;
}
