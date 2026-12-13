"use strict";

/**
 * Site araçları: gizlilik kalkanı, element zapper, canlı düzenleyici ve ortak
 * imleç yardımcıları.
 *
 * Hepsi **saf** mantıktır (dosya + kural): sayfaya enjeksiyon `main.cjs`
 * içinden, `src-tauri/scripts/*.js` dosyalarıyla yapılır. Böylece davranış
 * Tauri sürümüyle birebir aynıdır ve düz Node testlerinde doğrulanabilir.
 */

const path = require("node:path");

const { ensureDir, nowIso, readJson, writeJson } = require("./util.cjs");
const shieldData = require("../data/shield.json");

/* ------------------------------------------------------------------ */
/* Gizlilik kalkanı                                                    */
/* ------------------------------------------------------------------ */

const RULES = new Map(shieldData.rules.map((rule) => [rule.domain, rule.category]));
const PROTECTED = new Set(shieldData.protected);
const MEDIA_EXTENSIONS = new Set(shieldData.mediaExtensions);

/**
 * Canlı filtre listelerinden gelen ek kurallar (EasyList/EasyPrivacy/Türkçe).
 * Yerleşik liste her zaman önceliklidir; bu harita yalnızca çalışma zamanında
 * doldurulur, diskteki önbellek `filter-updates.cjs` tarafından okunur.
 */
let dynamicRules = new Map();

/** Alan adını ve üst etiketlerini üretir: `a.b.example.com` → a, b, com. */
function suffixes(host) {
  const out = [];
  let rest = host;
  while (rest) {
    out.push(rest);
    const dot = rest.indexOf(".");
    if (dot < 0) break;
    rest = rest.slice(dot + 1);
  }
  return out;
}

function normalizeHost(host) {
  const lower = String(host || "").trim().replace(/\.$/, "").toLowerCase();
  return lower.startsWith("www.") ? lower.slice(4) : lower;
}

function isProtected(host) {
  return suffixes(host).some((candidate) => PROTECTED.has(candidate));
}

/** İstenen alan adı, sayfanın kendisi veya alt alanı mı? */
function isThirdParty(host, pageHost = "") {
  const clean = normalizeHost(host);
  const page = normalizeHost(pageHost);
  if (!page) return true;
  return !(clean === page || clean.endsWith(`.${page}`) || page.endsWith(`.${clean}`));
}

/** Alan adının kategorisi (engelli değilse `null`). */
function categoryForHost(host, pageHost = "") {
  const clean = normalizeHost(host);
  if (!clean || isProtected(clean)) return null;
  for (const candidate of suffixes(clean)) {
    if (RULES.has(candidate)) return RULES.get(candidate);
  }
  for (const candidate of suffixes(clean)) {
    const rule = dynamicRules.get(candidate);
    if (!rule) continue;
    if (rule.thirdParty && !isThirdParty(clean, pageHost)) continue;
    return rule.category;
  }
  return null;
}

/**
 * Canlı filtre listesini ağ katmanına bağlar. Yerleşik kuralların üzerine
 * yazmaz; korunan alan adları ve medya CDN'leri listeye alınmaz.
 */
function setDynamicRules(rules) {
  const next = new Map();
  for (const rule of Array.isArray(rules) ? rules : []) {
    if (!rule || typeof rule !== "object") continue;
    const domain = normalizeHost(rule.domain);
    const category = String(rule.category || "");
    if (!domain || !domain.includes(".") || domain.length > 253) continue;
    if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(domain)) continue;
    if (domain.split(".").some((label) => !label || label.length > 63)) continue;
    if (category !== "reklam" && category !== "izleyici") continue;
    if (RULES.has(domain) || isProtected(domain)) continue;
    const existing = next.get(domain);
    next.set(domain, {
      category: existing?.category === "izleyici" || category === "izleyici" ? "izleyici" : "reklam",
      thirdParty: existing ? Boolean(existing.thirdParty) && rule.thirdParty === true : rule.thirdParty === true,
    });
  }
  dynamicRules = next;
  return dynamicRules.size;
}

/** Sayfa betiğine gömülecek birleşik liste (yerleşik + canlı). */
function allRules() {
  const merged = new Map();
  for (const [domain, category] of RULES) merged.set(domain, { category, thirdParty: false });
  for (const [domain, rule] of dynamicRules) {
    if (!merged.has(domain)) merged.set(domain, { ...rule });
  }
  return [...merged].map(([domain, rule]) => ({ domain, ...rule }));
}

/** Yalnızca zararlı olarak işaretlenen alan adları. */
function isMalwareHost(host) {
  return categoryForHost(host) === "zararli";
}

/** Akış/medya dosyası mı? Böyle bir adres **asla** engellenmez. */
function isMediaUrl(url) {
  const lower = String(url || "").trim().toLowerCase();
  const pathPart = lower.split(/[?#]/)[0];
  const extension = pathPart.slice(pathPart.lastIndexOf(".") + 1);
  return MEDIA_EXTENSIONS.has(extension);
}

function ruleCount() {
  return shieldData.rules.length + dynamicRules.size;
}

/* ------------------------------------------------------------------ */
/* Element zapper                                                      */
/* ------------------------------------------------------------------ */

const ZAPPER_FILE = "zapper.json";
const EDITOR_FILE = "editor.json";

/**
 * @param {object} options
 * @param {string} options.dir App veri klasörü.
 */
function createZapper({ dir }) {
  const storePath = path.join(dir, ZAPPER_FILE);

  function load() {
    const raw = readJson(storePath, null);
    return raw && typeof raw === "object" ? raw : {};
  }

  function save(store) {
    ensureDir(dir);
    writeJson(storePath, store);
  }

  /**
   * Sayfadan gelen seçimleri kalıcı kurallara ekler.
   * @returns {{ rules: object[], saved: object[] }}
   */
  function record(site, picks) {
    const store = load();
    const entry = store[site] || [];
    const saved = [];

    for (const pick of picks || []) {
      const selector = String(pick?.selector || "").trim();
      if (!selector) continue;
      if (entry.some((rule) => rule.selector === selector)) continue;
      const rule = {
        selector,
        label: String(pick?.label || "").trim(),
        savedAt: nowIso(),
      };
      entry.push(rule);
      saved.push(rule);
    }

    if (saved.length && site) {
      store[site] = entry;
      save(store);
    }

    return { rules: entry, saved };
  }

  function rules(site) {
    return load()[String(site || "")] || [];
  }

  function clear(site) {
    const store = load();
    const removed = Array.isArray(store[site]) ? store[site].length : 0;
    delete store[site];
    save(store);
    return removed;
  }

  function forget(site, selector) {
    const store = load();
    if (!Array.isArray(store[site])) return;
    store[site] = store[site].filter((rule) => rule.selector !== selector);
    if (store[site].length === 0) delete store[site];
    save(store);
  }

  function selectors(site) {
    return rules(site).map((rule) => rule.selector);
  }

  return { load, record, rules, clear, forget, selectors, storePath };
}

/* ------------------------------------------------------------------ */
/* Canlı Web Stüdyosu (düzenleyici)                                    */
/* ------------------------------------------------------------------ */

function createEditor({ dir }) {
  const storePath = path.join(dir, EDITOR_FILE);

  function load() {
    const raw = readJson(storePath, null);
    return raw && typeof raw === "object" ? raw : {};
  }

  function save(store) {
    ensureDir(dir);
    writeJson(storePath, store);
  }

  function entry(site) {
    return load()[String(site || "")] || null;
  }

  /** Belge gerçekten düzenleme içeriyor mu? (boş belge kayıt sayılmaz) */
  function isValidDoc(doc, changes) {
    if (!doc || typeof doc !== "string") return false;
    if (!(Number(changes) > 0)) return false;
    try {
      const value = JSON.parse(doc);
      return Boolean(value && typeof value === "object");
    } catch {
      return false;
    }
  }

  /** Belgedeki değişiklik sayısı (`nodes` + `inserted`). */
  function countChanges(doc) {
    try {
      const value = JSON.parse(doc);
      const nodes = Array.isArray(value?.nodes) ? value.nodes.length : null;
      const inserted = Array.isArray(value?.inserted) ? value.inserted.length : null;
      if (nodes === null && inserted === null) return 0;
      return (nodes || 0) + (inserted || 0);
    } catch {
      return 0;
    }
  }

  function put(site, edit) {
    const store = load();
    store[String(site)] = edit;
    save(store);
  }

  function remove(site) {
    const store = load();
    const removed = Object.prototype.hasOwnProperty.call(store, site);
    delete store[site];
    if (removed) save(store);
    return removed;
  }

  function list() {
    return Object.values(load());
  }

  return { entry, isValidDoc, countChanges, put, remove, list, storePath };
}

/* ------------------------------------------------------------------ */
/* Ortak imleçler                                                      */
/* ------------------------------------------------------------------ */

function clampUnit(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(1, Math.max(0, number));
}

function sanitizeColor(value) {
  const text = String(value || "").trim();
  const valid = text.length >= 4 && text.length <= 9 && text.startsWith("#") && /^[0-9a-fA-F]+$/.test(text.slice(1));
  return valid ? text : "#1f5ea8";
}

function sanitizeName(value) {
  const text = [...String(value || "").trim()].slice(0, 24).join("");
  return text || "Misafir";
}

/** İstemciden gelen imleç listesini güvenli hâle getirir (en fazla 50). */
function sanitizeCursors(spots) {
  return (Array.isArray(spots) ? spots : [])
    .slice(0, 50)
    .filter((spot) => spot && typeof spot.id === "string" && spot.id && spot.id.length <= 64)
    .map((spot) => ({
      id: spot.id,
      name: sanitizeName(spot.name),
      color: sanitizeColor(spot.color),
      x: clampUnit(spot.x),
      y: clampUnit(spot.y),
    }));
}

/** Uzaktan kontrol eylemini güvenli tek bir ada indirger. */
function sanitizeAction(action) {
  return action === "click" || action === "scroll" || action === "move" ? action : null;
}

module.exports = {
  createZapper,
  createEditor,
  categoryForHost,
  allRules,
  setDynamicRules,
  dynamicRuleCount: () => dynamicRules.size,
  isMalwareHost,
  isMediaUrl,
  isProtected,
  isThirdParty,
  ruleCount,
  sanitizeCursors,
  sanitizeAction,
  clampUnit,
  suffixes,
  shieldData,
};
