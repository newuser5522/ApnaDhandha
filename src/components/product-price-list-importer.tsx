"use client";

import { ChangeEvent, useMemo, useState } from "react";
import { LoaderCircle, Trash2, Upload, X } from "lucide-react";
import Image from "next/image";
import { duplicateSkuIssues, parsePriceListCsv, parsePriceListPdfLines, parsePriceListTable, parsePriceListTableWithSourceRows, parseProductPdfPageRows, type PdfImageRegion, type ProductImportRow, uniquifyDuplicateSkus } from "@/lib/product-price-list";
import { extractXlsxEmbeddedImages, type XlsxEmbeddedImage } from "@/lib/xlsx-embedded-images";

type Props = { orgSlug: string; onImported: () => Promise<void> };

async function cropPdfImage(canvas: HTMLCanvasElement, region: PdfImageRegion): Promise<string> {
  const left = Math.max(0, Math.floor(region.x));
  const top = Math.max(0, Math.floor(region.y));
  const width = Math.min(canvas.width - left, Math.ceil(region.width));
  const height = Math.min(canvas.height - top, Math.ceil(region.height));
  if (width <= 0 || height <= 0) throw new Error("Could not crop an embedded product image from the PDF.");

  const thumbnail = window.document.createElement("canvas");
  const scale = Math.min(1, 320 / Math.max(width, height));
  thumbnail.width = Math.max(1, Math.round(width * scale));
  thumbnail.height = Math.max(1, Math.round(height * scale));
  const context = thumbnail.getContext("2d");
  if (!context) throw new Error("Could not prepare an embedded product image.");
  context.drawImage(canvas, left, top, width, height, 0, 0, thumbnail.width, thumbnail.height);
  const blob = await new Promise<Blob | null>(resolve => thumbnail.toBlob(resolve, "image/webp", 0.8));
  thumbnail.width = 0;
  thumbnail.height = 0;
  if (!blob) throw new Error("Could not compress an embedded product image.");

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read the compressed product image."));
    reader.onerror = () => reject(new Error("Could not read the compressed product image."));
    reader.readAsDataURL(blob);
  });
}

async function thumbnailFromEmbeddedImage(image: XlsxEmbeddedImage): Promise<string> {
  const imageBytes = new Uint8Array(image.data.byteLength);
  imageBytes.set(image.data);
  const imageUrl = URL.createObjectURL(new Blob([imageBytes.buffer], { type: image.mimeType }));
  try {
    const source = new window.Image();
    await new Promise<void>((resolve, reject) => {
      source.onload = () => resolve();
      source.onerror = () => reject(new Error("Could not decode an embedded workbook image."));
      source.src = imageUrl;
    });

    const scale = Math.min(1, 320 / Math.max(source.naturalWidth, source.naturalHeight));
    const thumbnail = window.document.createElement("canvas");
    thumbnail.width = Math.max(1, Math.round(source.naturalWidth * scale));
    thumbnail.height = Math.max(1, Math.round(source.naturalHeight * scale));
    const context = thumbnail.getContext("2d");
    if (!context) throw new Error("Could not prepare an embedded product image.");
    context.drawImage(source, 0, 0, thumbnail.width, thumbnail.height);
    const blob = await new Promise<Blob | null>(resolve => thumbnail.toBlob(resolve, "image/webp", 0.8));
    thumbnail.width = 0;
    thumbnail.height = 0;
    if (!blob) throw new Error("Could not compress an embedded product image.");

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read the compressed product image."));
      reader.onerror = () => reject(new Error("Could not read the compressed product image."));
      reader.readAsDataURL(blob);
    });
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

function rowIssue(row: ProductImportRow): string {
  if (!row.sku.trim() || !/^[A-Z0-9._/-]{1,80}$/i.test(row.sku.trim())) return "SKU is required (letters, numbers, dots, dashes or slashes).";
  if (!row.name.trim() || row.name.trim().length > 220) return "Product name is required and must be 220 characters or fewer.";
  if (!row.unit.trim() || row.unit.trim().length > 24) return "Enter a valid unit.";
  if (row.hsnSac && !/^[A-Z0-9]{4,12}$/i.test(row.hsnSac.trim())) return "HSN/SAC must contain 4–12 letters or numbers.";
  const gstRate = Number(row.gstRate);
  const salePrice = Number(row.salePrice);
  const purchasePrice = Number(row.purchasePrice);
  if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) return "GST must be between 0 and 100.";
  if (!Number.isFinite(salePrice) || salePrice < 0 || !Number.isFinite(purchasePrice) || purchasePrice < 0) return "Prices must be zero or greater.";
  return "";
}

export function ProductPriceListImporter({ orgSlug, onImported }: Props) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ProductImportRow[]>([]);
  const [imageAssets, setImageAssets] = useState<Record<string, string>>({});
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const issues = useMemo(() => {
    const duplicateIssues = duplicateSkuIssues(rows);
    return rows.map((row, index) => rowIssue(row) || duplicateIssues[index]);
  }, [rows]);

  function close() {
    if (parsing || saving) return;
    setOpen(false);
    setRows([]);
    setImageAssets({});
    setFileName("");
    setError("");
  }

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    setRows([]);
    setImageAssets({});
    setFileName("");
    setParsing(true);
    try {
      const extension = file.name.split(".").pop()?.toLowerCase();
      let products: ProductImportRow[];
      let parsedImageAssets: Record<string, string> = {};
      if (extension === "pdf") {
        const pdfjs = await import("pdfjs-dist/webpack.mjs");
        const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
        const pdfDocument = await loadingTask.promise;
        const lines: string[] = [];
        const structuredRows: ProductImportRow[] = [];
        try {
          for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber++) {
            const page = await pdfDocument.getPage(pageNumber);
            const content = await page.getTextContent();
            const viewport = page.getViewport({ scale: 1.5 });
            const positionedItems: { text: string; x: number; y: number; width: number; height: number }[] = [];
            for (const item of content.items) {
              if (!("str" in item) || !item.str.trim()) continue;
              const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
              positionedItems.push({
                text: item.str.trim(),
                x,
                y,
                width: Math.abs(item.width * viewport.scale),
                height: Math.abs(item.height * viewport.scale),
              });
            }
            const pageLines = positionedItems.reduce<{ y: number; items: typeof positionedItems }[]>((groups, item) => {
              const line = groups.find(candidate => Math.abs(candidate.y - item.y) < 3);
              if (line) line.items.push(item);
              else groups.push({ y: item.y, items: [item] });
              return groups;
            }, []);
            lines.push(...pageLines
              .sort((a, b) => a.y - b.y)
              .map(line => line.items.sort((a, b) => a.x - b.x).map(item => item.text).join(" ")));

            const canvas = window.document.createElement("canvas");
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Could not render the PDF page to extract its product images.");
            await page.render({ canvas, canvasContext: context, viewport, recordImages: true }).promise;
            const coordinates = page.imageCoordinates as ArrayLike<number> | null;
            const regions: PdfImageRegion[] = [];
            if (coordinates) {
              for (let offset = 0; offset + 5 < coordinates.length; offset += 6) {
                const points = [
                  [coordinates[offset] * canvas.width, coordinates[offset + 1] * canvas.height],
                  [coordinates[offset + 2] * canvas.width, coordinates[offset + 3] * canvas.height],
                  [coordinates[offset + 4] * canvas.width, coordinates[offset + 5] * canvas.height],
                ];
                const xs = points.map(point => point[0]);
                const ys = points.map(point => point[1]);
                const x = Math.min(...xs);
                const y = Math.min(...ys);
                const width = Math.max(...xs) - x;
                const height = Math.max(...ys) - y;
                if (width >= 35 && height >= 25) regions.push({ key: crypto.randomUUID(), x, y, width, height });
              }
            }
            const pageRows = parseProductPdfPageRows(positionedItems, regions, viewport.width);
            structuredRows.push(...pageRows);
            const usedImages = new Set(pageRows.flatMap(row => row.imageKey ? [row.imageKey] : []));
            for (const region of regions) {
              if (usedImages.has(region.key)) parsedImageAssets[region.key] = await cropPdfImage(canvas, region);
            }
            canvas.width = 0;
            canvas.height = 0;
          }
        } finally {
          await loadingTask.destroy();
        }
        products = structuredRows.length ? structuredRows : parsePriceListPdfLines(lines);
      } else if (extension === "xlsx") {
        const { default: readXlsxFile } = await import("read-excel-file/browser");
        const sheets = await readXlsxFile(file);
        const table = sheets[0]?.data;
        if (!table) throw new Error("The selected workbook has no sheets.");
        const sourceRows = parsePriceListTableWithSourceRows(table);
        const embeddedImages = extractXlsxEmbeddedImages(await file.arrayBuffer());
        const imageKeys = new Map<XlsxEmbeddedImage, string>();
        products = sourceRows.map(({ row, sourceRowIndex }) => {
          const image = embeddedImages
            .filter(candidate => candidate.row <= sourceRowIndex)
            .sort((a, b) => b.row - a.row)[0];
          if (!image) return row;
          let imageKey = imageKeys.get(image);
          if (!imageKey) {
            imageKey = crypto.randomUUID();
            imageKeys.set(image, imageKey);
          }
          return { ...row, imageKey };
        });
        for (const [image, imageKey] of imageKeys) {
          parsedImageAssets[imageKey] = await thumbnailFromEmbeddedImage(image);
        }
      } else if (extension === "csv") {
        products = parsePriceListTable(parsePriceListCsv(await file.text()));
      } else if (extension === "xls") {
        throw new Error("Legacy .xls files are not supported. Save the workbook as .xlsx and try again.");
      } else {
        throw new Error("Choose a PDF, Excel (.xlsx), or CSV file.");
      }
      const uniqueProducts = uniquifyDuplicateSkus(products);
      setRows(uniqueProducts.rows);
      const usedImageKeys = new Set(uniqueProducts.rows.flatMap(row => row.imageKey ? [row.imageKey] : []));
      const usedImageAssets = Object.fromEntries(Object.entries(parsedImageAssets).filter(([key]) => usedImageKeys.has(key)));
      setImageAssets(usedImageAssets);
      setFileName(file.name);
      const imageCount = uniqueProducts.rows.filter(row => row.imageKey).length;
      if (imageCount) setNotice(`${imageCount} products include embedded images from the price list.`);
      if (uniqueProducts.renamedCount) {
        setNotice(current => `${current ? `${current} ` : ""}${uniqueProducts.renamedCount} repeated SKU(s) were given unique numeric suffixes. Review them before importing.`);
      }
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : "Could not read this file.");
    } finally {
      setParsing(false);
    }
  }

  function updateRow(index: number, field: keyof ProductImportRow, value: string) {
    setError("");
    setRows(current => current.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row));
  }

  function removeRow(index: number) {
    setError("");
    setRows(current => current.filter((_, rowIndex) => rowIndex !== index));
  }

  async function importRows() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/workspaces/${encodeURIComponent(orgSlug)}/products/import`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: rows,
          images: Object.fromEntries([...new Set(rows.flatMap(row => row.imageKey ? [row.imageKey] : []))]
            .flatMap(key => imageAssets[key] ? [[key, imageAssets[key]]] : [])),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not import products.");
      await onImported();
      setNotice(`${result.imported} products added from ${fileName}.`);
      setRows([]);
      setImageAssets({});
      setFileName("");
      setOpen(false);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "Could not import products.");
    } finally {
      setSaving(false);
    }
  }

  const imageCount = rows.filter(row => row.imageKey).length;

  return <>
    <button onClick={() => { setOpen(true); setError(""); }} className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">
      <Upload size={16}/>Add price list
    </button>
    {notice && <div role="status" className="fixed bottom-5 right-5 z-40 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 shadow">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss" className="ml-3"><X size={14}/></button></div>}
    {open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="price-list-title" className="flex max-h-[92vh] w-full max-w-6xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 p-5">
          <div><h2 id="price-list-title" className="text-lg font-bold text-slate-900">Add products from a price list</h2><p className="mt-1 text-sm text-slate-500">PDF, Excel (.xlsx) or CSV · review and correct extracted rows before adding them.</p></div>
          <button onClick={close} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button>
        </div>
        <div className="space-y-4 overflow-y-auto p-5">
          <label className="block rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
            <span className="text-sm font-semibold text-slate-800">{parsing ? "Reading file..." : "Select price list"}</span>
            <span className="mt-1 block text-xs text-slate-500">PDF, XLSX or CSV. Files are read in this browser.</span>
            <input type="file" accept=".pdf,.xlsx,.csv,application/pdf" onChange={readFile} disabled={parsing || saving} className="mt-3 block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-indigo-100 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-indigo-700"/>
          </label>
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {rows.length > 0 && <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><p className="font-semibold text-slate-800">{fileName}: {rows.length} products found{imageCount ? ` · ${imageCount} with images` : ""}</p><p className="text-xs text-slate-500">Check the generated SKU, selling price, tax and units before importing.</p></div>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-262.5 text-left text-xs">
                <thead className="bg-slate-50 text-slate-500"><tr>{["Image","SKU","Product name","HSN/SAC","Unit","GST %","Sale price ₹","Purchase price ₹",""].map(label=><th key={label} className="px-2 py-2 font-semibold">{label}</th>)}</tr></thead>
                <tbody>{rows.map((row, index) => <tr key={index} className="border-t border-slate-100 align-top">
                  <td className="px-1.5 py-1.5">{row.imageKey && imageAssets[row.imageKey] ? <Image src={imageAssets[row.imageKey]} alt={`${row.name} product`} width={48} height={48} unoptimized className="h-12 w-12 rounded-md object-cover"/> : <span className="text-slate-400">—</span>}</td>
                  {([
                    ["sku", "SKU"], ["name", "Product name"], ["hsnSac", "HSN/SAC"], ["unit", "Unit"],
                    ["gstRate", "GST rate"], ["salePrice", "Sale price"], ["purchasePrice", "Purchase price"],
                  ] as const).map(([field, label]) => <td key={field} className="px-1.5 py-1.5">
                    <input aria-label={`${label}, row ${index + 1}`} value={row[field]} onChange={event => updateRow(index, field, event.target.value)} className={`w-full rounded border px-2 py-1.5 outline-none focus:border-indigo-500 ${issues[index] ? "border-red-300" : "border-slate-200"}`}/>
                  </td>)}
                  <td className="px-1.5 py-1.5"><button onClick={() => removeRow(index)} aria-label={`Remove row ${index + 1}`} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={14}/></button></td>
                </tr>)}</tbody>
              </table>
            </div>
            {issues.some(Boolean) && <div role="alert" className="space-y-1 text-xs text-red-700">
              <p>{issues.filter(Boolean).length} row(s) need corrections before importing:</p>
              <ul className="list-inside list-disc">{issues.flatMap((issue, index) => issue ? [`Row ${index + 1}: ${issue}`] : []).slice(0, 6).map(issue => <li key={issue}>{issue}</li>)}</ul>
              {issues.filter(Boolean).length > 6 && <p>Resolve the remaining rows using the highlighted cells.</p>}
            </div>}
            <p className="text-xs text-slate-500">PDF imports need selectable text; scanned PDFs without text require OCR first. Product files are parsed locally and only the rows you confirm are saved.</p>
          </>}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 p-4">
          <button onClick={close} disabled={parsing || saving} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600">Cancel</button>
          <button onClick={importRows} disabled={!rows.length || issues.some(Boolean) || parsing || saving} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {saving && <LoaderCircle size={15} className="animate-spin"/>}{saving ? "Importing..." : `Import ${rows.length || ""} products`}
          </button>
        </div>
      </section>
    </div>}
  </>;
}
