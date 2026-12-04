import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import { EXPECTED_HEADERS } from "@/lib/constants";

export interface RawLocationRow {
  rowNumber: number;
  name: string;
  category: string;
  city: string;
  latitude: string;
  longitude: string;
  description: string;
}

export interface ParseResult {
  rows: RawLocationRow[];
  formatError?: string;
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function extractTextFromNode(node: unknown): string {
  if (node === null || node === undefined) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) {
    return node.map(extractTextFromNode).join("");
  }
  if (typeof node === "object") {
    const obj = node as Record<string, unknown>;
    if ("w:t" in obj) {
      return extractTextFromNode(obj["w:t"]);
    }
    if ("#text" in obj) {
      return String(obj["#text"]);
    }
    if ("w:br" in obj) {
      return " ";
    }
    // Traverse child runs/hyperlinks in order
    let acc = "";
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith("@_")) continue;
      if (k === "w:pPr" || k === "w:rPr" || k === "w:tcPr" || k === "w:tblPr" || k === "w:tblGrid") {
        continue;
      }
      acc += extractTextFromNode(v);
    }
    return acc;
  }
  return "";
}

function extractCellText(cell: Record<string, unknown>): string {
  const paragraphs = asArray(cell["w:p"] as Record<string, unknown> | Record<string, unknown>[]);
  if (paragraphs.length === 0) {
    return extractTextFromNode(cell).trim();
  }
  return paragraphs
    .map((p) => extractTextFromNode(p).trim())
    .filter((line) => line.length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses a WAIGD-formatted .docx buffer:
 * - Reads ONLY the first <w:tbl> in word/document.xml (text outside the table is ignored).
 * - Requires header row matching: Name | Category | City | Latitude | Longitude | Description.
 */
export async function parseDocxLocations(buffer: Buffer | ArrayBuffer): Promise<ParseResult> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return { rows: [], formatError: "Invalid .docx file (could not open OOXML archive)." };
  }

  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    return { rows: [], formatError: "Invalid .docx file (missing word/document.xml)." };
  }

  const xmlText = await docXmlFile.async("string");
  const parser = new XMLParser({
    ignoreAttributes: false,
    preserveOrder: false,
    trimValues: false,
    parseTagValue: false,
  });

  const parsed = parser.parse(xmlText) as Record<string, unknown>;
  const documentNode = parsed["w:document"] as Record<string, unknown> | undefined;
  const bodyNode = documentNode?.["w:body"] as Record<string, unknown> | undefined;

  if (!bodyNode) {
    return { rows: [], formatError: "Invalid .docx structure (missing w:body)." };
  }

  const tables = asArray(bodyNode["w:tbl"] as Record<string, unknown> | Record<string, unknown>[]);
  if (tables.length === 0) {
    return {
      rows: [],
      formatError:
        "No table found in .docx file. Place locations in the first table with headers: Name | Category | City | Latitude | Longitude | Description.",
    };
  }

  // Per template rule: read ONLY the first table
  const firstTable = tables[0];
  const tableRows = asArray(
    firstTable["w:tr"] as Record<string, unknown> | Record<string, unknown>[]
  );

  if (tableRows.length < 2) {
    return {
      rows: [],
      formatError: "The first table has no data rows beneath the header row.",
    };
  }

  const headerCells = asArray(
    tableRows[0]["w:tc"] as Record<string, unknown> | Record<string, unknown>[]
  ).map(extractCellText);

  const normalizedHeaders = headerCells.map((h) => h.trim().toLowerCase());
  const expectedLower = EXPECTED_HEADERS.map((h) => h.toLowerCase());

  const headersMatch =
    normalizedHeaders.length >= expectedLower.length &&
    expectedLower.every((exp, idx) => normalizedHeaders[idx] === exp);

  if (!headersMatch) {
    return {
      rows: [],
      formatError: `Header row mismatch. Expected: ${EXPECTED_HEADERS.join(" | ")}. Found: ${headerCells.join(" | ") || "(empty)"}.`,
    };
  }

  const rows: RawLocationRow[] = [];
  for (let i = 1; i < tableRows.length; i++) {
    const cells = asArray(
      tableRows[i]["w:tc"] as Record<string, unknown> | Record<string, unknown>[]
    ).map(extractCellText);

    const [name = "", category = "", city = "", latitude = "", longitude = "", description = ""] =
      cells;

    // Skip completely empty rows
    if (!name && !category && !city && !latitude && !longitude && !description) {
      continue;
    }

    rows.push({
      rowNumber: i + 1, // 1-based table row (Row 1 is header, Row 2 is first data row)
      name,
      category,
      city,
      latitude,
      longitude,
      description,
    });
  }

  return { rows };
}
