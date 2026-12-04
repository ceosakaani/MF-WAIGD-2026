import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { listItineraryItems, replaceItineraryItems } from "@/db/store";
import { ensureBootstrappedOnce } from "@/lib/bootstrap";
import { broadcastLiveEvent } from "@/lib/sse";

export const dynamic = "force-dynamic";

const ItineraryPayloadSchema = z.object({
  tripSlug: z.string().min(1).max(64).default("default"),
  items: z.array(
    z.object({
      locationId: z.number().int().positive(),
      dayNumber: z.number().int().min(1).max(30),
      sortOrder: z.number().int().min(0),
      plannedTime: z.string().max(32).nullable().optional(),
      note: z.string().max(300).nullable().optional(),
      visited: z.boolean().optional(),
    })
  ),
});

export async function GET(req: NextRequest) {
  try {
    await ensureBootstrappedOnce();
    const tripSlug = req.nextUrl.searchParams.get("trip") ?? "default";
    const items = await listItineraryItems(tripSlug);
    return NextResponse.json({ tripSlug, items });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load itinerary" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    await ensureBootstrappedOnce();
    const body = await req.json();
    const parsed = ItineraryPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid itinerary payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updated = await replaceItineraryItems(parsed.data.tripSlug, parsed.data.items);
    broadcastLiveEvent("itinerary_updated", {
      tripSlug: parsed.data.tripSlug,
      items: updated,
    });

    return NextResponse.json({ tripSlug: parsed.data.tripSlug, items: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save itinerary" },
      { status: 500 }
    );
  }
}
