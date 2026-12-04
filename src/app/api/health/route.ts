import { NextResponse } from "next/server";
import { getStorageMode, listLocations } from "@/db/store";
import { ensureBootstrappedOnce } from "@/lib/bootstrap";
import { getMapTilerKeyForGeocoding } from "@/lib/geocode";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureBootstrappedOnce();
    const locations = await listLocations();
    return NextResponse.json({
      status: "ok",
      storageMode: getStorageMode(),
      locationCount: locations.length,
      maptilerTilesConfigured: Boolean(process.env.NEXT_PUBLIC_MAPTILER_TILE_KEY?.trim()),
      maptilerGeocodeConfigured: Boolean(getMapTilerKeyForGeocoding()),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: "error", message: err instanceof Error ? err.message : "Health check failed" },
      { status: 500 }
    );
  }
}
