import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export type SalesDocumentData = {
  document: {
    documentNumber: string;
    type: "sales_invoice" | "quotation";
    issueDate: string;
    dueDate: string | null;
    status: string;
    currency: string;
    subtotal: string;
    discountTotal: string;
    taxableTotal: string;
    cgstTotal: string;
    sgstTotal: string;
    igstTotal: string;
    cessTotal: string;
    roundOff: string;
    grandTotal: string;
    notes: string | null;
  };
  organization: {
    name: string;
    legalName: string | null;
    gstin: string | null;
    stateCode: string | null;
  };
  party: {
    name: string;
    legalName: string | null;
    gstin: string | null;
    stateCode: string | null;
    phone: string | null;
    email: string | null;
    billingAddress: Record<string, string> | null;
  };
  items: {
    description: string;
    hsnSac: string | null;
    unit: string;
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
  }[];
};

function amount(value: string): string {
  const parsed = Number(value);
  return `INR ${Number.isFinite(parsed) ? parsed.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) : "0.00"}`;
}

function dateLabel(value: string | null): string {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

function addPageFooter(pdf: jsPDF) {
  const totalPages = pdf.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(100);
    pdf.text(`Page ${page} of ${totalPages}`, 196, 287, { align: "right" });
  }
}

export function createSalesDocumentPdf(data: SalesDocumentData): Blob {
  const { document, organization, party, items } = data;
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const heading = document.type === "quotation" ? "QUOTATION" : "TAX INVOICE";

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.setTextColor(15, 23, 42);
  pdf.text(organization.name, 14, 17, { maxWidth: 105 });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  let businessY = 23;
  if (organization.legalName && organization.legalName !== organization.name) {
    pdf.text(organization.legalName, 14, businessY, { maxWidth: 105 });
    businessY += 5;
  }
  if (organization.gstin) {
    pdf.text(`GSTIN: ${organization.gstin}`, 14, businessY);
    businessY += 5;
  }
  if (organization.stateCode) pdf.text(`State code: ${organization.stateCode}`, 14, businessY);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.setTextColor(79, 70, 229);
  pdf.text(heading, pageWidth - 14, 17, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(51, 65, 85);
  pdf.text(`No: ${document.documentNumber}`, pageWidth - 14, 24, { align: "right" });
  pdf.text(`Date: ${dateLabel(document.issueDate)}`, pageWidth - 14, 29, { align: "right" });
  pdf.text(
    `${document.type === "quotation" ? "Valid until" : "Due date"}: ${dateLabel(document.dueDate)}`,
    pageWidth - 14,
    34,
    { align: "right" },
  );
  if (document.type === "sales_invoice") {
    pdf.text(`Status: ${document.status.toUpperCase()}`, pageWidth - 14, 39, { align: "right" });
  }

  pdf.setDrawColor(226, 232, 240);
  pdf.line(14, 45, pageWidth - 14, 45);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.setTextColor(30, 41, 59);
  pdf.text("BILL TO", 14, 52);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(51, 65, 85);
  const customerLines = [
    party.name,
    party.legalName && party.legalName !== party.name ? party.legalName : "",
    party.gstin ? `GSTIN: ${party.gstin}` : "",
    party.stateCode ? `State code: ${party.stateCode}` : "",
    ...Object.values(party.billingAddress ?? {}).filter(Boolean),
    party.phone ? `Phone: ${party.phone}` : "",
    party.email || "",
  ].filter(Boolean);
  let customerY = 58;
  for (const line of customerLines) {
    const wrapped = pdf.splitTextToSize(line, 175);
    pdf.text(wrapped, 14, customerY);
    customerY += wrapped.length * 4.5;
  }

  const tableStart = Math.max(70, customerY + 3);
  autoTable(pdf, {
    startY: tableStart,
    head: [["#", "Description", "HSN/SAC", "Qty", "Unit price", "Discount", "GST", "Line total"]],
    body: items.map((item, index) => [
      String(index + 1),
      item.description,
      item.hsnSac || "—",
      `${item.quantity} ${item.unit}`,
      amount(item.unitPrice),
      amount(item.discountAmount),
      `${item.gstRate}%`,
      amount(item.lineTotal),
    ]),
    theme: "grid",
    margin: { left: 14, right: 14, bottom: 20 },
    styles: { font: "helvetica", fontSize: 7.5, cellPadding: 2.2, overflow: "linebreak" },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 8, halign: "right" },
      1: { cellWidth: "auto" },
      2: { cellWidth: 19 },
      3: { cellWidth: 17, halign: "right" },
      4: { cellWidth: 24, halign: "right" },
      5: { cellWidth: 20, halign: "right" },
      6: { cellWidth: 12, halign: "right" },
      7: { cellWidth: 25, halign: "right" },
    },
  });

  const finalY = (pdf as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? tableStart;
  const totals = [
    ["Subtotal", document.subtotal],
    ["Discount", document.discountTotal],
    ["Taxable value", document.taxableTotal],
    ["CGST", document.cgstTotal],
    ["SGST", document.sgstTotal],
    ["IGST", document.igstTotal],
    ["Cess", document.cessTotal],
    ["Round off", document.roundOff],
  ].filter(([label, value]) => label === "Subtotal" || label === "Discount" || Number(value) !== 0);
  let totalY = finalY + 8;
  if (totalY + totals.length * 5 + 13 > 276) {
    pdf.addPage();
    totalY = 20;
  }
  pdf.setFontSize(9);
  for (const [label, value] of totals) {
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(71, 85, 105);
    pdf.text(label, pageWidth - 70, totalY);
    pdf.text(amount(value), pageWidth - 14, totalY, { align: "right" });
    totalY += 5;
  }
  pdf.setDrawColor(203, 213, 225);
  pdf.line(pageWidth - 75, totalY, pageWidth - 14, totalY);
  totalY += 6;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.setTextColor(15, 23, 42);
  pdf.text("GRAND TOTAL", pageWidth - 70, totalY);
  pdf.text(amount(document.grandTotal), pageWidth - 14, totalY, { align: "right" });
  totalY += 9;

  if (document.notes) {
    if (totalY > 268) {
      pdf.addPage();
      totalY = 20;
    }
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.text("Notes", 14, totalY);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.text(pdf.splitTextToSize(document.notes, pageWidth - 28), 14, totalY + 5);
  }

  addPageFooter(pdf);
  return pdf.output("blob");
}
