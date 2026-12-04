import fs from "node:fs";
import path from "node:path";
import {
  appendMarginalLocations,
  listItineraryItems,
  listLocations,
  recordUploadBatch,
  replaceItineraryItems,
  type LocationRecord,
} from "@/db/store";
import { parseDocxLocations } from "@/lib/parsers/docxParser";
import { computeMarginalDiff } from "@/lib/dedup";

const INITIAL_DOCX_FILENAME = "WAIGD_LocationTemplate_v120426.docx";

const globalForBootstrap = globalThis as unknown as {
  __waigdBootstrapped?: Promise<void>;
};

/**
 * Ensures the initial array from WAIGD_LocationTemplate_v120426.docx is populated
 * when the store is empty. Always append-only — never overwrites existing locations.
 */
export async function ensureInitialSeed(): Promise<{
  seeded: boolean;
  addedCount: number;
  totalLocations: number;
}> {
  const existing = await listLocations();
  if (existing.length > 0) {
    return { seeded: false, addedCount: 0, totalLocations: existing.length };
  }

  const docxPath = path.join(process.cwd(), INITIAL_DOCX_FILENAME);
  if (!fs.existsSync(docxPath)) {
    return { seeded: false, addedCount: 0, totalLocations: 0 };
  }

  const buffer = fs.readFileSync(docxPath);
  const parsed = await parseDocxLocations(buffer);
  if (parsed.formatError || parsed.rows.length === 0) {
    return { seeded: false, addedCount: 0, totalLocations: 0 };
  }

  const diff = await computeMarginalDiff({
    existing: [],
    parsedRows: parsed.rows,
    sourceFilename: INITIAL_DOCX_FILENAME,
  });

  const inserted = await appendMarginalLocations(diff.marginalToAdd);
  if (inserted.length > 0) {
    await recordUploadBatch({
      filename: INITIAL_DOCX_FILENAME,
      fileType: "docx",
      totalRows: parsed.rows.length,
      addedCount: inserted.length,
      skippedCount: diff.summary.skippedCount,
      errorCount: diff.summary.errorCount,
    });
    await seedDefaultItineraryIfEmpty(inserted);
  }

  const all = await listLocations();
  return { seeded: true, addedCount: inserted.length, totalLocations: all.length };
}

export async function ensureBootstrappedOnce(): Promise<void> {
  if (!globalForBootstrap.__waigdBootstrapped) {
    globalForBootstrap.__waigdBootstrapped = ensureInitialSeed().then(() => undefined);
  }
  await globalForBootstrap.__waigdBootstrapped;
}

async function seedDefaultItineraryIfEmpty(locs: LocationRecord[]): Promise<void> {
  const current = await listItineraryItems("default");
  if (current.length > 0 || locs.length === 0) return;

  const byName = new Map(locs.map((l) => [l.name.toLowerCase(), l]));
  const pick = (name: string) => byName.get(name.toLowerCase());

  // Starter multi-day itinerary grouped logically by city across Kyoto, Nagoya, Osaka, and Nara
  const plan: Array<{ day: number; names: string[]; times: string[] }> = [
    {
      day: 1,
      names: [
        "Atsuta Jingu",
        "Shirotori Garden",
        "Osu Kannon",
        "Nagoya Castle",
        "Harry Potter Mahou Dokoro Nagoya",
      ],
      times: ["09:00", "10:30", "13:00", "15:00", "17:30"],
    },
    {
      day: 2,
      names: [
        "Arashiyama Bamboo Grove",
        "Tenryu-ji",
        "Nonomiya Shrine",
        "Togetsukyo Bridge",
        "Kinkaku-ji",
        "Nijo Castle",
        "Pontocho",
      ],
      times: ["07:30", "08:30", "09:45", "10:45", "13:00", "15:15", "18:30"],
    },
    {
      day: 3,
      names: [
        "Kiyomizu-dera",
        "Sannenzaka",
        "Maruyama Park",
        "Yasaka Shrine",
        "Shirakawa Canal, Gion",
        "Fushimi Inari Taisha",
      ],
      times: ["07:30", "09:15", "10:30", "11:30", "14:00", "16:30"],
    },
    {
      day: 4,
      names: [
        "Universal Studios Japan – Wizarding World of Harry Potter",
        "Harry Potter Mahou Dokoro Osaka (LUCUA)",
        "Osaka Castle Park",
        "Kema Sakuranomiya Park",
      ],
      times: ["08:30", "15:30", "17:00", "18:15"],
    },
    {
      day: 5,
      names: ["Nara Park", "Todai-ji", "Kasuga Taisha"],
      times: ["09:30", "10:30", "13:00"],
    },
  ];

  const items: Array<{
    locationId: number;
    dayNumber: number;
    sortOrder: number;
    plannedTime: string;
  }> = [];

  for (const dayPlan of plan) {
    let order = 0;
    dayPlan.names.forEach((n, idx) => {
      const found = pick(n);
      if (found) {
        items.push({
          locationId: found.id,
          dayNumber: dayPlan.day,
          sortOrder: order++,
          plannedTime: dayPlan.times[idx] ?? "10:00",
        });
      }
    });
  }

  if (items.length > 0) {
    await replaceItineraryItems("default", items);
  }
}
