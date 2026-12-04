import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { listLocations } from "@/db/store";
import { ensureBootstrappedOnce } from "@/lib/bootstrap";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await ensureBootstrappedOnce();
  const format = req.nextUrl.searchParams.get("format") ?? "csv";
  const locations = await listLocations();

  if (format === "json") {
    return new NextResponse(JSON.stringify(locations, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="waigd-locations-backup.json"',
      },
    });
  }

  const csv = Papa.unparse({
    fields: ["Name", "Category", "City", "Latitude", "Longitude", "Description"],
    data: locations.map((l) => [
      l.name,
      l.category,
      l.city,
      l.latitude.toFixed(5),
      l.longitude.toFixed(5),
      l.description,
    ]),
  });

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="waigd-locations-backup.csv"',
    },
  });
}
