import {
  pgTable,
  serial,
  text,
  doublePrecision,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const locations = pgTable(
  "locations",
  {
    id: serial("id").primaryKey(),
    canonicalKey: text("canonical_key").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    city: text("city").notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    description: text("description").notNull(),
    coordSource: text("coord_source").notNull().default("file"), // 'file' | 'geocoded'
    sourceFilename: text("source_filename").notNull().default("seed"),
    sameBuildingNotice: text("same_building_notice"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("locations_canonical_key_idx").on(table.canonicalKey)]
);

export const uploadBatches = pgTable("upload_batches", {
  id: serial("id").primaryKey(),
  filename: text("filename").notNull(),
  fileType: text("file_type").notNull(), // 'docx' | 'csv'
  totalRows: integer("total_rows").notNull(),
  addedCount: integer("added_count").notNull(),
  skippedCount: integer("skipped_count").notNull(),
  errorCount: integer("error_count").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const itineraryItems = pgTable("itinerary_items", {
  id: serial("id").primaryKey(),
  tripSlug: text("trip_slug").notNull().default("default"),
  locationId: integer("location_id")
    .notNull()
    .references(() => locations.id, { onDelete: "cascade" }),
  dayNumber: integer("day_number").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  plannedTime: text("planned_time"),
  note: text("note"),
  visited: boolean("visited").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type LocationRow = typeof locations.$inferSelect;
export type NewLocationRow = typeof locations.$inferInsert;
export type UploadBatchRow = typeof uploadBatches.$inferSelect;
export type ItineraryItemRow = typeof itineraryItems.$inferSelect;
