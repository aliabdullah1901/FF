import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownUp,
  Check,
  Globe,
  Minus,
  Search,
} from "lucide-react";
import type { RegionOfferResult } from "../types.ts";

export type OfferFilter =
  | "all"
  | "matched"
  | "60"
  | "30"
  | "active"
  | "unavailable"
  | "error";

type SortKey =
  | "region_code"
  | "region_name"
  | "currency"
  | "has_60_plus_60"
  | "has_30_plus_30"
  | "status";

interface ResultsTableProps {
  results: RegionOfferResult[];
  isDiscovering: boolean;
  onStartScan: () => void;
}

const FILTER_TABS: Array<{ id: OfferFilter; label: string }> = [
  { id: "all", label: "All Regions" },
  { id: "matched", label: "Matched Offers" },
  { id: "60", label: "60 + 60" },
  { id: "30", label: "30 + 30" },
  { id: "active", label: "Active Stores" },
  { id: "unavailable", label: "Unavailable" },
  { id: "error", label: "Errors" },
];

export function ResultsTable({
  results,
  isDiscovering,
  onStartScan,
}: ResultsTableProps) {
  const [filter, setFilter] = useState<OfferFilter>("all");
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("region_name");
  const [sortAsc, setSortAsc] = useState(true);

  const counts = useMemo(() => {
    const map: Record<OfferFilter, number> = {
      all: results.length,
      matched: 0,
      "60": 0,
      "30": 0,
      active: 0,
      unavailable: 0,
      error: 0,
    };
    for (const r of results) {
      if (r.has_60_plus_60 || r.has_30_plus_30) map.matched++;
      if (r.has_60_plus_60) map["60"]++;
      if (r.has_30_plus_30) map["30"]++;
      if (r.status === "ok") map.active++;
      if (r.status === "unavailable") map.unavailable++;
      if (r.status === "error") map.error++;
    }
    return map;
  }, [results]);

  const filteredAndSorted = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = results.filter((row) => {
      if (filter === "matched" && !row.has_60_plus_60 && !row.has_30_plus_30) {
        return false;
      }
      if (filter === "60" && !row.has_60_plus_60) return false;
      if (filter === "30" && !row.has_30_plus_30) return false;
      if (filter === "active" && row.status !== "ok") return false;
      if (filter === "unavailable" && row.status !== "unavailable") return false;
      if (filter === "error" && row.status !== "error") return false;

      if (query) {
        const hay = `${row.region_code} ${row.region_name} ${row.currency ?? ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    return filtered.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "has_60_plus_60" || sortKey === "has_30_plus_30") {
        cmp = Number(b[sortKey]) - Number(a[sortKey]);
        if (cmp === 0) {
          cmp = a.region_name.localeCompare(b.region_name, "en");
        }
      } else {
        const av = String(a[sortKey] ?? "");
        const bv = String(b[sortKey] ?? "");
        cmp = av.localeCompare(bv, "en");
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [results, filter, search, sortKey, sortAsc]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key !== "has_60_plus_60" && key !== "has_30_plus_30");
    }
  };

  if (isDiscovering && results.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 text-sm text-slate-600">
          Fetching Midasbuy global region catalog...
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="px-4 h-11 flex items-center gap-6 animate-pulse">
              <div className="w-10 h-4 bg-slate-100 rounded" />
              <div className="w-44 h-4 bg-slate-100 rounded" />
              <div className="w-16 h-4 bg-slate-100 rounded" />
              <div className="w-16 h-4 bg-slate-100 rounded" />
              <div className="w-16 h-4 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (results.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
          <Globe className="w-5 h-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
          Ready to scan all Midasbuy regions
        </h2>
        <p className="mt-1.5 max-w-lg mx-auto text-sm text-slate-600">
          Start a live scan to discover every available Midasbuy storefront, check PUBG Mobile UC
          tiers for <span className="font-mono text-slate-900">60 + 60</span> and{" "}
          <span className="font-mono text-slate-900">30 + 30</span> offers, and export a clean CSV.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={onStartScan}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
          >
            Start Full Scan
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                  active
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label} ({counts[tab.id]})
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter region, code, or currency..."
            aria-label="Filter regions"
            className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
              <th className="py-2.5 px-4 w-28">
                <button
                  type="button"
                  onClick={() => handleSort("region_code")}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  <span>Code</span>
                  <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-2.5 px-4">
                <button
                  type="button"
                  onClick={() => handleSort("region_name")}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  <span>Region Name</span>
                  <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-2.5 px-4 w-28">
                <button
                  type="button"
                  onClick={() => handleSort("currency")}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  <span>Currency</span>
                  <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-2.5 px-4 w-32">
                <button
                  type="button"
                  onClick={() => handleSort("has_60_plus_60")}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  <span>60 + 60</span>
                  <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-2.5 px-4 w-32">
                <button
                  type="button"
                  onClick={() => handleSort("has_30_plus_30")}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  <span>30 + 30</span>
                  <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-2.5 px-4 w-44">
                <button
                  type="button"
                  onClick={() => handleSort("status")}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  <span>Storefront Status</span>
                  <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 text-sm">
            {filteredAndSorted.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                  No regions match the current filter.
                </td>
              </tr>
            ) : (
              filteredAndSorted.map((row) => {
                const isMatched = row.has_60_plus_60 || row.has_30_plus_30;
                return (
                  <tr
                    key={row.region_code}
                    className={`h-10 transition-colors duration-100 ${
                      isMatched
                        ? "bg-emerald-50/40 hover:bg-emerald-50/70"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="px-4 font-mono tabular-nums text-xs font-medium text-slate-700 uppercase">
                      {row.region_code}
                    </td>
                    <td className="px-4 font-medium text-slate-900">
                      {row.region_name}
                    </td>
                    <td className="px-4 font-mono tabular-nums text-xs text-slate-600">
                      {row.currency ?? "—"}
                    </td>
                    <td className="px-4">
                      {row.status === "pending" ? (
                        <span className="text-xs text-slate-400">Pending</span>
                      ) : row.has_60_plus_60 ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Yes</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>No</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4">
                      {row.status === "pending" ? (
                        <span className="text-xs text-slate-400">Pending</span>
                      ) : row.has_30_plus_30 ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Yes</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>No</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 text-xs">
                      {row.status === "ok" && (
                        <span className="text-slate-700">Active PUBGM Store</span>
                      )}
                      {row.status === "unavailable" && (
                        <span className="text-amber-700">No PUBGM Store</span>
                      )}
                      {row.status === "pending" && (
                        <span className="text-slate-400">Queued</span>
                      )}
                      {row.status === "error" && (
                        <span
                          title={row.error_message}
                          className="inline-flex items-center gap-1 text-red-600 font-medium"
                        >
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate max-w-[140px]">
                            {row.error_message || "Fetch Error"}
                          </span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
