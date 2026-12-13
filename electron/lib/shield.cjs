"use strict";

const { categoryForHost, isMalwareHost, ruleCount } = require("./sites.cjs");
const { isVaultUrl, idFromUrl } = require("./vault.cjs");

const isHost = (host, suffix) => host === suffix || host.endsWith(`.${suffix}`);

function isYoutubePage(raw) {
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
    return isHost(host, "youtube.com") || isHost(host, "youtube-nocookie.com");
  } catch { return false; }
}

/** Only explicit YouTube advertising and telemetry paths are blocked. */
function youtubeAdCategory(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (!["http:", "https:"].includes(url.protocol)) return null;
    if (isHost(host, "doubleclick.net")) return "reklam";
    if (isHost(host, "youtube.com") || isHost(host, "youtube-nocookie.com") || host === "youtubei.googleapis.com") {
      if (/^\/(?:pagead(?:\/|$)|api\/stats\/(?:ads|atr|qoe)(?:\/|$)|ptracking(?:\/|$)|get_midroll_info(?:\/|$)|youtubei\/v1\/(?:log_event|player\/ad_break)(?:\/|$))/.test(url.pathname)) return "reklam";
    }
  } catch { /* Invalid URLs are not classified as ads. */ }
  return null;
}

/** Media/CDN and non-ad YouTube requests bypass the built-in and Ghostery lists.
 * Vault isolation and explicit user extension rules still take precedence. */
function isYoutubePlaybackRequest(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (isHost(host, "googlevideo.com") || isHost(host, "ytimg.com")) return true;
    if (host === "youtubei.googleapis.com") return url.pathname === "/youtubei/v1/player";
    return (isHost(host, "youtube.com") || isHost(host, "youtube-nocookie.com")) && !youtubeAdCategory(raw);
  } catch { return false; }
}

/** Alan adı kadar tam yol da önemlidir: facebook.com'un kendisi engellenmez. */
function categoryForRequest(raw, type = "other", page = "") {
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (type === "mainFrame") return isMalwareHost(host) ? "zararli" : null;
  let pageHost = "";
  try { pageHost = page ? new URL(page).hostname.toLowerCase().replace(/^www\./, "") : ""; } catch { pageHost = ""; }
  const domain = categoryForHost(host, pageHost);
  // Reklam alan adından gelen .mp4 dosyası içerik CDN'i gibi muaf tutulmaz.
  if (domain) return domain;
  if (isHost(host, "facebook.com") && /^\/tr\/?$/i.test(url.pathname)) return "izleyici";
  // YouTube reklam uç noktaları sınıflandırılır; karar Ghostery'ye bırakılır.
  if (isHost(host, "youtube.com")) {
    if (/^\/(?:pagead\/|api\/stats\/(?:ads|atr)|ptracking(?:\/|$)|get_midroll_info|api\/stats\/qoe)/.test(url.pathname)) {
      return "reklam";
    }
    if (/^\/youtubei\/v1\/(?:log_event|player\/ad_break)/.test(url.pathname)) return "reklam";
  }
  if (host === "youtubei.googleapis.com" &&
      /^\/youtubei\/v1\/(?:log_event|player\/ad_break)/.test(url.pathname)) return "reklam";
  // DoubleClick/GPT reklam yuvaları: alan adı listesine ek olarak yol bazlı
  // istekler de kesilir (gpt.js, pubads, securepubads, adsbygoogle).
  if (isHost(host, "googlesyndication.com") || isHost(host, "doubleclick.net")) return "reklam";
  if (isHost(host, "googletagservices.com") || isHost(host, "googletagmanager.com")) return "reklam";
  return null;
}

/** Oturum başına tek webRequest dinleyicisi; tüm frame/worker kaynakları kapsanır. */
function createNetworkShield({ loadPaused = () => ({}), savePaused = () => {}, extensionRules = null } = {}) {
  const installed = new WeakSet();
  const paused = new Set(Object.entries(loadPaused()).filter(([, value]) => value).map(([host]) => host));
  const counters = new Map();
  /** Aynı isteğin iki katmanda (yerleşik kalkan + Ghostery) sayılmasını önler. */
  const seenRequests = new Map();
  const observed = new WeakSet();
  const hosts = new Map();

  function site(raw) {
    try { return new URL(raw).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
  }
  function isPaused(raw) { return paused.has(site(raw)); }
  function record(id, raw, category, requestId = "") {
    if (!id || id < 0) return;
    const key = requestId ? String(requestId) : "";
    if (key) {
      let seen = seenRequests.get(id);
      if (!seen) { seen = new Set(); seenRequests.set(id, seen); }
      if (seen.has(key)) return;
      if (seen.size >= 512) seen.clear();
      seen.add(key);
    }
    const state = counters.get(id) || { total: 0, byCategory: {}, byHost: new Map() };
    state.total += 1;
    state.byCategory[category] = (state.byCategory[category] || 0) + 1;
    const host = site(raw);
    if (state.byHost.size < 128 || state.byHost.has(host)) state.byHost.set(host, (state.byHost.get(host) || 0) + 1);
    counters.set(id, state);
  }
  function observe(wc) {
    if (observed.has(wc)) return;
    observed.add(wc);
    wc.on("did-start-navigation", (_event, url, inPlace, mainFrame) => {
      if (!mainFrame) return;
      hosts.set(wc.id, url);
      if (!inPlace) counters.delete(wc.id);
    });
    wc.once("destroyed", () => { counters.delete(wc.id); hosts.delete(wc.id); seenRequests.delete(wc.id); });
  }
  /**
   * Tek webRequest hattı. Ghostery motoru etkinken bu işleyici motorun
   * `onBeforeRequest` sarmalayıcısından çağrılır; motor kapalıyken doğrudan
   * oturuma bağlanır. Böylece Electron'un "olay başına tek dinleyici" kuralı
   * iki kalkanın birbirini ezmesine yol açmaz.
   */
  function handler(details, callback) {
    try {
      const wc = details.webContents;
      const origin = details.initiator || details.referrer || wc?.getURL?.() || "";
      // Arşiv betiği ağdan veya başka kasa kaydından veri okuyamaz.
      if (isVaultUrl(origin) && details.resourceType !== "mainFrame") {
        const sameArchive = isVaultUrl(details.url) && idFromUrl(origin) === idFromUrl(details.url);
        const embedded = /^(data:|blob:)/.test(details.url);
        return callback({ cancel: !sameArchive && !embedded }, true);
      }
      const page = hosts.get(details.webContentsId) || wc?.getURL?.() || origin;
      if (isPaused(page)) return callback({ cancel: false }, true);
      // Statik `declarativeNetRequest` kuralları (uBlock Origin vb.) kalkan
      // listesinden önce uygulanır; motor yoksa hiçbir maliyet yoktur.
      const extension = extensionRules?.(details);
      if (extension?.cancel) {
        record(details.webContentsId, details.url, "eklenti", details.id);
        return callback({ cancel: true });
      }
      if (extension?.redirectURL) return callback({ redirectURL: extension.redirectURL });
      // Known advertising endpoints on YouTube remain blocked, independently
      // of remote filter list availability. Media hosts are always exempt.
      const youtubeContext = [page, origin, details.referrer, details.initiator, details.url].some(isYoutubePage);
      const youtubeAd = youtubeContext && details.resourceType !== "mainFrame" ? youtubeAdCategory(details.url) : null;
      if (youtubeAd) {
        record(details.webContentsId, details.url, youtubeAd, details.id);
        return callback({ cancel: true }, true);
      }
      if (isYoutubePlaybackRequest(details.url)) return callback({ cancel: false }, true);
      const category = categoryForRequest(details.url, details.resourceType, page);
      // Other third-party resources keep their existing Ghostery policy;
      // known malicious hosts retain the local protection as well.
      if (youtubeContext && category !== "zararli") return callback({ cancel: false });
      if (category) record(details.webContentsId, details.url, category, details.id);
      callback({ cancel: Boolean(category) });
    } catch { callback({ cancel: false }); }
  }
  // Electron'un callback'ine yalnızca belgelenen tek yanıt nesnesi gönderilir.
  function listener(details, callback) {
    handler(details, (response) => callback(response));
  }
  function install(ses) {
    if (installed.has(ses)) return;
    installed.add(ses);
    ses.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, listener);
  }
  /** Ghostery'nin engellediği isteği aynı canlı sayaçlara işler. */
  function recordBlocked(id, raw, category = "reklam", requestId = "") {
    record(id, raw, category, requestId);
  }
  function setPaused(wc, value) {
    const host = site(wc?.getURL?.() || "");
    if (!host) return;
    if (value) paused.add(host); else paused.delete(host);
    savePaused(Object.fromEntries([...paused].map((key) => [key, true])));
  }
  function snapshot(wc) {
    const state = counters.get(wc?.id);
    return {
      total: state?.total || 0, site: site(wc?.getURL?.()), paused: isPaused(wc?.getURL?.()), rules: ruleCount(),
      byCategory: { ...(state?.byCategory || {}) },
      hosts: [...(state?.byHost || [])].map(([host, count]) => ({ host, count })).sort((a, b) => b.count - a.count).slice(0, 6),
    };
  }
  function blockPopup(wc, raw, userGesture) {
    if (isPaused(wc?.getURL?.())) return false;
    const category = categoryForRequest(raw, "other", wc?.getURL?.() || "");
    const blocked = Boolean(category) || !userGesture;
    if (blocked) record(wc?.id, raw, category || "reklam");
    return blocked;
  }
  return { install, handler, listener, observe, setPaused, isPaused, snapshot, blockPopup, recordBlocked };
}

module.exports = { createNetworkShield, categoryForRequest, isYoutubePage, isYoutubePlaybackRequest };
