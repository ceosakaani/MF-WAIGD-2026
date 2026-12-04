# WAIGD — Kyoto · Osaka · Nara · Nagoya Live Itinerary

A dynamic, live multi-city travel itinerary and interactive WebGL map covering **Kyoto, Osaka, Nara, and Nagoya**, built with **Next.js (App Router, TypeScript)**, **MapLibre GL JS + MapTiler Free Tier**, **Drizzle ORM + PostgreSQL** (with zero-setup local JSON fallback), and **append-only `.docx` / `.csv` location ingestion**.

## Key Features
- **Multi-Scale 4-City Map**: Regional overview (with Tokaido Shinkansen & Kintetsu/JR Nara rail corridor overlays + interactive city hub cards) and smooth `flyTo` / `fitBounds` granular zoom into **Kyoto**, **Osaka**, **Nara**, and **Nagoya**.
- **Strict 9-Category Explorer**: `Natural Landscape`, `Scenic Cityscape`, `Harry Potter`, `English Show`, `Tabelog Restaurant`, `Shinto Shrine`, `Buddhist Temple`, `Palace or Castle`, `Park`.
- **Append-Only DOCX & CSV Upload UI**: Drag-and-drop `.docx` or `.csv` uploads with a **dry-run diff preview**, downloadable reference templates, conditional **MapTiler Geocoding** for rows lacking coordinates, and strict non-overwriting deduplication (`canonical_key` match before geocoding + 50 m proximity guard + PostgreSQL `ON CONFLICT DO NOTHING`).
- **Dynamic Live Itinerary**: Multi-day drag-and-drop stop ordering, automatic daily map polylines, inter-city rail / walking transit estimates, live JST clock, 4-city Open-Meteo weather, and real-time SSE cross-tab sync.

## Local Setup & Running

1. **Install dependencies** (already installed):
   ```bash
   npm install
   ```
2. **(Optional) Configure MapTiler Free Tier keys**:
   Copy `.env.example` to `.env.local` and add your keys:
   ```bash
   cp .env.example .env.local
   ```
   - `NEXT_PUBLIC_MAPTILER_TILE_KEY`: Browser vector tile key (restrict by HTTP Origin in MapTiler Cloud). If left blank locally, the map automatically renders with OpenFreeMap fallback tiles.
   - `MAPTILER_GEOCODE_KEY`: Private server-side key for auto-geocoding uploaded rows without `Latitude`/`Longitude`.
   - `DATABASE_URL`: Leave blank locally to use `.data/waigd-store.json` (auto-populated from `WAIGD_LocationTemplate_v120426.docx`).
3. **Seed initial array (auto-runs on first boot, or run manually)**:
   ```bash
   npm run seed
   ```
4. **Start locally**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

## DOCX & CSV Format Specification (Derived from Reference Templates)
- **Columns (exact header row)**: `Name | Category | City | Latitude | Longitude | Description`
- **DOCX**: Reads **only the first table** in the document; text outside the table is ignored.
- **CSV**: UTF-8 (with or without BOM), same 6 headers.
- **City**: `Kyoto`, `Osaka`, `Nagoya`, `Nara`
- **Category**: `Natural Landscape`, `Scenic Cityscape`, `Harry Potter`, `English Show`, `Tabelog Restaurant`, `Shinto Shrine`, `Buddhist Temple`, `Palace or Castle`, `Park`
- **Latitude / Longitude**: Decimal degrees (WGS84), or left blank for conditional MapTiler auto-geocoding on new marginal rows.
- **Description**: 1–2 sentences (max 300 characters).

## Deploy on Render (GitHub → Render → Custom Domain)
1. Push this repository to your linked GitHub account.
2. In Render, choose **New → Blueprint** and select the repo (`render.yaml` provisions the Free Web Service and Free PostgreSQL database).
3. Add `NEXT_PUBLIC_MAPTILER_TILE_KEY` and `MAPTILER_GEOCODE_KEY` in Render Environment Variables.
4. Add your custom domain in Render Service Settings and point DNS (`ALIAS`/`A` or `CNAME`) to Render for automatic Let's Encrypt HTTPS.
5. Use the **Export** button (`/api/locations/export?format=csv`) anytime to back up accumulated locations before upgrading from Render Free Postgres.
