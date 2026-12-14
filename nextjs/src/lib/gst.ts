export type InvoiceLineInput = {
  description: string;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  gstRate: number;
  cessRate?: number;
  productId?: string | null;
  hsnSac?: string | null;
  unit?: string;
};

export type CalculatedInvoiceLine = {
  description: string;
  quantity: string;
  unitPrice: string;
  discountAmount: string;
  taxableValue: string;
  gstRate: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  cessAmount: string;
  lineTotal: string;
  productId: string | null;
  hsnSac: string | null;
  unit: string;
};

export type InvoiceTotals = {
  subtotal: string;
  discountTotal: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  cessTotal: string;
  roundOff: string;
  grandTotal: string;
  lines: CalculatedInvoiceLine[];
};

const asScaledInteger = (value: number, scale: number, label: string): number => {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be zero or greater.`);
  if (value > 1_000_000_000) throw new Error(`${label} is too large.`);
  return Math.round(value * scale);
};

const money = (paise: number): string => (paise / 100).toFixed(2);
const quantity = (units: number): string => (units / 10_000).toFixed(4);
const rate = (basisPoints: number): string => (basisPoints / 100).toFixed(4);

export function calculateGstInvoice(
  items: InvoiceLineInput[],
  sellerStateCode: string,
  placeOfSupplyStateCode: string,
): InvoiceTotals {
  if (!Array.isArray(items) || items.length === 0 || items.length > 250) {
    throw new Error("An invoice must contain between 1 and 250 line items.");
  }
  if (!/^\d{2}$/.test(sellerStateCode) || !/^\d{2}$/.test(placeOfSupplyStateCode)) {
    throw new Error("Set the business state and place of supply before creating a GST document.");
  }

  const intraState = sellerStateCode === placeOfSupplyStateCode;
  let subtotalPaise = 0;
  let discountPaise = 0;
  let taxablePaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  let cessPaise = 0;

  const lines = items.map((item, index) => {
    const description = typeof item.description === "string" ? item.description.trim() : "";
    if (!description || description.length > 1000) throw new Error(`Enter a valid description for line ${index + 1}.`);
    const qtyUnits = asScaledInteger(item.quantity, 10_000, "Quantity");
    if (qtyUnits <= 0) throw new Error(`Quantity on line ${index + 1} must be greater than zero.`);
    const unitPricePaise = asScaledInteger(item.unitPrice, 100, "Unit price");
    const grossPaise = Math.round((qtyUnits * unitPricePaise) / 10_000);
    const discountLinePaise = asScaledInteger(item.discountAmount ?? 0, 100, "Discount");
    if (discountLinePaise > grossPaise) throw new Error(`Discount cannot exceed the line value on line ${index + 1}.`);

    const gstBasisPoints = asScaledInteger(item.gstRate, 100, "GST rate");
    const cessBasisPoints = asScaledInteger(item.cessRate ?? 0, 100, "Cess rate");
    if (gstBasisPoints > 10_000 || cessBasisPoints > 10_000) throw new Error("Tax rates cannot exceed 100%.");
    const taxableLinePaise = grossPaise - discountLinePaise;
    const gstLinePaise = Math.round((taxableLinePaise * gstBasisPoints) / 10_000);
    const cessLinePaise = Math.round((taxableLinePaise * cessBasisPoints) / 10_000);
    const cgstLinePaise = intraState ? Math.floor(gstLinePaise / 2) : 0;
    const sgstLinePaise = intraState ? gstLinePaise - cgstLinePaise : 0;
    const igstLinePaise = intraState ? 0 : gstLinePaise;
    const totalLinePaise = taxableLinePaise + gstLinePaise + cessLinePaise;

    subtotalPaise += grossPaise;
    discountPaise += discountLinePaise;
    taxablePaise += taxableLinePaise;
    cgstPaise += cgstLinePaise;
    sgstPaise += sgstLinePaise;
    igstPaise += igstLinePaise;
    cessPaise += cessLinePaise;

    return {
      description,
      quantity: quantity(qtyUnits),
      unitPrice: money(unitPricePaise),
      discountAmount: money(discountLinePaise),
      taxableValue: money(taxableLinePaise),
      gstRate: rate(gstBasisPoints),
      cgstAmount: money(cgstLinePaise),
      sgstAmount: money(sgstLinePaise),
      igstAmount: money(igstLinePaise),
      cessAmount: money(cessLinePaise),
      lineTotal: money(totalLinePaise),
      productId: item.productId || null,
      hsnSac: item.hsnSac || null,
      unit: item.unit || "pcs",
    };
  });

  const taxTotal = cgstPaise + sgstPaise + igstPaise + cessPaise;
  const grandTotalPaise = taxablePaise + taxTotal;

  return {
    subtotal: money(subtotalPaise),
    discountTotal: money(discountPaise),
    taxableTotal: money(taxablePaise),
    cgstTotal: money(cgstPaise),
    sgstTotal: money(sgstPaise),
    igstTotal: money(igstPaise),
    cessTotal: money(cessPaise),
    roundOff: "0.00",
    grandTotal: money(grandTotalPaise),
    lines,
  };
}
