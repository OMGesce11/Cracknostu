/**
 * Akıllı adres/arama çözümleyici.
 *
 * - "github.com"        -> https://github.com
 * - "localhost:1420"    -> http://localhost:1420
 * - "https://x.dev/y"   -> https://x.dev/y
 * - "kedi videoları"    -> seçili arama motorunda arama
 */

import { internalHints, pageForInput } from "./internal";

export type SearchEngineId = "google" | "duckduckgo" | "bing" | "brave" | "ecosia" | "startpage" | "qwant" | "yahoo" | "yandex" | "mojeek";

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
  brave: { id: "brave", label: "Brave Search", searchUrl: "https://search.brave.com/search?q=", home: "https://search.brave.com" },
  ecosia: { id: "ecosia", label: "Ecosia", searchUrl: "https://www.ecosia.org/search?q=", home: "https://www.ecosia.org" },
  startpage: { id: "startpage", label: "Startpage", searchUrl: "https://www.startpage.com/sp/search?query=", home: "https://www.startpage.com" },
  qwant: { id: "qwant", label: "Qwant", searchUrl: "https://www.qwant.com/?q=", home: "https://www.qwant.com" },
  yahoo: { id: "yahoo", label: "Yahoo", searchUrl: "https://search.yahoo.com/search?p=", home: "https://search.yahoo.com" },
  yandex: { id: "yandex", label: "Yandex", searchUrl: "https://yandex.com/search/?text=", home: "https://yandex.com" },
  mojeek: { id: "mojeek", label: "Mojeek", searchUrl: "https://www.mojeek.com/search?q=", home: "https://www.mojeek.com" },
};

export type Resolution =
  | { kind: "url"; url: string; host: string }
  | { kind: "search"; url: string; engine: SearchEngine };

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const HOSTNAME_RE = /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?)+(?::\d{1,5})?(?:[/?#]\S*)?$/u;
const LOCALHOST_RE = /^localhost(?::\d{1,5})?(?:[/?#]\S*)?$/i;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?(?:[/?#]\S*)?$/;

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

  // Dahili adresler (`cracknostu://settings`, `chrome://history`): kanonik
  // `cracknostu://…` adresine çevrilir, arama motoruna **gönderilmez**.
  const internal = pageForInput(value);
  if (internal) return { kind: "url", url: internal.url, host: internal.url };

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
  const internal = pageForInput(value);
  if (internal) return internal.title;
  // Yarım yazılmış dahili adres (`chrome://ver`): eşleşen sayfayı göster.
  const hints = internalHints(value, 2);
  if (hints.length === 1) return hints[0].title;
  if (hints.length > 1) return "Dahili sayfalar";
  if (normalizeUrl(value)) return "Adrese git";
  return `${(SEARCH_ENGINES[engineId] ?? SEARCH_ENGINES.google).label}'da ara`;
}
