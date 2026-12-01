import type {
  PriceCategory,
  RegionOfferResult,
  RegionPriceItem,
  RegionTarget,
} from "../src/types.ts";
import { convertToUsd } from "./fx.ts";

const SHELVES_QUERY_URL =
  "https://www.midasbuy.com/frontend/api/midasbuy/v1/shelves/query";
const PUBGM_APP_ID = "1450015065";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

interface GiftItem {
  product_type?: string;
  quantity?: number;
  game_coins_num?: number;
}

interface PromotionEntry {
  gift_list?: GiftItem[];
}

interface ShelfPrice {
  currency?: string;
  currency_type?: string;
  payment_channel_id?: string;
  amount?: string | number;
  display_amount?: string | number;
  amt_after_tax?: string | number;
  final_display_amount?: string | number;
}

interface ShelfProduct {
  product_id?: string;
  product_type?: string;
  name?: string;
  game_coins_num?: number;
  subscription_days?: number;
  isMaintaining?: boolean;
  available_channel_ids?: string[];
  prices?: ShelfPrice[];
  lowest_price?: ShelfPrice | null;
  channel_prices?: ShelfPrice[];
  promotions?: PromotionEntry[];
  base_group?: {
    promotion_list?: PromotionEntry[];
    grouped_promotions?: Record<string, PromotionEntry[]>;
  } | null;
  channel_promotions?: Record<string, PromotionEntry[] | PromotionEntry>;
  channel_group?: Array<{
    promotion_list?: PromotionEntry[];
  }>;
}

interface ShelvesQueryResponse {
  shelf?: {
    products?: ShelfProduct[];
  };
}

function parsePositiveAmount(raw: string | number | undefined | null): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const num = typeof raw === "number" ? raw : Number(String(raw).replace(/,/g, ""));
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

function extractBonusCoins(product: ShelfProduct): number {
  const promoEntries: PromotionEntry[] = [
    ...(product.promotions || []),
    ...(product.base_group?.promotion_list || []),
    ...Object.values(product.base_group?.grouped_promotions || {}).flat(),
    ...Object.values(product.channel_promotions || {}).flat(),
    ...(product.channel_group || []).flatMap((cg) => cg.promotion_list || []),
  ];

  let maxBonus = 0;
  for (const promo of promoEntries) {
    const gifts = promo?.gift_list;
    if (!Array.isArray(gifts)) continue;
    let sum = 0;
    for (const gift of gifts) {
      if (gift?.product_type === "GameCoins") {
        const unit =
          typeof gift.game_coins_num === "number" && gift.game_coins_num > 0
            ? gift.game_coins_num
            : 1;
        const qty = typeof gift.quantity === "number" ? gift.quantity : 0;
        sum += unit * qty;
      }
    }
    if (sum > maxBonus) {
      maxBonus = sum;
    }
  }
  return maxBonus;
}

function detectCurrency(products: ShelfProduct[]): string | null {
  const ordered = [
    ...products.filter((p) => !p.isMaintaining),
    ...products.filter((p) => p.isMaintaining),
  ];

  for (const p of ordered) {
    const cur =
      p.lowest_price?.currency ||
      p.lowest_price?.currency_type ||
      p.channel_prices?.find((x) => x?.currency || x?.currency_type)?.currency ||
      p.channel_prices?.find((x) => x?.currency || x?.currency_type)?.currency_type ||
      p.prices?.find((x) => x?.currency || x?.currency_type)?.currency ||
      p.prices?.find((x) => x?.currency || x?.currency_type)?.currency_type;
    if (cur && typeof cur === "string" && cur.trim().length > 0) {
      return cur.trim().toUpperCase();
    }
  }
  return null;
}

interface ExtractedPriceInfo {
  amount: number;
  listAmount: number | null;
  cardAmount: number | null;
  currency: string;
  channel: string | null;
}

function isCardChannelId(channelId: string | undefined | null): boolean {
  if (!channelId) return false;
  const upper = channelId.trim().toUpperCase();
  if (/PREPAID|GIFT|VOUCHER/i.test(upper)) return false;
  return (
    upper === "CREDIT_CARD" ||
    upper === "DEBIT_CARD" ||
    upper.endsWith("_CREDIT_CARD") ||
    upper.endsWith("_DEBIT_CARD")
  );
}

/**
 * Extracts active Midasbuy storefront prices from enabled channels only
 * (`lowest_price` & `channel_prices`, or `prices` filtered by `available_channel_ids`),
 * plus dedicated `CREDIT_CARD` channel price when supported in the region.
 */
function extractActiveProductPrice(
  product: ShelfProduct,
  fallbackCurrency: string | null
): ExtractedPriceInfo | null {
  const candidates: Array<{
    amount: number;
    listAmount: number | null;
    currency: string;
    channel: string | null;
  }> = [];
  const cardAmounts: number[] = [];

  const pushEntry = (entry: ShelfPrice | null | undefined) => {
    if (!entry) return;
    const effective =
      parsePositiveAmount(entry.final_display_amount) ??
      parsePositiveAmount(entry.amt_after_tax) ??
      parsePositiveAmount(entry.amount);
    if (effective === null) return;
    const cur = (entry.currency || entry.currency_type || fallbackCurrency || "")
      .trim()
      .toUpperCase();
    if (!cur) return;

    const rawDisplay = parsePositiveAmount(entry.display_amount);
    const listAmount =
      rawDisplay !== null && rawDisplay > effective ? rawDisplay : effective;
    const channel = entry.payment_channel_id?.trim() || null;

    candidates.push({
      amount: effective,
      listAmount,
      currency: cur,
      channel,
    });

    if (isCardChannelId(channel)) {
      cardAmounts.push(effective);
    }
  };

  if (Array.isArray(product.channel_prices)) {
    for (const cp of product.channel_prices) {
      pushEntry(cp);
    }
  }

  if (product.lowest_price) {
    pushEntry(product.lowest_price);
  }

  if (candidates.length === 0 && Array.isArray(product.prices)) {
    const allowed = new Set(
      (product.available_channel_ids ?? []).map((id) => id.trim()).filter(Boolean)
    );
    for (const p of product.prices) {
      const cid = p?.payment_channel_id?.trim();
      if (allowed.size === 0 || (cid && allowed.has(cid))) {
        pushEntry(p);
      }
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => a.amount - b.amount);
  const best = candidates[0];
  const maxList = Math.max(
    ...candidates.map((c) => c.listAmount ?? c.amount)
  );
  const minCard =
    cardAmounts.length > 0 ? Math.min(...cardAmounts) : null;

  return {
    amount: best.amount,
    listAmount: maxList > best.amount ? maxList : best.listAmount,
    cardAmount: minCard,
    currency: best.currency,
    channel: best.channel,
  };
}

function normalizePrimeSubscription(product: ShelfProduct): {
  key: string;
  shortCode: string;
  label: string;
  category: PriceCategory;
  durationMonths: number;
} | null {
  const name = (product.name || "").trim();
  const pid = (product.product_id || "").trim();
  const lower = name.toLowerCase();

  if (!lower.includes("prime") && !/^1617(?:233|19[2-7])/.test(pid)) {
    return null;
  }

  const isPlus = /prime\s*plus/i.test(name) || /^161719[5-7]/.test(pid);
  const category: PriceCategory = isPlus ? "prime_plus" : "prime";
  const prefix = isPlus ? "prime_plus" : "prime";
  const shortPrefix = isPlus ? "PP" : "P";
  const titlePrefix = isPlus ? "Prime Plus" : "Prime";

  if (/1\s*week|7\s*days/i.test(name) || pid === "1617233") {
    return {
      key: `${prefix}_1w`,
      shortCode: `${shortPrefix}-1W`,
      label: `${titlePrefix} (1 Week)`,
      category,
      durationMonths: 0.25,
    };
  }
  if (/12\s*months?|1\s*year/i.test(name) || /^161719(?:4|7)/.test(pid)) {
    return {
      key: `${prefix}_12m`,
      shortCode: `${shortPrefix}-12M`,
      label: `${titlePrefix} (12 Months)`,
      category,
      durationMonths: 12,
    };
  }
  if (/6\s*months?/i.test(name) || /^161719(?:3|6)/.test(pid)) {
    return {
      key: `${prefix}_6m`,
      shortCode: `${shortPrefix}-6M`,
      label: `${titlePrefix} (6 Months)`,
      category,
      durationMonths: 6,
    };
  }
  if (/1\s*month/i.test(name) || /^161719(?:2|5)/.test(pid)) {
    return {
      key: `${prefix}_1m`,
      shortCode: `${shortPrefix}-1M`,
      label: `${titlePrefix} (1 Month)`,
      category,
      durationMonths: 1,
    };
  }

  const days = typeof product.subscription_days === "number" ? product.subscription_days : 0;
  if (days > 0) {
    const months = Number((days / 30).toFixed(2));
    return {
      key: `${prefix}_${days}d`,
      shortCode: `${shortPrefix}-${days}D`,
      label: `${titlePrefix} (${days} Days)`,
      category,
      durationMonths: months,
    };
  }

  return null;
}

function normalizeSpecialPack(product: ShelfProduct): {
  key: string;
  shortCode: string;
  label: string;
  category: PriceCategory;
  sortOrder: number;
} | null {
  const pid = (product.product_id || "").trim();
  const name = (product.name || "").trim();
  const lower = name.toLowerCase();

  if (
    pid === "2024993" ||
    /first\s*purchase/i.test(name) ||
    /growth.*1st|1st.*growth/i.test(name)
  ) {
    return {
      key: "growth_1",
      shortCode: "GP-1",
      label: "Growth Pack 1st (First Purchase)",
      category: "packs",
      sortOrder: 1,
    };
  }

  if (
    pid === "2025002" ||
    /upgradable\s*firearm|firearm\s*materials/i.test(name) ||
    /growth.*2nd|2nd.*growth/i.test(name)
  ) {
    return {
      key: "growth_2",
      shortCode: "GP-2",
      label: "Growth Pack 2nd (Firearm Materials)",
      category: "packs",
      sortOrder: 2,
    };
  }

  if (
    pid === "2025011" ||
    (/mythic\s*emblem\s*pack/i.test(name) && !/weekly/i.test(lower)) ||
    /growth.*3rd|3rd.*growth/i.test(name)
  ) {
    return {
      key: "growth_3_mythic_emblem",
      shortCode: "GP-3/ME",
      label: "Growth Pack 3rd (Mythic Emblem Pack)",
      category: "packs",
      sortOrder: 3,
    };
  }

  if (
    pid === "2024206s" ||
    (/weekly/i.test(lower) && /mythic\s*emblem/i.test(lower))
  ) {
    return {
      key: "weekly_mythic_emblem",
      shortCode: "W-ME",
      label: "Weekly Mythic Emblem Value Pack",
      category: "packs",
      sortOrder: 4,
    };
  }

  return null;
}

function buildUcShortCode(coins: number, bonusUc: number): string {
  return bonusUc > 0 ? `${coins}+${bonusUc}` : `${coins}UC`;
}

function buildUcLabel(coins: number, bonusUc: number): string {
  if (bonusUc > 0) {
    return `${coins.toLocaleString("en-US")} + ${bonusUc.toLocaleString("en-US")} UC`;
  }
  return `${coins.toLocaleString("en-US")} UC`;
}

function matchesExactDenomination(product: ShelfProduct, targetCoins: 30 | 60): boolean {
  if (product.game_coins_num === targetCoins) {
    return true;
  }
  const pid = product.product_id || "";
  if (targetCoins === 60 && /^60_coins(?:_vip)?$/i.test(pid)) {
    return true;
  }
  if (targetCoins === 30 && /^30_coins(?:_vip)?$/i.test(pid)) {
    return true;
  }
  return false;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function scrapeSingleRegion(
  target: RegionTarget,
  timeoutMs = 10000,
  signal?: AbortSignal,
  fxRates?: Record<string, number>
): Promise<RegionOfferResult> {
  const maxAttempts = 4;
  let lastError = "Request failed";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) {
      return {
        region_code: target.code,
        region_name: target.name,
        currency: null,
        has_60_plus_60: false,
        has_30_plus_30: false,
        status: "error",
        error_message: "Scan stopped before completion",
        source: target.source,
        checked_at: new Date().toISOString(),
        prices: [],
      };
    }

    const combinedSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs);

    try {
      const response = await fetch(SHELVES_QUERY_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": USER_AGENT,
          Origin: "https://www.midasbuy.com",
          Referer: `https://www.midasbuy.com/midasbuy/${target.code}/buy/pubgm`,
        },
        body: JSON.stringify({
          app_id: PUBGM_APP_ID,
          language: "en",
          region: target.code.toUpperCase(),
          shop_code: "midasbuy",
          product_types: ["GameCoins", "Rp", "Subscription"],
          is_vip_product: true,
        }),
        signal: combinedSignal,
      });

      if (response.status === 429 || response.status >= 500) {
        lastError = `HTTP ${response.status}`;
        if (attempt < maxAttempts) {
          await sleep(600 * attempt + Math.floor(Math.random() * 400), signal);
          continue;
        }
        break;
      }

      if (!response.ok) {
        lastError = `HTTP ${response.status}`;
        break;
      }

      const rawText = await response.text();
      if (!rawText.trimStart().startsWith("{")) {
        lastError = "Blocked by upstream WAF";
        if (attempt < maxAttempts) {
          await sleep(750 * attempt + Math.floor(Math.random() * 400), signal);
          continue;
        }
        break;
      }

      const data = JSON.parse(rawText) as ShelvesQueryResponse;
      const products = Array.isArray(data?.shelf?.products) ? data.shelf.products : [];
      const activeProducts = products.filter((p) => !p.isMaintaining);
      const activeCoins = activeProducts.filter(
        (p) => p.product_type === "GameCoins" || (typeof p.game_coins_num === "number" && p.game_coins_num > 0)
      );

      if (activeProducts.length === 0 || activeCoins.length === 0) {
        return {
          region_code: target.code,
          region_name: target.name,
          currency: null,
          has_60_plus_60: false,
          has_30_plus_30: false,
          status: "unavailable",
          source: target.source,
          checked_at: new Date().toISOString(),
          prices: [],
        };
      }

      const currency = detectCurrency(products);
      let has60Plus60 = false;
      let has30Plus30 = false;
      const priceMap = new Map<string, RegionPriceItem>();

      for (const product of activeProducts) {
        const bonusCoins = extractBonusCoins(product);

        if (matchesExactDenomination(product, 60) && bonusCoins === 60) {
          has60Plus60 = true;
        }
        if (matchesExactDenomination(product, 30) && bonusCoins === 30) {
          has30Plus30 = true;
        }

        const priceInfo = extractActiveProductPrice(product, currency);
        if (!priceInfo) continue;

        const isCoin =
          product.product_type === "GameCoins" &&
          typeof product.game_coins_num === "number" &&
          product.game_coins_num > 0;

        if (isCoin) {
          const coins = product.game_coins_num as number;
          const totalUc = coins + bonusCoins;
          const key = `uc_${coins}`;
          const existing = priceMap.get(key);
          if (
            !existing ||
            priceInfo.amount < existing.local_price ||
            (priceInfo.amount === existing.local_price && totalUc > (existing.total_uc ?? coins))
          ) {
            priceMap.set(key, {
              key,
              short_code: buildUcShortCode(coins, bonusCoins),
              label: buildUcLabel(coins, bonusCoins),
              category: "uc",
              uc_amount: coins,
              bonus_uc: bonusCoins,
              total_uc: totalUc,
              duration_months: null,
              currency: priceInfo.currency,
              local_price: priceInfo.amount,
              usd_price: convertToUsd(priceInfo.amount, priceInfo.currency, fxRates),
              card_local_price: priceInfo.cardAmount,
              card_usd_price:
                priceInfo.cardAmount !== null
                  ? convertToUsd(priceInfo.cardAmount, priceInfo.currency, fxRates)
                  : null,
              list_local_price: priceInfo.listAmount,
              list_usd_price:
                priceInfo.listAmount !== null
                  ? convertToUsd(priceInfo.listAmount, priceInfo.currency, fxRates)
                  : null,
              payment_channel: priceInfo.channel,
            });
          }
          continue;
        }

        const subMeta = normalizePrimeSubscription(product);
        if (subMeta) {
          const existing = priceMap.get(subMeta.key);
          if (!existing || priceInfo.amount < existing.local_price) {
            priceMap.set(subMeta.key, {
              key: subMeta.key,
              short_code: subMeta.shortCode,
              label: subMeta.label,
              category: subMeta.category,
              uc_amount: null,
              bonus_uc: null,
              total_uc: null,
              duration_months: subMeta.durationMonths,
              currency: priceInfo.currency,
              local_price: priceInfo.amount,
              usd_price: convertToUsd(priceInfo.amount, priceInfo.currency, fxRates),
              card_local_price: priceInfo.cardAmount,
              card_usd_price:
                priceInfo.cardAmount !== null
                  ? convertToUsd(priceInfo.cardAmount, priceInfo.currency, fxRates)
                  : null,
              list_local_price: priceInfo.listAmount,
              list_usd_price:
                priceInfo.listAmount !== null
                  ? convertToUsd(priceInfo.listAmount, priceInfo.currency, fxRates)
                  : null,
              payment_channel: priceInfo.channel,
            });
          }
          continue;
        }

        const packMeta = normalizeSpecialPack(product);
        if (packMeta) {
          const existing = priceMap.get(packMeta.key);
          if (!existing || priceInfo.amount < existing.local_price) {
            priceMap.set(packMeta.key, {
              key: packMeta.key,
              short_code: packMeta.shortCode,
              label: packMeta.label,
              category: packMeta.category,
              uc_amount: null,
              bonus_uc: null,
              total_uc: null,
              duration_months: null,
              currency: priceInfo.currency,
              local_price: priceInfo.amount,
              usd_price: convertToUsd(priceInfo.amount, priceInfo.currency, fxRates),
              card_local_price: priceInfo.cardAmount,
              card_usd_price:
                priceInfo.cardAmount !== null
                  ? convertToUsd(priceInfo.cardAmount, priceInfo.currency, fxRates)
                  : null,
              list_local_price: priceInfo.listAmount,
              list_usd_price:
                priceInfo.listAmount !== null
                  ? convertToUsd(priceInfo.listAmount, priceInfo.currency, fxRates)
                  : null,
              payment_channel: priceInfo.channel,
            });
          }
        }
      }

      const categoryRank = (cat: PriceCategory) =>
        cat === "uc" ? 0 : cat === "prime" ? 1 : cat === "prime_plus" ? 2 : 3;
      const packRank = (key: string) =>
        key === "growth_1"
          ? 1
          : key === "growth_2"
            ? 2
            : key === "growth_3_mythic_emblem"
              ? 3
              : key === "weekly_mythic_emblem"
                ? 4
                : 9;

      const prices = Array.from(priceMap.values()).sort((a, b) => {
        const rankDiff = categoryRank(a.category) - categoryRank(b.category);
        if (rankDiff !== 0) return rankDiff;
        if (a.category === "uc") {
          return (a.uc_amount ?? 0) - (b.uc_amount ?? 0);
        }
        if (a.category === "packs") {
          return packRank(a.key) - packRank(b.key);
        }
        return (a.duration_months ?? 0) - (b.duration_months ?? 0);
      });

      return {
        region_code: target.code,
        region_name: target.name,
        currency,
        has_60_plus_60: has60Plus60,
        has_30_plus_30: has30Plus30,
        status: "ok",
        source: target.source,
        checked_at: new Date().toISOString(),
        prices,
      };
    } catch (err) {
      if (signal?.aborted) {
        lastError = "Scan stopped";
        break;
      }
      lastError = err instanceof Error ? err.message : "Network error";
      if (attempt < maxAttempts) {
        await sleep(600 * attempt + Math.floor(Math.random() * 400), signal);
        continue;
      }
    }
  }

  return {
    region_code: target.code,
    region_name: target.name,
    currency: null,
    has_60_plus_60: false,
    has_30_plus_30: false,
    status: "error",
    error_message: lastError,
    source: target.source,
    checked_at: new Date().toISOString(),
    prices: [],
  };
}
