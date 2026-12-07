/**
 * Userscript (Tampermonkey / Violentmonkey uyumlu `.user.js`) çözümleyici.
 *
 * Betiğin başlık bloğundaki `@name`, `@description`, `@match` / `@include` ve
 * `@run-at` alanları okunur; `@match` kalıpları alan adına indirgenir
 * (`*://*.youtube.com/*` → `youtube.com`). Ağırlıklı iş burada yapılır ki Rust
 * tarafı yalnızca saklasın ve kurallar tek yerde, test edilebilir olsun.
 */

export type UserscriptMeta = {
  /** Görünen ad (`@name`, yoksa dosya/URL adı). */
  name: string;
  description: string;
  /** Alan adları; `*` hepsi demektir. */
  matches: string[];
  /** `@run-at` değeri (bilgi amaçlı). */
  runAt: string;
};

/** Başlık bloğunun en fazla bu kadarını tararız (dev betiklerde hızlı kalsın). */
const HEADER_LIMIT = 8000;

function headerBlock(code: string): string {
  const start = code.indexOf("==UserScript==");
  if (start === -1) return code.slice(0, HEADER_LIMIT);
  const end = code.indexOf("==/UserScript==", start);
  const stop = end === -1 ? Math.min(code.length, start + HEADER_LIMIT) : end;
  return code.slice(start, stop);
}

/**
 * `@match` / `@include` kalıbını alan adına çevirir.
 *
 * - `*` veya `<all_urls>` → `*`
 * - `*://*.youtube.com/*` → `youtube.com`
 * - `https://example.com/yol` → `example.com`
 * - Yalnızca alan adı içeren tuhaf kalıplar (`*foo*`) → `null` (yok sayılır)
 */
export function patternToHost(pattern: string): string | null {
  const trimmed = pattern.trim();
  if (!trimmed) return null;
  if (trimmed === "*" || trimmed === "<all_urls>") return "*";

  const withoutScheme = trimmed.includes("://")
    ? trimmed.slice(trimmed.indexOf("://") + 3)
    : trimmed;

  let host = withoutScheme.split("/")[0].split(":")[0];
  if (host === "*") return "*";

  host = host.replace(/^\*\./, "").replace(/^\*/, "");

  if (!host) return null;
  if (host === "*") return "*";
  if (host.includes("*")) return null;
  return host.toLowerCase();
}

/** Betiğin başlık bloğunu çözer. */
export function parseUserscript(code: string, fallbackName: string): UserscriptMeta {
  const header = headerBlock(code);
  const fields = new Map<string, string[]>();

  for (const line of header.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:\/\/|\/\*|\*)?\s*@([\w-]+)[\t ]+(.+?)\s*(?:\*\/)?$/);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (!value) continue;
    const list = fields.get(key);
    if (list) list.push(value);
    else fields.set(key, [value]);
  }

  const name = (fields.get("name")?.[0] ?? "").trim() || fallbackName.trim() || "Adsız betik";
  const description = (fields.get("description")?.[0] ?? "").trim();

  const patterns = [...(fields.get("match") ?? []), ...(fields.get("include") ?? [])];
  const hosts = new Set<string>();
  for (const pattern of patterns) {
    const host = patternToHost(pattern);
    if (host) hosts.add(host);
  }
  if (hosts.size === 0) hosts.add("*");

  return {
    name,
    description,
    matches: [...hosts],
    runAt: (fields.get("run-at")?.[0] ?? "document-idle").trim(),
  };
}

/**
 * Alan adı, eşleşme listesine uyuyor mu?
 *
 * Rust tarafındaki `host_matches` ile **aynı** kural: tam eşleşme ya da nokta
 * ile biten alt alan adı; `*` hepsi.
 */
export function hostMatchesExtension(matches: string[], host: string): boolean {
  const clean = host.trim().toLowerCase().replace(/^www\./, "");
  if (matches.length === 0) return false;
  if (!clean) return matches.includes("*");

  return matches.some((pattern) => {
    const value = pattern.trim().toLowerCase().replace(/^\*\./, "");
    return value === "*" || clean === value || clean.endsWith(`.${value}`);
  });
}

/** URL'den okunabilir bir betik adı üretir (`.../my-script.user.js` → `my-script`). */
export function scriptNameFromUrl(url: string): string {
  try {
    const parsed = new URL(url.trim());
    const file = parsed.pathname.split("/").filter(Boolean).pop() ?? "";
    return decodeURIComponent(file).replace(/\.user\.js$|\.js$/i, "") || parsed.hostname;
  } catch {
    return "Userscript";
  }
}

/** Dosya adından okunabilir ad (`clean.user.js` → `clean`). */
export function scriptNameFromFile(fileName: string): string {
  return fileName.trim().replace(/\.user\.js$|\.js$/i, "") || "Userscript";
}
