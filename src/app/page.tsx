import React from "react";
import { getStorageMode, listItineraryItems, listLocations } from "@/db/store";
import { ensureBootstrappedOnce } from "@/lib/bootstrap";
import { WaigdApp } from "@/components/WaigdApp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await ensureBootstrappedOnce();
  const [locations, itinerary] = await Promise.all([
    listLocations(),
    listItineraryItems("default"),
  ]);

  return (
    <WaigdApp
      initialLocations={locations}
      initialItinerary={itinerary}
      initialStorageMode={getStorageMode()}
    />
  );
}
