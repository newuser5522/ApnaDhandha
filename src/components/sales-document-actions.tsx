"use client";

import { useState } from "react";
import { FileDown, LoaderCircle, MessageCircle } from "lucide-react";
import type { SalesDocumentData } from "@/lib/sales-document-pdf";
import { apiErrorMessage, readApiResponse } from "@/lib/client-api-response";

type Props = {
  orgSlug: string;
  documentId: string;
  documentNumber: string;
  documentType: "sales_invoice" | "quotation";
  customerName: string;
  grandTotal: string;
};

function filename(documentNumber: string) {
  return `${documentNumber.replace(/[^\w.-]+/g, "_")}.pdf`;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  window.document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function whatsappPhone(phone: string | null): string {
  const digits = phone?.replace(/\D/g, "") || "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export function SalesDocumentActions({
  orgSlug,
  documentId,
  documentNumber,
  documentType,
  customerName,
  grandTotal,
}: Props) {
  const [busy, setBusy] = useState<"pdf" | "whatsapp" | "">("");
  const [error, setError] = useState("");

  async function createPdf(): Promise<{ blob: Blob; name: string; data: SalesDocumentData }> {
    const response = await fetch(
      `/api/workspaces/${encodeURIComponent(orgSlug)}/invoices/${encodeURIComponent(documentId)}`,
      { credentials: "same-origin", cache: "no-store" },
    );
    const result = await readApiResponse<{
      document?: SalesDocumentData["document"];
      items?: SalesDocumentData["items"];
      organization?: SalesDocumentData["organization"];
      party?: SalesDocumentData["party"];
      error?: string;
    }>(response, "Loading document");
    if (!response.ok) throw new Error(apiErrorMessage(result, "Could not load this document."));
    if (!result.document || !Array.isArray(result.items) || !result.organization || !result.party) {
      throw new Error("The document data is incomplete.");
    }
    const data = result as SalesDocumentData;
    const { createSalesDocumentPdf } = await import("@/lib/sales-document-pdf");
    return { blob: createSalesDocumentPdf(data), name: filename(documentNumber), data };
  }

  async function exportPdf() {
    setBusy("pdf");
    setError("");
    try {
      const { blob, name } = await createPdf();
      download(blob, name);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not create the PDF.");
    } finally {
      setBusy("");
    }
  }

  async function shareToWhatsApp() {
    setBusy("whatsapp");
    setError("");
    try {
      const { blob, name, data } = await createPdf();
      const title = documentType === "quotation" ? "Quotation" : "Invoice";
      const message = `Hello ${customerName}, please find ${title.toLowerCase()} ${documentNumber} for INR ${Number(grandTotal).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`;
      const file = new File([blob], name, { type: "application/pdf" });

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `${title} ${documentNumber}`, text: message });
          return;
        } catch (shareError) {
          if (shareError instanceof DOMException && shareError.name === "AbortError") return;
        }
      }

      download(blob, name);
      const phone = whatsappPhone(data.party.phone);
      const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
      const whatsappWindow = window.open(url, "_blank");
      if (!whatsappWindow) {
        setError("The PDF was downloaded, but your browser blocked WhatsApp. Open WhatsApp and attach the downloaded PDF.");
      } else {
        whatsappWindow.opener = null;
        setError("The PDF was downloaded. Attach it to the WhatsApp message before sending.");
      }
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not share this document.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="min-w-32">
      <div className="flex flex-wrap gap-1">
        <button
          onClick={exportPdf}
          disabled={Boolean(busy)}
          aria-label={`Export ${documentType === "quotation" ? "quotation" : "invoice"} ${documentNumber} as PDF`}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {busy === "pdf" ? <LoaderCircle size={13} className="animate-spin" /> : <FileDown size={13} />}
          PDF
        </button>
        <button
          onClick={shareToWhatsApp}
          disabled={Boolean(busy)}
          aria-label={`Share ${documentType === "quotation" ? "quotation" : "invoice"} ${documentNumber} on WhatsApp`}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
        >
          {busy === "whatsapp" ? <LoaderCircle size={13} className="animate-spin" /> : <MessageCircle size={13} />}
          WhatsApp
        </button>
      </div>
      {error && <p role="status" className="mt-1 max-w-52 text-[11px] leading-4 text-slate-500">{error}</p>}
    </div>
  );
}
