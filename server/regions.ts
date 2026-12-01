import vm from "node:vm";
import type { RegionTarget } from "../src/types.ts";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

const CONTINENT_HEADERS = new Set([
  "Asia Pacific",
  "Middle East And Africa",
  "Europe",
  "Latin American and the Caribbean",
  "North America",
]);

/**
 * Known Midasbuy country/territory name -> Midasbuy region code mappings,
 * covering all 67 original regions plus the full 140+ Midasbuy global catalog.
 */
const NAME_TO_CODE_OVERRIDES: Record<string, string> = {
  afghanistan: "af",
  albania: "al",
  algeria: "dz",
  angola: "ao",
  argentina: "ar",
  armenia: "am",
  australia: "au",
  austria: "at",
  azerbaijan: "az",
  bahamas: "bs",
  bahrain: "bh",
  bangladesh: "bd",
  barbados: "bb",
  belarus: "by",
  belgium: "be",
  belize: "bz",
  benin: "bj",
  bhutan: "bt",
  bolivia: "bo",
  "bosnia & herzegovina": "ba",
  "bosnia and herzegovina": "ba",
  botswana: "bw",
  brazil: "br",
  brunei: "bn",
  bulgaria: "bg",
  "burkina faso": "bf",
  cambodia: "kh",
  cameroon: "cm",
  canada: "ca",
  "central african republic": "cf",
  chile: "cl",
  colombia: "co",
  "costa rica": "cr",
  croatia: "hr",
  cyprus: "cy",
  "czech republic": "cz",
  czechia: "cz",
  denmark: "dk",
  "dominican republic": "do",
  ecuador: "ec",
  egypt: "eg",
  "el salvador": "sv",
  estonia: "ee",
  ethiopia: "et",
  ethiopian: "et",
  fiji: "fj",
  finland: "fi",
  france: "fr",
  georgia: "ge",
  germany: "de",
  "great britain": "gb",
  "great britain (united kingdom; england)": "gb",
  "united kingdom": "gb",
  greece: "gr",
  grenada: "gd",
  guatemala: "gt",
  guyana: "gy",
  honduras: "hn",
  "hong kong": "hk",
  "hong kong(china)": "hk",
  "hong kong (china)": "hk",
  hungary: "hu",
  iceland: "is",
  india: "in",
  indonesia: "id",
  iran: "ir",
  iraq: "iq",
  ireland: "ie",
  israel: "il",
  italy: "it",
  jamaica: "jm",
  japan: "jp",
  jordan: "jo",
  kazakhstan: "kz",
  kenya: "ke",
  kosovo: "xk",
  kuwait: "kw",
  kyrgyzstan: "kg",
  laos: "la",
  latvia: "lv",
  lebanon: "lb",
  libya: "ly",
  lithuania: "lt",
  luxembourg: "lu",
  macao: "mo",
  "macao(china)": "mo",
  "macao (china)": "mo",
  madagascar: "mg",
  malaysia: "my",
  maldives: "mv",
  mali: "ml",
  malta: "mt",
  mauritania: "mr",
  mauritius: "mu",
  mexico: "mx",
  moldova: "md",
  monaco: "mc",
  mongolia: "mn",
  montenegro: "me",
  morocco: "ma",
  myanmar: "mm",
  "myanmar (burma)": "mm",
  nepal: "np",
  netherlands: "nl",
  "new zealand": "nz",
  nicaragua: "ni",
  niger: "ne",
  nigeria: "ng",
  norway: "no",
  oman: "om",
  others: "ot",
  pakistan: "pk",
  "palestinian territories": "ps",
  panama: "pa",
  paraguay: "py",
  peru: "pe",
  philippines: "ph",
  poland: "pl",
  portugal: "pt",
  qatar: "qa",
  romania: "ro",
  russia: "ru",
  rwanda: "rw",
  "saudi arabia": "sa",
  senegal: "sn",
  serbia: "rs",
  seychelles: "sc",
  singapore: "sg",
  slovakia: "sk",
  slovenia: "si",
  somalia: "so",
  "south africa": "za",
  "south korea": "kr",
  spain: "es",
  "sri lanka": "lk",
  suriname: "sr",
  sweden: "se",
  switzerland: "ch",
  taiwan: "tw",
  "taiwan(china)": "tw",
  "taiwan (china)": "tw",
  tajikistan: "tj",
  thailand: "th",
  tonga: "to",
  "trinidad and tobago": "tt",
  tunisia: "tn",
  turkmenistan: "tm",
  turkey: "tr",
  "türkiye": "tr",
  ukraine: "ua",
  "united arab emirates": "ae",
  "united states": "us",
  "united states (usa)": "us",
  uruguay: "uy",
  uzbekistan: "uz",
  venezuela: "ve",
  vietnam: "vn",
  "việt nam": "vn",
  yemen: "ye",
  zambia: "zm",
};

const CLEAN_NAME_BY_CODE: Record<string, string> = {
  af: "Afghanistan",
  al: "Albania",
  dz: "Algeria",
  ao: "Angola",
  ar: "Argentina",
  am: "Armenia",
  au: "Australia",
  at: "Austria",
  az: "Azerbaijan",
  bs: "Bahamas",
  bh: "Bahrain",
  bd: "Bangladesh",
  bb: "Barbados",
  by: "Belarus",
  be: "Belgium",
  bz: "Belize",
  bj: "Benin",
  bt: "Bhutan",
  bo: "Bolivia",
  ba: "Bosnia & Herzegovina",
  bw: "Botswana",
  br: "Brazil",
  bn: "Brunei",
  bg: "Bulgaria",
  bf: "Burkina Faso",
  kh: "Cambodia",
  cm: "Cameroon",
  ca: "Canada",
  cf: "Central African Republic",
  cl: "Chile",
  co: "Colombia",
  cr: "Costa Rica",
  hr: "Croatia",
  cy: "Cyprus",
  cz: "Czech Republic",
  dk: "Denmark",
  do: "Dominican Republic",
  ec: "Ecuador",
  eg: "Egypt",
  sv: "El Salvador",
  ee: "Estonia",
  et: "Ethiopia",
  fj: "Fiji",
  fi: "Finland",
  fr: "France",
  ge: "Georgia",
  de: "Germany",
  gb: "Great Britain",
  gr: "Greece",
  gd: "Grenada",
  gt: "Guatemala",
  gy: "Guyana",
  hn: "Honduras",
  hk: "Hong Kong",
  hu: "Hungary",
  is: "Iceland",
  in: "India",
  id: "Indonesia",
  ir: "Iran",
  iq: "Iraq",
  ie: "Ireland",
  il: "Israel",
  it: "Italy",
  jm: "Jamaica",
  jp: "Japan",
  jo: "Jordan",
  kz: "Kazakhstan",
  ke: "Kenya",
  xk: "Kosovo",
  kw: "Kuwait",
  kg: "Kyrgyzstan",
  la: "Laos",
  lv: "Latvia",
  lb: "Lebanon",
  ly: "Libya",
  lt: "Lithuania",
  lu: "Luxembourg",
  mo: "Macao",
  mg: "Madagascar",
  my: "Malaysia",
  mv: "Maldives",
  ml: "Mali",
  mt: "Malta",
  mr: "Mauritania",
  mu: "Mauritius",
  mx: "Mexico",
  md: "Moldova",
  mc: "Monaco",
  mn: "Mongolia",
  me: "Montenegro",
  ma: "Morocco",
  mm: "Myanmar",
  np: "Nepal",
  nl: "Netherlands",
  nz: "New Zealand",
  ni: "Nicaragua",
  ne: "Niger",
  ng: "Nigeria",
  no: "Norway",
  om: "Oman",
  ot: "Others",
  pk: "Pakistan",
  ps: "Palestinian territories",
  pa: "Panama",
  py: "Paraguay",
  pe: "Peru",
  ph: "Philippines",
  pl: "Poland",
  pt: "Portugal",
  qa: "Qatar",
  ro: "Romania",
  ru: "Russia",
  rw: "Rwanda",
  sa: "Saudi Arabia",
  sn: "Senegal",
  rs: "Serbia",
  sc: "Seychelles",
  sg: "Singapore",
  sk: "Slovakia",
  si: "Slovenia",
  so: "Somalia",
  za: "South Africa",
  kr: "South Korea",
  es: "Spain",
  lk: "Sri Lanka",
  sr: "Suriname",
  se: "Sweden",
  ch: "Switzerland",
  tw: "Taiwan",
  tj: "Tajikistan",
  th: "Thailand",
  to: "Tonga",
  tt: "Trinidad and Tobago",
  tn: "Tunisia",
  tm: "Turkmenistan",
  tr: "Türkiye",
  ua: "Ukraine",
  ae: "United Arab Emirates",
  us: "United States",
  uy: "Uruguay",
  uz: "Uzbekistan",
  ve: "Venezuela",
  vn: "Việt Nam",
  ye: "Yemen",
  zm: "Zambia",
};

function buildIsoReverseLookup(): Record<string, string> {
  const reverse: Record<string, string> = {};
  try {
    const displayNames = new Intl.DisplayNames(["en"], { type: "region" });
    for (let a = 65; a <= 90; a++) {
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        const label = displayNames.of(code);
        if (label && label !== code && !/unknown region/i.test(label)) {
          reverse[label.trim().toLowerCase()] = code.toLowerCase();
        }
      }
    }
  } catch {
    // Fallback safely if Intl.DisplayNames is unavailable
  }
  return reverse;
}

const ISO_REVERSE_LOOKUP = buildIsoReverseLookup();

function resolveCodeFromCountryName(rawName: string): string | null {
  const normalized = rawName.trim().toLowerCase();
  if (NAME_TO_CODE_OVERRIDES[normalized]) {
    return NAME_TO_CODE_OVERRIDES[normalized];
  }
  const stripped = normalized.replace(/\s*\([^)]*\)\s*/g, "").trim();
  if (NAME_TO_CODE_OVERRIDES[stripped]) {
    return NAME_TO_CODE_OVERRIDES[stripped];
  }
  if (ISO_REVERSE_LOOKUP[normalized]) {
    return ISO_REVERSE_LOOKUP[normalized];
  }
  if (ISO_REVERSE_LOOKUP[stripped]) {
    return ISO_REVERSE_LOOKUP[stripped];
  }
  return null;
}

function cleanDisplayName(code: string, rawName: string): string {
  if (CLEAN_NAME_BY_CODE[code]) {
    return CLEAN_NAME_BY_CODE[code];
  }
  return rawName.replace(/\([^)]*\)/g, "").trim() || code.toUpperCase();
}

export async function discoverMidasbuyRegions(): Promise<{
  regions: RegionTarget[];
  liveDiscoveredCount: number;
  discoverySourceUrl: string | null;
}> {
  const merged = new Map<string, RegionTarget>();
  let liveDiscoveredCount = 0;
  let discoverySourceUrl: string | null = null;

  try {
    const pageRes = await fetch("https://www.midasbuy.com/midasbuy/us/buy/pubgm", {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });

    if (pageRes.ok) {
      const html = await pageRes.text();
      const match = html.match(
        /src=["']((?:https?:)?\/\/pagedoo\.midasbuy\.com\/i18n\/project-export\/release\/\d+\/all\.js[^"']*)["']/i
      );
      if (match?.[1]) {
        const bundleUrl = match[1].startsWith("//") ? `https:${match[1]}` : match[1];
        discoverySourceUrl = bundleUrl;
        const jsRes = await fetch(bundleUrl, {
          headers: { "User-Agent": USER_AGENT },
          signal: AbortSignal.timeout(10000),
        });
        if (jsRes.ok) {
          const jsCode = await jsRes.text();
          const sandbox: { window: Record<string, unknown> } = { window: {} };
          vm.runInNewContext(jsCode, sandbox, { timeout: 2000 });
          const transKey = Object.keys(sandbox.window).find((k) =>
            k.startsWith("__mi18nTrans_")
          );
          if (transKey) {
            const transObj = sandbox.window[transKey] as Record<
              string,
              Record<string, string>
            >;
            const enDict = transObj?.en || Object.values(transObj || {})[0] || {};
            for (const countryName of Object.keys(enDict)) {
              if (CONTINENT_HEADERS.has(countryName)) continue;
              const code = resolveCodeFromCountryName(countryName);
              if (!code) continue;
              if (!merged.has(code)) {
                merged.set(code, {
                  code,
                  name: cleanDisplayName(code, countryName),
                  source: "live",
                });
                liveDiscoveredCount++;
              }
            }
          }
        }
      }
    }
  } catch {
    // Live discovery failed; fall back seamlessly to the verified catalog below
  }

  for (const [code, name] of Object.entries(CLEAN_NAME_BY_CODE)) {
    if (!merged.has(code)) {
      merged.set(code, {
        code,
        name,
        source: "catalog",
      });
    }
  }

  const regions = Array.from(merged.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "en")
  );

  return {
    regions,
    liveDiscoveredCount,
    discoverySourceUrl,
  };
}
