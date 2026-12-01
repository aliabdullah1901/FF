import { useMemo, useState } from "react";
import { Check, Copy, Download, FileSpreadsheet } from "lucide-react";
import type { RegionOfferResult } from "../types.ts";
import { buildClientCsv } from "../utils/csv.ts";

interface CsvPreviewViewProps {
  results: RegionOfferResult[];
  onExportCsv: () => void;
  onGoToScanner: () => void;
}

export function CsvPreviewView({
  results,
  onExportCsv,
  onGoToScanner,
}: CsvPreviewViewProps) {
  const [copied, setCopied] = useState(false);

  const csvText = useMemo(() => buildClientCsv(results), [results]);
  const lineCount = results.length + 1;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(csvText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  if (results.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
          <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
          No CSV data generated yet
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Run a scan from the Live Scanner tab to preview and download the 5-column CSV export.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={onGoToScanner}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors duration-150 cursor-pointer"
          >
            Go to Live Scanner
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Structured CSV Output
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            <span className="font-mono tabular-nums">{lineCount}</span> lines
            <span className="mx-1.5" aria-hidden="true">·</span>
            Columns: <span className="font-mono text-slate-800">region_code, region_name, currency, has_60_plus_60, has_30_plus_30</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 h-9 px-3.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy CSV</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-2 h-9 px-3.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      <pre className="p-5 text-xs font-mono leading-relaxed text-slate-800 bg-slate-50 overflow-x-auto max-h-[600px] overflow-y-auto tabular-nums">
        {csvText}
      </pre>
    </section>
  );
}
