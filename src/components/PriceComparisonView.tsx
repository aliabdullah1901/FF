import { Fragment, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Coins,
  Download,
  RefreshCw,
  Search,
} from "lucide-react";
import type {
  PriceCategory,
  RegionOfferResult,
  RegionPriceItem,
  ScanSummary,
} from "../types.ts";

interface PriceComparisonViewProps {
  summary: ScanSummary | null;
  results: RegionOfferResult[];
  isDiscovering: boolean;
  onStartScan: () => void;
  onExportPricesCsv: (itemKey?: string) => void;
}

type CategoryFilter = "all" | "uc" | "subscriptions" | "packs";
type ComparisonMode = "ranked" | "matrix";
type PriceBasis = "card" | "active" | "list";

interface CatalogItemOption {
  key: string;
  shortCode: string;
  label: string;
  category: PriceCategory;
  uc_amount: number | null;
  bonus_uc: number | null;
  total_uc: number | null;
  duration_months: number | null;
  regionCount: number;
}

interface RankedRow {
  region_code: string;
  region_name: string;
  currency: string;
  item_short_code: string;
  total_uc: number | null;
  bonus_uc: number | null;
  local_price: number;
  usd_price: number | null;
  usdg_pkr: number | null;
  alt_local_price: number | null;
  payment_channel: string | null;
  has_60_plus_60: boolean;
  has_30_plus_30: boolean;
  uc_amount: number | null;
  duration_months: number | null;
}

const MATRIX_COLUMNS: Array<{
  key: string;
  shortLabel: string;
  fallbackShortCode: string;
}> = [
  { key: "uc_60", shortLabel: "60 UC", fallbackShortCode: "60UC" },
  { key: "uc_300", shortLabel: "300+25", fallbackShortCode: "300+25" },
  { key: "uc_600", shortLabel: "600+60", fallbackShortCode: "600+60" },
  { key: "uc_1500", shortLabel: "1500+300", fallbackShortCode: "1500+300" },
  { key: "prime_1m", shortLabel: "P-1M", fallbackShortCode: "P-1M" },
  { key: "prime_plus_1m", shortLabel: "PP-1M", fallbackShortCode: "PP-1M" },
  { key: "growth_1", shortLabel: "GP-1", fallbackShortCode: "GP-1" },
  { key: "growth_2", shortLabel: "GP-2", fallbackShortCode: "GP-2" },
  { key: "growth_3_mythic_emblem", shortLabel: "GP-3/ME", fallbackShortCode: "GP-3/ME" },
  { key: "weekly_mythic_emblem", shortLabel: "W-ME", fallbackShortCode: "W-ME" },
];

const USDG_PRESETS = [292, 293, 294] as const;

function resolveShortCode(item: RegionPriceItem): string {
  if (item.short_code) return item.short_code;
  if (item.category === "uc" && item.uc_amount) {
    return item.bonus_uc && item.bonus_uc > 0
      ? `${item.uc_amount}+${item.bonus_uc}`
      : `${item.uc_amount}UC`;
  }
  if (item.key === "prime_1w") return "P-1W";
  if (item.key === "prime_1m") return "P-1M";
  if (item.key === "prime_6m") return "P-6M";
  if (item.key === "prime_12m") return "P-12M";
  if (item.key === "prime_plus_1m") return "PP-1M";
  if (item.key === "prime_plus_6m") return "PP-6M";
  if (item.key === "prime_plus_12m") return "PP-12M";
  if (item.key === "growth_1") return "GP-1";
  if (item.key === "growth_2") return "GP-2";
  if (item.key === "growth_3_mythic_emblem") return "GP-3/ME";
  if (item.key === "weekly_mythic_emblem") return "W-ME";
  return item.key.toUpperCase();
}

function getItemPrices(
  item: RegionPriceItem,
  basis: PriceBasis
): {
  local: number | null;
  usd: number | null;
  altLocal: number | null;
  channel: string | null;
} {
  if (basis === "card") {
    if (item.card_local_price === undefined) {
      // Backward compatibility for snapshots saved before dedicated card capture:
      // only treat as card when payment_channel is empty or card-based
      const isCard =
        !item.payment_channel ||
        /CREDIT_CARD|DEBIT_CARD/i.test(item.payment_channel);
      if (!isCard) {
        return { local: null, usd: null, altLocal: null, channel: null };
      }
      return {
        local: item.local_price,
        usd: item.usd_price,
        altLocal:
          item.list_local_price && item.list_local_price > item.local_price
            ? item.list_local_price
            : null,
        channel: item.payment_channel ?? "CREDIT_CARD",
      };
    }
    if (item.card_local_price === null) {
      return { local: null, usd: null, altLocal: null, channel: null };
    }
    return {
      local: item.card_local_price,
      usd: item.card_usd_price ?? null,
      altLocal:
        item.list_local_price && item.list_local_price > item.card_local_price
          ? item.list_local_price
          : null,
      channel: "CREDIT_CARD",
    };
  }

  if (basis === "list") {
    const listLocal = item.list_local_price ?? item.local_price;
    const listUsd = item.list_usd_price ?? item.usd_price;
    return {
      local: listLocal,
      usd: listUsd,
      altLocal: listLocal > item.local_price ? item.local_price : null,
      channel: item.payment_channel ?? null,
    };
  }

  return {
    local: item.local_price,
    usd: item.usd_price,
    altLocal:
      item.list_local_price && item.list_local_price > item.local_price
        ? item.list_local_price
        : null,
    channel: item.payment_channel ?? null,
  };
}

function formatUsd(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function formatPkr(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${Math.round(value).toLocaleString("en-US")} PKR`;
}

function formatLocal(amount: number, currency: string): string {
  const formatted = amount.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${formatted} ${currency}`;
}

function formatChannelShortCode(channel?: string | null): string {
  if (!channel) return "";
  const upper = channel.toUpperCase();
  if (upper === "CREDIT_CARD" || upper === "DEBIT_CARD") return "CARD";
  if (upper.includes("APPLE_PAY")) return "APAY";
  if (upper.includes("GOOGLE_PAY")) return "GPAY";
  if (upper.includes("PIX")) return "PIX";
  if (upper.includes("QRIS")) return "QRIS";
  if (upper.includes("GCASH")) return "GCASH";
  if (upper.includes("PROMPT_PAY")) return "PPQR";
  return upper.replace(/_EWALLET|_ONLINE_BANKING|_DCB/g, "").slice(0, 8);
}

function formatFxDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function categorySortOrder(category: PriceCategory): number {
  if (category === "uc") return 0;
  if (category === "prime") return 1;
  if (category === "prime_plus") return 2;
  return 3;
}

function packSortOrder(key: string): number {
  if (key === "growth_1") return 1;
  if (key === "growth_2") return 2;
  if (key === "growth_3_mythic_emblem") return 3;
  if (key === "weekly_mythic_emblem") return 4;
  return 9;
}

export function PriceComparisonView({
  summary,
  results,
  isDiscovering,
  onStartScan,
  onExportPricesCsv,
}: PriceComparisonViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [mode, setMode] = useState<ComparisonMode>("ranked");
  const [priceBasis, setPriceBasis] = useState<PriceBasis>("card");
  const [usdgPkrRate, setUsdgPkrRate] = useState<number>(293);
  const [selectedItemKey, setSelectedItemKey] = useState<string>("uc_300");
  const [search, setSearch] = useState("");
  const [expandedRegion, setExpandedRegion] = useState<string | null>(null);

  const validUsdgRate =
    Number.isFinite(usdgPkrRate) && usdgPkrRate > 0 ? usdgPkrRate : 293;

  const activeRegionsWithPrices = useMemo(
    () =>
      results.filter(
        (r) => r.status === "ok" && Array.isArray(r.prices) && r.prices.length > 0
      ),
    [results]
  );

  // Build catalog items and remove extra UC packages that only exist in 1 region
  const { catalogItems, singleRegionHiddenCount } = useMemo(() => {
    const counts = new Map<string, CatalogItemOption>();
    const modeBonusTracker = new Map<string, Map<number, number>>();

    for (const region of activeRegionsWithPrices) {
      for (const item of region.prices ?? []) {
        const existing = counts.get(item.key);
        const bonusVal = item.bonus_uc ?? 0;

        if (!modeBonusTracker.has(item.key)) {
          modeBonusTracker.set(item.key, new Map());
        }
        const tracker = modeBonusTracker.get(item.key)!;
        tracker.set(bonusVal, (tracker.get(bonusVal) ?? 0) + 1);

        if (existing) {
          existing.regionCount += 1;
        } else {
          counts.set(item.key, {
            key: item.key,
            shortCode: resolveShortCode(item),
            label: item.label,
            category: item.category,
            uc_amount: item.uc_amount,
            bonus_uc: item.bonus_uc ?? null,
            total_uc: item.total_uc ?? item.uc_amount,
            duration_months: item.duration_months,
            regionCount: 1,
          });
        }
      }
    }

    // Pick standard (most common) bonus across regions for catalog display
    // so Türkiye's 300+300 double offer doesn't override the global 300+25 label
    for (const [key, opt] of counts.entries()) {
      if (opt.category === "uc" && opt.uc_amount) {
        const tracker = modeBonusTracker.get(key);
        if (tracker && tracker.size > 0) {
          let bestBonus = opt.bonus_uc ?? 0;
          let maxFreq = -1;
          for (const [b, freq] of tracker.entries()) {
            if (freq > maxFreq) {
              maxFreq = freq;
              bestBonus = b;
            }
          }
          opt.bonus_uc = bestBonus;
          opt.total_uc = opt.uc_amount + bestBonus;
          opt.shortCode =
            bestBonus > 0 ? `${opt.uc_amount}+${bestBonus}` : `${opt.uc_amount}UC`;
          opt.label =
            bestBonus > 0
              ? `${opt.uc_amount.toLocaleString("en-US")} + ${bestBonus.toLocaleString("en-US")} UC (${opt.total_uc.toLocaleString("en-US")} Total)`
              : `${opt.uc_amount.toLocaleString("en-US")} UC`;
        }
      }
    }

    let hiddenCount = 0;
    const list: CatalogItemOption[] = [];
    for (const opt of counts.values()) {
      if (opt.category === "uc" && opt.regionCount < 2) {
        hiddenCount += 1;
        continue;
      }
      list.push(opt);
    }

    list.sort((a, b) => {
      const catDiff = categorySortOrder(a.category) - categorySortOrder(b.category);
      if (catDiff !== 0) return catDiff;
      if (a.category === "uc") {
        return (a.uc_amount ?? 0) - (b.uc_amount ?? 0);
      }
      if (a.category === "packs") {
        return packSortOrder(a.key) - packSortOrder(b.key);
      }
      const durDiff = (a.duration_months ?? 0) - (b.duration_months ?? 0);
      if (durDiff !== 0) return durDiff;
      return a.label.localeCompare(b.label, "en");
    });

    return { catalogItems: list, singleRegionHiddenCount: hiddenCount };
  }, [activeRegionsWithPrices]);

  const multiRegionKeySet = useMemo(
    () => new Set(catalogItems.map((i) => i.key)),
    [catalogItems]
  );

  const filteredCatalogItems = useMemo(() => {
    return catalogItems.filter((item) => {
      if (categoryFilter === "uc") return item.category === "uc";
      if (categoryFilter === "subscriptions") {
        return item.category === "prime" || item.category === "prime_plus";
      }
      if (categoryFilter === "packs") return item.category === "packs";
      return true;
    });
  }, [catalogItems, categoryFilter]);

  useEffect(() => {
    if (filteredCatalogItems.length === 0) return;
    const stillValid = filteredCatalogItems.some(
      (item) => item.key === selectedItemKey
    );
    if (!stillValid) {
      const preferred =
        filteredCatalogItems.find((i) => i.key === "uc_300") ??
        filteredCatalogItems.find((i) => i.key === "uc_60") ??
        filteredCatalogItems.find((i) => i.key === "prime_plus_1m") ??
        filteredCatalogItems.find((i) => i.key === "growth_1") ??
        filteredCatalogItems.find((i) => i.key === "growth_3_mythic_emblem") ??
        filteredCatalogItems[0];
      if (preferred) {
        setSelectedItemKey(preferred.key);
      }
    }
  }, [filteredCatalogItems, selectedItemKey]);

  const selectedItemMeta = useMemo(
    () => catalogItems.find((i) => i.key === selectedItemKey) ?? null,
    [catalogItems, selectedItemKey]
  );

  const pkRegion = useMemo(
    () =>
      activeRegionsWithPrices.find(
        (r) => r.region_code.toLowerCase() === "pk"
      ) ?? null,
    [activeRegionsWithPrices]
  );

  const usRegion = useMemo(
    () =>
      activeRegionsWithPrices.find(
        (r) => r.region_code.toLowerCase() === "us"
      ) ?? null,
    [activeRegionsWithPrices]
  );

  const getPkDirectPrice = useMemo(() => {
    return (itemKey: string): number | null => {
      const pkItem = pkRegion?.prices?.find((p) => p.key === itemKey);
      if (!pkItem) return null;
      const resolved = getItemPrices(pkItem, priceBasis);
      return resolved.local ?? pkItem.local_price;
    };
  }, [pkRegion, priceBasis]);

  // 4-card Best Deal Strip with USD, USDG PKR conversion, Region Short Code, and vs PK diff
  const bestDealCards = useMemo(() => {
    const targetsByFilter: Record<
      CategoryFilter,
      Array<{ key: string; title: string; fallbackCategory: PriceCategory }>
    > = {
      packs: [
        { key: "growth_1", title: "Growth Pack 1st [GP-1]", fallbackCategory: "packs" },
        { key: "growth_2", title: "Growth Pack 2nd [GP-2]", fallbackCategory: "packs" },
        {
          key: "growth_3_mythic_emblem",
          title: "Growth 3rd / ME [GP-3/ME]",
          fallbackCategory: "packs",
        },
        {
          key: "weekly_mythic_emblem",
          title: "Weekly Mythic Emblem [W-ME]",
          fallbackCategory: "packs",
        },
      ],
      subscriptions: [
        { key: "prime_1m", title: "Cheapest Prime 1M [P-1M]", fallbackCategory: "prime" },
        { key: "prime_12m", title: "Cheapest Prime 12M [P-12M]", fallbackCategory: "prime" },
        {
          key: "prime_plus_1m",
          title: "Cheapest Prime Plus 1M [PP-1M]",
          fallbackCategory: "prime_plus",
        },
        {
          key: "prime_plus_12m",
          title: "Cheapest Prime Plus 12M [PP-12M]",
          fallbackCategory: "prime_plus",
        },
      ],
      uc: [
        { key: "uc_60", title: "Cheapest 60 UC [60UC]", fallbackCategory: "uc" },
        { key: "uc_300", title: "Cheapest 300+25 UC [300+25]", fallbackCategory: "uc" },
        { key: "uc_600", title: "Cheapest 600+60 UC [600+60]", fallbackCategory: "uc" },
        { key: "uc_1500", title: "Cheapest 1500+300 [1500+300]", fallbackCategory: "uc" },
      ],
      all: [
        { key: "uc_60", title: "Cheapest 60 UC [60UC]", fallbackCategory: "uc" },
        { key: "uc_300", title: "Cheapest 300+25 UC [300+25]", fallbackCategory: "uc" },
        {
          key: "prime_plus_1m",
          title: "Cheapest Prime Plus 1M [PP-1M]",
          fallbackCategory: "prime_plus",
        },
        {
          key: "growth_3_mythic_emblem",
          title: "Cheapest Mythic Emblem [GP-3/ME]",
          fallbackCategory: "packs",
        },
      ],
    };

    const targets = targetsByFilter[categoryFilter];

    return targets.map((target) => {
      let matchedKey = target.key;
      const meta = catalogItems.find((c) => c.key === matchedKey);
      if (!meta) {
        const fallback = catalogItems.find(
          (c) => c.category === target.fallbackCategory
        );
        matchedKey = fallback?.key ?? target.key;
      }

      let best: {
        region_code: string;
        region_name: string;
        usd_price: number;
        usdg_pkr: number;
        local_price: number;
        currency: string;
        item_label: string;
        short_code: string;
        pk_diff: number | null;
      } | null = null;

      const pkDirect = getPkDirectPrice(matchedKey);

      for (const region of activeRegionsWithPrices) {
        const item = region.prices?.find((p) => p.key === matchedKey);
        if (!item) continue;
        const resolved = getItemPrices(item, priceBasis);
        if (resolved.usd === null || resolved.local === null) continue;
        if (!best || resolved.usd < best.usd_price) {
          const usdgPkr = resolved.usd * validUsdgRate;
          best = {
            region_code: region.region_code.toUpperCase(),
            region_name: region.region_name,
            usd_price: resolved.usd,
            usdg_pkr: usdgPkr,
            local_price: resolved.local,
            currency: item.currency,
            item_label: item.label,
            short_code: resolveShortCode(item),
            pk_diff: pkDirect !== null ? usdgPkr - pkDirect : null,
          };
        }
      }

      return {
        title: target.title,
        itemKey: matchedKey,
        pkDirect,
        best,
      };
    });
  }, [
    activeRegionsWithPrices,
    catalogItems,
    categoryFilter,
    priceBasis,
    validUsdgRate,
    getPkDirectPrice,
  ]);

  const rankedRows = useMemo<RankedRow[]>(() => {
    const query = search.trim().toLowerCase();
    const list: RankedRow[] = [];

    for (const region of activeRegionsWithPrices) {
      const priceItem = region.prices?.find((p) => p.key === selectedItemKey);
      if (!priceItem) continue;

      const resolved = getItemPrices(priceItem, priceBasis);
      if (resolved.local === null) continue;

      if (query) {
        const hay = `${region.region_code} ${region.region_name} ${priceItem.currency} ${resolveShortCode(priceItem)}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }

      const usdgPkr =
        resolved.usd !== null ? resolved.usd * validUsdgRate : null;

      list.push({
        region_code: region.region_code,
        region_name: region.region_name,
        currency: priceItem.currency,
        item_short_code: resolveShortCode(priceItem),
        total_uc: priceItem.total_uc ?? priceItem.uc_amount,
        bonus_uc: priceItem.bonus_uc ?? null,
        local_price: resolved.local,
        usd_price: resolved.usd,
        usdg_pkr: usdgPkr,
        alt_local_price: resolved.altLocal,
        payment_channel: resolved.channel,
        has_60_plus_60: region.has_60_plus_60,
        has_30_plus_30: region.has_30_plus_30,
        uc_amount: priceItem.uc_amount,
        duration_months: priceItem.duration_months,
      });
    }

    return list.sort((a, b) => {
      const au = a.usd_price ?? Number.POSITIVE_INFINITY;
      const bu = b.usd_price ?? Number.POSITIVE_INFINITY;
      if (au !== bu) return au - bu;
      return a.region_name.localeCompare(b.region_name, "en");
    });
  }, [activeRegionsWithPrices, selectedItemKey, search, priceBasis, validUsdgRate]);

  const pkSelectedBaselinePkr = useMemo(
    () => getPkDirectPrice(selectedItemKey),
    [getPkDirectPrice, selectedItemKey]
  );

  const usSelectedBaselineUsd = useMemo(() => {
    const usItem = usRegion?.prices?.find((p) => p.key === selectedItemKey);
    if (!usItem) return null;
    const resolved = getItemPrices(usItem, priceBasis);
    return resolved.usd ?? usItem.usd_price ?? null;
  }, [usRegion, selectedItemKey, priceBasis]);

  const matrixRegions = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = activeRegionsWithPrices.filter((region) => {
      if (!query) return true;
      const hay =
        `${region.region_code} ${region.region_name} ${region.currency ?? ""}`.toLowerCase();
      return hay.includes(query);
    });

    const priceMapForRegion = (region: RegionOfferResult) => {
      const map = new Map<string, RegionPriceItem>();
      for (const p of region.prices ?? []) {
        if (p.category === "uc" && !multiRegionKeySet.has(p.key)) continue;
        map.set(p.key, p);
      }
      return map;
    };

    return filtered
      .map((region) => {
        const map = priceMapForRegion(region);
        const sortItem = map.get(selectedItemKey);
        const sortUsd = sortItem
          ? (getItemPrices(sortItem, priceBasis).usd ?? Number.POSITIVE_INFINITY)
          : Number.POSITIVE_INFINITY;
        return {
          region,
          priceMap: map,
          sortUsd,
        };
      })
      .sort((a, b) => {
        if (a.sortUsd !== b.sortUsd) return a.sortUsd - b.sortUsd;
        return a.region.region_name.localeCompare(b.region.region_name, "en");
      });
  }, [
    activeRegionsWithPrices,
    selectedItemKey,
    search,
    priceBasis,
    multiRegionKeySet,
  ]);

  if (results.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
          <Coins className="w-5 h-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
          No regional price data yet
        </h2>
        <p className="mt-1.5 max-w-lg mx-auto text-sm text-slate-600">
          Run a scan to collect UC tiers (with bonus UC), Prime &amp; Prime Plus plans,
          card prices, and live USDG-to-PKR comparisons across all Midasbuy regions.
        </p>
        <div className="mt-6">
          <button
            type="button"
            disabled={isDiscovering}
            onClick={onStartScan}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:bg-slate-300 transition-colors duration-150 cursor-pointer"
          >
            Run Scan with Price Comparison
          </button>
        </div>
      </div>
    );
  }

  if (activeRegionsWithPrices.length === 0) {
    const isRunning = summary?.status === "running" || isDiscovering;
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <div className="mx-auto w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
          <Coins className="w-5 h-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold text-slate-900">
          {isRunning
            ? "Collecting regional UC & Prime prices..."
            : "This scan does not include price comparison data"}
        </h2>
        <p className="mt-1.5 max-w-lg mx-auto text-sm text-slate-600">
          {isRunning
            ? "Card prices, bonus UC totals, and USDG-to-PKR conversions populate live as regions complete."
            : "Run a fresh scan to populate UC bonus totals, card prices, short codes, and USDG PKR comparisons."}
        </p>
        {!isRunning && (
          <div className="mt-6">
            <button
              type="button"
              onClick={onStartScan}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors duration-150 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Run Fresh Scan</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 4-card Best Deal Strip */}
      <section
        aria-label="Lowest USD and USDG card prices by tier"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {bestDealCards.map((card) => {
          const isSelected = selectedItemKey === card.itemKey && mode === "ranked";
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => {
                setSelectedItemKey(card.itemKey);
                setMode("ranked");
              }}
              className={`text-left bg-white border rounded-lg p-4 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                isSelected
                  ? "border-slate-900"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="text-xs font-medium text-slate-500">
                {card.title}
              </div>
              {card.best ? (
                <>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                      {formatUsd(card.best.usd_price)}
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {formatPkr(card.best.usdg_pkr)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="truncate">
                      <span className="font-mono font-semibold text-slate-800">
                        {card.best.region_code}
                      </span>{" "}
                      · {card.best.region_name}
                    </span>
                    <span className="font-mono tabular-nums text-slate-700 shrink-0">
                      {formatLocal(card.best.local_price, card.best.currency)}
                    </span>
                  </div>
                  {card.best.pk_diff !== null && (
                    <div className="mt-1 text-[11px] font-mono tabular-nums">
                      {card.best.pk_diff < -0.5 ? (
                        <span className="text-emerald-700 font-medium">
                          {Math.round(card.best.pk_diff)} PKR vs PK ({card.pkDirect} PKR)
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          PK Direct: {card.pkDirect} PKR
                        </span>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="mt-2 text-sm text-slate-400">No card price data</div>
              )}
            </button>
          );
        })}
      </section>

      {/* Main Comparison Surface */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-slate-200 flex flex-col gap-3">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
            {/* Category + Mode + Price Basis Switch */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: "all", label: "All Items" },
                    { id: "uc", label: "UC Packages" },
                    { id: "subscriptions", label: "Prime & Prime Plus" },
                    { id: "packs", label: "Growth & Mythic Emblem" },
                  ] as const
                ).map((cat) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryFilter(cat.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMode("ranked")}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === "ranked"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Ranked by Item
                </button>
                <button
                  type="button"
                  onClick={() => setMode("matrix")}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === "matrix"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  All-Region Matrix
                </button>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPriceBasis("card")}
                  title="Credit / Debit Card channel price for USDG / card comparison"
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    priceBasis === "card"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Card Price
                </button>
                <button
                  type="button"
                  onClick={() => setPriceBasis("active")}
                  title="Cheapest active channel (card, QR, e-wallet)"
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    priceBasis === "active"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Cheapest Channel
                </button>
                <button
                  type="button"
                  onClick={() => setPriceBasis("list")}
                  title="Standard regular price before channel discount"
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    priceBasis === "list"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Regular Price
                </button>
              </div>
            </div>

            {/* Export buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {mode === "ranked" && selectedItemMeta && (
                <button
                  type="button"
                  onClick={() => onExportPricesCsv(selectedItemKey)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export {selectedItemMeta.shortCode} CSV</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onExportPricesCsv(undefined)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export All Prices CSV</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="price-item-select"
                  className="text-xs font-medium text-slate-600 whitespace-nowrap"
                >
                  {mode === "ranked" ? "Package:" : "Sort Matrix By:"}
                </label>
                <select
                  id="price-item-select"
                  value={selectedItemKey}
                  onChange={(e) => setSelectedItemKey(e.target.value)}
                  className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                >
                  {filteredCatalogItems.map((item) => (
                    <option key={item.key} value={item.key}>
                      [{item.shortCode}] {item.label} ({item.regionCount} regions)
                    </option>
                  ))}
                </select>
              </div>

              {/* USDG -> PKR Card Rate Calculator */}
              <div className="flex items-center gap-1.5 border border-slate-200 bg-slate-50 rounded-md px-2.5 py-1">
                <label
                  htmlFor="usdg-pkr-input"
                  className="text-xs font-medium text-slate-700 whitespace-nowrap"
                >
                  1 USDG =
                </label>
                <input
                  id="usdg-pkr-input"
                  type="number"
                  min={100}
                  max={1000}
                  step={0.5}
                  value={usdgPkrRate}
                  onChange={(e) => setUsdgPkrRate(Number(e.target.value))}
                  className="w-16 h-7 px-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                />
                <span className="text-xs font-mono text-slate-600">PKR</span>
                <div className="flex items-center gap-1 ml-1">
                  {USDG_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setUsdgPkrRate(preset)}
                      className={`h-6 px-1.5 text-[11px] font-mono tabular-nums rounded transition-colors cursor-pointer ${
                        validUsdgRate === preset
                          ? "bg-slate-900 text-white"
                          : "bg-white border border-slate-300 text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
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
                placeholder="Filter region, short code, currency..."
                aria-label="Filter price comparison regions"
                className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
              />
            </div>
          </div>
        </div>

        {/* Ranked by Item Table */}
        {mode === "ranked" ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-4 w-14">Rank</th>
                  <th className="py-2.5 px-4 w-20">Code</th>
                  <th className="py-2.5 px-4">Region Name</th>
                  <th className="py-2.5 px-4">Package / Short Code</th>
                  <th className="py-2.5 px-4 text-right">
                    {priceBasis === "card"
                      ? "Card Local"
                      : priceBasis === "active"
                        ? "Local Checkout"
                        : "Local Regular"}
                  </th>
                  <th className="py-2.5 px-4 text-right">USD Price</th>
                  <th className="py-2.5 px-4 text-right">
                    USDG ({validUsdgRate})
                  </th>
                  <th className="py-2.5 px-4 text-right">
                    vs PK{pkSelectedBaselinePkr ? ` (${pkSelectedBaselinePkr} PKR)` : ""}
                  </th>
                  <th className="py-2.5 px-4 text-right">
                    {selectedItemMeta?.category === "uc"
                      ? "$ / 100 Total UC"
                      : selectedItemMeta?.category === "packs"
                        ? `vs US${usSelectedBaselineUsd !== null ? ` (${formatUsd(usSelectedBaselineUsd)})` : ""}`
                        : "$ / Month"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {rankedRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 px-4 text-center text-slate-500">
                      No regions match the current item, card filter, and search query.
                    </td>
                  </tr>
                ) : (
                  rankedRows.map((row, idx) => {
                    const isCheapest = idx === 0 && row.usd_price !== null;
                    const effectiveUc = row.total_uc ?? row.uc_amount;
                    const unitValue =
                      row.usd_price !== null
                        ? effectiveUc
                          ? (row.usd_price / effectiveUc) * 100
                          : row.duration_months
                            ? row.usd_price / row.duration_months
                            : null
                        : null;
                    const vsUsPct =
                      selectedItemMeta?.category === "packs" &&
                      row.usd_price !== null &&
                      usSelectedBaselineUsd !== null &&
                      usSelectedBaselineUsd > 0
                        ? ((row.usd_price - usSelectedBaselineUsd) /
                            usSelectedBaselineUsd) *
                          100
                        : null;

                    let vsPkLabel = "—";
                    let vsPkClass = "text-slate-400";
                    if (row.region_code.toLowerCase() === "pk") {
                      vsPkLabel = "PK Baseline";
                      vsPkClass = "text-slate-700 font-medium";
                    } else if (
                      row.usdg_pkr !== null &&
                      pkSelectedBaselinePkr !== null &&
                      pkSelectedBaselinePkr > 0
                    ) {
                      const diff = row.usdg_pkr - pkSelectedBaselinePkr;
                      const pct = (diff / pkSelectedBaselinePkr) * 100;
                      const sign = diff > 0 ? "+" : "";
                      vsPkLabel = `${sign}${Math.round(diff)} PKR (${sign}${pct.toFixed(1)}%)`;
                      vsPkClass =
                        diff < -0.5
                          ? "text-emerald-700 font-semibold"
                          : diff > 0.5
                            ? "text-slate-600"
                            : "text-slate-500";
                    }

                    const chShort = formatChannelShortCode(row.payment_channel);

                    return (
                      <tr
                        key={row.region_code}
                        className={`h-10 transition-colors duration-100 ${
                          isCheapest
                            ? "bg-emerald-50/50 hover:bg-emerald-50/80"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="px-4 font-mono tabular-nums text-xs text-slate-500">
                          #{idx + 1}
                        </td>
                        <td className="px-4 font-mono tabular-nums text-xs font-semibold text-slate-800 uppercase">
                          {row.region_code}
                        </td>
                        <td className="px-4 font-medium text-slate-900 whitespace-nowrap">
                          {row.region_name}
                        </td>
                        <td className="px-4 font-mono tabular-nums text-xs whitespace-nowrap">
                          <span className="font-semibold text-slate-800">
                            {row.item_short_code}
                          </span>
                          {effectiveUc && (
                            <span className="ml-1.5 text-slate-500">
                              ({effectiveUc.toLocaleString("en-US")} UC)
                            </span>
                          )}
                        </td>
                        <td className="px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          <span>{formatLocal(row.local_price, row.currency)}</span>
                          {chShort && (
                            <span className="ml-1.5 text-[11px] text-slate-400">
                              {chShort}
                            </span>
                          )}
                        </td>
                        <td
                          title={
                            row.usd_price !== null
                              ? `$${row.usd_price.toFixed(4)} USD`
                              : "No USD rate available"
                          }
                          className={`px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                            isCheapest
                              ? "font-semibold text-emerald-700"
                              : "font-medium text-slate-900"
                          }`}
                        >
                          {formatUsd(row.usd_price)}
                        </td>
                        <td
                          className={`px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                            isCheapest
                              ? "font-semibold text-emerald-700"
                              : "font-medium text-slate-800"
                          }`}
                        >
                          {formatPkr(row.usdg_pkr)}
                        </td>
                        <td
                          className={`px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap ${vsPkClass}`}
                        >
                          {vsPkLabel}
                        </td>
                        <td className="px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                          {selectedItemMeta?.category === "packs" ? (
                            row.region_code.toLowerCase() === "us" ? (
                              <span className="text-slate-700 font-medium">US Base</span>
                            ) : vsUsPct !== null ? (
                              <span
                                className={
                                  vsUsPct < -0.5
                                    ? "text-emerald-700 font-medium"
                                    : "text-slate-600"
                                }
                              >
                                {vsUsPct > 0 ? "+" : ""}
                                {vsUsPct.toFixed(1)}%
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )
                          ) : (
                            <span className="text-slate-600">{formatUsd(unitValue)}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          /* All-Region Matrix Table */
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-3 w-12">Rank</th>
                  <th className="py-2.5 px-3 w-16">Code</th>
                  <th className="py-2.5 px-3 min-w-[150px]">Region</th>
                  {MATRIX_COLUMNS.map((col) => (
                    <th
                      key={col.key}
                      className={`py-2.5 px-3 text-right whitespace-nowrap font-mono ${
                        col.key === selectedItemKey ? "text-slate-900 font-semibold" : ""
                      }`}
                    >
                      {col.shortLabel}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {matrixRegions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3 + MATRIX_COLUMNS.length}
                      className="py-10 px-4 text-center text-slate-500"
                    >
                      No active regions match the current filter.
                    </td>
                  </tr>
                ) : (
                  matrixRegions.map(({ region, priceMap }, idx) => {
                    const isExpanded = expandedRegion === region.region_code;
                    const visibleItems = (region.prices ?? []).filter(
                      (p) => p.category !== "uc" || multiRegionKeySet.has(p.key)
                    );
                    return (
                      <Fragment key={region.region_code}>
                        <tr
                          onClick={() =>
                            setExpandedRegion(isExpanded ? null : region.region_code)
                          }
                          className="h-10 hover:bg-slate-50 transition-colors duration-100 cursor-pointer"
                        >
                          <td className="px-3 font-mono tabular-nums text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                              )}
                              <span>#{idx + 1}</span>
                            </span>
                          </td>
                          <td className="px-3 font-mono tabular-nums text-xs font-semibold text-slate-800 uppercase">
                            {region.region_code}
                          </td>
                          <td className="px-3 font-medium text-slate-900 whitespace-nowrap">
                            {region.region_name}
                          </td>
                          {MATRIX_COLUMNS.map((col) => {
                            const item = priceMap.get(col.key);
                            const resolved = item ? getItemPrices(item, priceBasis) : null;
                            const usdgPkr =
                              resolved && resolved.usd !== null
                                ? resolved.usd * validUsdgRate
                                : null;
                            return (
                              <td
                                key={col.key}
                                title={
                                  item && resolved && resolved.local !== null
                                    ? `[${resolveShortCode(item)}] ${formatLocal(resolved.local, item.currency)} · ${formatPkr(usdgPkr)} @ ${validUsdgRate}`
                                    : undefined
                                }
                                className={`px-3 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
                                  col.key === selectedItemKey
                                    ? "font-semibold text-slate-900"
                                    : "text-slate-700"
                                }`}
                              >
                                {resolved && resolved.usd !== null
                                  ? formatUsd(resolved.usd)
                                  : "—"}
                              </td>
                            );
                          })}
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={3 + MATRIX_COLUMNS.length} className="px-6 py-4">
                              <div className="text-xs font-medium text-slate-700 mb-2.5">
                                All comparable packages in {region.region_name} (
                                <span className="font-mono uppercase font-semibold">
                                  {region.region_code}
                                </span>
                                {region.currency ? ` · ${region.currency}` : ""})
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                                {visibleItems.map((p) => {
                                  const resolved = getItemPrices(p, priceBasis);
                                  const usdgPkr =
                                    resolved.usd !== null
                                      ? resolved.usd * validUsdgRate
                                      : null;
                                  return (
                                    <div
                                      key={p.key}
                                      className="bg-white border border-slate-200 rounded-md px-3 py-2"
                                    >
                                      <div className="flex items-center justify-between gap-1 text-[11px]">
                                        <span className="font-mono font-semibold text-slate-700">
                                          {resolveShortCode(p)}
                                        </span>
                                        {p.total_uc && (
                                          <span className="font-mono text-slate-500">
                                            {p.total_uc.toLocaleString("en-US")} UC
                                          </span>
                                        )}
                                      </div>
                                      <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900">
                                        {formatUsd(resolved.usd)}
                                        {usdgPkr !== null && (
                                          <span className="ml-1.5 text-xs font-normal text-emerald-700">
                                            ({Math.round(usdgPkr)} PKR)
                                          </span>
                                        )}
                                      </div>
                                      <div className="font-mono tabular-nums text-[11px] text-slate-500">
                                        {resolved.local !== null
                                          ? formatLocal(resolved.local, p.currency)
                                          : "No card channel"}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Footer */}
      <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500 px-1">
        <span>
          Showing{" "}
          <span className="font-mono tabular-nums text-slate-700">
            {mode === "ranked" ? rankedRows.length : matrixRegions.length}
          </span>{" "}
          regions sorted ascending by lowest USD price
          {singleRegionHiddenCount > 0
            ? ` · ${singleRegionHiddenCount} single-region carrier packs hidden`
            : ""}
          .
        </span>
        {summary?.fxProvider && (
          <span>
            FX via{" "}
            <span className="font-mono text-slate-700">{summary.fxProvider}</span>
            {summary.fxUpdatedAt ? ` · ${formatFxDate(summary.fxUpdatedAt)}` : ""}
            {` · Card USDG = ${validUsdgRate} PKR`}
          </span>
        )}
      </footer>
    </div>
  );
}
