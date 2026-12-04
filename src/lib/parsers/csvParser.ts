import Papa from "papaparse";
import { EXPECTED_HEADERS } from "@/lib/constants";
import type { ParseResult, RawLocationRow } from "./docxParser";

/**
 * Parses a WAIGD-formatted .csv string:
 * - Requires header row with columns: Name, Category, City, Latitude, Longitude, Description
 * - Handles UTF-8 BOM, CRLF/LF, quoted fields, and Unicode characters.
 */
export function parseCsvLocations(csvText: string): ParseResult {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const result = Papa.parse<string[]>(cleaned, {
    skipEmptyLines: "greedy",
  });

  if (result.errors.length > 0 && result.data.length === 0) {
    return {
      rows: [],
      formatError: `CSV parse error: ${result.errors[0].message}`,
    };
  }

  if (result.data.length < 2) {
    return {
      rows: [],
      formatError: "CSV must include a header row and at least one location row.",
    };
  }

  const rawHeaders = result.data[0].map((h) => (h ?? "").trim());
  const lowerHeaders = rawHeaders.map((h) => h.toLowerCase());

  const colIndex: Record<string, number> = {};
  for (const expected of EXPECTED_HEADERS) {
    const idx = lowerHeaders.indexOf(expected.toLowerCase());
    if (idx === -1) {
      return {
        rows: [],
        formatError: `Missing required CSV column "${expected}". Expected headers: ${EXPECTED_HEADERS.join(", ")}.`,
      };
    }
    colIndex[expected] = idx;
  }

  const rows: RawLocationRow[] = [];
  for (let i = 1; i < result.data.length; i++) {
    const r = result.data[i];
    const name = (r[colIndex.Name] ?? "").trim();
    const category = (r[colIndex.Category] ?? "").trim();
    const city = (r[colIndex.City] ?? "").trim();
    const latitude = (r[colIndex.Latitude] ?? "").trim();
    const longitude = (r[colIndex.Longitude] ?? "").trim();
    const description = (r[colIndex.Description] ?? "").trim();

    if (!name && !category && !city && !latitude && !longitude && !description) {
      continue;
    }

    rows.push({
      rowNumber: i + 1,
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
