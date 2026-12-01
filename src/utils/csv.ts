import type { RegionOfferResult } from "../types.ts";

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildClientCsv(results: RegionOfferResult[]): string {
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
