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
    transportationCost?: string;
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
  return `INR ${Number.isFinite(parsed)
    ? parsed.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00"}`;
}

function numberAmount(value: string): string {
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? parsed.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "0.00";
}

function dateLabel(value: string | null): string {
  if (!value) return "-";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

function addressLines(party: SalesDocumentData["party"]): string[] {
  return [
    party.legalName && party.legalName !== party.name ? party.legalName : "",
    ...Object.values(party.billingAddress ?? {}).filter(Boolean),
    party.gstin ? `GSTIN: ${party.gstin}` : "",
    party.stateCode ? `State code: ${party.stateCode}` : "",
    party.phone ? `Phone: ${party.phone}` : "",
    party.email || "",
  ].filter(Boolean);
}

function addPageFooter(pdf: jsPDF) {
  const totalPages = pdf.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8);
    pdf.setTextColor(80);
    pdf.text(`Page ${page} of ${totalPages}`, 196, 287, { align: "right" });
  }
}

export function createSalesDocumentPdf(data: SalesDocumentData): Blob {
  const { document, organization, party, items } = data;
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const teal: [number, number, number] = [29, 78, 74];
  const charcoal: [number, number, number] = [31, 48, 58];
  const gold: [number, number, number] = [217, 163, 46];
  const pale: [number, number, number] = [238, 242, 242];

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.setTextColor(...teal);
  pdf.text(organization.name, 14, 17);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(17);
  pdf.setTextColor(...charcoal);
  pdf.text(document.type === "quotation" ? "QUOTATION" : "TAX INVOICE", pageWidth - 14, 17, { align: "right" });

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(105, 119, 123);
  if (organization.gstin) pdf.text(`GSTIN: ${organization.gstin}`, 14, 23);
  if (organization.stateCode) pdf.text(`State code: ${organization.stateCode}`, 14, 28);

  pdf.setDrawColor(...gold);
  pdf.setLineWidth(0.9);
  pdf.line(14, 38, pageWidth - 14, 38);

  const infoY = 42;
  const infoWidth = (pageWidth - 28) / 5;
  const info = [
    [document.type === "quotation" ? "Quotation No." : "Invoice No.", document.documentNumber],
    ["Document Date", dateLabel(document.issueDate)],
    [document.type === "quotation" ? "Valid Until" : "Due Date", dateLabel(document.dueDate)],
    ["Place of Supply", party.stateCode || organization.stateCode || "-"],
    ["Reverse Charge", "No"],
  ];
  info.forEach(([label, value], index) => {
    const x = 14 + index * infoWidth;
    pdf.setFillColor(...pale);
    pdf.rect(x, infoY, infoWidth - 1, 18, "F");
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7);
    pdf.setTextColor(105, 119, 123);
    pdf.text(label, x + 3, infoY + 5);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.setTextColor(...charcoal);
    pdf.text(value, x + 3, infoY + 12, { maxWidth: infoWidth - 6 });
  });

  const partyY = 66;
  const partyWidth = (pageWidth - 31) / 2;
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(210, 216, 218);
  pdf.rect(14, partyY, partyWidth, 30, "FD");
  pdf.rect(17 + partyWidth, partyY, partyWidth, 30, "FD");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.setTextColor(...charcoal);
  pdf.text("Bill To", 17, partyY + 5);
  pdf.text("Ship To", 20 + partyWidth, partyY + 5);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(60);
  pdf.text(party.name, 17, partyY + 11);
  pdf.text(party.name, 20 + partyWidth, partyY + 11);
  const partyAddress = addressLines(party);
  partyAddress.slice(0, 3).forEach((line, index) => {
    pdf.text(line, 17, partyY + 16 + index * 4, { maxWidth: partyWidth - 6 });
    pdf.text(line, 20 + partyWidth, partyY + 16 + index * 4, { maxWidth: partyWidth - 6 });
  });

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  pdf.setTextColor(85);
  pdf.text("Original for Recipient", pageWidth - 14, 102, { align: "right" });

  autoTable(pdf, {
    startY: 106,
    margin: { left: 14, right: 14 },
    head: [["#", "Description", "HSN/SAC", "Qty", "Unit", "Rate", "Taxable", "GST%", "GST Amt"]],
    body: items.map((item, index) => [
      String(index + 1),
      item.description,
      item.hsnSac || "-",
      item.quantity,
      item.unit,
      numberAmount(item.unitPrice),
      numberAmount(item.taxableValue),
      `${item.gstRate}%`,
      numberAmount(String(Number(item.cgstAmount) + Number(item.sgstAmount) + Number(item.igstAmount) + Number(item.cessAmount))),
    ]),
    theme: "grid",
    styles: { font: "helvetica", fontSize: 7, cellPadding: 1.8, textColor: [31, 48, 58], overflow: "linebreak" },
    headStyles: { fillColor: teal, textColor: [255, 255, 255], fontStyle: "bold", halign: "center" },
    columnStyles: {
      0: { cellWidth: 7, halign: "center" },
      1: { cellWidth: 46 },
      2: { cellWidth: 15, halign: "center" },
      3: { cellWidth: 11, halign: "right" },
      4: { cellWidth: 13, halign: "center" },
      5: { cellWidth: 20, halign: "right" },
      6: { cellWidth: 21, halign: "right" },
      7: { cellWidth: 13, halign: "right" },
      8: { cellWidth: 22, halign: "right" },
    },
  });

  const finalY = (pdf as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 160;
  const taxY = finalY + 7;
  autoTable(pdf, {
    startY: taxY,
    margin: { left: 14, right: 75 },
    head: [["HSN/SAC", "Taxable", "CGST", "SGST", "IGST", "Total Tax"]],
    body: [[
      items.map((item) => item.hsnSac || "-").filter((value, index, all) => all.indexOf(value) === index).join(", ") || "-",
      numberAmount(document.taxableTotal),
      numberAmount(document.cgstTotal),
      numberAmount(document.sgstTotal),
      numberAmount(document.igstTotal),
      numberAmount(String(Number(document.cgstTotal) + Number(document.sgstTotal) + Number(document.igstTotal) + Number(document.cessTotal))),
    ]],
    theme: "grid",
    styles: { fontSize: 7, cellPadding: 1.5 },
    headStyles: { fillColor: pale, textColor: charcoal, fontStyle: "bold" },
  });

  let totalsY = finalY + 8;
  const totalsX = pageWidth - 70;
  const totals = [
    ["Taxable value", document.taxableTotal],
    ["GST", String(Number(document.cgstTotal) + Number(document.sgstTotal) + Number(document.igstTotal) + Number(document.cessTotal))],
    ["Round off", document.roundOff],
    ["Transportation cost", document.transportationCost || "0"],
  ];
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  for (const [label, value] of totals) {
    pdf.setTextColor(60);
    pdf.text(label, totalsX, totalsY);
    pdf.text(amount(value), pageWidth - 14, totalsY, { align: "right" });
    totalsY += 5;
  }
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor(...charcoal);
  pdf.text("Grand Total", totalsX, totalsY + 3);
  pdf.text(amount(document.grandTotal), pageWidth - 14, totalsY + 3, { align: "right" });

  const lowerY = Math.max((pdf as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? taxY, totalsY + 12) + 8;
  pdf.setDrawColor(210, 216, 218);
  pdf.line(14, lowerY, pageWidth - 14, lowerY);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.setTextColor(...charcoal);
  pdf.text("Bank Details", 14, lowerY + 6);
  pdf.text("Terms & Conditions", pageWidth / 2 + 2, lowerY + 6);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(60);
  pdf.text(document.notes ? pdf.splitTextToSize(document.notes, pageWidth / 2 - 18) : "-", 14, lowerY + 12);
  pdf.text(document.notes ? pdf.splitTextToSize(document.notes, pageWidth / 2 - 18) : "-", pageWidth / 2 + 2, lowerY + 12);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(105);
  pdf.text("Generated by Apna Dhandha", pageWidth - 14, 281, { align: "right" });
  addPageFooter(pdf);
  return pdf.output("blob");
}
