"use strict";

/**
 * Canlı reklam/izleyici filtre listeleri.
 *
 * Tarayıcı açılırken EasyList, EasyPrivacy ve Türkçe listenin ağ kuralları
 * arka planda indirilir; yalnızca alan adı kuralları ayrıştırılır ve
 * `userData/shield-filters.json` içinde önbelleğe yazılır. Ağ yoksa veya
 * indirme başarısız olursa önbellek, o da yoksa yerleşik
 * `electron/data/shield.json` kuralları kullanılmaya devam eder.
 *
 * Bu modül Electron'a bağımlı değildir: `fetch` enjekte edilebilir, böylece
 * düz Node testlerinde gerçek ağ açılmaz.
 */

const path = require("node:path");

const { readJson, writeJson } = require("./util.cjs");
const shieldData = require("../data/shield.json");

const CACHE_FILE = "shield-filters.json";
const CACHE_VERSION = 1;
/** Sayfaya gömülen listeyi makul boyutta tutar. */
const MAX_RULES = 8000;

const DEFAULT_SOURCES = [
  {
    id: "easylist",
    url: "https://easylist.to/easylist/easylist.txt",
    category: "reklam",
  },
  {
    id: "easyprivacy",
    url: "https://easylist.to/easylist/easyprivacy.txt",
    category: "izleyici",
  },
  {
    id: "turkish",
    url: "https://easylist.to/easylist/turkish.txt",
    category: "reklam",
  },
];

const PROTECTED = new Set(shieldData.protected.map((host) => String(host).toLowerCase()));

/**
 * Ağ kuralından yalnızca **alan adını** çıkarır.
 *
 * `||ads.example.com^`, `||ads.example.com^$third-party` ve
 * `||ads.example.com` kabul edilir; yol içeren kurallar (`||example.com/ads/`)
 * yanlışlıkla tüm alan adını engellemesin diye atlanır.
 */
function ruleFromLine(line) {
  const match = String(line || "").match(
    /^\|\|([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)(?:\^)?(?:\$(.*))?$/i,
  );
  if (!match) return null;
  let domain = match[1].toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  if (!domain || domain.length > 253 || !domain.includes(".")) return null;
  if (domain.split(".").some((label) => !label || label.length > 63)) return null;
  const options = String(match[2] || "").toLowerCase();
  // Yalnızca birinci taraf için olan kuralı tüm alan adına uygulamak yanlış
  // olur; bu istisnayı dışarıda bırak.
  if (/(?:^|,)~third-party(?:,|$)/.test(options) && !/(?:^|,)third-party(?:,|$)/.test(options)) {
    return null;
  }
  return {
    domain,
    thirdParty: /(?:^|,)third-party(?:,|$)/.test(options),
  };
}

function domainFromRule(line) {
  return ruleFromLine(line)?.domain || "";
}

function isProtected(domain) {
  const parts = String(domain || "").split(".");
  for (let index = 0; index < parts.length; index += 1) {
    if (PROTECTED.has(parts.slice(index).join("."))) return true;
  }
  return false;
}

function addRule(map, domain, category, thirdParty = false) {
  if (!domain || isProtected(domain)) return;
  const wanted = category === "izleyici" ? "izleyici" : "reklam";
  const existing = map.get(domain);
  // Aynı alan adı hem reklam hem izleyici listesindeyse izleyici etiketi
  // korunur. Kurallardan biri tüm istekleri kapsıyorsa `thirdParty` false
  // kalır; yalnız üçüncü taraf kuralı daha dar kalır.
  map.set(domain, {
    category: existing?.category === "izleyici" || wanted === "izleyici" ? "izleyici" : "reklam",
    thirdParty: existing ? Boolean(existing.thirdParty) && Boolean(thirdParty) : Boolean(thirdParty),
  });
}

/**
 * Adblock Plus biçimli listeyi `{ domain, category, thirdParty }` kurallarına
 * çevirir. Yorumlar, kozmetik kurallar, istisnalar (`@@`) ve yol desenleri yok
 * sayılır. `$third-party` kuralları yalnız üçüncü taraf isteklerde uygulanır.
 */
function parseFilterList(text, category = "reklam") {
  const rules = new Map();
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("!") || line.startsWith("#") || line.startsWith("@@")) continue;
    if (!line.startsWith("||")) continue;
    const parsed = ruleFromLine(line);
    if (!parsed) continue;
    addRule(rules, parsed.domain, category, parsed.thirdParty);
  }
  return [...rules].map(([domain, rule]) => ({ domain, ...rule }));
}

function sanitizeRuleList(value) {
  const out = new Map();
  for (const rule of Array.isArray(value) ? value : []) {
    if (!rule || typeof rule !== "object") continue;
    const domain = String(rule.domain || "").toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    if (!domain || !domain.includes(".") || domain.length > 253) continue;
    if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(domain)) continue;
    if (domain.split(".").some((label) => !label || label.length > 63)) continue;
    if (rule.category !== "reklam" && rule.category !== "izleyici") continue;
    addRule(out, domain, rule.category, rule.thirdParty === true);
  }
  return [...out].map(([domain, rule]) => ({ domain, ...rule }));
}

function mergeRules(...lists) {
  const merged = new Map();
  for (const list of lists) {
    for (const rule of Array.isArray(list) ? list : []) {
      if (!rule || !rule.domain) continue;
      addRule(merged, String(rule.domain), rule.category, rule.thirdParty === true);
    }
  }
  return [...merged]
    .slice(0, MAX_RULES)
    .map(([domain, rule]) => ({ domain, ...rule }));
}

async function fetchText(fetchImpl, url, timeoutMs) {
  if (typeof fetchImpl !== "function") throw new Error("fetch yok");
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => {
        try {
          controller.abort();
        } catch {
          /* yoksay */
        }
      }, timeoutMs)
    : null;
  try {
    const response = await fetchImpl(url, {
      signal: controller?.signal,
      headers: { accept: "text/plain", "user-agent": "Cracknostu/1.0 filter-updates" },
    });
    if (!response || !response.ok) throw new Error(`HTTP ${response?.status || "?"}`);
    const text = await response.text();
    if (!text || text.length < 50) throw new Error("boş liste");
    return text;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * @param {object} options
 * @param {string} options.dir Uygulama veri klasörü.
 * @param {object[]} [options.sources]
 * @param {number} [options.timeoutMs]
 */
function createFilterUpdates({ dir, sources = DEFAULT_SOURCES, timeoutMs = 9000 } = {}) {
  const cachePath = path.join(String(dir || "."), CACHE_FILE);
  let cachedRules = [];
  let cachedSources = {};

  function readCache() {
    const raw = readJson(cachePath, null);
    if (!raw || typeof raw !== "object") return;
    const sourceEntries = raw.sources && typeof raw.sources === "object" ? raw.sources : {};
    const nextSources = {};
    for (const source of sources) {
      const entry = sourceEntries[source.id];
      if (!entry || !Array.isArray(entry.rules)) continue;
      nextSources[source.id] = sanitizeRuleList(entry.rules);
    }
    if (Object.keys(nextSources).length === 0 && Array.isArray(raw.rules)) {
      // Eski/tek dosya biçimi: doğrudan birleşik listeyi kabul et.
      nextSources.easylist = sanitizeRuleList(raw.rules);
    }
    cachedSources = nextSources;
    cachedRules = mergeRules(...Object.values(nextSources));
  }

  /** Önbelleği (varsa) okur; yoksa boş döner ve yerleşik kurallar kullanılır. */
  function loadCached() {
    try {
      readCache();
    } catch {
      cachedRules = [];
      cachedSources = {};
    }
    return cachedRules.slice();
  }

  /**
   * Listeleri indirir; her kaynak başarısız olursa o kaynağın önceki
   * önbelleği kullanılır. Hiçbir kaynak güncellenemezse mevcut liste korunur.
   */
  async function refresh({ fetchImpl = globalThis.fetch } = {}) {
    const previousSources = { ...cachedSources };
    const results = await Promise.all(
      sources.map(async (source) => {
        try {
          const text = await fetchText(fetchImpl, source.url, timeoutMs);
          const rules = parseFilterList(text, source.category);
          if (rules.length < 1) throw new Error("kural bulunamadı");
          return { source, rules, updated: true };
        } catch {
          return {
            source,
            rules: Array.isArray(previousSources[source.id]) ? previousSources[source.id] : [],
            updated: false,
          };
        }
      }),
    );

    if (!results.some((item) => item.updated)) return null;

    const nextSources = {};
    for (const item of results) nextSources[item.source.id] = item.rules;
    const nextRules = mergeRules(...Object.values(nextSources));
    if (!nextRules.length) return null;

    cachedSources = nextSources;
    cachedRules = nextRules;
    try {
      writeJson(cachePath, {
        version: CACHE_VERSION,
        updatedAt: new Date().toISOString(),
        sources: nextSources,
        rules: nextRules,
      });
    } catch {
      // Önbellek yazılamazsa bellek içi liste yine kullanılır.
    }
    return nextRules.slice();
  }

  return {
    cachePath,
    loadCached,
    refresh,
    rules: () => cachedRules.slice(),
    builtinRules: shieldData.rules.slice(),
    sourceCount: sources.length,
  };
}

module.exports = {
  CACHE_FILE,
  DEFAULT_SOURCES,
  MAX_RULES,
  createFilterUpdates,
  domainFromRule,
  mergeRules,
  parseFilterList,
  sanitizeRuleList,
};
