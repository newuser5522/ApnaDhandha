import assert from "node:assert/strict";
import { test } from "node:test";
import { createSalesDocumentPdf, type SalesDocumentData } from "../src/lib/sales-document-pdf";

test("generates valid invoice and quotation PDFs with line items and totals", async () => {
  const data: SalesDocumentData = {
    document: {
      documentNumber: "INV/2026-27/00001",
      type: "sales_invoice",
      issueDate: "2026-06-26",
      dueDate: "2026-07-26",
      status: "posted",
      currency: "INR",
      subtotal: "100.00",
      discountTotal: "0.00",
      taxableTotal: "100.00",
      cgstTotal: "9.00",
      sgstTotal: "9.00",
      igstTotal: "0.00",
      cessTotal: "0.00",
      roundOff: "0.00",
      grandTotal: "118.00",
      notes: null,
    },
    organization: { name: "Apna Dhandha", legalName: null, gstin: null, stateCode: "24" },
    party: { name: "Sample customer", legalName: null, gstin: null, stateCode: "24", phone: null, email: null, billingAddress: null },
    items: [{
      description: "Sample product",
      hsnSac: "123456",
      unit: "pcs",
      quantity: "1.0000",
      unitPrice: "100.00",
      discountAmount: "0.00",
      taxableValue: "100.00",
      gstRate: "18.0000",
      cgstAmount: "9.00",
      sgstAmount: "9.00",
      igstAmount: "0.00",
      cessAmount: "0.00",
      lineTotal: "118.00",
    }],
  };

  for (const type of ["sales_invoice", "quotation"] as const) {
    const pdf = createSalesDocumentPdf({
      ...data,
      document: { ...data.document, type },
    });
    assert.equal(pdf.type, "application/pdf");
    assert.match(Buffer.from(await pdf.arrayBuffer()).toString("ascii", 0, 5), /^%PDF-/);
  }
});
