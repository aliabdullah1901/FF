import { Loader2, Play, RotateCcw, Square } from "lucide-react";
import type { RegionOfferResult, ScanSummary } from "../types.ts";

interface ScannerControlsProps {
  summary: ScanSummary | null;
  results: RegionOfferResult[];
  isDiscovering: boolean;
  concurrency: number;
  timeoutMs: number;
  onChangeConcurrency: (val: number) => void;
  onChangeTimeoutMs: (val: number) => void;
  onStartScan: () => void;
  onStopScan: () => void;
  onRetryFailed: () => void;
}

export function ScannerControls({
  summary,
  results,
  isDiscovering,
  concurrency,
  timeoutMs,
  onChangeConcurrency,
  onChangeTimeoutMs,
  onStartScan,
  onStopScan,
  onRetryFailed,
}: ScannerControlsProps) {
  const isRunning = summary?.status === "running" || isDiscovering;
  const totalRegions = summary?.totalRegions ?? 0;
  const completedCount = summary?.completedCount ?? 0;
  const progressPct =
    totalRegions > 0 ? Math.round((completedCount / totalRegions) * 100) : 0;

  const matched60Codes = results
    .filter((r) => r.has_60_plus_60)
    .map((r) => r.region_code.toUpperCase());
  const matched30Codes = results
    .filter((r) => r.has_30_plus_30)
    .map((r) => r.region_code.toUpperCase());

  return (
    <section className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl font-semibold text-slate-900 tracking-tight">
              PUBG Mobile Regional Offer Scanner
            </h1>
            <p className="text-sm text-slate-600">
              Auto-discovers all available Midasbuy storefronts and checks strictly for{" "}
              <span className="font-mono text-slate-900 font-medium">60 + 60</span> and{" "}
              <span className="font-mono text-slate-900 font-medium">30 + 30</span> UC bonus offers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span className="whitespace-nowrap">Concurrency</span>
              <select
                value={concurrency}
                disabled={isRunning}
                onChange={(e) => onChangeConcurrency(Number(e.target.value))}
                className="h-10 px-2.5 bg-white border border-slate-300 rounded-md text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              >
                <option value={5}>5 workers</option>
                <option value={8}>8 workers</option>
                <option value={12}>12 workers</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span className="whitespace-nowrap">Timeout</span>
              <select
                value={timeoutMs}
                disabled={isRunning}
                onChange={(e) => onChangeTimeoutMs(Number(e.target.value))}
                className="h-10 px-2.5 bg-white border border-slate-300 rounded-md text-sm font-mono tabular-nums text-slate-900 disabled:bg-slate-50 disabled:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              >
                <option value={8000}>8s</option>
                <option value={10000}>10s</option>
                <option value={15000}>15s</option>
              </select>
            </label>

            {summary && summary.errorCount > 0 && !isRunning && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Retry Failed ({summary.errorCount})</span>
              </button>
            )}

            {isRunning ? (
              <button
                type="button"
                onClick={onStopScan}
                disabled={isDiscovering}
                className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-md bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
              >
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>{isDiscovering ? "Discovering..." : "Stop Scan"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartScan}
                className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Start Full Scan</span>
              </button>
            )}
          </div>
        </div>

        {summary && (
          <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                {isRunning && (
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin text-slate-900"
                    aria-hidden="true"
                  />
                )}
                <span className="font-medium text-slate-800">
                  {isDiscovering
                    ? "Discovering Midasbuy regions..."
                    : summary.status === "running"
                      ? `Scanning ${completedCount} of ${totalRegions} regions`
                      : summary.status === "completed"
                        ? `Completed scan across ${totalRegions} regions`
                        : `Stopped scan at ${completedCount} of ${totalRegions} regions`}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {summary.liveDiscoveredCount} live-discovered
                </span>
                {summary.csvFilename && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-500">
                      Saved {summary.csvFilename}
                    </span>
                  </>
                )}
              </div>
              <span className="font-mono tabular-nums text-slate-700 font-medium">
                {progressPct}%
              </span>
            </div>

            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-slate-900 transition-[width] duration-200 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Regions Covered</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
              {summary ? summary.totalRegions : "—"}
            </span>
            {summary && (
              <span className="text-xs text-slate-500 tabular-nums">
                {summary.activeStoreCount} active stores
              </span>
            )}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">Regions Checked</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
              {summary ? `${summary.completedCount} / ${summary.totalRegions}` : "—"}
            </span>
            {summary && summary.errorCount > 0 && (
              <span className="text-xs text-red-600 font-medium tabular-nums">
                {summary.errorCount} errors
              </span>
            )}
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">60 + 60 Offers</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-semibold text-emerald-700">
              {summary ? summary.match60Count : "—"}
            </span>
            <span className="text-xs font-mono text-slate-600 truncate">
              {matched60Codes.length > 0 ? matched60Codes.join(", ") : "None found"}
            </span>
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-slate-500">30 + 30 Offers</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono tabular-nums text-2xl font-semibold text-emerald-700">
              {summary ? summary.match30Count : "—"}
            </span>
            <span className="text-xs font-mono text-slate-600 truncate">
              {matched30Codes.length > 0 ? matched30Codes.join(", ") : "None found"}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
