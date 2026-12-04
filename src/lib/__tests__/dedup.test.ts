import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parseDocxLocations } from "../parsers/docxParser";
import { parseCsvLocations } from "../parsers/csvParser";
import { buildCanonicalKey, computeMarginalDiff } from "../dedup";
import type { LocationRecord } from "@/db/store";

const ROOT = process.cwd();

describe("WAIGD DOCX & CSV Parsers", () => {
  it("parses all 36 locations from WAIGD_LocationTemplate_v120426.docx", async () => {
    const buf = fs.readFileSync(path.join(ROOT, "WAIGD_LocationTemplate_v120426.docx"));
    const parsed = await parseDocxLocations(buf);
    expect(parsed.formatError).toBeUndefined();
    expect(parsed.rows).toHaveLength(36);
    expect(parsed.rows[0].name).toBe("Pontocho");
    expect(parsed.rows[0].city).toBe("Kyoto");
    expect(parsed.rows[35].name).toBe("Harry Potter Mahou Dokoro Osaka (LUCUA)");
  });

  it("parses WAIGD_LocationTemplate.docx and WAIGD_LocationTemplate.csv identically", async () => {
    const docxBuf = fs.readFileSync(path.join(ROOT, "WAIGD_LocationTemplate.docx"));
    const csvStr = fs.readFileSync(path.join(ROOT, "WAIGD_LocationTemplate.csv"), "utf-8");

    const docxParsed = await parseDocxLocations(docxBuf);
    const csvParsed = parseCsvLocations(csvStr);

    expect(docxParsed.formatError).toBeUndefined();
    expect(csvParsed.formatError).toBeUndefined();
    expect(docxParsed.rows).toHaveLength(36);
    expect(csvParsed.rows).toHaveLength(36);
    expect(docxParsed.rows.map((r) => r.name)).toEqual(csvParsed.rows.map((r) => r.name));
  });
});

describe("Marginal-Only Non-Overwriting Deduplication Algorithm", () => {
  const existing: LocationRecord[] = [
    {
      id: 1,
      canonicalKey: buildCanonicalKey("Kyoto", "Kiyomizu-dera"),
      name: "Kiyomizu-dera",
      category: "Buddhist Temple",
      city: "Kyoto",
      latitude: 34.99485,
      longitude: 135.78504,
      description: "Original description.",
      coordSource: "file",
      sourceFilename: "seed.docx",
      sameBuildingNotice: null,
      createdAt: "2026-12-04T00:00:00.000Z",
    },
    {
      id: 2,
      canonicalKey: buildCanonicalKey("Nagoya", "Harry Potter Mahou Dokoro Nagoya"),
      name: "Harry Potter Mahou Dokoro Nagoya",
      category: "Harry Potter",
      city: "Nagoya",
      latitude: 35.17,
      longitude: 136.9086,
      description: "Original HP shop.",
      coordSource: "file",
      sourceFilename: "seed.docx",
      sameBuildingNotice: null,
      createdAt: "2026-12-04T00:00:00.000Z",
    },
  ];

  it("never overwrites existing locations or coordinates and only returns marginal additions", async () => {
    const mockGeocode = vi.fn(async () => ({ latitude: 34.6687, longitude: 135.5013 }));

    const result = await computeMarginalDiff({
      existing,
      sourceFilename: "update.csv",
      geocodeFn: mockGeocode,
      parsedRows: [
        // 1. Existing location with different punctuation & mutated coordinates -> MUST BE SKIPPED
        {
          rowNumber: 2,
          name: "kiyomizu dera",
          category: "Buddhist Temple",
          city: "Kyoto",
          latitude: "35.0",
          longitude: "135.8",
          description: "Attempted overwrite.",
        },
        // 2. Existing location missing coordinates -> MUST BE SKIPPED BEFORE GEOCODING
        {
          rowNumber: 3,
          name: "Kiyomizu-dera",
          category: "Buddhist Temple",
          city: "Kyoto",
          latitude: "",
          longitude: "",
          description: "Should not trigger geocoder.",
        },
        // 3. Same-building distinct venue within 50m (Oasis 21 right above Mahou Dokoro Nagoya) -> ALLOWED with notice
        {
          rowNumber: 4,
          name: "Oasis 21 Spaceship-Aqua",
          category: "Scenic Cityscape",
          city: "Nagoya",
          latitude: "35.1701",
          longitude: "136.9087",
          description: "Glass rooftop park and illuminated landmark above Sakae Station.",
        },
        // 4. Brand-new marginal venue without coordinates -> GEOCODED & ADDED
        {
          rowNumber: 5,
          name: "Osaka Comedy Club",
          category: "English Show",
          city: "Osaka",
          latitude: "",
          longitude: "",
          description: "Dedicated English-language stand-up comedy club in Namba/Dotonbori.",
        },
        // 5. Invalid category -> ERROR
        {
          rowNumber: 6,
          name: "Random Mall",
          category: "Shopping Mall",
          city: "Osaka",
          latitude: "34.67",
          longitude: "135.50",
          description: "Not in allowed 9 categories.",
        },
      ],
    });

    expect(result.marginalToAdd).toHaveLength(2);
    expect(result.marginalToAdd[0].name).toBe("Oasis 21 Spaceship-Aqua");
    expect(result.marginalToAdd[0].sameBuildingNotice).toContain("Co-located");
    expect(result.marginalToAdd[1].name).toBe("Osaka Comedy Club");
    expect(result.marginalToAdd[1].coordSource).toBe("geocoded");
    expect(result.skippedExisting).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
    // Geocoder MUST only be called ONCE (for Osaka Comedy Club, NOT for existing Kiyomizu-dera!)
    expect(mockGeocode).toHaveBeenCalledTimes(1);
  });
});
