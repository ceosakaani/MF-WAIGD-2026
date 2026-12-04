"use client";

import React, { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { CATEGORIES, CITIES, EXPECTED_HEADERS } from "@/lib/constants";
import type { DiffResult } from "@/lib/dedup";
import type { LocationRecord } from "@/db/store";

interface PreviewResponse extends DiffResult {
  mode: "preview";
  filename: string;
  fileType: "docx" | "csv";
  existingCount: number;
}

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onCommitted: (added: LocationRecord[]) => void;
}

export function UploadModal({ open, onClose, onCommitted }: UploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<"new" | "skipped" | "errors">("new");
  const [showRules, setShowRules] = useState(false);
  const [commitSuccess, setCommitSuccess] = useState<string | null>(null);

  if (!open) return null;

  const reset = () => {
    setSelectedFile(null);
    setPreview(null);
    setError(null);
    setCommitSuccess(null);
    setCheckedKeys(new Set());
    setActiveTab("new");
  };

  const runPreview = async (file: File) => {
    setSelectedFile(file);
    setError(null);
    setCommitSuccess(null);
    setPreview(null);
    setLoading(true);

    try {
      const form = new FormData();
      form.append("file", file);

      const res = await fetch("/api/locations/upload?mode=preview", {
        method: "POST",
        body: form,
      });
      const json = await res.json();

      if (!res.ok) {
        setError(json.error ?? "Failed to parse file.");
        return;
      }

      const data = json as PreviewResponse;
      setPreview(data);
      setCheckedKeys(new Set(data.marginalToAdd.map((m) => m.canonicalKey)));
      if (data.marginalToAdd.length > 0) {
        setActiveTab("new");
      } else if (data.errors.length > 0) {
        setActiveTab("errors");
      } else {
        setActiveTab("skipped");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during preview.");
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!selectedFile || !preview || checkedKeys.size === 0) return;
    setCommitting(true);
    setError(null);

    try {
      const form = new FormData();
      form.append("file", selectedFile);
      form.append("selectedKeys", JSON.stringify(Array.from(checkedKeys)));

      const res = await fetch("/api/locations/upload?mode=commit", {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to commit uploaded locations.");
        return;
      }

      const inserted = (json.inserted ?? []) as LocationRecord[];
      setCommitSuccess(
        `Added ${inserted.length} marginal location${inserted.length === 1 ? "" : "s"} (${
          json.summary?.skippedCount ?? 0
        } existing protected, 0 overwritten).`
      );
      onCommitted(inserted);
      setPreview(null);
      setSelectedFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error during commit.");
    } finally {
      setCommitting(false);
    }
  };

  const toggleKey = (key: string) => {
    setCheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Upload Locations (.docx or .csv)
              </h2>
              <p className="text-xs text-slate-500">
                Append-only: only marginal new pins are added; existing coordinates are never
                overwritten.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              reset();
              onClose();
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Template downloads & rules toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 border border-slate-200">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700">Reference Templates:</span>
              <a
                href="/api/templates/docx"
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-medium text-indigo-700 border border-indigo-200 hover:bg-indigo-50"
              >
                <FileText className="h-3.5 w-3.5" />
                DOCX Template
                <Download className="h-3 w-3" />
              </a>
              <a
                href="/api/templates/csv"
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-medium text-emerald-700 border border-emerald-200 hover:bg-emerald-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                CSV Template
                <Download className="h-3 w-3" />
              </a>
            </div>
            <button
              type="button"
              onClick={() => setShowRules((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <Info className="h-3.5 w-3.5" />
              {showRules ? "Hide Format Rules" : "View Format Rules"}
            </button>
          </div>

          {showRules && (
            <div className="rounded-xl bg-indigo-50/70 p-3.5 text-xs text-slate-700 border border-indigo-200 space-y-1.5">
              <p>
                <strong>Columns:</strong>{" "}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px]">
                  {EXPECTED_HEADERS.join(" | ")}
                </code>
              </p>
              <p>
                <strong>DOCX:</strong> Reads only the <strong>first table</strong>; text outside
                the table is ignored.
              </p>
              <p>
                <strong>Cities:</strong> {CITIES.join(", ")}.
              </p>
              <p>
                <strong>Categories:</strong> {CATEGORIES.join(", ")}.
              </p>
              <p>
                <strong>Coordinates:</strong> WGS84 decimal degrees (or leave blank for automatic
                MapTiler geocoding on new rows).
              </p>
              <p>
                <strong>Protection:</strong> Existing <em>Name + City</em> matches (ignoring case,
                spaces, punctuation) and aliases within 50 m are skipped and never overwritten.
              </p>
            </div>
          )}

          {commitSuccess && (
            <div className="flex items-start gap-2.5 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 border border-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
              <div>
                <p className="font-semibold">Upload Committed</p>
                <p className="text-xs text-emerald-800 mt-0.5">{commitSuccess}</p>
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl bg-rose-50 p-3.5 text-sm text-rose-900 border border-rose-200">
              <AlertCircle className="h-5 w-5 shrink-0 text-rose-600 mt-0.5" />
              <div>
                <p className="font-semibold">Upload Validation Error</p>
                <p className="text-xs text-rose-800 mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {/* Drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void runPreview(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-7 text-center transition ${
              dragging
                ? "border-indigo-500 bg-indigo-50/70"
                : "border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void runPreview(f);
                e.target.value = "";
              }}
            />
            {loading ? (
              <div className="flex items-center gap-2 text-sm font-medium text-indigo-700">
                <Loader2 className="h-5 w-5 animate-spin" />
                Parsing & computing marginal diff…
              </div>
            ) : (
              <>
                <Upload className="h-7 w-7 text-slate-400 mb-2" />
                <p className="text-sm font-semibold text-slate-800">
                  {selectedFile ? selectedFile.name : "Drop a .docx or .csv file here, or click to browse"}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Max 5 MB · Up to 200 rows · Runs safe dry-run preview before adding anything
                </p>
              </>
            )}
          </div>

          {/* Dry-Run Diff Preview */}
          {preview && (
            <div className="space-y-3">
              {/* Summary badges */}
              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("new")}
                  className={`rounded-xl border p-3 text-left transition ${
                    activeTab === "new"
                      ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-medium text-emerald-700">New Marginal</div>
                  <div className="text-xl font-bold text-emerald-900">
                    +{preview.summary.marginalCount}
                  </div>
                  <div className="text-[10px] text-emerald-700">
                    {preview.summary.geocodedCount > 0
                      ? `${preview.summary.geocodedCount} auto-geocoded`
                      : "Ready to add"}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("skipped")}
                  className={`rounded-xl border p-3 text-left transition ${
                    activeTab === "skipped"
                      ? "border-slate-500 bg-slate-100 ring-2 ring-slate-200"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-1 text-xs font-medium text-slate-600">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Existing Protected
                  </div>
                  <div className="text-xl font-bold text-slate-800">
                    {preview.summary.skippedCount}
                  </div>
                  <div className="text-[10px] text-slate-500">Skipped (no overwrite)</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("errors")}
                  className={`rounded-xl border p-3 text-left transition ${
                    activeTab === "errors"
                      ? "border-rose-500 bg-rose-50 ring-2 ring-rose-200"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-medium text-rose-700">Validation Errors</div>
                  <div className="text-xl font-bold text-rose-900">
                    {preview.summary.errorCount}
                  </div>
                  <div className="text-[10px] text-rose-700">Will not be imported</div>
                </button>
              </div>

              {/* Detail list */}
              <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white">
                {activeTab === "new" &&
                  (preview.marginalToAdd.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">
                      No new marginal locations found — all valid rows already exist on the map.
                    </div>
                  ) : (
                    preview.marginalToAdd.map((item) => (
                      <label
                        key={item.canonicalKey}
                        className="flex items-start gap-3 p-3 text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checkedKeys.has(item.canonicalKey)}
                          onChange={() => toggleKey(item.canonicalKey)}
                          className="mt-0.5 rounded border-slate-300 text-indigo-600"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900">{item.name}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              {item.city}
                            </span>
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                              {item.category}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                item.coordSource === "geocoded"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {item.coordSource === "geocoded" ? "MapTiler Geocoded" : "From File"}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
                            Row {item.rowNumber} · {item.latitude.toFixed(5)},{" "}
                            {item.longitude.toFixed(5)}
                          </div>
                          {item.sameBuildingNotice && (
                            <div className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-800 border border-amber-200">
                              {item.sameBuildingNotice}
                            </div>
                          )}
                        </div>
                      </label>
                    ))
                  ))}

                {activeTab === "skipped" &&
                  (preview.skippedExisting.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">
                      No duplicate rows detected.
                    </div>
                  ) : (
                    preview.skippedExisting.map((item, i) => (
                      <div key={`${item.rowNumber}-${i}`} className="p-3 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-800">{item.name}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                            {item.city}
                          </span>
                          <span className="text-[10px] text-slate-400">Row {item.rowNumber}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">{item.reason}</p>
                      </div>
                    ))
                  ))}

                {activeTab === "errors" &&
                  (preview.errors.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">
                      Zero format or validation errors.
                    </div>
                  ) : (
                    preview.errors.map((err, i) => (
                      <div key={`${err.rowNumber}-${i}`} className="p-3 text-xs bg-rose-50/40">
                        <div className="font-semibold text-rose-900">
                          Row {err.rowNumber}: {err.name}
                        </div>
                        <p className="mt-0.5 text-[11px] text-rose-700">{err.message}</p>
                      </div>
                    ))
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={() => {
              reset();
              onClose();
            }}
            className="rounded-lg px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70"
          >
            Close
          </button>

          {preview && (
            <button
              type="button"
              disabled={checkedKeys.size === 0 || committing}
              onClick={handleCommit}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {committing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Adding…
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Confirm & Add {checkedKeys.size} Marginal Location
                  {checkedKeys.size === 1 ? "" : "s"}
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
