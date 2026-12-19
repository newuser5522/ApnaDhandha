import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { accounts, auditLogs, invoices, journalEntries, journalLines, parties, paymentAllocations, payments } from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canWriteBusinessData, workspaceForModuleRequest } from "@/lib/workspace-api";

export const runtime="nodejs";
export const dynamic="force-dynamic";
type RouteContext={params:Promise<{orgSlug:string}>};
const fy=(date:string)=>{const [y,m]=date.split("-").map(Number);const s=m>=4?y:y-1;return `${s}-${String(s+1).slice(-2)}`;};

export async function GET(_request:Request,{params}:RouteContext){
  const {orgSlug}=await params;
  const member=await workspaceForModuleRequest(orgSlug, "finance");
  if(!member)return jsonError("Workspace not found or access denied.",404);
  const rows=await db.select({
    id:payments.id,direction:payments.direction,amount:payments.amount,paymentDate:payments.paymentDate,
    method:payments.method,reference:payments.reference,partyId:payments.partyId,partyName:parties.displayName,
    documentNumber:invoices.documentNumber,
  }).from(payments)
    .innerJoin(parties,and(eq(payments.partyId,parties.id),eq(payments.organizationId,parties.organizationId)))
    .leftJoin(paymentAllocations,and(eq(paymentAllocations.paymentId,payments.id),eq(paymentAllocations.organizationId,payments.organizationId)))
    .leftJoin(invoices,and(eq(paymentAllocations.invoiceId,invoices.id),eq(paymentAllocations.organizationId,invoices.organizationId)))
    .where(eq(payments.organizationId,member.organizationId))
    .orderBy(desc(payments.paymentDate)).limit(500);
  return noStoreJson({payments:rows});
}

export async function POST(request:Request,{params}:RouteContext){
  if(!isSameOriginMutation(request))return jsonError("Request origin rejected.",403);
  const {orgSlug}=await params;
  const member=await workspaceForModuleRequest(orgSlug, "finance");
  if(!member)return jsonError("Workspace not found or access denied.",404);
  if(!canWriteBusinessData(member.role, "finance"))return jsonError("You do not have permission to record payments.",403);
  let body:unknown;try{body=await request.json();}catch{return jsonError("Invalid request body.");}
  if(!body||typeof body!=="object")return jsonError("Invalid request body.");
  const input=body as Record<string,unknown>;
  const invoiceId=typeof input.invoiceId==="string"?input.invoiceId:"";
  const amount=Number(input.amount);
  const direction=input.direction;
  const method=input.method;
  const date=typeof input.paymentDate==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(input.paymentDate)?input.paymentDate:new Date().toISOString().slice(0,10);
  const reference=typeof input.reference==="string"?input.reference.trim().slice(0,120):null;
  const notes=typeof input.notes==="string"?input.notes.trim().slice(0,1000):null;
  if(!invoiceId)return jsonError("Choose an invoice or purchase bill.");
  if(!Number.isFinite(amount)||amount<=0||amount>1_000_000_000)return jsonError("Enter a valid payment amount greater than zero.");
  if(direction!=="receipt"&&direction!=="payment")return jsonError("Choose receipt or supplier payment.");
  if(!["cash","upi","bank_transfer","cheque","card","other"].includes(String(method)))return jsonError("Choose a payment method.");

  try{
    const result=await db.transaction(async tx=>{
      const [invoice]=await tx.select({
        id:invoices.id,partyId:invoices.partyId,type:invoices.type,status:invoices.status,
        grandTotal:invoices.grandTotal,amountPaid:invoices.amountPaid,documentNumber:invoices.documentNumber,
        issueDate:invoices.issueDate,
      }).from(invoices).where(and(eq(invoices.id,invoiceId),eq(invoices.organizationId,member.organizationId))).limit(1).for("update");
      if(!invoice)throw new Error("INVOICE_NOT_FOUND");
      const sales=invoice.type==="sales_invoice";
      const purchase=invoice.type==="purchase_bill";
      if((direction==="receipt"&&!sales)||(direction==="payment"&&!purchase))throw new Error("DIRECTION_MISMATCH");
      if(invoice.status!=="posted"&&invoice.status!=="partially_paid")throw new Error("INVOICE_NOT_POSTED");
      const outstanding=Math.round((Number(invoice.grandTotal)-Number(invoice.amountPaid))*100)/100;
      if(outstanding<=0.009)throw new Error("FULLY_SETTLED");
      const amountPaise=Math.round(amount*100);
      if(amountPaise>Math.round(outstanding*100))throw new Error("OVERPAYMENT");
      const paymentAmount=(amountPaise/100).toFixed(2);
      const [party]=await tx.select({id:parties.id}).from(parties).where(and(
        eq(parties.id,invoice.partyId),eq(parties.organizationId,member.organizationId)
      )).limit(1);
      if(!party)throw new Error("PARTY_NOT_FOUND");

      const cashAccount=method==="cash"?"1000":"1010";
      const requiredCodes=sales?[cashAccount,"1100"]:[cashAccount,"2000"];
      const accountRows=await tx.select({id:accounts.id,code:accounts.code}).from(accounts).where(and(
        eq(accounts.organizationId,member.organizationId),inArray(accounts.code,requiredCodes),eq(accounts.isActive,true)
      ));
      const accountMap=new Map(accountRows.map(row=>[row.code,row.id]));
      if(requiredCodes.some(code=>!accountMap.has(code)))throw new Error("ACCOUNT_MISSING");

      const [payment]=await tx.insert(payments).values({
        organizationId:member.organizationId,partyId:invoice.partyId,direction,amount:paymentAmount,
        paymentDate:date,method:method as typeof payments.method.enumValues[number],
        reference,notes,createdBy:member.userId,
      }).returning({id:payments.id});
      await tx.insert(paymentAllocations).values({
        organizationId:member.organizationId,paymentId:payment.id,invoiceId:invoice.id,amount:paymentAmount,
      });

      const journalId=randomUUID();
      const journalNumber=`JE/${fy(date)}/PAY-${randomBytes(4).toString("hex").toUpperCase()}`;
      const partyAccount=sales?"1100":"2000";
      const lines=sales?[
        {accountId:accountMap.get(cashAccount)!,debit:paymentAmount,credit:"0.00",description:"Cash or bank received"},
        {accountId:accountMap.get(partyAccount)!,debit:"0.00",credit:paymentAmount,description:"Customer receivable cleared"},
      ]:[
        {accountId:accountMap.get(partyAccount)!,debit:paymentAmount,credit:"0.00",description:"Supplier payable cleared"},
        {accountId:accountMap.get(cashAccount)!,debit:"0.00",credit:paymentAmount,description:"Cash or bank paid"},
      ];
      await tx.insert(journalEntries).values({
        id:journalId,organizationId:member.organizationId,entryNumber:journalNumber,entryDate:date,
        memo:`${direction==="receipt"?"Receipt":"Payment"} against ${invoice.documentNumber}`,
        status:"posted",sourceType:"payment",sourceId:payment.id,createdBy:member.userId,postedAt:new Date(),
      });
      await tx.insert(journalLines).values(lines.map(line=>({
        organizationId:member.organizationId,journalEntryId:journalId,...line,
      })));

      const newPaid=(Math.round(Number(invoice.amountPaid)*100)+amountPaise)/100;
      const newStatus=newPaid+0.001>=Number(invoice.grandTotal)?"paid":"partially_paid";
      await tx.update(invoices).set({amountPaid:newPaid.toFixed(2),status:newStatus,updatedAt:new Date()})
        .where(and(eq(invoices.id,invoice.id),eq(invoices.organizationId,member.organizationId)));
      await tx.insert(auditLogs).values({
        organizationId:member.organizationId,actorUserId:member.userId,action:direction==="receipt"?"payment.received":"payment.made",
        entityType:"payment",entityId:payment.id,metadata:{invoiceId,documentNumber:invoice.documentNumber,amount:paymentAmount,journalNumber},
      });
      return {paymentId:payment.id,journalNumber,documentNumber:invoice.documentNumber,amount:paymentAmount,outstanding:(Number(invoice.grandTotal)-newPaid).toFixed(2),status:newStatus};
    });
    return noStoreJson(result,201);
  }catch(error){
    const message=error instanceof Error?error.message:"";
    if(message==="INVOICE_NOT_FOUND")return jsonError("Invoice or bill not found.",404);
    if(message==="DIRECTION_MISMATCH")return jsonError("The payment direction does not match the selected document.",400);
    if(message==="INVOICE_NOT_POSTED")return jsonError("Only posted invoices and bills can receive payments.",409);
    if(message==="FULLY_SETTLED")return jsonError("This document is already fully settled.",409);
    if(message==="OVERPAYMENT")return jsonError("Payment exceeds the outstanding document balance.",409);
    if(message==="PARTY_NOT_FOUND")return jsonError("Party not found.",404);
    if(message==="ACCOUNT_MISSING")return jsonError("Cash, bank or control accounts are not configured.",409);
    console.error("Payment recording failed.",error);
    return jsonError("Could not record payment. No ledger entries were saved.",500);
  }
}
