import assert from "node:assert/strict";
import { test } from "node:test";
import { duplicateSkuIssues, parsePriceListCsv, parsePriceListPdfLines, parsePriceListTable, parsePriceListTableWithSourceRows, parseProductPdfPageRows, uniquifyDuplicateSkus } from "../src/lib/product-price-list";

test("maps Excel price-list headers and generates an SKU when absent", () => {
  const products = parsePriceListTable([
    ["Product Name", "HSN Code", "UOM", "GST %", "Selling Price"],
    ["Steel bottle", "732393", "pcs", "18%", "₹1,250.50"],
  ]);
  assert.deepEqual(products, [{
    sku: "IMPORT-0001",
    name: "Steel bottle",
    hsnSac: "732393",
    unit: "pcs",
    gstRate: "18",
    salePrice: "1250.5",
    purchasePrice: "0",
  }]);
});

test("preserves source row positions when parsing Excel price lists", () => {
  const products = parsePriceListTableWithSourceRows([
    ["Product Name", "Price"],
    ["Steel bottle", "1250"],
    ["", ""],
    ["Travel mug", "980"],
  ]);
  assert.deepEqual(products.map(item => item.sourceRowIndex), [1, 3]);
  assert.deepEqual(products.map(item => item.row.sku), ["IMPORT-0001", "IMPORT-0002"]);
});

test("extracts product rows and prices from text-based PDF lines", () => {
  const products = parsePriceListPdfLines([
    "Product Name HSN Rate",
    "AB-12 Steel bottle HSN: 732393 18% ₹1,250.50",
    "Cup set 450",
    "3M Tape 125",
    "GST 18% 450",
    "Grand Total ₹1,250.50",
  ]);
  assert.equal(products.length, 3);
  assert.equal(products[0].sku, "AB-12");
  assert.equal(products[0].name, "Steel bottle");
  assert.equal(products[0].hsnSac, "732393");
  assert.equal(products[0].gstRate, "18");
  assert.equal(products[0].salePrice, "1250.5");
  assert.equal(products[1].salePrice, "450");
  assert.equal(products[2].name, "3M Tape");
  assert.equal(products[2].sku, "IMPORT-0003");
});

test("associates PDF group images and headings with each SKU size variant", () => {
  const rows = parseProductPdfPageRows([
    { text: "REDUCER COUPLER-SOC", x: 150, y: 55, width: 140, height: 12 },
    { text: "2.0 x 1.5", x: 15, y: 120, width: 55, height: 10 },
    { text: "M052801114", x: 150, y: 120, width: 70, height: 10 },
    { text: "50", x: 230, y: 120, width: 10, height: 10 },
    { text: "20.50", x: 280, y: 120, width: 30, height: 10 },
    { text: "2.5 x 2.0", x: 15, y: 140, width: 55, height: 10 },
    { text: "M052801115", x: 150, y: 140, width: 70, height: 10 },
    { text: "60", x: 230, y: 140, width: 10, height: 10 },
    { text: "25.75", x: 280, y: 140, width: 30, height: 10 },
    { text: "END CAP-SOC", x: 500, y: 55, width: 110, height: 12 },
    { text: "1.0 x 1.0", x: 365, y: 120, width: 55, height: 10 },
    { text: "M052802114", x: 500, y: 120, width: 70, height: 10 },
    { text: "12.00", x: 630, y: 120, width: 30, height: 10 },
  ], [
    { key: "image-one", x: 15, y: 20, width: 120, height: 60 },
    { key: "image-two", x: 365, y: 20, width: 120, height: 60 },
  ], 700);

  assert.deepEqual(rows.map(({ sku, name, salePrice, imageKey }) => ({ sku, name, salePrice, imageKey })), [
    { sku: "M052801114", name: "REDUCER COUPLER-SOC 2.0 x 1.5", salePrice: "20.5", imageKey: "image-one" },
    { sku: "M052801115", name: "REDUCER COUPLER-SOC 2.5 x 2.0", salePrice: "25.75", imageKey: "image-one" },
    { sku: "M052802114", name: "END CAP-SOC 1.0 x 1.0", salePrice: "12", imageKey: "image-two" },
  ]);
});

test("parses quoted CSV fields and multiline product names", () => {
  const products = parsePriceListTable(parsePriceListCsv(
    'Product Name,Price\r\n"Steel, insulated bottle",1250\r\n"Travel mug\nlarge",980',
  ));
  assert.equal(products[0].name, "Steel, insulated bottle");
  assert.equal(products[1].name, "Travel mug\nlarge");
});

test("reports spreadsheets without recognizable product and price headings", () => {
  assert.throws(() => parsePriceListTable([["A", "B"], ["Bottle", "100"]]), /Could not identify/);
});

test("flags every matching SKU without treating letter case as distinct", () => {
  const rows = [
    { sku: "COUPLER-SOC", name: "Socket Coupler", hsnSac: "", unit: "pcs", gstRate: "18", salePrice: "100", purchasePrice: "0" },
    { sku: "coupler-soc", name: "Socket Coupler", hsnSac: "", unit: "pcs", gstRate: "18", salePrice: "100", purchasePrice: "0" },
    { sku: "OTHER-1", name: "Other", hsnSac: "", unit: "pcs", gstRate: "18", salePrice: "100", purchasePrice: "0" },
  ];
  const issues = duplicateSkuIssues(rows);
  assert.match(issues[0], /COUPLER-SOC/);
  assert.match(issues[1], /COUPLER-SOC/);
  assert.equal(issues[2], "");
});

test("adds unique suffixes to repeated SKUs without colliding with existing suffixes", () => {
  const row = { sku: "COUPLER-SOC", name: "Socket Coupler", hsnSac: "", unit: "pcs", gstRate: "18", salePrice: "100", purchasePrice: "0" };
  const result = uniquifyDuplicateSkus([
    row,
    { ...row, sku: "coupler-soc" },
    { ...row, sku: "COUPLER-SOC-2" },
    row,
  ]);
  assert.deepEqual(result.rows.map(item => item.sku), [
    "COUPLER-SOC",
    "COUPLER-SOC-2",
    "COUPLER-SOC-2-2",
    "COUPLER-SOC-3",
  ]);
  assert.equal(result.renamedCount, 3);
  assert.equal(duplicateSkuIssues(result.rows).some(Boolean), false);
});
