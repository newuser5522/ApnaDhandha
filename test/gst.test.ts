import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateGstInvoice } from "../src/lib/gst";

test("intra-state GST splits CGST and SGST and balances the invoice", () => {
  const result = calculateGstInvoice([
    { description: "Product", quantity: 2, unitPrice: 500, gstRate: 18 },
  ], "24", "24");

  assert.equal(result.taxableTotal, "1000.00");
  assert.equal(result.cgstTotal, "90.00");
  assert.equal(result.sgstTotal, "90.00");
  assert.equal(result.igstTotal, "0.00");
  assert.equal(result.grandTotal, "1180.00");
});

test("inter-state GST uses IGST rather than CGST and SGST", () => {
  const result = calculateGstInvoice([
    { description: "Service", quantity: 1, unitPrice: 1000, gstRate: 18 },
  ], "24", "27");

  assert.equal(result.cgstTotal, "0.00");
  assert.equal(result.sgstTotal, "0.00");
  assert.equal(result.igstTotal, "180.00");
  assert.equal(result.grandTotal, "1180.00");
});

test("line discount reduces taxable value before GST", () => {
  const result = calculateGstInvoice([
    { description: "Item", quantity: 1, unitPrice: 1000, discountAmount: 100, gstRate: 5 },
  ], "24", "24");

  assert.equal(result.subtotal, "1000.00");
  assert.equal(result.discountTotal, "100.00");
  assert.equal(result.taxableTotal, "900.00");
  assert.equal(result.grandTotal, "945.00");
});

test("rejects discounts larger than the line value and zero quantity", () => {
  assert.throws(() => calculateGstInvoice([
    { description: "Item", quantity: 1, unitPrice: 100, discountAmount: 101, gstRate: 18 },
  ], "24", "24"));
  assert.throws(() => calculateGstInvoice([
    { description: "Item", quantity: 0, unitPrice: 100, gstRate: 18 },
  ], "24", "24"));
});
