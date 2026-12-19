import { strFromU8, unzipSync } from "fflate";

export type XlsxEmbeddedImage = {
  row: number;
  column: number;
  mimeType: string;
  data: Uint8Array;
};

const relationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function parseXml(xml: string | undefined): Document | null {
  if (!xml) return null;
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.getElementsByTagName("parsererror").length) {
    throw new Error("The workbook contains invalid image metadata.");
  }
  return document;
}

function relationship(document: Document | null, id: string | null): Element | undefined {
  if (!document || !id) return undefined;
  return [...document.getElementsByTagNameNS("*", "Relationship")]
    .find(item => item.getAttribute("Id") === id && item.getAttribute("TargetMode") !== "External");
}

function resolveZipPath(directory: string, target: string): string {
  const parts = target.startsWith("/") ? [] : directory.split("/").filter(Boolean);
  for (const part of target.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

function relationshipsPath(sourcePath: string): string {
  const parts = sourcePath.split("/");
  const fileName = parts.pop()!;
  return [...parts, "_rels", `${fileName}.rels`].join("/");
}

function mimeTypeForPath(path: string): string | null {
  const extension = path.split(".").pop()?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "webp") return "image/webp";
  if (extension === "gif") return "image/gif";
  return null;
}

export function extractXlsxEmbeddedImages(buffer: ArrayBuffer): XlsxEmbeddedImage[] {
  const files = unzipSync(new Uint8Array(buffer));
  const workbook = parseXml(files["xl/workbook.xml"] && strFromU8(files["xl/workbook.xml"]));
  const firstSheet = workbook?.getElementsByTagNameNS("*", "sheet").item(0);
  const sheetId = firstSheet?.getAttributeNS(relationshipNamespace, "id") ?? null;
  const workbookRelationships = parseXml(files["xl/_rels/workbook.xml.rels"] && strFromU8(files["xl/_rels/workbook.xml.rels"]));
  const sheetTarget = relationship(workbookRelationships, sheetId)?.getAttribute("Target");
  if (!sheetTarget) return [];

  const sheetPath = resolveZipPath("xl", sheetTarget);
  const sheetXml = parseXml(files[sheetPath] && strFromU8(files[sheetPath]));
  const sheetRelationships = parseXml(files[relationshipsPath(sheetPath)] && strFromU8(files[relationshipsPath(sheetPath)]));
  const drawingId = sheetXml?.getElementsByTagNameNS("*", "drawing").item(0)?.getAttributeNS(relationshipNamespace, "id") ?? null;
  const drawingTarget = relationship(sheetRelationships, drawingId)?.getAttribute("Target");
  if (!drawingTarget) return [];

  const drawingPath = resolveZipPath(sheetPath.split("/").slice(0, -1).join("/"), drawingTarget);
  const drawing = parseXml(files[drawingPath] && strFromU8(files[drawingPath]));
  const drawingRelationships = parseXml(files[relationshipsPath(drawingPath)] && strFromU8(files[relationshipsPath(drawingPath)]));
  if (!drawing || !drawingRelationships) return [];

  const anchors = [
    ...drawing.getElementsByTagNameNS("*", "oneCellAnchor"),
    ...drawing.getElementsByTagNameNS("*", "twoCellAnchor"),
  ];
  const images: XlsxEmbeddedImage[] = [];
  for (const anchor of anchors) {
    const from = anchor.getElementsByTagNameNS("*", "from").item(0);
    const row = Number(from?.getElementsByTagNameNS("*", "row").item(0)?.textContent);
    const column = Number(from?.getElementsByTagNameNS("*", "col").item(0)?.textContent);
    const embedId = anchor.getElementsByTagNameNS("*", "blip").item(0)?.getAttributeNS(relationshipNamespace, "embed") ?? null;
    if (!Number.isInteger(row) || row < 0 || !Number.isInteger(column) || column < 0 || !embedId) continue;

    const target = relationship(drawingRelationships, embedId)?.getAttribute("Target");
    if (!target) continue;
    const imagePath = resolveZipPath(drawingPath.split("/").slice(0, -1).join("/"), target);
    const mimeType = mimeTypeForPath(imagePath);
    const data = files[imagePath];
    if (mimeType && data) images.push({ row, column, mimeType, data: new Uint8Array(data) });
  }
  return images;
}
