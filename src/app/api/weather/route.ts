import { NextResponse } from "next/server";
import { getAllCityWeather } from "@/lib/weather";

export const dynamic = "force-dynamic";

export async function GET() {
  const weather = await getAllCityWeather();
  return NextResponse.json({ weather });
}
