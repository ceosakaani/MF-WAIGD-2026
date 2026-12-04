import { NextResponse } from "next/server";
import { getStorageMode, listLocations, listUploadBatches } from "@/db/store";
import { ensureBootstrappedOnce } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureBootstrappedOnce();
    const [locations, uploadBatches] = await Promise.all([
      listLocations(),
      listUploadBatches(),
    ]);
    return NextResponse.json({
      locations,
      uploadBatches,
      storageMode: getStorageMode(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load locations" },
      { status: 500 }
    );
  }
}
