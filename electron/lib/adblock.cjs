"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const shieldData = require("../data/shield.json");
const { isYoutubePage } = require("./shield.cjs");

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
          path: path.join(cacheDir, "ghostery-full-engine.bin"),
          read: fs.readFile,
          write: async (file, data) => {
            try { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, data); }
            catch (error) { warn("Ghostery önbelleği yazılamadı:", error?.message || error); }
          },
        };
        let engine;
        try {
          engine = await Engine.fromPrebuiltFull(boundedFetch, caching);
          fullReady = true;
        } catch (error) {
          fullReady = false;
          warn("Ghostery listeleri yüklenemedi, yerel kurallar kullanılıyor:", error?.message || error);
          // Offline first launch: packaged, local domains, never external data.
          const rules = shieldData.rules
            .filter(({ domain }) => /^[a-z0-9.-]+$/.test(domain))
            .map(({ domain }) => `||${domain}^`).join("\n");
          engine = Engine.parse(rules);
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
          if (shield.isPaused(page)) return;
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

module.exports = { createAdblock };
