import { Download, Eye, History } from "lucide-react";
import type { ScanSummary } from "../types.ts";

interface HistoryViewProps {
  scans: ScanSummary[];
  activeScanId: string | null;
  onLoadScan: (scanId: string) => void;
  onDownloadCsv: (scanId: string) => void;
  onStartScan: () => void;
}

export function HistoryView({
  scans,
  activeScanId,
  onLoadScan,
  onDownloadCsv,
  onStartScan,
}: HistoryViewProps) {
  if (scans.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
          <History className="w-5 h-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
          No saved scans yet
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Completed scans are saved automatically as CSV files on the server for quick re-export.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={onStartScan}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors duration-150 cursor-pointer"
          >
            Run First Scan
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="p-5 border-b border-slate-200">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Saved Scan Exports
        </h2>
        <p className="mt-0.5 text-xs text-slate-600">
          Recent Midasbuy runs archived on the server with clean 5-column CSV exports.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
              <th className="py-2.5 px-4">Started At</th>
              <th className="py-2.5 px-4">Regions</th>
              <th className="py-2.5 px-4">Active Stores</th>
              <th className="py-2.5 px-4">60 + 60</th>
              <th className="py-2.5 px-4">30 + 30</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {scans.map((scan) => {
              const isCurrent = scan.scanId === activeScanId;
              return (
                <tr key={scan.scanId} className="h-11 hover:bg-slate-50">
                  <td className="px-4 font-mono tabular-nums text-xs text-slate-700">
                    {new Date(scan.startedAt).toLocaleString()}
                  </td>
                  <td className="px-4 font-mono tabular-nums text-xs text-slate-800">
                    {scan.completedCount} / {scan.totalRegions}
                  </td>
                  <td className="px-4 font-mono tabular-nums text-xs text-slate-700">
                    {scan.activeStoreCount}
                  </td>
                  <td className="px-4 font-mono tabular-nums text-xs font-semibold text-emerald-700">
                    {scan.match60Count}
                  </td>
                  <td className="px-4 font-mono tabular-nums text-xs font-semibold text-emerald-700">
                    {scan.match30Count}
                  </td>
                  <td className="px-4 text-xs text-slate-600 capitalize">
                    {scan.status}
                  </td>
                  <td className="px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onLoadScan(scan.scanId)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isCurrent ? "Viewing" : "View"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDownloadCsv(scan.scanId)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-slate-900 text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>CSV</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
