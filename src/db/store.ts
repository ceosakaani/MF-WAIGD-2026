import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { asc, eq } from "drizzle-orm";
import * as schema from "./schema";
import type { Category, City } from "@/lib/constants";

export interface LocationRecord {
  id: number;
  canonicalKey: string;
  name: string;
  category: Category;
  city: City;
  latitude: number;
  longitude: number;
  description: string;
  coordSource: "file" | "geocoded";
  sourceFilename: string;
  sameBuildingNotice: string | null;
  createdAt: string;
}

export interface NewLocationInput {
  canonicalKey: string;
  name: string;
  category: Category;
  city: City;
  latitude: number;
  longitude: number;
  description: string;
  coordSource: "file" | "geocoded";
  sourceFilename: string;
  sameBuildingNotice?: string | null;
}

export interface UploadBatchRecord {
  id: number;
  filename: string;
  fileType: "docx" | "csv";
  totalRows: number;
  addedCount: number;
  skippedCount: number;
  errorCount: number;
  uploadedAt: string;
}

export interface ItineraryItemRecord {
  id: number;
  tripSlug: string;
  locationId: number;
  dayNumber: number;
  sortOrder: number;
  plannedTime: string | null;
  note: string | null;
  visited: boolean;
  updatedAt: string;
}

export interface ItineraryItemInput {
  locationId: number;
  dayNumber: number;
  sortOrder: number;
  plannedTime?: string | null;
  note?: string | null;
  visited?: boolean;
}

interface LocalStoreFile {
  nextLocationId: number;
  nextBatchId: number;
  nextItineraryId: number;
  locations: LocationRecord[];
  uploadBatches: UploadBatchRecord[];
  itineraryItems: ItineraryItemRecord[];
}

const LOCAL_STORE_DIR = path.join(process.cwd(), ".data");
const LOCAL_STORE_PATH = path.join(LOCAL_STORE_DIR, "waigd-store.json");

const globalForDb = globalThis as unknown as {
  __waigdPgPool?: Pool;
  __waigdSchemaReady?: Promise<void>;
};

function hasPostgres(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

async function getPgDb() {
  if (!globalForDb.__waigdPgPool) {
    globalForDb.__waigdPgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl:
        process.env.DATABASE_URL?.includes("render.com") ||
        process.env.NODE_ENV === "production"
          ? { rejectUnauthorized: false }
          : undefined,
    });
  }
  const pool = globalForDb.__waigdPgPool;
  if (!globalForDb.__waigdSchemaReady) {
    globalForDb.__waigdSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS locations (
          id SERIAL PRIMARY KEY,
          canonical_key TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          city TEXT NOT NULL,
          latitude DOUBLE PRECISION NOT NULL,
          longitude DOUBLE PRECISION NOT NULL,
          description TEXT NOT NULL,
          coord_source TEXT NOT NULL DEFAULT 'file',
          source_filename TEXT NOT NULL DEFAULT 'seed',
          same_building_notice TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS upload_batches (
          id SERIAL PRIMARY KEY,
          filename TEXT NOT NULL,
          file_type TEXT NOT NULL,
          total_rows INTEGER NOT NULL,
          added_count INTEGER NOT NULL,
          skipped_count INTEGER NOT NULL,
          error_count INTEGER NOT NULL,
          uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS itinerary_items (
          id SERIAL PRIMARY KEY,
          trip_slug TEXT NOT NULL DEFAULT 'default',
          location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
          day_number INTEGER NOT NULL DEFAULT 1,
          sort_order INTEGER NOT NULL DEFAULT 0,
          planned_time TEXT,
          note TEXT,
          visited BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    })();
  }
  await globalForDb.__waigdSchemaReady;
  return drizzle(pool, { schema });
}

function readLocalStore(): LocalStoreFile {
  if (!fs.existsSync(LOCAL_STORE_PATH)) {
    return {
      nextLocationId: 1,
      nextBatchId: 1,
      nextItineraryId: 1,
      locations: [],
      uploadBatches: [],
      itineraryItems: [],
    };
  }
  const raw = fs.readFileSync(LOCAL_STORE_PATH, "utf-8");
  return JSON.parse(raw) as LocalStoreFile;
}

function writeLocalStore(data: LocalStoreFile): void {
  fs.mkdirSync(LOCAL_STORE_DIR, { recursive: true });
  const tmpPath = `${LOCAL_STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmpPath, LOCAL_STORE_PATH);
}

export function getStorageMode(): "postgres" | "local-file" {
  return hasPostgres() ? "postgres" : "local-file";
}

export async function listLocations(): Promise<LocationRecord[]> {
  if (hasPostgres()) {
    const db = await getPgDb();
    const rows = await db.select().from(schema.locations).orderBy(asc(schema.locations.id));
    return rows.map((r) => ({
      id: r.id,
      canonicalKey: r.canonicalKey,
      name: r.name,
      category: r.category as Category,
      city: r.city as City,
      latitude: r.latitude,
      longitude: r.longitude,
      description: r.description,
      coordSource: (r.coordSource === "geocoded" ? "geocoded" : "file") as "file" | "geocoded",
      sourceFilename: r.sourceFilename,
      sameBuildingNotice: r.sameBuildingNotice ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }
  return readLocalStore().locations;
}

/**
 * Append-only insert: strictly uses ON CONFLICT (canonical_key) DO NOTHING in Postgres
 * and canonicalKey Set-guard in local store so existing locations & coordinates are NEVER overwritten.
 */
export async function appendMarginalLocations(
  candidates: NewLocationInput[]
): Promise<LocationRecord[]> {
  if (candidates.length === 0) return [];

  if (hasPostgres()) {
    const db = await getPgDb();
    const inserted = await db
      .insert(schema.locations)
      .values(
        candidates.map((c) => ({
          canonicalKey: c.canonicalKey,
          name: c.name,
          category: c.category,
          city: c.city,
          latitude: c.latitude,
          longitude: c.longitude,
          description: c.description,
          coordSource: c.coordSource,
          sourceFilename: c.sourceFilename,
          sameBuildingNotice: c.sameBuildingNotice ?? null,
        }))
      )
      .onConflictDoNothing({ target: schema.locations.canonicalKey })
      .returning();

    return inserted.map((r) => ({
      id: r.id,
      canonicalKey: r.canonicalKey,
      name: r.name,
      category: r.category as Category,
      city: r.city as City,
      latitude: r.latitude,
      longitude: r.longitude,
      description: r.description,
      coordSource: (r.coordSource === "geocoded" ? "geocoded" : "file") as "file" | "geocoded",
      sourceFilename: r.sourceFilename,
      sameBuildingNotice: r.sameBuildingNotice ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  const store = readLocalStore();
  const existingKeys = new Set(store.locations.map((l) => l.canonicalKey));
  const newlyInserted: LocationRecord[] = [];
  const now = new Date().toISOString();

  for (const c of candidates) {
    if (existingKeys.has(c.canonicalKey)) {
      continue; // Append-only guarantee: never overwrite
    }
    existingKeys.add(c.canonicalKey);
    const rec: LocationRecord = {
      id: store.nextLocationId++,
      canonicalKey: c.canonicalKey,
      name: c.name,
      category: c.category,
      city: c.city,
      latitude: c.latitude,
      longitude: c.longitude,
      description: c.description,
      coordSource: c.coordSource,
      sourceFilename: c.sourceFilename,
      sameBuildingNotice: c.sameBuildingNotice ?? null,
      createdAt: now,
    };
    store.locations.push(rec);
    newlyInserted.push(rec);
  }

  if (newlyInserted.length > 0) {
    writeLocalStore(store);
  }
  return newlyInserted;
}

export async function recordUploadBatch(
  batch: Omit<UploadBatchRecord, "id" | "uploadedAt">
): Promise<UploadBatchRecord> {
  if (hasPostgres()) {
    const db = await getPgDb();
    const [row] = await db
      .insert(schema.uploadBatches)
      .values({
        filename: batch.filename,
        fileType: batch.fileType,
        totalRows: batch.totalRows,
        addedCount: batch.addedCount,
        skippedCount: batch.skippedCount,
        errorCount: batch.errorCount,
      })
      .returning();
    return {
      id: row.id,
      filename: row.filename,
      fileType: row.fileType === "docx" ? "docx" : "csv",
      totalRows: row.totalRows,
      addedCount: row.addedCount,
      skippedCount: row.skippedCount,
      errorCount: row.errorCount,
      uploadedAt: row.uploadedAt.toISOString(),
    };
  }

  const store = readLocalStore();
  const rec: UploadBatchRecord = {
    id: store.nextBatchId++,
    ...batch,
    uploadedAt: new Date().toISOString(),
  };
  store.uploadBatches.unshift(rec);
  writeLocalStore(store);
  return rec;
}

export async function listUploadBatches(): Promise<UploadBatchRecord[]> {
  if (hasPostgres()) {
    const db = await getPgDb();
    const rows = await db.select().from(schema.uploadBatches);
    return rows
      .map((r) => ({
        id: r.id,
        filename: r.filename,
        fileType: (r.fileType === "docx" ? "docx" : "csv") as "docx" | "csv",
        totalRows: r.totalRows,
        addedCount: r.addedCount,
        skippedCount: r.skippedCount,
        errorCount: r.errorCount,
        uploadedAt: r.uploadedAt.toISOString(),
      }))
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
      .slice(0, 20);
  }
  return readLocalStore().uploadBatches.slice(0, 20);
}

export async function listItineraryItems(tripSlug = "default"): Promise<ItineraryItemRecord[]> {
  if (hasPostgres()) {
    const db = await getPgDb();
    const rows = await db
      .select()
      .from(schema.itineraryItems)
      .where(eq(schema.itineraryItems.tripSlug, tripSlug))
      .orderBy(asc(schema.itineraryItems.dayNumber), asc(schema.itineraryItems.sortOrder));
    return rows.map((r) => ({
      id: r.id,
      tripSlug: r.tripSlug,
      locationId: r.locationId,
      dayNumber: r.dayNumber,
      sortOrder: r.sortOrder,
      plannedTime: r.plannedTime ?? null,
      note: r.note ?? null,
      visited: r.visited,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  return readLocalStore()
    .itineraryItems.filter((i) => i.tripSlug === tripSlug)
    .sort((a, b) => a.dayNumber - b.dayNumber || a.sortOrder - b.sortOrder);
}

export async function replaceItineraryItems(
  tripSlug: string,
  items: ItineraryItemInput[]
): Promise<ItineraryItemRecord[]> {
  if (hasPostgres()) {
    const db = await getPgDb();
    await db.delete(schema.itineraryItems).where(eq(schema.itineraryItems.tripSlug, tripSlug));
    if (items.length === 0) return [];
    const inserted = await db
      .insert(schema.itineraryItems)
      .values(
        items.map((item, idx) => ({
          tripSlug,
          locationId: item.locationId,
          dayNumber: item.dayNumber,
          sortOrder: item.sortOrder ?? idx,
          plannedTime: item.plannedTime ?? null,
          note: item.note ?? null,
          visited: item.visited ?? false,
        }))
      )
      .returning();
    return inserted
      .map((r) => ({
        id: r.id,
        tripSlug: r.tripSlug,
        locationId: r.locationId,
        dayNumber: r.dayNumber,
        sortOrder: r.sortOrder,
        plannedTime: r.plannedTime ?? null,
        note: r.note ?? null,
        visited: r.visited,
        updatedAt: r.updatedAt.toISOString(),
      }))
      .sort((a, b) => a.dayNumber - b.dayNumber || a.sortOrder - b.sortOrder);
  }

  const store = readLocalStore();
  const now = new Date().toISOString();
  store.itineraryItems = store.itineraryItems.filter((i) => i.tripSlug !== tripSlug);
  const created: ItineraryItemRecord[] = items.map((item, idx) => ({
    id: store.nextItineraryId++,
    tripSlug,
    locationId: item.locationId,
    dayNumber: item.dayNumber,
    sortOrder: item.sortOrder ?? idx,
    plannedTime: item.plannedTime ?? null,
    note: item.note ?? null,
    visited: item.visited ?? false,
    updatedAt: now,
  }));
  store.itineraryItems.push(...created);
  writeLocalStore(store);
  return created.sort((a, b) => a.dayNumber - b.dayNumber || a.sortOrder - b.sortOrder);
}
