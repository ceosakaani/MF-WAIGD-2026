import {
  ALIAS_NAME_SIMILARITY_THRESHOLD,
  CATEGORIES,
  CITIES,
  CORRIDOR_BBOX,
  MAX_DESCRIPTION_CHARS,
  PROXIMITY_METERS,
  type Category,
  type City,
} from "@/lib/constants";
import type { LocationRecord, NewLocationInput } from "@/db/store";
import type { RawLocationRow } from "./parsers/docxParser";

const CITY_LOOKUP = new Map<string, City>(CITIES.map((c) => [c.toLowerCase(), c]));
const CATEGORY_LOOKUP = new Map<string, Category>(CATEGORIES.map((c) => [c.toLowerCase(), c]));

// Friendly aliases for slight phrasing variants while strictly enforcing the 9 categories
const CATEGORY_ALIASES: Record<string, Category> = {
  "natural landscapes": "Natural Landscape",
  "scenic city landscape": "Scenic Cityscape",
  "scenic city landscapes": "Scenic Cityscape",
  "harry potter-related locale": "Harry Potter",
  "harry potter-related locales": "Harry Potter",
  "harry potter locale": "Harry Potter",
  "english language show": "English Show",
  "english language shows": "English Show",
  "tabelog": "Tabelog Restaurant",
  "japanese restaurant": "Tabelog Restaurant",
  "shinto shrines": "Shinto Shrine",
  "buddhist temples": "Buddhist Temple",
  "historical palace": "Palace or Castle",
  "historical japanese palace or castle": "Palace or Castle",
  "palace": "Palace or Castle",
  "castle": "Palace or Castle",
  "parks": "Park",
};

const CITY_ALIASES: Record<string, City> = {
  "kyoto city": "Kyoto",
  "osaka city": "Osaka",
  "nagoya city": "Nagoya",
  "nara city": "Nara",
};

export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’`“”".,;:!?()\[\]{}\-–—_/\\|&+]+/g, "")
    .replace(/\s+/g, "")
    .trim();
}

export function buildCanonicalKey(city: City, name: string): string {
  return `${city.toLowerCase()}::${normalizeName(name)}`;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function trigrams(s: string): Set<string> {
  const padded = `  ${s}  `;
  const set = new Set<string>();
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

export function nameSimilarity(a: string, b: string): number {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const shorter = Math.min(na.length, nb.length);
    const longer = Math.max(na.length, nb.length);
    if (shorter / longer >= 0.65) return shorter / longer;
  }
  const ta = trigrams(na);
  const tb = trigrams(nb);
  let intersection = 0;
  for (const t of ta) {
    if (tb.has(t)) intersection++;
  }
  const union = ta.size + tb.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function isWithinCorridor(lat: number, lng: number): boolean {
  const [minLng, minLat, maxLng, maxLat] = CORRIDOR_BBOX;
  return lat >= minLat && lat <= maxLat && lng >= minLng && lng <= maxLng;
}

export interface MarginalCandidate extends NewLocationInput {
  rowNumber: number;
  sameBuildingNotice: string | null;
}

export interface SkippedItem {
  rowNumber: number;
  name: string;
  city: string;
  reason: string;
  matchedExistingName?: string;
  distanceMeters?: number;
}

export interface ValidationErrorItem {
  rowNumber: number;
  name: string;
  message: string;
}

export interface DiffResult {
  marginalToAdd: MarginalCandidate[];
  skippedExisting: SkippedItem[];
  errors: ValidationErrorItem[];
  summary: {
    totalParsed: number;
    marginalCount: number;
    skippedCount: number;
    errorCount: number;
    geocodedCount: number;
  };
}

export type GeocodeResolver = (
  name: string,
  city: City
) => Promise<{ latitude: number; longitude: number } | null>;

function resolveCity(raw: string): City | null {
  const key = raw.trim().toLowerCase();
  return CITY_LOOKUP.get(key) ?? CITY_ALIASES[key] ?? null;
}

function resolveCategory(raw: string): Category | null {
  const key = raw.trim().toLowerCase();
  return CATEGORY_LOOKUP.get(key) ?? CATEGORY_ALIASES[key] ?? null;
}

/**
 * Core non-overwriting marginal-only deduplication algorithm:
 * 1. Validates each row against the 4 cities, 9 categories, description length, and optional lat/lng.
 * 2. Deduplicates within the uploaded file (seenInBatch) and against existing DB canonical keys BEFORE geocoding.
 * 3. Conditionally geocodes ONLY genuinely new marginal rows missing explicit lat/lng.
 * 4. Applies the 50m spatial proximity guard:
 *    - <= 50m + similar name (>= 0.60) => skipped as protected alias (never overwrites existing coordinates).
 *    - <= 50m + distinct name (e.g., same building) => allowed as marginal addition with sameBuildingNotice.
 */
export async function computeMarginalDiff(params: {
  existing: LocationRecord[];
  parsedRows: RawLocationRow[];
  sourceFilename: string;
  geocodeFn?: GeocodeResolver;
}): Promise<DiffResult> {
  const { existing, parsedRows, sourceFilename, geocodeFn } = params;

  const existingByKey = new Map<string, LocationRecord>();
  for (const loc of existing) {
    existingByKey.set(loc.canonicalKey, loc);
  }

  const seenInBatch = new Set<string>();
  const acceptedSoFar: Array<{
    name: string;
    city: City;
    latitude: number;
    longitude: number;
  }> = [];

  const marginalToAdd: MarginalCandidate[] = [];
  const skippedExisting: SkippedItem[] = [];
  const errors: ValidationErrorItem[] = [];
  let geocodedCount = 0;

  for (const row of parsedRows) {
    const name = row.name.trim();
    if (!name) {
      errors.push({
        rowNumber: row.rowNumber,
        name: "(blank)",
        message: "Location Name is required.",
      });
      continue;
    }

    const city = resolveCity(row.city);
    if (!city) {
      errors.push({
        rowNumber: row.rowNumber,
        name,
        message: `Invalid City "${row.city}". Must be one of: ${CITIES.join(", ")}.`,
      });
      continue;
    }

    const category = resolveCategory(row.category);
    if (!category) {
      errors.push({
        rowNumber: row.rowNumber,
        name,
        message: `Invalid Category "${row.category}". Must be one of: ${CATEGORIES.join(", ")}.`,
      });
      continue;
    }

    const description = row.description.trim();
    if (!description) {
      errors.push({
        rowNumber: row.rowNumber,
        name,
        message: "Description is required (1–2 sentences, max 300 characters).",
      });
      continue;
    }
    if (description.length > MAX_DESCRIPTION_CHARS) {
      errors.push({
        rowNumber: row.rowNumber,
        name,
        message: `Description is ${description.length} characters (max ${MAX_DESCRIPTION_CHARS}).`,
      });
      continue;
    }

    const canonicalKey = buildCanonicalKey(city, name);

    // Stage 1: Exact normalized Name + City check BEFORE geocoding (protects existing data & saves geocode quota)
    const matchedExisting = existingByKey.get(canonicalKey);
    if (matchedExisting) {
      skippedExisting.push({
        rowNumber: row.rowNumber,
        name,
        city,
        matchedExistingName: matchedExisting.name,
        reason: "Already uploaded (Name + City match) — existing location & coordinates protected.",
      });
      continue;
    }

    // Stage 2: In-file duplicate check
    if (seenInBatch.has(canonicalKey)) {
      skippedExisting.push({
        rowNumber: row.rowNumber,
        name,
        city,
        reason: "Duplicate entry inside this uploaded file — skipped.",
      });
      continue;
    }

    // Stage 3: Coordinate parsing or conditional MapTiler geocoding
    let lat: number | null = null;
    let lng: number | null = null;
    let coordSource: "file" | "geocoded" = "file";

    const hasLatStr = row.latitude.trim().length > 0;
    const hasLngStr = row.longitude.trim().length > 0;

    if (hasLatStr || hasLngStr) {
      if (!hasLatStr || !hasLngStr) {
        errors.push({
          rowNumber: row.rowNumber,
          name,
          message: "Provide both Latitude and Longitude, or leave both blank for auto-geocoding.",
        });
        continue;
      }
      const parsedLat = Number(row.latitude.trim());
      const parsedLng = Number(row.longitude.trim());
      if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
        errors.push({
          rowNumber: row.rowNumber,
          name,
          message: `Coordinates must be decimal numbers (got "${row.latitude}", "${row.longitude}").`,
        });
        continue;
      }
      lat = parsedLat;
      lng = parsedLng;
    } else {
      // Missing coordinates -> conditional MapTiler Geocoding ONLY for new marginal rows
      if (!geocodeFn) {
        errors.push({
          rowNumber: row.rowNumber,
          name,
          message:
            "Missing Latitude/Longitude and server geocoding is not configured (set MAPTILER_GEOCODE_KEY).",
        });
        continue;
      }
      const resolved = await geocodeFn(name, city);
      if (!resolved) {
        errors.push({
          rowNumber: row.rowNumber,
          name,
          message: `Could not auto-geocode "${name}, ${city}". Please supply explicit Latitude & Longitude.`,
        });
        continue;
      }
      lat = resolved.latitude;
      lng = resolved.longitude;
      coordSource = "geocoded";
      geocodedCount++;
    }

    if (!isWithinCorridor(lat, lng)) {
      errors.push({
        rowNumber: row.rowNumber,
        name,
        message: `Coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)}) lie outside the Kyoto–Osaka–Nara–Nagoya corridor.`,
      });
      continue;
    }

    // Stage 4: Spatial 50m proximity check against existing pins in the same city
    let aliasBlocked = false;
    let sameBuildingNotice: string | null = null;

    for (const ex of existing) {
      if (ex.city !== city) continue;
      const dist = haversineMeters(lat, lng, ex.latitude, ex.longitude);
      if (dist <= PROXIMITY_METERS) {
        const sim = nameSimilarity(name, ex.name);
        if (sim >= ALIAS_NAME_SIMILARITY_THRESHOLD) {
          skippedExisting.push({
            rowNumber: row.rowNumber,
            name,
            city,
            matchedExistingName: ex.name,
            distanceMeters: Math.round(dist),
            reason: `Within ${Math.round(dist)}m of existing "${ex.name}" with matching name — skipped to protect coordinates.`,
          });
          aliasBlocked = true;
          break;
        } else {
          sameBuildingNotice = `Co-located within ${Math.round(dist)}m of "${ex.name}" (distinct venue — rendered with pin offset).`;
        }
      }
    }

    if (aliasBlocked) continue;

    // Also guard against near-duplicate alias inside the same upload batch
    for (const prev of acceptedSoFar) {
      if (prev.city !== city) continue;
      const dist = haversineMeters(lat, lng, prev.latitude, prev.longitude);
      if (dist <= PROXIMITY_METERS) {
        const sim = nameSimilarity(name, prev.name);
        if (sim >= ALIAS_NAME_SIMILARITY_THRESHOLD) {
          skippedExisting.push({
            rowNumber: row.rowNumber,
            name,
            city,
            matchedExistingName: prev.name,
            distanceMeters: Math.round(dist),
            reason: `Within ${Math.round(dist)}m of "${prev.name}" earlier in this file — skipped.`,
          });
          aliasBlocked = true;
          break;
        } else if (!sameBuildingNotice) {
          sameBuildingNotice = `Co-located within ${Math.round(dist)}m of "${prev.name}" (distinct venue).`;
        }
      }
    }

    if (aliasBlocked) continue;

    seenInBatch.add(canonicalKey);
    acceptedSoFar.push({ name, city, latitude: lat, longitude: lng });
    marginalToAdd.push({
      rowNumber: row.rowNumber,
      canonicalKey,
      name,
      category,
      city,
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      description,
      coordSource,
      sourceFilename,
      sameBuildingNotice,
    });
  }

  return {
    marginalToAdd,
    skippedExisting,
    errors,
    summary: {
      totalParsed: parsedRows.length,
      marginalCount: marginalToAdd.length,
      skippedCount: skippedExisting.length,
      errorCount: errors.length,
      geocodedCount,
    },
  };
}
