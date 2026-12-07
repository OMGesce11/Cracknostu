/** Küçük yardımcılar — bağımlılıksız tutuluyor. */

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

/** Adresten okunabilir alan adı üretir. */
export function hostOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "").split("/")[0] ?? "";
  }
}

/** Sekme simgesi için tek harflik kısaltma. */
export function monogramOf(url: string | null | undefined): string {
  const host = hostOf(url);
  if (!host) return "C";
  return host.charAt(0).toUpperCase();
}

/** Aynı alan adı her zaman aynı rengi alsın diye seçili, sakin bir palet. */
const TINTS = [
  "linear-gradient(140deg, #3B82F6, #1D4ED8)",
  "linear-gradient(140deg, #6366F1, #4338CA)",
  "linear-gradient(140deg, #8B5CF6, #6D28D9)",
  "linear-gradient(140deg, #14B8A6, #0F766E)",
  "linear-gradient(140deg, #10B981, #047857)",
  "linear-gradient(140deg, #F59E0B, #B45309)",
  "linear-gradient(140deg, #F43F5E, #BE123C)",
  "linear-gradient(140deg, #475569, #1E293B)",
];

export function tintOf(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 33 + seed.charCodeAt(i)) % 100000;
  }
  return TINTS[hash % TINTS.length];
}

export function isHttps(url: string | null | undefined): boolean {
  return Boolean(url && url.startsWith("https://"));
}

/** Saat/tarih için Türkçe biçimlendiriciler. */
export const timeFormatter = new Intl.DateTimeFormat("tr-TR", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export const secondsFormatter = new Intl.DateTimeFormat("tr-TR", {
  second: "2-digit",
  hour12: false,
});

export const dateFormatter = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  weekday: "long",
});

export function twoDigits(value: number): string {
  return value.toString().padStart(2, "0");
}
