import { and, eq, inArray, sql } from "drizzle-orm";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { accounts, auditLogs, journalEntries, journalLines, products, stockMovements, warehouses } from "@/lib/db/schema";
import { isSameOriginMutation, jsonError, noStoreJson } from "@/lib/http";
import { canWriteBusinessData, workspaceForModuleRequest } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ orgSlug: string }> };
const money = (value:number) => (Math.round(value*100)/100).toFixed(2);
const fy = (date:string) => {
  const [year,month]=date.split("-").map(Number);
  const start=month>=4?year:year-1;
  return `${start}-${String(start+1).slice(-2)}`;
};

export async function GET(_request:Request,{params}:RouteContext) {
  const {orgSlug}=await params;
  const member=await workspaceForModuleRequest(orgSlug, "inventory");
  if(!member)return jsonError("Workspace not found or access denied.",404);

  const warehouseRows=await db.select({id:warehouses.id,name:warehouses.name,code:warehouses.code})
    .from(warehouses).where(and(eq(warehouses.organizationId,member.organizationId),eq(warehouses.isActive,true)));
  const stockRows=await db.select({
    productId:products.id,sku:products.sku,name:products.name,unit:products.unit,
    reorderLevel:products.reorderLevel,trackInventory:products.trackInventory,
    warehouseId:stockMovements.warehouseId,
    quantity:sql<string>`coalesce(sum(case when ${stockMovements.movementType} in ('opening','purchase','adjustment_in','transfer_in','return_in') then ${stockMovements.quantity}::numeric else -${stockMovements.quantity}::numeric end),0)`,
    stockValue:sql<string>`coalesce(sum(case when ${stockMovements.movementType} in ('opening','purchase','adjustment_in','transfer_in','return_in') then ${stockMovements.quantity}::numeric * ${stockMovements.unitCost}::numeric else -(${stockMovements.quantity}::numeric * ${stockMovements.unitCost}::numeric) end),0)`,
  }).from(stockMovements)
    .innerJoin(products,and(eq(stockMovements.productId,products.id),eq(stockMovements.organizationId,products.organizationId)))
    .where(eq(stockMovements.organizationId,member.organizationId))
    .groupBy(products.id,products.sku,products.name,products.unit,products.reorderLevel,products.trackInventory,stockMovements.warehouseId);

  const productRows=await db.select({
    id:products.id,sku:products.sku,name:products.name,unit:products.unit,
    reorderLevel:products.reorderLevel,trackInventory:products.trackInventory,
  }).from(products).where(and(eq(products.organizationId,member.organizationId),eq(products.isActive,true),eq(products.trackInventory,true)));

  const byKey=new Map(stockRows.map(row=>[`${row.productId}:${row.warehouseId}`,row]));
  const balances=productRows.flatMap(product=>warehouseRows.map(warehouse=>{
    const row=byKey.get(`${product.id}:${warehouse.id}`);
    const quantity=Number(row?.quantity??0);
    return {
      productId:product.id,sku:product.sku,name:product.name,unit:product.unit,
      reorderLevel:Number(product.reorderLevel),warehouseId:warehouse.id,warehouse:warehouse.name,
      quantity,stockValue:Number(row?.stockValue??0),lowStock:quantity<=Number(product.reorderLevel),
    };
  }));

  return noStoreJson({warehouses:warehouseRows,stock:balances});
}

export async function POST(request:Request,{params}:RouteContext) {
  if(!isSameOriginMutation(request))return jsonError("Request origin rejected.",403);
  const {orgSlug}=await params;
  const member=await workspaceForModuleRequest(orgSlug, "inventory");
  if(!member)return jsonError("Workspace not found or access denied.",404);
  if(!canWriteBusinessData(member.role, "inventory"))return jsonError("You do not have permission to adjust stock.",403);

  let body:unknown;
  try{body=await request.json();}catch{return jsonError("Invalid request body.");}
  if(!body||typeof body!=="object")return jsonError("Invalid request body.");
  const input=body as Record<string,unknown>;
  const productId=typeof input.productId==="string"?input.productId:"";
  const warehouseId=typeof input.warehouseId==="string"?input.warehouseId:"";
  const movementType=input.movementType;
  const quantity=Number(input.quantity);
  const unitCost=Number(input.unitCost??0);
  if(!productId||!warehouseId)return jsonError("Choose a product and warehouse.");
  if(movementType!=="opening"&&movementType!=="adjustment_in"&&movementType!=="adjustment_out")return jsonError("Choose opening stock or a stock adjustment.");
  if(!Number.isFinite(quantity)||quantity<=0||quantity>1_000_000_000)return jsonError("Quantity must be greater than zero.");
  if(!Number.isFinite(unitCost)||unitCost<0||unitCost>1_000_000_000)return jsonError("Enter a valid unit cost.");
  const date=typeof input.date==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(input.date)?input.date:new Date().toISOString().slice(0,10);
  const description=typeof input.description==="string"?input.description.trim().slice(0,220):"";

  try{
    const result=await db.transaction(async tx=>{
      const [product]=await tx.select({id:products.id,name:products.name,trackInventory:products.trackInventory})
        .from(products).where(and(eq(products.id,productId),eq(products.organizationId,member.organizationId),eq(products.isActive,true))).limit(1).for("update");
      if(!product)throw new Error("PRODUCT_NOT_FOUND");
      if(!product.trackInventory)throw new Error("NOT_TRACKED");
      const [warehouse]=await tx.select({id:warehouses.id}).from(warehouses)
        .where(and(eq(warehouses.id,warehouseId),eq(warehouses.organizationId,member.organizationId),eq(warehouses.isActive,true))).limit(1);
      if(!warehouse)throw new Error("WAREHOUSE_NOT_FOUND");

      if(movementType==="opening") {
        const [existingOpening]=await tx.select({id:stockMovements.id}).from(stockMovements).where(and(
          eq(stockMovements.organizationId,member.organizationId),
          eq(stockMovements.productId,productId),
          eq(stockMovements.warehouseId,warehouseId),
          eq(stockMovements.movementType,"opening"),
        )).limit(1);
        if(existingOpening)throw new Error("OPENING_EXISTS");
      }

      const [balance]=await tx.select({
        quantity:sql<string>`coalesce(sum(case when ${stockMovements.movementType} in ('opening','purchase','adjustment_in','transfer_in','return_in') then ${stockMovements.quantity}::numeric else -${stockMovements.quantity}::numeric end),0)`,
        value:sql<string>`coalesce(sum(case when ${stockMovements.movementType} in ('opening','purchase','adjustment_in','transfer_in','return_in') then ${stockMovements.quantity}::numeric * ${stockMovements.unitCost}::numeric else -(${stockMovements.quantity}::numeric * ${stockMovements.unitCost}::numeric) end),0)`,
      }).from(stockMovements).where(and(eq(stockMovements.organizationId,member.organizationId),eq(stockMovements.productId,productId),eq(stockMovements.warehouseId,warehouseId)));

      const currentQuantity=Number(balance.quantity);
      if(movementType==="opening"&&currentQuantity!==0)throw new Error("OPENING_EXISTS");
      if(movementType==="adjustment_out"&&currentQuantity+1e-8<quantity)throw new Error("INSUFFICIENT_STOCK");

      const effectiveUnitCost=movementType==="adjustment_out"&&currentQuantity>0?Number(balance.value)/currentQuantity:unitCost;
      const value=movementType==="adjustment_out"?quantity*effectiveUnitCost:quantity*unitCost;
      const offsetCode=movementType==="opening"?"3100":movementType==="adjustment_in"?"4100":"5000";
      const accountRows=await tx.select({id:accounts.id,code:accounts.code}).from(accounts).where(and(
        eq(accounts.organizationId,member.organizationId),inArray(accounts.code,["1200",offsetCode]),eq(accounts.isActive,true)
      ));
      const accountMap=new Map(accountRows.map(row=>[row.code,row.id]));
      if(!accountMap.has("1200")||!accountMap.has(offsetCode))throw new Error("ACCOUNT_MISSING");

      const debitCode=movementType==="adjustment_out"?"5000":"1200";
      const creditCode=movementType==="adjustment_out"?"1200":offsetCode;
      const debit=money(value);
      const entryId=randomUUID();
      const entryNumber=`JE/${fy(date)}/STK-${randomBytes(4).toString("hex").toUpperCase()}`;
      await tx.insert(journalEntries).values({
        id:entryId,organizationId:member.organizationId,entryNumber,entryDate:date,
        memo:description||`${movementType} stock: ${product.name}`,status:"posted",
        sourceType:"stock_adjustment",sourceId:null,createdBy:member.userId,postedAt:new Date(),
      });
      await tx.insert(journalLines).values([
        {organizationId:member.organizationId,journalEntryId:entryId,accountId:accountMap.get(debitCode)!,debit,credit:"0.00",description:movementType==="adjustment_out"?"Stock adjustment expense":"Inventory value"},
        {organizationId:member.organizationId,journalEntryId:entryId,accountId:accountMap.get(creditCode)!,debit:"0.00",credit:debit,description:movementType==="opening"?"Opening stock offset":movementType==="adjustment_in"?"Stock adjustment gain":"Inventory issued"},
      ]);
      const [movement]=await tx.insert(stockMovements).values({
        organizationId:member.organizationId,productId,warehouseId,
        movementType,quantity:quantity.toFixed(4),unitCost:effectiveUnitCost.toFixed(4),
        referenceType:"stock_adjustment",createdBy:member.userId,
        occurredAt:new Date(date+"T12:00:00.000Z"),
      }).returning({id:stockMovements.id});
      await tx.insert(auditLogs).values({
        organizationId:member.organizationId,actorUserId:member.userId,
        action:"stock.adjusted",entityType:"stock_movement",entityId:movement.id,
        metadata:{movementType,productId,warehouseId,quantity:quantity.toFixed(4),unitCost:effectiveUnitCost.toFixed(4),journalNumber:entryNumber},
      });
      return {movementId:movement.id,journalNumber:entryNumber,quantity:quantity.toFixed(4),value:debit};
    });
    return noStoreJson(result,201);
  }catch(error){
    const message=error instanceof Error?error.message:"";
    if(message==="PRODUCT_NOT_FOUND"||message==="WAREHOUSE_NOT_FOUND")return jsonError("Product or warehouse not found.",404);
    if(message==="NOT_TRACKED")return jsonError("Inventory tracking is disabled for this item.",400);
    if(message==="OPENING_EXISTS")return jsonError("Opening stock already exists. Use a stock adjustment instead.",409);
    if(message==="INSUFFICIENT_STOCK")return jsonError("Stock cannot be adjusted below zero.",409);
    if(message==="ACCOUNT_MISSING")return jsonError("Stock accounts are not configured. Run the accounting migration.",409);
    console.error("Stock adjustment failed.",error);
    return jsonError("Could not save the stock adjustment.",500);
  }
}
