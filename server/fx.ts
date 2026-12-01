export interface FxSnapshot {
  rates: Record<string, number>;
  updatedAt: string;
  provider: string;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
let cachedFx: { snapshot: FxSnapshot; fetchedAtMs: number } | null = null;

export async function getUsdFxRates(): Promise<FxSnapshot> {
  if (cachedFx && Date.now() - cachedFx.fetchedAtMs < CACHE_TTL_MS) {
    return cachedFx.snapshot;
  }

  // Primary: open.er-api.com (166+ currencies)
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        result?: string;
        time_last_update_utc?: string;
        rates?: Record<string, number>;
      };
      if (data?.result === "success" && data.rates && Object.keys(data.rates).length > 50) {
        const normalized: Record<string, number> = { USD: 1 };
        for (const [k, v] of Object.entries(data.rates)) {
          if (typeof v === "number" && Number.isFinite(v) && v > 0) {
            normalized[k.toUpperCase()] = v;
          }
        }
        const snapshot: FxSnapshot = {
          rates: normalized,
          updatedAt: new Date().toISOString(),
          provider: "open.er-api.com",
        };
        cachedFx = { snapshot, fetchedAtMs: Date.now() };
        return snapshot;
      }
    }
  } catch {
    // Fall through to secondary provider
  }

  // Secondary: jsdelivr currency-api
  try {
    const res = await fetch(
      "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
      { signal: AbortSignal.timeout(8000) }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        date?: string;
        usd?: Record<string, number>;
      };
      if (data?.usd) {
        const normalized: Record<string, number> = { USD: 1 };
        for (const [k, v] of Object.entries(data.usd)) {
          if (typeof v === "number" && Number.isFinite(v) && v > 0) {
            normalized[k.toUpperCase()] = v;
          }
        }
        const snapshot: FxSnapshot = {
          rates: normalized,
          updatedAt: new Date().toISOString(),
          provider: "currency-api (jsdelivr)",
        };
        cachedFx = { snapshot, fetchedAtMs: Date.now() };
        return snapshot;
      }
    }
  } catch {
    // Fall back to cache if available
  }

  if (cachedFx) {
    return cachedFx.snapshot;
  }

  return {
    rates: { USD: 1 },
    updatedAt: new Date().toISOString(),
    provider: "unavailable",
  };
}

export function convertToUsd(
  localAmount: number,
  currency: string | null | undefined,
  rates: Record<string, number> | undefined
): number | null {
  if (!Number.isFinite(localAmount) || localAmount <= 0 || !currency) {
    return null;
  }
  const code = currency.trim().toUpperCase();
  if (code === "USD") {
    return Number(localAmount.toFixed(4));
  }
  const rate = rates?.[code];
  if (!rate || !Number.isFinite(rate) || rate <= 0) {
    return null;
  }
  return Number((localAmount / rate).toFixed(4));
}
