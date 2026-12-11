"use strict";

/**
 * Statik `declarativeNetRequest` kuralları → oturum ağı engelleyicisi.
 *
 * Electron'ın yerel uzantı motoru `chrome.declarativeNetRequest` API'sini
 * sunmadığı için uBlock Origin / AdGuard gibi engelleyicilerin **statik**
 * kuralları doğrudan uygulanır: `rule_resources` JSON dosyaları okunur,
 * `block` / `redirect` / `allow` eylemleri `webRequest.onBeforeRequest`
 * üzerinden değerlendirilir. Kurallar uzantıyla birlikte yüklenir/kaldırılır.
 *
 * Desteklenen koşullar: `urlFilter` (Chrome sözdizimi: `||`, `|`, `^`, `*`),
 * `regexFilter`, `requestDomains`, `excludedRequestDomains`, `domains`,
 * `initiatorDomains`, `excludedInitiatorDomains`, `resourceTypes`,
 * `excludedResourceTypes`, `thirdParty`, `isUrlFilterCaseSensitive`.
 *
 * Dinamik API çağrıları (kullanıcının panelden açtığı listeler) kapsam dışıdır;
 * statik listeler gerçek engelleme sağlar.
 */

const fs = require("node:fs");
const path = require("node:path");

const MAX_RULES = 120000;
// Alan adı ipucu olmayan genel kurallar her istekte taranır: üst sınır koy.
const MAX_GLOBAL_RULES = 25000;
const MAX_RULE_FILE_BYTES = 24 * 1024 * 1024;
const MAX_REGEX_LENGTH = 2000;

/** Chrome `resourceTypes` → Electron `details.resourceType`. */
const RESOURCE_TYPES = new Map([
  ["main_frame", "mainFrame"],
  ["sub_frame", "subFrame"],
  ["stylesheet", "stylesheet"],
  ["script", "script"],
  ["image", "image"],
  ["font", "font"],
  ["object", "object"],
  ["xmlhttprequest", "xhr"],
  ["ping", "ping"],
  ["csp_report", "cspReport"],
  ["media", "media"],
  ["websocket", "webSocket"],
  ["webtransport", "webTransport"],
  ["webbundle", "webBundle"],
  ["other", "other"],
]);

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Chrome `urlFilter` sözdizimini RegExp'e çevirir.
 *
 *  - `||example.com^` → her şema, alt alan adları ve yol sınırı
 *  - `|https://x/` → URL başlangıcı
 *  - `foo|` → URL sonu
 *  - `*` → her karakter, `^` → ayırıcı (harf/rakam/`-_.%` dışı) veya son
 */
function urlFilterToRegex(filter, caseSensitive = false) {
  let source = String(filter || "");
  if (!source) return null;
  let prefix = "";
  let suffix = "";
  if (source.startsWith("||")) {
    prefix = "^(?:[a-z][a-z0-9+.-]*:)?//(?:[^/?#]*\\.)?";
    source = source.slice(2);
  } else if (source.startsWith("|")) {
    prefix = "^";
    source = source.slice(1);
  }
  if (source.endsWith("|")) {
    suffix = "$";
    source = source.slice(0, -1);
  }
  const body = source
    .split("^")
    .map((part) => part.split("*").map(escapeRegex).join(".*"))
    .join("(?:[^a-zA-Z0-9_\\-.%]|$)");
  try {
    return new RegExp(`${prefix}${body}${suffix}`, caseSensitive ? "" : "i");
  } catch {
    return null;
  }
}

function hostOf(raw) {
  try {
    const url = new URL(String(raw || ""));
    return url.hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

function hostMatches(host, domain) {
  const value = String(domain || "").toLowerCase().replace(/^\./, "");
  return Boolean(host && value) && (host === value || host.endsWith(`.${value}`));
}

function anyHost(list, host) {
  return Array.isArray(list) && list.some((domain) => hostMatches(host, domain));
}

function normalizeType(value) {
  return RESOURCE_TYPES.get(String(value || "").toLowerCase()) || String(value || "");
}

/** Tek kuralın istek koşullarını derler; eşleşemeyecek kurallar `null`. */
function compileCondition(condition = {}) {
  const compiled = {
    url: null,
    regex: null,
    resourceTypes: null,
    excludedResourceTypes: null,
    requestDomains: null,
    excludedRequestDomains: null,
    initiatorDomains: null,
    excludedInitiatorDomains: null,
    thirdParty: typeof condition.thirdParty === "boolean" ? condition.thirdParty : null,
    /** İstek alan adına göre hızlı ön eleme için ipuçları. */
    hostHints: [],
  };
  if (typeof condition.urlFilter === "string" && condition.urlFilter) {
    compiled.url = urlFilterToRegex(condition.urlFilter, condition.isUrlFilterCaseSensitive === true);
    if (!compiled.url) return null;
  } else if (typeof condition.regexFilter === "string" && condition.regexFilter) {
    if (condition.regexFilter.length > MAX_REGEX_LENGTH) return null;
    try {
      compiled.regex = new RegExp(condition.regexFilter, condition.isUrlFilterCaseSensitive === true ? "" : "i");
    } catch {
      return null;
    }
  }
  if (Array.isArray(condition.resourceTypes) && condition.resourceTypes.length) {
    compiled.resourceTypes = new Set(condition.resourceTypes.map(normalizeType));
  }
  if (Array.isArray(condition.excludedResourceTypes) && condition.excludedResourceTypes.length) {
    compiled.excludedResourceTypes = new Set(condition.excludedResourceTypes.map(normalizeType));
  }
  const requestDomains = condition.requestDomains || condition.domains;
  if (Array.isArray(requestDomains) && requestDomains.length) compiled.requestDomains = requestDomains;
  if (Array.isArray(condition.excludedRequestDomains) && condition.excludedRequestDomains.length) {
    compiled.excludedRequestDomains = condition.excludedRequestDomains;
  } else if (Array.isArray(condition.excludedDomains) && condition.excludedDomains.length) {
    compiled.excludedRequestDomains = condition.excludedDomains;
  }
  const hints = new Set();
  for (const domain of compiled.requestDomains || []) {
    const value = String(domain || "").toLowerCase().replace(/^\./, "");
    if (value) hints.add(value);
  }
  // `||example.com^` / `||example.com/path` → alan adı ipucu (tüm istekler
  // taranmadan yalnız ilgili alan adının kurallarına bakılır).
  if (typeof condition.urlFilter === "string" && condition.urlFilter.startsWith("||")) {
    const match = condition.urlFilter.slice(2).match(/^([^/^*|:]+)/);
    const value = match?.[1]?.toLowerCase().replace(/^\./, "");
    if (value && value.includes(".")) hints.add(value);
  }
  compiled.hostHints = [...hints];
  if (Array.isArray(condition.initiatorDomains) && condition.initiatorDomains.length) {
    compiled.initiatorDomains = condition.initiatorDomains;
  }
  if (Array.isArray(condition.excludedInitiatorDomains) && condition.excludedInitiatorDomains.length) {
    compiled.excludedInitiatorDomains = condition.excludedInitiatorDomains;
  }
  // Tamamen boş koşul her isteği engellerdi: Chrome'da geçersiz sayılır.
  const hasCondition =
    compiled.url || compiled.regex || compiled.resourceTypes || compiled.excludedResourceTypes ||
    compiled.requestDomains || compiled.excludedRequestDomains || compiled.initiatorDomains ||
    compiled.excludedInitiatorDomains || compiled.thirdParty !== null;
  return hasCondition ? compiled : null;
}

/**
 * Kuralı istekle eşleştirir.
 * @param {{condition: object}} rule
 * @param {{url: string, resourceType?: string, initiator?: string, referrer?: string}} request
 */
function ruleMatches(rule, request) {
  const condition = rule?.condition;
  if (!condition) return false;
  const url = String(request.url || "");
  const host = hostOf(url);
  const initiatorHost = hostOf(request.initiator || request.referrer || "");
  if (condition.resourceTypes && !condition.resourceTypes.has(normalizeType(request.resourceType))) return false;
  if (condition.excludedResourceTypes?.has(normalizeType(request.resourceType))) return false;
  if (condition.requestDomains && !anyHost(condition.requestDomains, host)) return false;
  if (condition.excludedRequestDomains && anyHost(condition.excludedRequestDomains, host)) return false;
  if (condition.initiatorDomains && !anyHost(condition.initiatorDomains, initiatorHost)) return false;
  if (condition.excludedInitiatorDomains && anyHost(condition.excludedInitiatorDomains, initiatorHost)) return false;
  if (condition.thirdParty !== null) {
    const thirdParty = Boolean(initiatorHost && host && initiatorHost !== host &&
      !host.endsWith(`.${initiatorHost}`) && !initiatorHost.endsWith(`.${host}`));
    if (thirdParty !== condition.thirdParty) return false;
  }
  if (condition.url && !condition.url.test(url)) return false;
  if (condition.regex && !condition.regex.test(url)) return false;
  return true;
}

/** Yol kaçışını reddeder; kural dosyası uzantı klasörünün dışına çıkamaz. */
function safeJoin(base, relative) {
  const target = path.resolve(base, String(relative || ""));
  const root = path.resolve(base);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

/** Manifestteki statik kural dosyalarını okur. */
function readRuleFiles(dirPath, manifest, onError = () => {}) {
  const resources = manifest?.declarative_net_request?.rule_resources;
  if (!Array.isArray(resources) || resources.length === 0) return [];
  const rules = [];
  for (const resource of resources) {
    if (!resource || resource.enabled === false) continue;
    const file = safeJoin(dirPath, resource.path);
    if (!file) {
      onError(`Kural yolu uzantı klasörü dışında: ${resource.path}`);
      continue;
    }
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > MAX_RULE_FILE_BYTES) continue;
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (Array.isArray(parsed)) rules.push(...parsed);
    } catch (error) {
      onError(`Kural dosyası okunamadı (${resource.path}): ${error.message}`);
    }
  }
  return rules;
}

/** DNR kural listesini dahili biçime çevirir. */
function compileRules(rawRules, extensionId) {
  const compiled = [];
  for (const raw of rawRules) {
    if (compiled.length >= MAX_RULES) break;
    if (!raw || typeof raw !== "object") continue;
    const actionType = raw.action?.type;
    if (actionType !== "block" && actionType !== "allow" && actionType !== "allowAllRequests" && actionType !== "redirect") continue;
    const condition = compileCondition(raw.condition || {});
    if (!condition) continue;
    const rule = {
      id: Number(raw.id) || compiled.length + 1,
      priority: Number(raw.priority) || 1,
      action: actionType,
      condition,
      extensionId,
      redirectURL: null,
      redirectExtensionPath: null,
    };
    if (actionType === "redirect") {
      if (typeof raw.action.redirect?.url === "string") {
        // Değişken ikameleri (`\\0`, `\\1`) güvenli değil: yalnız düz adres.
        rule.redirectURL = /\\[0-9]/.test(raw.action.redirect.url) ? null : raw.action.redirect.url;
      } else if (typeof raw.action.redirect?.extensionPath === "string") {
        rule.redirectExtensionPath = raw.action.redirect.extensionPath.replace(/^\/+/, "");
      }
      if (!rule.redirectURL && !rule.redirectExtensionPath) continue;
    }
    compiled.push(rule);
  }
  return compiled;
}

/**
 * Motor: uzantı başına kural grubu tutar, istekleri öncelik sırasıyla eşler.
 */
function createDnrEngine({ onError = () => {}, readFile = fs.readFileSync } = {}) {
  /** @type {Map<string, {rules: object[], count: number}>} */
  const groups = new Map();
  let byHost = new Map();
  let globalRules = [];
  let dirty = false;
  /** Aynı URL'nin tekrarında doğrusal taramayı önleyen küçük önbellek. */
  const cache = new Map();

  function rebuild() {
    byHost = new Map();
    globalRules = [];
    for (const group of groups.values()) {
      for (const rule of group.rules) {
        const hints = rule.condition.hostHints;
        if (hints && hints.length) {
          for (const host of hints) {
            const list = byHost.get(host) || [];
            list.push(rule);
            byHost.set(host, list);
          }
        } else {
          globalRules.push(rule);
        }
      }
    }
    const byPriority = (a, b) => b.priority - a.priority || a.id - b.id;
    for (const list of byHost.values()) list.sort(byPriority);
    globalRules.sort(byPriority);
    if (globalRules.length > MAX_GLOBAL_RULES) {
      onError("dnr", `Genel kural sınırı aşıldı (${globalRules.length}); ilk ${MAX_GLOBAL_RULES} kural kullanılıyor.`);
      globalRules = globalRules.slice(0, MAX_GLOBAL_RULES);
    }
    cache.clear();
    dirty = false;
  }

  function addExtension(extensionId, dirPath, manifest) {
    if (!extensionId || !dirPath) return 0;
    const rules = compileRules(readRuleFiles(dirPath, manifest, (message) => onError(extensionId, message)), extensionId);
    groups.set(extensionId, { rules, count: rules.length });
    dirty = true;
    return rules.length;
  }

  function removeExtension(extensionId) {
    const removed = groups.delete(extensionId);
    if (removed) dirty = true;
    return removed;
  }

  /**
   * İsteği değerlendirir: `{cancel:true}` veya `{redirectURL}`; eşleşme yoksa
   * `null`. `allow` kuralı engellemeyi kaldırır (Chrome önceliği).
   */
  function evaluate(request) {
    if (dirty) rebuild();
    if (byHost.size === 0 && globalRules.length === 0) return null;
    const cacheKey = `${request.resourceType || "other"}|${request.initiator || request.referrer || ""}|${request.url || ""}`;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const host = hostOf(request.url);
    const parts = host ? host.split(".") : [];
    const candidates = [];
    const seen = new Set();
    for (let index = 0; index < parts.length; index += 1) {
      const list = byHost.get(parts.slice(index).join("."));
      if (!list) continue;
      for (const rule of list) {
        if (!seen.has(rule)) {
          seen.add(rule);
          candidates.push(rule);
        }
      }
    }
    for (const rule of globalRules) {
      if (!seen.has(rule)) {
        seen.add(rule);
        candidates.push(rule);
      }
    }
    candidates.sort((a, b) => b.priority - a.priority || a.id - b.id);
    let verdict = null;
    for (const rule of candidates) {
      if (!ruleMatches(rule, request)) continue;
      if (rule.action === "allow" || rule.action === "allowAllRequests") {
        verdict = null;
        break;
      }
      if (rule.action === "block") {
        verdict = { cancel: true, ruleId: rule.id, extensionId: rule.extensionId };
        break;
      }
      if (rule.action === "redirect") {
        verdict = {
          redirectURL: rule.redirectURL
            ? rule.redirectURL
            : `chrome-extension://${rule.extensionId}/${rule.redirectExtensionPath}`,
          extensionId: rule.extensionId,
          ruleId: rule.id,
        };
        break;
      }
    }
    if (cache.size >= 4000) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, verdict);
    return verdict;
  }

  function stats() {
    return [...groups.entries()].map(([extensionId, group]) => ({ extensionId, count: group.count }));
  }

  return { addExtension, removeExtension, evaluate, stats, readRuleFiles };
}

module.exports = {
  MAX_RULES,
  RESOURCE_TYPES,
  urlFilterToRegex,
  compileCondition,
  compileRules,
  ruleMatches,
  readRuleFiles,
  createDnrEngine,
};
