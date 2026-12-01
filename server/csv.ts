import fs from "node:fs";
import path from "node:path";
import type { RegionOfferResult, ScanSummary } from "../src/types.ts";

const EXPORTS_DIR = path.resolve(process.cwd(), "exports");
const HISTORY_FILE = path.join(EXPORTS_DIR, "history.json");

function ensureExportsDir(): void {
  if (!fs.existsSync(EXPORTS_DIR)) {
    fs.mkdirSync(EXPORTS_DIR, { recursive: true });
  }
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates a strict RFC 4180 CSV with clean offer columns only:
 * region_code,region_name,currency,has_60_plus_60,has_30_plus_30
 */
export function buildCleanOffersCsv(results: RegionOfferResult[]): string {
  const header = "region_code,region_name,currency,has_60_plus_60,has_30_plus_30";
  const sorted = [...results].sort((a, b) =>
    a.region_code.localeCompare(b.region_code, "en")
  );

  const rows = sorted.map((row) =>
    [
      escapeCsvCell(row.region_code),
      escapeCsvCell(row.region_name),
      escapeCsvCell(row.currency ?? ""),
      row.has_60_plus_60 ? "true" : "false",
      row.has_30_plus_30 ? "true" : "false",
    ].join(",")
  );

  return [header, ...rows].join("\r\n") + "\r\n";
}

export function buildPriceComparisonCsv(
  results: RegionOfferResult[],
  itemKeyFilter?: string
): string {
  const header =
    "region_code,region_name,currency,category,item_key,short_code,item_label,base_uc,bonus_uc,total_uc,local_price,usd_price,card_local_price,card_usd_price,list_local_price,list_usd_price,payment_channel";

  const keyRegionCounts = new Map<string, number>();
  for (const r of results) {
    if (r.status !== "ok" || !Array.isArray(r.prices)) continue;
    for (const p of r.prices) {
      keyRegionCounts.set(p.key, (keyRegionCounts.get(p.key) ?? 0) + 1);
    }
  }

  const itemMeta = new Map<string, { category: string; uc_amount: number | null; duration_months: number | null }>();
  const entries: Array<{
    region_code: string;
    region_name: string;
    currency: string;
    category: string;
    item_key: string;
    short_code: string;
    item_label: string;
    base_uc: number | null;
    bonus_uc: number | null;
    total_uc: number | null;
    local_price: number;
    usd_price: number | null;
    card_local_price: number | null;
    card_usd_price: number | null;
    list_local_price: number | null;
    list_usd_price: number | null;
    payment_channel: string;
  }> = [];

  for (const r of results) {
    if (r.status !== "ok" || !Array.isArray(r.prices)) continue;
    for (const p of r.prices) {
      if (itemKeyFilter && p.key !== itemKeyFilter) continue;
      if (!itemKeyFilter && p.category === "uc" && (keyRegionCounts.get(p.key) ?? 0) < 2) {
        continue;
      }
      if (!itemMeta.has(p.key)) {
        itemMeta.set(p.key, {
          category: p.category,
          uc_amount: p.uc_amount,
          duration_months: p.duration_months,
        });
      }
      const fallbackShort =
        p.short_code ??
        (p.category === "uc" && p.uc_amount
          ? (p.bonus_uc && p.bonus_uc > 0 ? `${p.uc_amount}+${p.bonus_uc}` : `${p.uc_amount}UC`)
          : p.key.toUpperCase());

      entries.push({
        region_code: r.region_code,
        region_name: r.region_name,
        currency: p.currency,
        category: p.category,
        item_key: p.key,
        short_code: fallbackShort,
        item_label: p.label,
        base_uc: p.uc_amount,
        bonus_uc: p.bonus_uc ?? null,
        total_uc: p.total_uc ?? p.uc_amount,
        local_price: p.local_price,
        usd_price: p.usd_price,
        card_local_price: p.card_local_price ?? null,
        card_usd_price: p.card_usd_price ?? null,
        list_local_price: p.list_local_price ?? null,
        list_usd_price: p.list_usd_price ?? null,
        payment_channel: p.payment_channel ?? "",
      });
    }
  }

  const categoryRank = (cat: string) =>
    cat === "uc" ? 0 : cat === "prime" ? 1 : cat === "prime_plus" ? 2 : 3;

  const packOrder = (key: string) => {
    if (key === "growth_1") return 1;
    if (key === "growth_2") return 2;
    if (key === "growth_3_mythic_emblem") return 3;
    if (key === "weekly_mythic_emblem") return 4;
    return 9;
  };

  entries.sort((a, b) => {
    if (!itemKeyFilter && a.item_key !== b.item_key) {
      const ma = itemMeta.get(a.item_key);
      const mb = itemMeta.get(b.item_key);
      const catDiff = categoryRank(a.category) - categoryRank(b.category);
      if (catDiff !== 0) return catDiff;
      if (a.category === "uc") {
        return (ma?.uc_amount ?? 0) - (mb?.uc_amount ?? 0);
      }
      if (a.category === "packs") {
        return packOrder(a.item_key) - packOrder(b.item_key);
      }
      const durDiff = (ma?.duration_months ?? 0) - (mb?.duration_months ?? 0);
      if (durDiff !== 0) return durDiff;
      return a.item_key.localeCompare(b.item_key, "en");
    }
    const au = a.usd_price ?? Number.POSITIVE_INFINITY;
    const bu = b.usd_price ?? Number.POSITIVE_INFINITY;
    if (au !== bu) return au - bu;
    return a.region_name.localeCompare(b.region_name, "en");
  });

  const rows = entries.map((e) =>
    [
      escapeCsvCell(e.region_code.toUpperCase()),
      escapeCsvCell(e.region_name),
      escapeCsvCell(e.currency),
      escapeCsvCell(e.category),
      escapeCsvCell(e.item_key),
      escapeCsvCell(e.short_code),
      escapeCsvCell(e.item_label),
      e.base_uc !== null ? String(e.base_uc) : "",
      e.bonus_uc !== null ? String(e.bonus_uc) : "",
      e.total_uc !== null ? String(e.total_uc) : "",
      String(e.local_price),
      e.usd_price !== null ? e.usd_price.toFixed(4) : "",
      e.card_local_price !== null ? String(e.card_local_price) : "",
      e.card_usd_price !== null ? e.card_usd_price.toFixed(4) : "",
      e.list_local_price !== null ? String(e.list_local_price) : "",
      e.list_usd_price !== null ? e.list_usd_price.toFixed(4) : "",
      escapeCsvCell(e.payment_channel),
    ].join(",")
  );

  return [header, ...rows].join("\r\n") + "\r\n";
}

export function saveScanCsvToDisk(
  summary: ScanSummary,
  results: RegionOfferResult[]
): string {
  ensureExportsDir();
  const csvContent = buildCleanOffersCsv(results);
  const stamp = summary.startedAt.replace(/[:.]/g, "-").slice(0, 19);
  const filename = `midasbuy_offers_${stamp}_${summary.scanId}.csv`;
  const targetPath = path.join(EXPORTS_DIR, filename);
  const latestPath = path.join(EXPORTS_DIR, "latest.csv");

  fs.writeFileSync(targetPath, csvContent, "utf8");
  fs.writeFileSync(latestPath, csvContent, "utf8");

  const updatedSummary: ScanSummary = {
    ...summary,
    csvFilename: filename,
  };

  const jsonPath = path.join(EXPORTS_DIR, `${summary.scanId}.json`);
  fs.writeFileSync(
    jsonPath,
    JSON.stringify({ ...updatedSummary, results }, null, 2),
    "utf8"
  );

  const history = readScanHistory().filter((item) => item.scanId !== summary.scanId);
  history.unshift(updatedSummary);
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(history.slice(0, 25), null, 2), "utf8");

  return filename;
}

export function readScanHistory(): ScanSummary[] {
  ensureExportsDir();
  if (!fs.existsSync(HISTORY_FILE)) {
    return [];
  }
  try {
    const raw = fs.readFileSync(HISTORY_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ScanSummary[]) : [];
  } catch {
    return [];
  }
}

export function readSavedScanSnapshot(
  scanId: string
): (ScanSummary & { results: RegionOfferResult[] }) | null {
  if (!/^[a-zA-Z0-9_-]+$/.test(scanId)) {
    return null;
  }
  ensureExportsDir();
  const jsonPath = path.join(EXPORTS_DIR, `${scanId}.json`);
  if (!fs.existsSync(jsonPath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(jsonPath, "utf8");
    return JSON.parse(raw) as ScanSummary & { results: RegionOfferResult[] };
  } catch {
    return null;
  }
}
