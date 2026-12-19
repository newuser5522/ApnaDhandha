"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  FilePlus2,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from "lucide-react";
import { calculateGstInvoice } from "@/lib/gst";
import { apiErrorMessage, readApiResponse } from "@/lib/client-api-response";
import { SalesDocumentActions } from "@/components/sales-document-actions";

type Party = {
  id: string;
  displayName: string;
  kind: string;
  stateCode: string | null;
  gstin?: string | null;
  phone?: string | null;
  email?: string | null;
  billingAddress?: Record<string, string> | null;
};
type Product = {
  id: string;
  sku: string;
  name: string;
  kind: string;
  unit: string;
  hsnSac: string | null;
  gstRate: string;
  salePrice: string;
  purchasePrice: string;
  trackInventory: boolean;
};
type Invoice = {
  id: string;
  documentNumber: string;
  issueDate: string;
  dueDate: string | null;
  status: string;
  grandTotal: string;
  amountPaid: string;
  partyId: string;
  partyName: string;
  convertedInvoiceId?: string | null;
  convertedInvoiceNumber?: string | null;
};
type Line = {
  productId: string;
  description: string;
  unit: string;
  hsnSac: string;
  gstRate: string;
  quantity: string;
  unitPrice: string;
  discountAmount: string;
};

function emptyLine(): Line {
  return {
    productId: "",
    description: "",
    unit: "pcs",
    hsnSac: "",
    gstRate: "0",
    quantity: "1",
    unitPrice: "",
    discountAmount: "0",
  };
}

const rupees = (value: number) =>
  "₹" +
  value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function SalesManager({ orgSlug }: { orgSlug: string }) {
  const base = `/api/workspaces/${encodeURIComponent(orgSlug)}`;
  const [parties, setParties] = useState<Party[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [quotations, setQuotations] = useState<Invoice[]>([]);
  const [activeDocument, setActiveDocument] = useState<
    "sales_invoice" | "quotation"
  >("sales_invoice");
  const [businessState, setBusinessState] = useState("24");
  const [loading, setLoading] = useState(true);
  const [loadingQuotation, setLoadingQuotation] = useState("");
  const [saving, setSaving] = useState(false);
  const [posting, setPosting] = useState("");
  const [converting, setConverting] = useState("");
  const [open, setOpen] = useState(false);
  const [editingQuotationId, setEditingQuotationId] = useState("");
  const [activeProductSearch, setActiveProductSearch] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [partyId, setPartyId] = useState("");
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState({
    displayName: "",
    gstin: "",
    stateCode: "",
    phone: "",
    email: "",
    address: "",
  });
  const [issueDate, setIssueDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [dueDate, setDueDate] = useState("");
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [notes, setNotes] = useState("");
  const [transportationCost, setTransportationCost] = useState("0");
  const [items, setItems] = useState<Line[]>([emptyLine()]);
  const preservePlaceOfSupply = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [
        partyResponse,
        productResponse,
        invoiceResponse,
        quotationResponse,
        profileResponse,
      ] = await Promise.all([
        fetch(`${base}/parties?kind=customer`, { cache: "no-store" }),
        fetch(`${base}/products`, { cache: "no-store" }),
        fetch(`${base}/invoices?type=sales_invoice`, { cache: "no-store" }),
        fetch(`${base}/invoices?type=quotation`, { cache: "no-store" }),
        fetch(`${base}/profile`, { cache: "no-store" }),
      ]);
      const [partyData, productData, invoiceData, quotationData, profileData] =
        await Promise.all([
          readApiResponse<{ parties?: Party[]; error?: string }>(partyResponse, "Loading customers"),
          readApiResponse<{ products?: Product[]; error?: string }>(productResponse, "Loading products"),
          readApiResponse<{ invoices?: Invoice[]; error?: string }>(invoiceResponse, "Loading invoices"),
          readApiResponse<{ invoices?: Invoice[]; error?: string }>(quotationResponse, "Loading quotations"),
          readApiResponse<{ organization?: { stateCode?: string | null }; error?: string }>(profileResponse, "Loading workspace settings"),
        ]);
      for (const [response, data] of [
        [partyResponse, partyData],
        [productResponse, productData],
        [invoiceResponse, invoiceData],
        [quotationResponse, quotationData],
        [profileResponse, profileData],
      ] as const) {
        if (!response.ok)
          throw new Error(apiErrorMessage(data, "Could not load sales workspace."));
      }
      setParties(partyData.parties || []);
      setProducts(productData.products || []);
      setInvoices(invoiceData.invoices || []);
      setQuotations(quotationData.invoices || []);
      setBusinessState(profileData.organization?.stateCode || "");
      setPartyId((current) => current || partyData.parties?.[0]?.id || "");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load sales workspace.",
      );
    } finally {
      setLoading(false);
    }
  }, [base]);
  useEffect(() => {
    load();
  }, [load]);

  const selectedParty = parties.find((p) => p.id === partyId);
  useEffect(() => {
    if (preservePlaceOfSupply.current) {
      preservePlaceOfSupply.current = false;
      return;
    }
    if (selectedParty?.stateCode) setPlaceOfSupply(selectedParty.stateCode);
    else if (businessState) setPlaceOfSupply(businessState);
  }, [selectedParty, businessState]);

  const preview = useMemo(() => {
    try {
      const lines = items
        .map((line) => {
          const product = products.find((p) => p.id === line.productId);
          return {
            description: product?.name || line.description.trim(),
            quantity: Number(line.quantity),
            unitPrice:
              line.unitPrice === ""
                ? Number(product?.salePrice || 0)
                : Number(line.unitPrice),
            discountAmount: Number(line.discountAmount || 0),
            gstRate: Number(product?.gstRate ?? line.gstRate ?? 0),
            productId: product?.id || null,
            hsnSac: product?.hsnSac || line.hsnSac || null,
            unit: product?.unit || line.unit || "pcs",
          };
        })
        .filter((x) => x.description);
      if (!lines.length || !businessState || !placeOfSupply) return null;
      return calculateGstInvoice(lines, businessState, placeOfSupply);
    } catch {
      return null;
    }
  }, [items, products, businessState, placeOfSupply]);

  function updateLine(index: number, changes: Partial<Line>) {
    setItems((current) =>
      current.map((line, i) => (i === index ? { ...line, ...changes } : line)),
    );
  }

  async function saveQuickCustomer() {
    if (!quickCustomer.displayName.trim()) {
      setError("Enter a customer name.");
      return;
    }
    setSavingCustomer(true);
    setError("");
    try {
      const response = await fetch(`${base}/parties`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          displayName: quickCustomer.displayName.trim(),
          kind: "customer",
          gstin: quickCustomer.gstin.trim(),
          stateCode: quickCustomer.stateCode.trim(),
          phone: quickCustomer.phone.trim(),
          email: quickCustomer.email.trim(),
          address: quickCustomer.address.trim()
            ? { line1: quickCustomer.address.trim() }
            : {},
        }),
      });
      const result = await readApiResponse<{ party?: Party; error?: string }>(
        response,
        "Adding customer",
      );
      if (!response.ok || !result.party)
        throw new Error(apiErrorMessage(result, "Could not add customer."));
      setParties((current) => [...current, result.party!].sort((a, b) =>
        a.displayName.localeCompare(b.displayName),
      ));
      setPartyId(result.party.id);
      setQuickCustomer({
        displayName: "",
        gstin: "",
        stateCode: "",
        phone: "",
        email: "",
        address: "",
      });
      setShowQuickCustomer(false);
      setNotice("Customer added and selected.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add customer.");
    } finally {
      setSavingCustomer(false);
    }
  }

  function chooseProduct(index: number, product: Product) {
    updateLine(index, {
      productId: product.id,
      description: product.name,
      unit: product.unit,
      hsnSac: product.hsnSac || "",
      gstRate: product.gstRate,
      unitPrice: "",
    });
    setActiveProductSearch(null);
  }

  function openNewDocument() {
    setEditingQuotationId("");
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate("");
    setNotes("");
    setTransportationCost("0");
    setItems([emptyLine()]);
    setError("");
    setOpen(true);
  }

  async function editDocument(document: Invoice) {
    setLoadingQuotation(document.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${base}/invoices/${document.id}`, {
        cache: "no-store",
      });
      const result = await readApiResponse<{
        document?: { partyId: string; issueDate: string; dueDate: string | null; placeOfSupplyStateCode: string | null; notes: string | null; transportationCost?: string };
        quotation?: { partyId: string; issueDate: string; dueDate: string | null; placeOfSupplyStateCode: string | null; notes: string | null; transportationCost?: string };
        items?: Array<{ productId: string | null; description: string; unit: string; hsnSac: string | null; gstRate: string; quantity: string; unitPrice: string; discountAmount: string }>;
        error?: string;
      }>(response, "Loading sales document");
      if (!response.ok)
        throw new Error(apiErrorMessage(result, "Could not load sales document."));
      const editableDocument = result.quotation || result.document;
      if (!editableDocument || !Array.isArray(result.items))
        throw new Error("The sales document response is incomplete.");
      preservePlaceOfSupply.current = document.partyId !== partyId;
      setEditingQuotationId(document.id);
      setPartyId(editableDocument.partyId);
      setIssueDate(editableDocument.issueDate);
      setDueDate(editableDocument.dueDate || "");
      setPlaceOfSupply(
        editableDocument.placeOfSupplyStateCode || businessState,
      );
      setNotes(editableDocument.notes || "");
      setTransportationCost(editableDocument.transportationCost || "0");
      setItems(
        result.items.map((item) => ({
          productId: item.productId || "",
          description: item.description || "",
          unit: item.unit || "pcs",
          hsnSac: item.hsnSac || "",
          gstRate: item.gstRate || "0",
          quantity: String(item.quantity || "1"),
          unitPrice: String(item.unitPrice || ""),
          discountAmount: String(item.discountAmount || "0"),
        })),
      );
      setOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load sales document.");
    } finally {
      setLoadingQuotation("");
    }
  }

  async function saveDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (!partyId)
        throw new Error("Add a customer before creating this document.");
      if (!businessState)
        throw new Error("Set your business state in settings first.");
      const payload = {
        type: activeDocument,
        partyId,
        issueDate,
        dueDate,
        placeOfSupplyStateCode: placeOfSupply,
        notes,
        transportationCost: Number(transportationCost || 0),
        items: items.map((line, index) => {
          const product = products.find((p) => p.id === line.productId);
          const description = product?.name || line.description.trim();
          if (!description)
            throw new Error(`Enter an item name or choose a product for line ${index + 1}.`);
          if (!line.unitPrice && !product)
            throw new Error(`Enter a unit price for manual item on line ${index + 1}.`);
          return {
            productId: product?.id || null,
            description,
            unit: product?.unit || line.unit || "pcs",
            hsnSac: product?.hsnSac || line.hsnSac || null,
            gstRate: Number(product?.gstRate ?? line.gstRate ?? 0),
            quantity: Number(line.quantity),
            unitPrice:
              line.unitPrice === "" && product ? undefined : Number(line.unitPrice),
            discountAmount: Number(line.discountAmount || 0),
          };
        }),
      };
      const url = editingQuotationId
        ? `${base}/invoices/${editingQuotationId}`
        : `${base}/invoices`;
      const response = await fetch(url, {
        method: editingQuotationId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "same-origin",
      });
      const result = await readApiResponse<{
        invoice?: { documentNumber: string; grandTotal: string };
        quotation?: { documentNumber: string; grandTotal: string };
        error?: string;
      }>(response, "Saving document");
      if (!response.ok)
        throw new Error(apiErrorMessage(result, "Could not save document."));
      const document = result.invoice || result.quotation;
      if (!document) throw new Error("The document was submitted, but the server returned no document details. Refresh the sales list before retrying.");
      setNotice(
        `${activeDocument === "quotation" ? "Quotation" : "Draft"} ${document.documentNumber} ${editingQuotationId ? "updated" : "created"} for ${rupees(Number(document.grandTotal))}.`,
      );
      setOpen(false);
      setEditingQuotationId("");
      setItems([emptyLine()]);
      setNotes("");
      setTransportationCost("0");
      setDueDate("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save document.");
    } finally {
      setSaving(false);
    }
  }

  async function convertQuotation(quotation: Invoice) {
    if (
      !window.confirm(
        `Convert ${quotation.documentNumber} to a draft invoice? The quotation will no longer be editable.`,
      )
    )
      return;
    setConverting(quotation.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${base}/invoices/${quotation.id}/convert`, {
        method: "POST",
        credentials: "same-origin",
      });
      const result = await readApiResponse<{
        invoice?: { documentNumber: string };
        error?: string;
      }>(response, "Converting quotation");
      if (!response.ok)
        throw new Error(apiErrorMessage(result, "Could not convert quotation."));
      if (!result.invoice) throw new Error("The quotation was submitted for conversion, but the server returned no invoice details.");
      setActiveDocument("sales_invoice");
      setNotice(
        `${quotation.documentNumber} converted to draft invoice ${result.invoice.documentNumber}. Review and post it when ready.`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not convert quotation.");
    } finally {
      setConverting("");
    }
  }

  async function postInvoice(invoice: Invoice) {
    if (
      !window.confirm(
        `Post ${invoice.documentNumber}? This creates accounting and stock ledger entries and cannot be edited as a draft afterward.`,
      )
    )
      return;
    setPosting(invoice.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${base}/invoices/${invoice.id}/post`, {
        method: "POST",
        credentials: "same-origin",
      });
      const result = await readApiResponse<{
        invoice?: { documentNumber: string };
        journalNumber?: string;
        error?: string;
      }>(response, "Posting invoice");
      if (!response.ok)
        throw new Error(apiErrorMessage(result, "Could not post invoice."));
      if (!result.invoice || !result.journalNumber)
        throw new Error("The invoice was submitted for posting, but the server returned incomplete details.");
      setNotice(
        `${result.invoice.documentNumber} posted. Journal entry: ${result.journalNumber}.`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not post invoice.");
    } finally {
      setPosting("");
    }
  }

  const documents = activeDocument === "quotation" ? quotations : invoices;
  const drafts = documents.filter((x) => x.status === "draft").length;
  const completed =
    activeDocument === "quotation"
      ? quotations.filter((x) => x.convertedInvoiceId).length
      : invoices.filter((x) => x.status !== "draft").length;
  const documentLabel =
    activeDocument === "quotation" ? "quotation" : "invoice";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">Sales workspace</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Sales
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Prepare quotations, convert them to invoices, and manage posting.
          </p>
        </div>
        <button
          onClick={openNewDocument}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <FilePlus2 size={17} />
          New {documentLabel}
        </button>
      </div>
      {notice && (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            {notice}
          </span>
          <button onClick={() => setNotice("")}>Dismiss</button>
        </div>
      )}
      {error && !open && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}
      <div
        role="tablist"
        aria-label="Sales documents"
        className="flex gap-2 border-b border-slate-200"
      >
        {(
          [
            ["sales_invoice", "Invoices"],
            ["quotation", "Quotations"],
          ] as const
        ).map(([type, label]) => (
          <button
            key={type}
            role="tab"
            aria-selected={activeDocument === type}
            onClick={() => {
              setActiveDocument(type);
              setError("");
              setNotice("");
            }}
            className={`border-b-2 px-4 py-2.5 text-sm font-semibold ${activeDocument === type ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          [
            "Total " +
              (activeDocument === "quotation" ? "quotations" : "invoices"),
            documents.length,
          ],
          ["Drafts", drafts],
          [activeDocument === "quotation" ? "Converted" : "Posted", completed],
        ].map(([label, value]) => (
          <div
            key={String(label)}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {loading ? "—" : value}
            </p>
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">
              All {activeDocument === "quotation" ? "quotations" : "invoices"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {activeDocument === "quotation"
                ? "Edit draft quotations, then convert them into draft invoices."
                : "Only posted invoices affect accounting reports."}
            </p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Refresh"
          >
            <RefreshCw size={16} />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                {[
                  activeDocument === "quotation" ? "Quotation" : "Invoice",
                  "Customer",
                  "Date",
                  activeDocument === "quotation" ? "Valid until" : "Due date",
                  "Total",
                  "Status",
                  "Action",
                ].map((h) => (
                  <th key={h} className="px-4 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-slate-400"
                  >
                    <LoaderCircle size={18} className="mx-auto animate-spin" />
                  </td>
                </tr>
              ) : documents.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-slate-500"
                  >
                    No{" "}
                    {activeDocument === "quotation" ? "quotations" : "invoices"}{" "}
                    yet. Create your first{" "}
                    {activeDocument === "quotation"
                      ? "quotation"
                      : "GST invoice"}
                    .
                  </td>
                </tr>
              ) : (
                documents.map((document) => (
                  <tr key={document.id} className="border-t border-slate-100">
                    <td className="px-4 py-3.5 font-semibold text-slate-800">
                      {document.documentNumber}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {document.partyName}
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">
                      {document.issueDate}
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">
                      {document.dueDate || "—"}
                    </td>
                    <td className="px-4 py-3.5 font-medium tabular-nums">
                      {rupees(Number(document.grandTotal))}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs capitalize ${document.status === "posted" || document.convertedInvoiceId ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}
                      >
                        {document.convertedInvoiceNumber
                          ? "converted"
                          : document.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <SalesDocumentActions
                          orgSlug={orgSlug}
                          documentId={document.id}
                          documentNumber={document.documentNumber}
                          documentType={activeDocument}
                          customerName={document.partyName}
                          grandTotal={document.grandTotal}
                        />
                        {activeDocument === "quotation" ? (
                          document.convertedInvoiceNumber ? (
                            <span className="text-xs text-emerald-700">
                              Invoice {document.convertedInvoiceNumber}
                            </span>
                          ) : document.status === "draft" ? (
                            <div className="flex gap-2">
                              <button
                                disabled={
                                  loadingQuotation === document.id ||
                                  Boolean(converting)
                                }
                                onClick={() => editDocument(document)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {loadingQuotation === document.id ? (
                                  <LoaderCircle
                                    size={13}
                                    className="animate-spin"
                                  />
                                ) : (
                                  <Pencil size={13} />
                                )}
                                Edit
                              </button>
                              <button
                                disabled={
                                  converting === document.id ||
                                  Boolean(loadingQuotation)
                                }
                                onClick={() => convertQuotation(document)}
                                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                              >
                                {converting === document.id ? (
                                  <LoaderCircle
                                    size={13}
                                    className="animate-spin"
                                  />
                                ) : (
                                  <FileCheck2 size={13} />
                                )}
                                Convert
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {document.status}
                            </span>
                          )
                        ) : document.status === "draft" ? (
                          <div className="flex gap-2">
                            <button
                              disabled={loadingQuotation === document.id}
                              onClick={() => editDocument(document)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              {loadingQuotation === document.id ? <LoaderCircle size={13} className="animate-spin" /> : <Pencil size={13} />}
                              Edit
                            </button>
                            <button
                              disabled={posting === document.id}
                              onClick={() => postInvoice(document)}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                            >
                              {posting === document.id ? (
                                <LoaderCircle size={13} className="animate-spin" />
                              ) : (
                                <Send size={13} />
                              )}
                              Post
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            In ledger
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-3 sm:p-6">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="invoice-dialog-title"
            className="my-6 w-full max-w-4xl rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-slate-100 p-5">
              <div>
                <h2
                  id="invoice-dialog-title"
                  className="text-lg font-bold text-slate-900"
                >
                  {editingQuotationId
                    ? "Edit quotation"
                    : activeDocument === "quotation"
                      ? "Create quotation"
                      : "Create sales invoice"}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {activeDocument === "quotation"
                    ? "Quotation drafts can be edited until they are converted."
                    : "This creates a draft. Posting is a separate confirmation."}
                </p>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-1.5 text-sm text-slate-500 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            <form onSubmit={saveDocument} className="space-y-5 p-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="lg:col-span-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-700">
                      Customer
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowQuickCustomer((current) => !current)}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      {showQuickCustomer ? "Cancel" : "+ Add manually"}
                    </button>
                  </div>
                  <select
                    required
                    value={partyId}
                    onChange={(e) => setPartyId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="">Select customer</option>
                    {parties.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.displayName}
                      </option>
                    ))}
                  </select>
                  {showQuickCustomer ? (
                    <div className="mt-3 grid gap-2 rounded-lg border border-indigo-100 bg-indigo-50/40 p-3 sm:grid-cols-2">
                      <input
                        required
                        value={quickCustomer.displayName}
                        onChange={(e) => setQuickCustomer((current) => ({ ...current, displayName: e.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm sm:col-span-2"
                        placeholder="Customer name"
                      />
                      <input
                        value={quickCustomer.gstin}
                        onChange={(e) => setQuickCustomer((current) => ({ ...current, gstin: e.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        placeholder="GSTIN"
                      />
                      <input
                        value={quickCustomer.stateCode}
                        onChange={(e) => setQuickCustomer((current) => ({ ...current, stateCode: e.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        placeholder="State code"
                        maxLength={2}
                      />
                      <input
                        required
                        value={quickCustomer.phone}
                        onChange={(e) => setQuickCustomer((current) => ({ ...current, phone: e.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        placeholder="Mobile number"
                      />
                      <input
                        value={quickCustomer.email}
                        onChange={(e) => setQuickCustomer((current) => ({ ...current, email: e.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        placeholder="Email"
                        type="email"
                      />
                      <input
                        value={quickCustomer.address}
                        onChange={(e) => setQuickCustomer((current) => ({ ...current, address: e.target.value }))}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm sm:col-span-2"
                        placeholder="Billing address"
                      />
                      <button
                        type="button"
                        disabled={savingCustomer}
                        onClick={saveQuickCustomer}
                        className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2"
                      >
                        {savingCustomer ? "Adding…" : "Save customer"}
                      </button>
                    </div>
                  ) : null}
                </div>
                <label>
                  <span className="mb-1.5 block text-sm font-medium text-slate-700">
                    {activeDocument === "quotation"
                      ? "Quotation date"
                      : "Invoice date"}
                  </span>
                  <input
                    required
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                  />
                </label>
                <label>
                  <span className="mb-1.5 block text-sm font-medium text-slate-700">
                    {activeDocument === "quotation"
                      ? "Valid until"
                      : "Due date"}
                  </span>
                  <input
                    type="date"
                    min={issueDate}
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                  />
                </label>
                <label>
                  <span className="mb-1.5 block text-sm font-medium text-slate-700">
                    Place of supply
                  </span>
                  <input
                    required
                    maxLength={2}
                    pattern="\d{2}"
                    value={placeOfSupply}
                    onChange={(e) => setPlaceOfSupply(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                    placeholder="State code"
                  />
                </label>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-190 text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      {[
                        "Product",
                        "Qty",
                        "Unit price (₹)",
                        "Discount (₹)",
                        "GST",
                        "Line total",
                        "",
                      ].map((h) => (
                        <th key={h} className="px-3 py-3 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((line, index) => {
                      const product = products.find(
                        (p) => p.id === line.productId,
                      );
                      const query = line.description.trim().toLocaleLowerCase();
                      const suggestions =
                        !product && activeProductSearch === index && query
                          ? products
                              .filter(
                                (candidate) =>
                                  candidate.name.toLocaleLowerCase().includes(query) ||
                                  candidate.sku.toLocaleLowerCase().includes(query),
                              )
                              .slice(0, 8)
                          : [];
                      const qty = Number(line.quantity || 0),
                        price = Number(
                          line.unitPrice === ""
                            ? product?.salePrice || 0
                            : line.unitPrice,
                        ),
                        discount = Number(line.discountAmount || 0);
                      const taxable = Math.max(0, qty * price - discount);
                      const lineTotal =
                        taxable *
                        (1 + Number(product?.gstRate ?? line.gstRate ?? 0) / 100);
                      return (
                        <tr key={index} className="border-t border-slate-100">
                          <td className="w-[34%] px-3 py-2">
                            <div className="relative">
                              <input
                                required
                                autoComplete="off"
                                role="combobox"
                                aria-autocomplete="list"
                                aria-expanded={suggestions.length > 0}
                                aria-controls={`product-suggestions-${index}`}
                                aria-label={`Product or manual item for line ${index + 1}`}
                                value={
                                  product
                                    ? `${product.sku} — ${product.name}`
                                    : line.description
                                }
                                onFocus={() => setActiveProductSearch(index)}
                                onBlur={() =>
                                  window.setTimeout(
                                    () => setActiveProductSearch((current) => current === index ? null : current),
                                    120,
                                  )
                                }
                                onChange={(event) => {
                                  const value = event.target.value;
                                  updateLine(index, {
                                    productId: "",
                                    description: value,
                                    ...(line.productId
                                      ? { unit: "pcs", hsnSac: "", gstRate: "0", unitPrice: "" }
                                      : {}),
                                  });
                                }}
                                placeholder="Search products or enter item name"
                                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2"
                              />
                              {suggestions.length > 0 && (
                                <div
                                  id={`product-suggestions-${index}`}
                                  role="listbox"
                                  className="absolute left-0 top-full z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl"
                                >
                                  {suggestions.map((suggestion) => (
                                    <button
                                      key={suggestion.id}
                                      type="button"
                                      role="option"
                                      aria-selected={false}
                                      onMouseDown={(event) => event.preventDefault()}
                                      onClick={() => chooseProduct(index, suggestion)}
                                      className="block w-full px-3 py-2 text-left hover:bg-indigo-50"
                                    >
                                      <span className="block font-medium text-slate-800">{suggestion.name}</span>
                                      <span className="mt-0.5 block text-[11px] text-slate-500">{suggestion.sku} · {suggestion.unit} · {rupees(Number(suggestion.salePrice))}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                            {!product && (
                              <>
                                {line.description.trim() && (
                                  <p className="mt-1 text-[11px] text-slate-500">
                                    No catalog item selected — this will be a manual line only.
                                  </p>
                                )}
                                <div className="mt-1 grid grid-cols-2 gap-1">
                                  <input
                                    aria-label={`Unit for line ${index + 1}`}
                                    maxLength={24}
                                    value={line.unit}
                                    onChange={(event) =>
                                      updateLine(index, { unit: event.target.value })
                                    }
                                    placeholder="Unit (pcs)"
                                    className="min-w-0 rounded border border-slate-200 px-2 py-1 text-xs"
                                  />
                                  <input
                                    aria-label={`HSN/SAC for line ${index + 1}`}
                                    maxLength={12}
                                    pattern="[A-Za-z0-9]{4,12}"
                                    value={line.hsnSac}
                                    onChange={(event) =>
                                      updateLine(index, { hsnSac: event.target.value })
                                    }
                                    placeholder="HSN/SAC (optional)"
                                    className="min-w-0 rounded border border-slate-200 px-2 py-1 text-xs"
                                  />
                                </div>
                              </>
                            )}
                          </td>
                          <td className="w-24 px-2 py-2">
                            <input
                              required
                              min="0.0001"
                              step="0.0001"
                              type="number"
                              value={line.quantity}
                              onChange={(e) =>
                                updateLine(index, { quantity: e.target.value })
                              }
                              className="w-full rounded-lg border border-slate-200 px-2 py-2"
                            />
                          </td>
                          <td className="w-32 px-2 py-2">
                            <input
                              required
                              min="0"
                              step="0.01"
                              type="number"
                              value={
                                line.unitPrice === ""
                                  ? product?.salePrice || ""
                                  : line.unitPrice
                              }
                              onChange={(e) =>
                                updateLine(index, { unitPrice: e.target.value })
                              }
                              className="w-full rounded-lg border border-slate-200 px-2 py-2"
                            />
                          </td>
                          <td className="w-28 px-2 py-2">
                            <input
                              min="0"
                              step="0.01"
                              type="number"
                              value={line.discountAmount}
                              onChange={(e) =>
                                updateLine(index, {
                                  discountAmount: e.target.value,
                                })
                              }
                              className="w-full rounded-lg border border-slate-200 px-2 py-2"
                            />
                          </td>
                          <td className="px-2 py-2 text-slate-500">
                            {product ? (
                              Number(product.gstRate) + "%"
                            ) : (
                              <input
                                aria-label={`GST rate for line ${index + 1}`}
                                type="number"
                                required
                                min="0"
                                max="100"
                                step="0.01"
                                value={line.gstRate}
                                onChange={(event) =>
                                  updateLine(index, { gstRate: event.target.value })
                                }
                                className="w-16 rounded-lg border border-slate-200 px-2 py-2"
                              />
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-medium">
                            {product || line.description.trim()
                              ? rupees(lineTotal)
                              : "—"}
                          </td>
                          <td className="px-2 py-2">
                            <button
                              type="button"
                              disabled={items.length === 1}
                              onClick={() =>
                                setItems((current) =>
                                  current.filter((_, i) => i !== index),
                                )
                              }
                              className="rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                              aria-label="Remove line"
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                onClick={() =>
                  setItems((current) => [
                    ...current,
                    emptyLine(),
                  ])
                }
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                <Plus size={15} />
                Add line item
              </button>

              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700">
                  Notes (optional)
                </span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                  placeholder="Payment terms, delivery details..."
                />
              </label>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <label>
                  <span className="mb-1.5 block text-sm font-medium text-slate-700">
                    Transportation cost
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={transportationCost}
                    onChange={(e) => setTransportationCost(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
                    placeholder="0.00"
                  />
                </label>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                {preview ? (
                  <div className="ml-auto max-w-sm space-y-2 text-sm">
                    <div className="flex justify-between text-slate-500">
                      <span>Subtotal</span>
                      <span>{rupees(Number(preview.subtotal))}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Discount</span>
                      <span>−{rupees(Number(preview.discountTotal))}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Taxable value</span>
                      <span>{rupees(Number(preview.taxableTotal))}</span>
                    </div>
                    {preview.cgstTotal !== "0.00" && (
                      <>
                        <div className="flex justify-between text-slate-500">
                          <span>CGST</span>
                          <span>{rupees(Number(preview.cgstTotal))}</span>
                        </div>
                        <div className="flex justify-between text-slate-500">
                          <span>SGST</span>
                          <span>{rupees(Number(preview.sgstTotal))}</span>
                        </div>
                      </>
                    )}
                    {preview.igstTotal !== "0.00" && (
                      <div className="flex justify-between text-slate-500">
                        <span>IGST</span>
                        <span>{rupees(Number(preview.igstTotal))}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-500">
                      <span>Transportation cost</span>
                      <span>{rupees(Number(transportationCost || 0))}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                      <span>
                        {activeDocument === "quotation"
                          ? "Quotation total"
                          : "Invoice total"}
                      </span>
                      <span>{rupees(Number(preview.grandTotal) + Number(transportationCost || 0))}</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">
                    Select a product and place of supply to preview GST totals.
                  </p>
                )}
              </div>
              {error && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700"
                >
                  {error}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setEditingQuotationId("");
                  }}
                  className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600"
                >
                  Cancel
                </button>
                <button
                  disabled={
                    saving ||
                    !preview ||
                    parties.length === 0
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {saving ? (
                    <LoaderCircle size={16} className="animate-spin" />
                  ) : (
                    <ArrowRight size={16} />
                  )}{" "}
                  {editingQuotationId
                    ? "Save changes"
                    : activeDocument === "quotation"
                      ? "Save quotation"
                      : "Create draft"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
