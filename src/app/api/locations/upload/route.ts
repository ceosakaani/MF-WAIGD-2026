import { NextRequest, NextResponse } from "next/server";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_ROWS } from "@/lib/constants";
import { parseDocxLocations } from "@/lib/parsers/docxParser";
import { parseCsvLocations } from "@/lib/parsers/csvParser";
import { computeMarginalDiff } from "@/lib/dedup";
import { createMapTilerGeocoder } from "@/lib/geocode";
import { checkRateLimit } from "@/lib/rateLimit";
import {
  appendMarginalLocations,
  listLocations,
  recordUploadBatch,
} from "@/db/store";
import { ensureBootstrappedOnce } from "@/lib/bootstrap";
import { broadcastLiveEvent } from "@/lib/sse";

export const dynamic = "force-dynamic";

function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrappedOnce();

    const ip = getClientIp(req);
    const rate = checkRateLimit(ip, 30, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Upload rate limit reached. Try again in ${rate.retryAfterSeconds}s.`,
        },
        { status: 429 }
      );
    }

    const modeParam = req.nextUrl.searchParams.get("mode") ?? "preview";
    const mode: "preview" | "commit" = modeParam === "commit" ? "commit" : "preview";

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing file field in multipart upload." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "Uploaded file is empty." }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `File exceeds the ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB limit.` },
        { status: 413 }
      );
    }

    const lowerName = file.name.toLowerCase();
    const fileType: "docx" | "csv" | null = lowerName.endsWith(".docx")
      ? "docx"
      : lowerName.endsWith(".csv")
      ? "csv"
      : null;

    if (!fileType) {
      return NextResponse.json(
        { error: "Only .docx and .csv files are supported." },
        { status: 400 }
      );
    }

    const parsed =
      fileType === "docx"
        ? await parseDocxLocations(await file.arrayBuffer())
        : parseCsvLocations(await file.text());

    if (parsed.formatError) {
      return NextResponse.json({ error: parsed.formatError }, { status: 422 });
    }

    if (parsed.rows.length > MAX_UPLOAD_ROWS) {
      return NextResponse.json(
        {
          error: `File contains ${parsed.rows.length} rows (maximum ${MAX_UPLOAD_ROWS} per upload).`,
        },
        { status: 422 }
      );
    }

    const existing = await listLocations();
    const requestOrigin = req.headers.get("origin") ?? req.nextUrl.origin;
    const geocodeFn = createMapTilerGeocoder(requestOrigin);

    const diff = await computeMarginalDiff({
      existing,
      parsedRows: parsed.rows,
      sourceFilename: file.name,
      geocodeFn,
    });

    if (mode === "preview") {
      return NextResponse.json({
        mode: "preview",
        filename: file.name,
        fileType,
        existingCount: existing.length,
        ...diff,
      });
    }

    // Optional allowlist of canonicalKeys checked by user in preview UI
    let toInsert = diff.marginalToAdd;
    const selectedKeysRaw = formData.get("selectedKeys");
    if (typeof selectedKeysRaw === "string" && selectedKeysRaw.trim().length > 0) {
      try {
        const parsedKeys = JSON.parse(selectedKeysRaw) as unknown;
        if (Array.isArray(parsedKeys)) {
          const allowedSet = new Set(parsedKeys.map(String));
          toInsert = diff.marginalToAdd.filter((c) => allowedSet.has(c.canonicalKey));
        }
      } catch {
        // Ignore malformed selectedKeys and use full marginalToAdd
      }
    }

    const inserted = await appendMarginalLocations(toInsert);

    const batch = await recordUploadBatch({
      filename: file.name,
      fileType,
      totalRows: diff.summary.totalParsed,
      addedCount: inserted.length,
      skippedCount: diff.summary.skippedCount + (toInsert.length - inserted.length),
      errorCount: diff.summary.errorCount,
    });

    if (inserted.length > 0) {
      broadcastLiveEvent("locations_added", {
        added: inserted,
        batch,
      });
    }

    const allLocations = await listLocations();

    return NextResponse.json({
      mode: "commit",
      filename: file.name,
      fileType,
      inserted,
      batch,
      totalLocations: allLocations.length,
      skippedExisting: diff.skippedExisting,
      errors: diff.errors,
      summary: {
        ...diff.summary,
        addedCount: inserted.length,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 }
    );
  }
}
