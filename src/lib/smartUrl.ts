/**
 * Akıllı adres/arama çözümleyici.
 *
 * - "github.com"        -> https://github.com
 * - "localhost:1420"    -> http://localhost:1420
 * - "https://x.dev/y"   -> https://x.dev/y
 * - "kedi videoları"    -> seçili arama motorunda arama
 */

export type SearchEngineId = "google" | "duckduckgo" | "bing";

export type SearchEngine = {
  id: SearchEngineId;
  label: string;
  searchUrl: string;
  home: string;
};

export const SEARCH_ENGINES: Record<SearchEngineId, SearchEngine> = {
  google: {
    id: "google",
    label: "Google",
    searchUrl: "https://www.google.com/search?q=",
    home: "https://www.google.com",
  },
  duckduckgo: {
    id: "duckduckgo",
    label: "DuckDuckGo",
    searchUrl: "https://duckduckgo.com/?q=",
    home: "https://duckduckgo.com",
  },
  bing: {
    id: "bing",
    label: "Bing",
    searchUrl: "https://www.bing.com/search?q=",
    home: "https://www.bing.com",
  },
};

export type Resolution =
  | { kind: "url"; url: string; host: string }
  | { kind: "search"; url: string; engine: SearchEngine };

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const HOSTNAME_RE = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)+(?::\d{1,5})?(?:[/?#]\S*)?$/u;
const LOCALHOST_RE = /^localhost(?::\d{1,5})?(?:[/?#]\S*)?$/i;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?(?:[/?#]\S*)?$/;
const ABOUT_RE = /^about:/i;

export function normalizeUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  if (SCHEME_RE.test(value)) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.toString();
      return null;
    } catch {
      return null;
    }
  }

  if (LOCALHOST_RE.test(value) || IPV4_RE.test(value)) {
    return `http://${value}`;
  }

  if (HOSTNAME_RE.test(value) && !/\s/.test(value)) {
    return `https://${value}`;
  }

  return null;
}

export function resolveInput(raw: string, engineId: SearchEngineId): Resolution | null {
  const value = raw.trim();
  if (!value) return null;

  if (ABOUT_RE.test(value)) {
    return { kind: "url", url: "about:blank", host: "about" };
  }

  const url = normalizeUrl(value);
  if (url) {
    let host = "";
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      host = url;
    }
    return { kind: "url", url, host };
  }

  const engine = SEARCH_ENGINES[engineId] ?? SEARCH_ENGINES.google;
  return {
    kind: "search",
    url: `${engine.searchUrl}${encodeURIComponent(value)}`,
    engine,
  };
}

/** Adres çubuğundaki ipucu rozeti metni. */
export function hintFor(raw: string, engineId: SearchEngineId): string {
  const value = raw.trim();
  if (!value) return (SEARCH_ENGINES[engineId] ?? SEARCH_ENGINES.google).label;
  if (ABOUT_RE.test(value)) return "Adrese git";
  if (normalizeUrl(value)) return "Adrese git";
  return `${(SEARCH_ENGINES[engineId] ?? SEARCH_ENGINES.google).label}'da ara`;
}
