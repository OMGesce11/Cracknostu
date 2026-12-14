"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const shieldData = require("../data/shield.json");
const { isYoutubePage } = require("./shield.cjs");
const { fullLists } = require("@ghostery/adblocker");
const UBLOCK_LISTS = [
  "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.txt",
  "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt",
  "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/privacy.txt",
  "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/unbreak.txt",
  "https://easylist.to/easylist/easylist.txt",
  "https://easylist.to/easylist/easyprivacy.txt",
];
const FILTER_LISTS = [...new Set([...fullLists, ...UBLOCK_LISTS])];
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Ghostery and the existing shield share Electron's single webRequest listener. */
function createAdblock({ session, shield, cacheDir, Blocker, fetchImpl, warn = console.warn }) {
  let blocker = null;
  let loading = null;
  let enabled = true;
  let fullReady = false;

  function restoreShield() {
    session.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, shield.listener);
  }

  function apply() {
    if (!blocker) return;
    try {
      const active = blocker.isBlockingEnabled(session);
      if (enabled && !active) blocker.enableBlockingInSession(session);
      if (!enabled && active) {
        try { blocker.disableBlockingInSession(session); }
        finally { restoreShield(); }
      }
    } catch (error) {
      warn("Ghostery kalkan durumu uygulanamadı:", error?.message || error);
      restoreShield();
    }
  }

  async function start() {
    if (blocker) { apply(); return blocker; }
    if (loading) return loading;
    loading = (async () => {
      try {
        const Engine = Blocker || require("@ghostery/adblocker-electron").ElectronBlocker;
        const fetch = fetchImpl || require("cross-fetch");
        // Timeout is per request; initialization never delays opening the window.
        const boundedFetch = (url, options = {}) => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 12000);
          return fetch(url, { ...options, signal: controller.signal }).then((response) => {
            if (!response.ok) throw new Error(`Filtre listesi HTTP ${response.status}`);
            return response;
          }).finally(() => clearTimeout(timer));
        };
        const caching = {
          path: path.join(cacheDir, "ghostery-ublock-engine.bin"),
          read: async (file) => {
            const stat = await fs.stat(file);
            if (Date.now() - stat.mtimeMs > CACHE_MAX_AGE_MS) throw new Error("Liste önbelleği eski");
            return fs.readFile(file);
          },
          write: async (file, data) => {
            try { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, data); }
            catch (error) { warn("Ghostery önbelleği yazılamadı:", error?.message || error); }
          },
        };
        let engine;
        try {
          engine = await Engine.fromLists(boundedFetch, FILTER_LISTS, {}, caching);
          fullReady = true;
        } catch (error) {
          warn("Ghostery listeleri yenilenemedi; önbellek veya yerel kurallar kullanılıyor:", error?.message || error);
          try {
            let bytes;
            try { bytes = await fs.readFile(caching.path); }
            catch { bytes = await fs.readFile(path.join(cacheDir, "ghostery-full-engine.bin")); }
            engine = Engine.deserialize(bytes);
            fullReady = true;
          } catch {
            fullReady = false;
            const rules = shieldData.rules
              .filter(({ domain }) => /^[a-z0-9.-]+$/.test(domain))
              .map(({ domain }) => `||${domain}^`).join("\n");
            engine = Engine.parse(rules);
          }
        }
        engine.on("request-blocked", (request) => {
          shield.recordBlocked(request.tabId, request.url, "reklam", request.id);
        });
        engine.on("request-redirected", (request) => {
          shield.recordBlocked(request.tabId, request.url, "reklam", request.id);
        });
        // Persisted per-site pauses also bypass Ghostery's cosmetic and CSP hooks.
        const injectCosmetics = engine.onInjectCosmeticFilters.bind(engine);
        engine.onInjectCosmeticFilters = (event, url, ...args) => {
          const page = event?.sender?.getURL?.() || url;
          // Third-party cosmetic rules can hide entire YouTube content grids or
          // the player. Use our narrow, explicit ad selectors there instead.
          if (shield.isPaused(page) || isYoutubePage(page) || isYoutubePage(url)) return;
          return injectCosmetics(event, url, ...args);
        };
        const headersReceived = engine.onHeadersReceived.bind(engine);
        engine.onHeadersReceived = (details, callback) => {
          const page = details.resourceType === "mainFrame" ? details.url :
            details.webContents?.getURL?.() || details.referrer || details.url;
          // A list-provided CSP must not block the player or its media streams.
          // The server's original CSP remains untouched.
          if (shield.isPaused(page) || ((details.resourceType === "mainFrame" || details.resourceType === "subFrame") && isYoutubePage(details.url))) return callback({});
          return headersReceived(details, callback);
        };
        const beforeRequest = engine.onBeforeRequest.bind(engine);
        engine.onBeforeRequest = (details, callback) => {
          shield.handler(details, (response, handled) => {
            if (handled || response?.cancel || response?.redirectURL) return callback(response);
            return beforeRequest(details, callback);
          });
        };
        blocker = engine;
        apply();
        return blocker;
      } catch (error) {
        warn("Ghostery reklam motoru başlatılamadı:", error?.message || error);
        return null;
      }
    })();
    const pending = loading;
    try { return await pending; }
    finally { if (loading === pending) loading = null; }
  }

  function setEnabled(value) {
    enabled = Boolean(value);
    if (blocker) {
      apply();
      return Promise.resolve();
    }
    // A caller can wait for preloads and filter lists before reloading a page.
    return enabled ? start() : Promise.resolve();
  }

  function isFullEnabled() {
    return Boolean(fullReady && enabled && blocker?.isBlockingEnabled(session));
  }

  return { start, setEnabled, isFullEnabled };
}

module.exports = { createAdblock, UBLOCK_LISTS, FILTER_LISTS, CACHE_MAX_AGE_MS };
