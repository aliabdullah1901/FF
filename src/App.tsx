/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { CsvPreviewView } from "./components/CsvPreviewView.tsx";
import { HistoryView } from "./components/HistoryView.tsx";
import { PriceComparisonView } from "./components/PriceComparisonView.tsx";
import { ResultsTable } from "./components/ResultsTable.tsx";
import { ScannerControls } from "./components/ScannerControls.tsx";
import { TopBar, type WorkspaceTab } from "./components/TopBar.tsx";
import type {
  RegionOfferResult,
  ScanSnapshot,
  ScanSummary,
} from "./types.ts";
import { buildClientCsv } from "./utils/csv.ts";

interface SseEventPayload {
  type: "init" | "region" | "done";
  snapshot?: ScanSnapshot;
  result?: RegionOfferResult;
  summary?: ScanSummary;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("scanner");
  const [summary, setSummary] = useState<ScanSummary | null>(null);
  const [results, setResults] = useState<RegionOfferResult[]>([]);
  const [history, setHistory] = useState<ScanSummary[]>([]);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [concurrency, setConcurrency] = useState(8);
  const [timeoutMs, setTimeoutMs] = useState(10000);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);

  const closeStream = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }, []);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/scans");
      if (!res.ok) return;
      const data = (await res.json()) as { scans?: ScanSummary[] };
      if (Array.isArray(data.scans)) {
        setHistory(data.scans);
      }
    } catch {
      // Ignore transient initial load errors
    }
  }, []);

  const attachStream = useCallback(
    (scanId: string) => {
      closeStream();
      const source = new EventSource(`/api/scan/${scanId}/stream`);
      eventSourceRef.current = source;

      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as SseEventPayload;
          if (payload.type === "init" && payload.snapshot) {
            setSummary(payload.snapshot);
            setResults(payload.snapshot.results);
          } else if (payload.type === "region" && payload.result && payload.summary) {
            const incoming = payload.result;
            setSummary(payload.summary);
            setResults((prev) => {
              const idx = prev.findIndex(
                (item) => item.region_code === incoming.region_code
              );
              if (idx === -1) return [...prev, incoming];
              const next = [...prev];
              next[idx] = incoming;
              return next;
            });
          } else if (payload.type === "done" && payload.summary) {
            setSummary(payload.summary);
            closeStream();
            void fetchHistory();
          }
        } catch {
          // Ignore malformed event chunks
        }
      };

      source.onerror = () => {
        closeStream();
        void fetchHistory();
      };
    },
    [closeStream, fetchHistory]
  );

  const loadScanSnapshot = useCallback(
    async (scanId: string, switchToScanner = false) => {
      setErrorBanner(null);
      try {
        const res = await fetch(`/api/scan/${scanId}`);
        if (!res.ok) {
          throw new Error("Unable to load scan details");
        }
        const snapshot = (await res.json()) as ScanSnapshot;
        setSummary(snapshot);
        setResults(snapshot.results);
        if (snapshot.status === "running") {
          attachStream(snapshot.scanId);
        }
        if (switchToScanner) {
          setActiveTab("scanner");
        }
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to load scan"
        );
      }
    },
    [attachStream]
  );

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/scans");
        if (!res.ok) return;
        const data = (await res.json()) as { scans?: ScanSummary[] };
        const scans = Array.isArray(data.scans) ? data.scans : [];
        setHistory(scans);
        if (scans.length > 0) {
          await loadScanSnapshot(scans[0].scanId, false);
        }
      } catch {
        // Initial load may start empty
      }
    })();

    return () => {
      closeStream();
    };
  }, [closeStream, loadScanSnapshot]);

  const handleStartScan = async () => {
    setErrorBanner(null);
    setIsDiscovering(true);
    closeStream();

    try {
      const res = await fetch("/api/scan/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concurrency, timeoutMs }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to start scan");
      }

      const snapshot = (await res.json()) as ScanSnapshot;
      setSummary(snapshot);
      setResults(snapshot.results);
      setIsDiscovering(false);
      attachStream(snapshot.scanId);
    } catch (err) {
      setIsDiscovering(false);
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to start Midasbuy scan"
      );
    }
  };

  const handleStopScan = async () => {
    if (!summary) return;
    try {
      await fetch(`/api/scan/${summary.scanId}/stop`, { method: "POST" });
    } catch {
      setErrorBanner("Could not reach server to stop scan");
    }
  };

  const handleRetryFailed = async () => {
    if (!summary) return;
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/scan/${summary.scanId}/retry-failed`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concurrency: Math.min(concurrency, 8),
          timeoutMs: Math.max(timeoutMs, 12000),
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to retry regions");
      }
      const snapshot = (await res.json()) as ScanSnapshot;
      setSummary(snapshot);
      setResults(snapshot.results);
      attachStream(snapshot.scanId);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to retry errored regions"
      );
    }
  };

  const triggerDownload = (scanId?: string) => {
    if (scanId) {
      const link = document.createElement("a");
      link.href = `/api/scan/${encodeURIComponent(scanId)}/csv`;
      link.download = `midasbuy_offers_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    const csv = buildClientCsv(results);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `midasbuy_offers_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportCurrentCsv = () => {
    if (results.length === 0) return;
    triggerDownload(summary?.scanId);
  };

  const handleExportPricesCsv = (itemKey?: string) => {
    if (!summary?.scanId) return;
    const query = itemKey ? `?item=${encodeURIComponent(itemKey)}` : "";
    const suffix = itemKey ? `_${itemKey}` : "";
    const link = document.createElement("a");
    link.href = `/api/scan/${encodeURIComponent(summary.scanId)}/prices-csv${query}`;
    link.download = `midasbuy_usd_prices${suffix}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        canExport={results.length > 0}
        onExportCsv={handleExportCurrentCsv}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 py-6 space-y-5">
        {errorBanner && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-center justify-between gap-4 text-sm text-red-800"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Dismiss error"
              className="p-1 text-red-600 hover:text-red-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeTab === "scanner" && (
          <>
            <ScannerControls
              summary={summary}
              results={results}
              isDiscovering={isDiscovering}
              concurrency={concurrency}
              timeoutMs={timeoutMs}
              onChangeConcurrency={setConcurrency}
              onChangeTimeoutMs={setTimeoutMs}
              onStartScan={handleStartScan}
              onStopScan={handleStopScan}
              onRetryFailed={handleRetryFailed}
            />
            <ResultsTable
              results={results}
              isDiscovering={isDiscovering}
              onStartScan={handleStartScan}
            />
          </>
        )}

        {activeTab === "prices" && (
          <PriceComparisonView
            summary={summary}
            results={results}
            isDiscovering={isDiscovering}
            onStartScan={handleStartScan}
            onExportPricesCsv={handleExportPricesCsv}
          />
        )}

        {activeTab === "csv" && (
          <CsvPreviewView
            results={results}
            onExportCsv={handleExportCurrentCsv}
            onGoToScanner={() => setActiveTab("scanner")}
          />
        )}

        {activeTab === "history" && (
          <HistoryView
            scans={history}
            activeScanId={summary?.scanId ?? null}
            onLoadScan={(id) => void loadScanSnapshot(id, true)}
            onDownloadCsv={(id) => triggerDownload(id)}
            onStartScan={() => {
              setActiveTab("scanner");
              void handleStartScan();
            }}
          />
        )}
      </main>
    </div>
  );
}
