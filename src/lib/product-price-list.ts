export type ProductImportRow = {
  sku: string;
  name: string;
  hsnSac: string;
  unit: string;
  gstRate: string;
  salePrice: string;
  purchasePrice: string;
  imageKey?: string;
};

export type PdfTextPosition = { text: string; x: number; y: number; width: number; height: number };
export type PdfImageRegion = { key: string; x: number; y: number; width: number; height: number };

export function parseProductPdfPageRows(
  items: PdfTextPosition[],
  images: PdfImageRegion[],
  pageWidth: number,
): ProductImportRow[] {
  const skuItems = items.filter(item => /^[A-Z]\d{7,}$/i.test(item.text.trim()));
  if (!skuItems.length) return [];

  const columns: { center: number; codes: PdfTextPosition[] }[] = [];
  for (const code of [...skuItems].sort((a, b) => a.x - b.x)) {
    const column = columns.find(candidate => Math.abs(candidate.center - code.x) < 35);
    if (column) {
      column.codes.push(code);
      column.center = column.codes.reduce((sum, item) => sum + item.x, 0) / column.codes.length;
    } else {
      columns.push({ center: code.x, codes: [code] });
    }
  }
  columns.sort((a, b) => a.center - b.center);

  const rows: ProductImportRow[] = [];
  for (const [columnIndex, column] of columns.entries()) {
    const left = columnIndex === 0 ? 0 : (columns[columnIndex - 1].center + column.center) / 2;
    const right = columnIndex === columns.length - 1 ? pageWidth : (column.center + columns[columnIndex + 1].center) / 2;
    const columnItems = items.filter(item => item.x >= left && item.x < right);
    const columnImages = images.filter(image => {
      const center = image.x + image.width / 2;
      return center >= left && center < right && image.width >= 35 && image.height >= 25;
    });

    for (const code of column.codes) {
      const rowItems = columnItems
        .filter(item => Math.abs(item.y - code.y) <= Math.max(3, code.height * 0.4))
        .sort((a, b) => a.x - b.x);
      const prefix = rowItems.filter(item => item.x < code.x).map(item => item.text).join(" ");
      const size = prefix.match(/\d+(?:\.\d+)?\s*[x×]\s*\d+(?:\.\d+)?(?:\s*[x×]\s*\d+(?:\.\d+)?)?/i)?.[0] ?? "";
      const afterCode = rowItems.filter(item => item.x > code.x + code.width * 0.4).map(item => item.text).join(" ");
      const prices = [...afterCode.matchAll(/(\d[\d,]*(?:\.\d{1,2})?)/g)];
      const salePrice = numberText(prices.at(-1)?.[1]);
      if (!salePrice) continue;

      const image = columnImages
        .filter(candidate => candidate.y + candidate.height <= code.y + code.height)
        .sort((a, b) => b.y + b.height - (a.y + a.height))[0];
      const title = image
        ? columnItems
          .filter(item =>
            item.x >= image.x + image.width * 0.75 &&
            item.y >= image.y - 8 &&
            item.y <= image.y + image.height + 8 &&
            !/\b(?:size|product|code|price|pkg|std|mast|per\s*pc)\b/i.test(item.text),
          )
          .sort((a, b) => a.y - b.y || a.x - b.x)
          .map(item => item.text)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim()
        : "";

      rows.push({
        sku: code.text.trim().toUpperCase(),
        name: [title, size].filter(Boolean).join(" ") || `Product ${code.text.trim()}`,
        hsnSac: "",
        unit: "pcs",
        gstRate: "0",
        salePrice,
        purchasePrice: "0",
        ...(image ? { imageKey: image.key } : {}),
      });
    }
  }
  return rows;
}

export function duplicateSkuIssues(rows: ProductImportRow[]): string[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const sku = row.sku.trim().toUpperCase();
    if (sku) counts.set(sku, (counts.get(sku) ?? 0) + 1);
  }
  return rows.map(row => {
    const sku = row.sku.trim().toUpperCase();
    return sku && (counts.get(sku) ?? 0) > 1
      ? `SKU ${sku} appears more than once in this import. Edit the SKU or remove a duplicate row.`
      : "";
  });
}

export function uniquifyDuplicateSkus(rows: ProductImportRow[]): { rows: ProductImportRow[]; renamedCount: number } {
  const used = new Set<string>();
  let renamedCount = 0;
  const uniqueRows = rows.map(row => {
    const originalSku = row.sku.trim().toUpperCase();
    if (!originalSku || !used.has(originalSku)) {
      if (originalSku) used.add(originalSku);
      return { ...row, sku: originalSku || row.sku };
    }

    renamedCount++;
    let suffix = 2;
    let sku = "";
    do {
      const ending = `-${suffix++}`;
      sku = `${originalSku.slice(0, 80 - ending.length)}${ending}`;
    } while (used.has(sku));
    used.add(sku);
    return { ...row, sku };
  });
  return { rows: uniqueRows, renamedCount };
}

type ProductImportField = Exclude<keyof ProductImportRow, "imageKey">;

const headerAliases: Record<ProductImportField, string[]> = {
  sku: ["sku", "itemcode", "productcode", "code", "materialcode", "partno"],
  name: ["productname", "itemname", "materialname", "product", "item", "description", "productdescription", "itemdescription", "particulars", "materialdescription"],
  hsnSac: ["hsn", "hsncode", "sac", "saccode"],
  unit: ["unit", "uom", "measure", "pack"],
  gstRate: ["gst", "gstrate", "gstpercent", "gstpercentage", "taxrate"],
  salePrice: ["saleprice", "sellingprice", "sellingrate", "unitprice", "unitrate", "rate", "price", "mrp", "mrpinclgst", "listprice", "retailprice", "basicrate"],
  purchasePrice: ["purchaseprice", "costprice", "tradeprice"],
};

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function numberText(value: unknown): string {
  const raw = text(value).replace(/[₹,\s%]|INR/gi, "");
  if (!raw) return "";
  const valueNumber = Number(raw);
  return Number.isFinite(valueNumber) ? String(valueNumber) : "";
}

function generatedSku(index: number): string {
  return `IMPORT-${String(index).padStart(4, "0")}`;
}

function columnFor(headers: string[], field: ProductImportField): number {
  const aliases = headerAliases[field];
  return headers.findIndex(header => aliases.includes(header.toLowerCase().replace(/[^a-z0-9]/g, "")));
}

export function parsePriceListTableWithSourceRows(table: unknown[][]): { row: ProductImportRow; sourceRowIndex: number }[] {
  const headerIndex = table.slice(0, 20).findIndex(row => {
    const headers = row.map(text);
    return columnFor(headers, "name") >= 0 && columnFor(headers, "salePrice") >= 0;
  });
  if (headerIndex < 0) {
    throw new Error("Could not identify product-name and price columns. Include clear headers such as Product Name and Price.");
  }

  const headers = table[headerIndex].map(text);
  const columns = Object.fromEntries(
    (Object.keys(headerAliases) as ProductImportField[]).map(field => [field, columnFor(headers, field)]),
  ) as Record<ProductImportField, number>;
  const imported: { row: ProductImportRow; sourceRowIndex: number }[] = [];

  for (const [sourceRowIndex, cells] of table.entries()) {
    if (sourceRowIndex <= headerIndex) continue;
    const cell = (field: ProductImportField) => columns[field] < 0 ? "" : text(cells[columns[field]]);
    const name = cell("name");
    if (!name) continue;

    imported.push({
      row: {
        sku: cell("sku").toUpperCase() || generatedSku(imported.length + 1),
        name,
        hsnSac: cell("hsnSac").toUpperCase(),
        unit: cell("unit") || "pcs",
        gstRate: numberText(cell("gstRate")) || "0",
        salePrice: numberText(cell("salePrice")) || "0",
        purchasePrice: numberText(cell("purchasePrice")) || "0",
      },
      sourceRowIndex,
    });
  }

  if (!imported.length) throw new Error("No products were found below the column headings.");
  return imported;
}

export function parsePriceListTable(table: unknown[][]): ProductImportRow[] {
  return parsePriceListTableWithSourceRows(table).map(item => item.row);
}

export function parsePriceListPdfLines(lines: string[]): ProductImportRow[] {
  const imported: ProductImportRow[] = [];
  const amountPattern = /(?:₹|INR)\s*([\d,]+(?:\.\d{1,2})?)|(?<![A-Za-z])(\d[\d,]*\.\d{1,2})/gi;
  const hsnPattern = /\b(?:HSN|SAC)\s*[:#-]?\s*([A-Z0-9]{4,12})\b/i;
  const skippedLine = /^\s*(?:page\s+\d+|subtotal|grand total|total\b|terms and conditions)\b/i;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, " ").trim();
    if (!line || skippedLine.test(line) || /\b(product|item)\s+(?:name|description)\b/i.test(line)) continue;

    const amounts = [...line.matchAll(amountPattern)];
    const explicitAmount = amounts[amounts.length - 1];
    const trailingInteger = explicitAmount ? null : /(?:^|\s)(\d[\d,]*)\s*$/.exec(line);
    if (!explicitAmount && !trailingInteger) continue;
    const amountIndex = explicitAmount
      ? explicitAmount.index
      : line.lastIndexOf(trailingInteger![1]);
    const amountLength = explicitAmount ? explicitAmount[0].length : trailingInteger![1].length;
    const salePrice = numberText(explicitAmount?.[1] ?? explicitAmount?.[2] ?? trailingInteger?.[1]);
    if (!salePrice) continue;

    const firstToken = line.match(/^[A-Z0-9][A-Z0-9._/-]{0,38}[A-Z0-9]/i)?.[0] ?? "";
    const hasSku = /[A-Z]/i.test(firstToken)
      && (/[._/-]/.test(firstToken) || (firstToken.length >= 4 && /\d/.test(firstToken)));
    const sku = hasSku ? firstToken.toUpperCase() : generatedSku(imported.length + 1);
    const hsn = line.match(hsnPattern)?.[1] ?? "";
    const name = (line.slice(0, amountIndex) + line.slice(amountIndex + amountLength))
      .replace(/\b\d+(?:\.\d+)?\s*%/g, " ")
      .replace(hsnPattern, " ")
      .replace(hasSku ? new RegExp(`^${firstToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i") : /$^/, " ")
      .replace(/[|•]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!name || /^(?:gst|tax|discount|net amount|gross amount|rate|price|amount|taxable value)\b/i.test(name)) continue;
    imported.push({
      sku,
      name,
      hsnSac: hsn.toUpperCase(),
      unit: "pcs",
      gstRate: line.match(/\b(\d+(?:\.\d+)?)\s*%/)?.[1] ?? "0",
      salePrice,
      purchasePrice: "0",
    });
  }

  if (!imported.length) {
    throw new Error("No readable product rows were found. Scanned PDFs need OCR; try a text-based PDF or Excel file.");
  }
  return imported;
}

export function parsePriceListCsv(csv: string): unknown[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = csv.replace(/^\uFEFF/, "");

  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (character === '"') {
      if (quoted && source[index + 1] === '"') {
        cell += '"';
        index++;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && source[index + 1] === "\n") index++;
      row.push(cell);
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }

  if (quoted) throw new Error("The CSV file contains an unclosed quoted field.");
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}
