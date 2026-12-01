export type RegionSource = "live" | "catalog";

export type RegionTarget = {
  code: string;
  name: string;
  source: RegionSource;
};

export type RegionScanStatus = "pending" | "ok" | "unavailable" | "error";

export type PriceCategory = "uc" | "prime" | "prime_plus" | "packs";

export type RegionPriceItem = {
  key: string;
  short_code?: string;
  label: string;
  category: PriceCategory;
  uc_amount: number | null;
  bonus_uc?: number | null;
  total_uc?: number | null;
  duration_months: number | null;
  currency: string;
  local_price: number;
  usd_price: number | null;
  card_local_price?: number | null;
  card_usd_price?: number | null;
  list_local_price?: number | null;
  list_usd_price?: number | null;
  payment_channel?: string | null;
};

export type RegionOfferResult = {
  region_code: string;
  region_name: string;
  currency: string | null;
  has_60_plus_60: boolean;
  has_30_plus_30: boolean;
  status: RegionScanStatus;
  error_message?: string;
  source: RegionSource;
  checked_at: string;
  prices?: RegionPriceItem[];
};

export type ScanStatus = "discovering" | "running" | "completed" | "stopped" | "failed";

export type ScanSummary = {
  scanId: string;
  startedAt: string;
  completedAt: string | null;
  status: ScanStatus;
  totalRegions: number;
  liveDiscoveredCount: number;
  completedCount: number;
  activeStoreCount: number;
  errorCount: number;
  match60Count: number;
  match30Count: number;
  csvFilename: string | null;
  fxRates?: Record<string, number>;
  fxUpdatedAt?: string | null;
  fxProvider?: string | null;
};

export type ScanSnapshot = ScanSummary & {
  results: RegionOfferResult[];
};

export type RegionsPreviewResponse = {
  totalRegions: number;
  liveDiscoveredCount: number;
  discoverySourceUrl: string | null;
  regions: RegionTarget[];
};
