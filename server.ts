import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import path from "node:path";
import express from "express";
import type { Request, Response } from "express";
import { createServer as createViteServer } from "vite";
import type {
  RegionOfferResult,
  RegionTarget,
  ScanSnapshot,
  ScanSummary,
} from "./src/types.ts";
import {
  buildCleanOffersCsv,
  buildPriceComparisonCsv,
  readSavedScanSnapshot,
  readScanHistory,
  saveScanCsvToDisk,
} from "./server/csv.ts";
import { getUsdFxRates } from "./server/fx.ts";
import { discoverMidasbuyRegions } from "./server/regions.ts";
import { scrapeSingleRegion } from "./server/scraper.ts";

interface ActiveScanRecord {
  summary: ScanSummary;
  resultsMap: Map<string, RegionOfferResult>;
  emitter: EventEmitter;
  abortController: AbortController;
}

const activeScans = new Map<string, ActiveScanRecord>();

function computeSummaryFromResults(
  base: ScanSummary,
  results: RegionOfferResult[]
): ScanSummary {
  let completedCount = 0;
  let activeStoreCount = 0;
  let errorCount = 0;
  let match60Count = 0;
  let match30Count = 0;

  for (const r of results) {
    if (r.status !== "pending") {
      completedCount++;
    }
    if (r.status === "ok") {
      activeStoreCount++;
    } else if (r.status === "error") {
      errorCount++;
    }
    if (r.has_60_plus_60) {
      match60Count++;
    }
    if (r.has_30_plus_30) {
      match30Count++;
    }
  }

  return {
    ...base,
    completedCount,
    activeStoreCount,
    errorCount,
    match60Count,
    match30Count,
  };
}

function getOrderedResults(record: ActiveScanRecord): RegionOfferResult[] {
  return Array.from(record.resultsMap.values()).sort((a, b) =>
    a.region_name.localeCompare(b.region_name, "en")
  );
}

async function runPool(
  record: ActiveScanRecord,
  targets: RegionTarget[],
  concurrency: number,
  timeoutMs: number
): Promise<void> {
  let cursor = 0;

  const worker = async () => {
    while (cursor < targets.length) {
      if (record.abortController.signal.aborted) {
        return;
      }
      const index = cursor++;
      const target = targets[index];
      const result = await scrapeSingleRegion(
        target,
        timeoutMs,
        record.abortController.signal,
        record.summary.fxRates
      );

      if (record.abortController.signal.aborted && result.status === "error") {
        // Leave aborted pending items cleanly marked if stopped mid-flight
        record.resultsMap.set(target.code, {
          ...result,
          error_message: "Stopped by user",
        });
      } else {
        record.resultsMap.set(target.code, result);
      }

      const ordered = getOrderedResults(record);
      record.summary = computeSummaryFromResults(record.summary, ordered);

      record.emitter.emit("event", {
        type: "region",
        result: record.resultsMap.get(target.code),
        summary: record.summary,
      });
    }
  };

  const workerCount = Math.min(concurrency, Math.max(1, targets.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const finalResults = getOrderedResults(record);
  const wasAborted = record.abortController.signal.aborted;
  record.summary = computeSummaryFromResults(
    {
      ...record.summary,
      status: wasAborted ? "stopped" : "completed",
      completedAt: new Date().toISOString(),
    },
    finalResults
  );

  try {
    const filename = saveScanCsvToDisk(record.summary, finalResults);
    record.summary = {
      ...record.summary,
      csvFilename: filename,
    };
  } catch {
    // Non-fatal if disk write fails; in-memory CSV still works
  }

  record.emitter.emit("event", {
    type: "done",
    summary: record.summary,
  });
}

function getScanSnapshot(scanId: string): ScanSnapshot | null {
  if (!/^[a-zA-Z0-9_-]+$/.test(scanId)) {
    return null;
  }
  const active = activeScans.get(scanId);
  if (active) {
    return {
      ...active.summary,
      results: getOrderedResults(active),
    };
  }
  return readSavedScanSnapshot(scanId);
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get("/api/regions/preview", async (_req: Request, res: Response) => {
    try {
      const discovery = await discoverMidasbuyRegions();
      res.json({
        totalRegions: discovery.regions.length,
        ...discovery,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to discover regions",
      });
    }
  });

  app.get("/api/fx", async (_req: Request, res: Response) => {
    try {
      const fx = await getUsdFxRates();
      res.json(fx);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to load FX rates",
      });
    }
  });

  app.get("/api/scans", (_req: Request, res: Response) => {
    const diskHistory = readScanHistory();
    const map = new Map<string, ScanSummary>();
    for (const item of diskHistory) {
      map.set(item.scanId, item);
    }
    for (const active of activeScans.values()) {
      map.set(active.summary.scanId, active.summary);
    }
    const sorted = Array.from(map.values()).sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt)
    );
    res.json({ scans: sorted });
  });

  app.post("/api/scan/start", async (req: Request, res: Response) => {
    const rawConcurrency = Number(req.body?.concurrency);
    const rawTimeout = Number(req.body?.timeoutMs);
    const concurrency = Number.isFinite(rawConcurrency)
      ? Math.min(15, Math.max(2, Math.round(rawConcurrency)))
      : 8;
    const timeoutMs = Number.isFinite(rawTimeout)
      ? Math.min(25000, Math.max(4000, Math.round(rawTimeout)))
      : 10000;

    try {
      const [discovery, fx] = await Promise.all([
        discoverMidasbuyRegions(),
        getUsdFxRates(),
      ]);
      const scanId = `scan_${crypto.randomBytes(4).toString("hex")}`;
      const startedAt = new Date().toISOString();

      const resultsMap = new Map<string, RegionOfferResult>();
      for (const region of discovery.regions) {
        resultsMap.set(region.code, {
          region_code: region.code,
          region_name: region.name,
          currency: null,
          has_60_plus_60: false,
          has_30_plus_30: false,
          status: "pending",
          source: region.source,
          checked_at: startedAt,
          prices: [],
        });
      }

      const summary: ScanSummary = {
        scanId,
        startedAt,
        completedAt: null,
        status: "running",
        totalRegions: discovery.regions.length,
        liveDiscoveredCount: discovery.liveDiscoveredCount,
        completedCount: 0,
        activeStoreCount: 0,
        errorCount: 0,
        match60Count: 0,
        match30Count: 0,
        csvFilename: null,
        fxRates: fx.rates,
        fxUpdatedAt: fx.updatedAt,
        fxProvider: fx.provider,
      };

      const record: ActiveScanRecord = {
        summary,
        resultsMap,
        emitter: new EventEmitter(),
        abortController: new AbortController(),
      };
      record.emitter.setMaxListeners(50);
      activeScans.set(scanId, record);

      void runPool(record, discovery.regions, concurrency, timeoutMs);

      res.json({
        ...summary,
        results: getOrderedResults(record),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to start scan",
      });
    }
  });

  app.post("/api/scan/:id/stop", (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      res.status(400).json({ error: "Invalid scan ID" });
      return;
    }
    const record = activeScans.get(id);
    if (!record) {
      res.status(404).json({ error: "Active scan not found" });
      return;
    }
    record.abortController.abort();
    res.json({ ok: true, scanId: id });
  });

  app.post("/api/scan/:id/retry-failed", async (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      res.status(400).json({ error: "Invalid scan ID" });
      return;
    }

    let record = activeScans.get(id);
    if (!record) {
      const saved = readSavedScanSnapshot(id);
      if (!saved) {
        res.status(404).json({ error: "Scan not found" });
        return;
      }
      const resultsMap = new Map<string, RegionOfferResult>();
      for (const r of saved.results) {
        resultsMap.set(r.region_code, r);
      }
      record = {
        summary: { ...saved },
        resultsMap,
        emitter: new EventEmitter(),
        abortController: new AbortController(),
      };
      activeScans.set(id, record);
    }

    if (record.summary.status === "running") {
      res.status(409).json({ error: "Scan is currently running" });
      return;
    }

    const failedTargets: RegionTarget[] = [];
    for (const r of record.resultsMap.values()) {
      if (r.status === "error") {
        failedTargets.push({
          code: r.region_code,
          name: r.region_name,
          source: r.source,
        });
        record.resultsMap.set(r.region_code, {
          ...r,
          status: "pending",
          error_message: undefined,
        });
      }
    }

    if (failedTargets.length === 0) {
      res.json({ ...record.summary, results: getOrderedResults(record) });
      return;
    }

    if (!record.summary.fxRates || Object.keys(record.summary.fxRates).length === 0) {
      try {
        const fx = await getUsdFxRates();
        record.summary = {
          ...record.summary,
          fxRates: fx.rates,
          fxUpdatedAt: fx.updatedAt,
          fxProvider: fx.provider,
        };
      } catch {
        // Proceed without FX if rate fetch fails transiently
      }
    }

    const rawConcurrency = Number(req.body?.concurrency);
    const rawTimeout = Number(req.body?.timeoutMs);
    const concurrency = Number.isFinite(rawConcurrency)
      ? Math.min(20, Math.max(2, Math.round(rawConcurrency)))
      : 8;
    const timeoutMs = Number.isFinite(rawTimeout)
      ? Math.min(25000, Math.max(4000, Math.round(rawTimeout)))
      : 12000;

    record.abortController = new AbortController();
    record.summary = computeSummaryFromResults(
      {
        ...record.summary,
        status: "running",
        completedAt: null,
      },
      getOrderedResults(record)
    );

    void runPool(record, failedTargets, concurrency, timeoutMs);

    res.json({
      ...record.summary,
      results: getOrderedResults(record),
    });
  });

  app.get("/api/scan/:id", (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    const snapshot = getScanSnapshot(id);
    if (!snapshot) {
      res.status(404).json({ error: "Scan not found" });
      return;
    }
    res.json(snapshot);
  });

  app.get("/api/scan/:id/stream", (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      res.status(400).end();
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const record = activeScans.get(id);
    if (!record) {
      const saved = readSavedScanSnapshot(id);
      if (saved) {
        res.write(`data: ${JSON.stringify({ type: "init", snapshot: saved })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "done", summary: saved })}\n\n`);
      }
      res.end();
      return;
    }

    const initialSnapshot: ScanSnapshot = {
      ...record.summary,
      results: getOrderedResults(record),
    };
    res.write(`data: ${JSON.stringify({ type: "init", snapshot: initialSnapshot })}\n\n`);

    if (record.summary.status !== "running") {
      res.write(`data: ${JSON.stringify({ type: "done", summary: record.summary })}\n\n`);
      res.end();
      return;
    }

    const onEvent = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
      const eventObj = payload as { type?: string };
      if (eventObj.type === "done") {
        cleanup();
        res.end();
      }
    };

    const cleanup = () => {
      record.emitter.off("event", onEvent);
    };

    record.emitter.on("event", onEvent);
    req.on("close", cleanup);
  });

  app.get("/api/scan/:id/csv", (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    const snapshot = getScanSnapshot(id);
    if (!snapshot) {
      res.status(404).json({ error: "Scan not found" });
      return;
    }
    const csv = buildCleanOffersCsv(snapshot.results);
    const dateSlug = snapshot.startedAt.slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="midasbuy_offers_${dateSlug}.csv"`
    );
    res.send(csv);
  });

  app.get("/api/scan/:id/prices-csv", (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    const itemKey =
      typeof req.query.item === "string" && req.query.item.trim().length > 0
        ? req.query.item.trim()
        : undefined;
    const snapshot = getScanSnapshot(id);
    if (!snapshot) {
      res.status(404).json({ error: "Scan not found" });
      return;
    }
    const csv = buildPriceComparisonCsv(snapshot.results, itemKey);
    const dateSlug = snapshot.startedAt.slice(0, 10);
    const suffix = itemKey ? `_${itemKey.replace(/[^a-zA-Z0-9_-]/g, "")}` : "";
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="midasbuy_usd_prices${suffix}_${dateSlug}.csv"`
    );
    res.send(csv);
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const PORT = 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Midasbuy Offer Monitor listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
