"use strict";

const { categoryForHost, isMalwareHost, ruleCount } = require("./sites.cjs");
const { isVaultUrl, idFromUrl } = require("./vault.cjs");

const isHost = (host, suffix) => host === suffix || host.endsWith(`.${suffix}`);

/**
 * YouTube sayfası mı? Anti-adblock kararı için sayfanın kendisi aranır;
 * reklam isteğinin alan adı değil. YouTube, reklam istekleri `cancel`
 * edildiğinde bunu algılayıp "Reklam engelleyiciler…" uyarısını açıyor.
 */
function isYoutubePage(raw) {
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
    return isHost(host, "youtube.com") || isHost(host, "youtube-nocookie.com");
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
  // YouTube: reklam uç noktaları sınıflandırılır. Ağ katmanı bu istekleri
  // **iptal etmez** (anti-adblock); MAIN-world betiği yanıtı temizler.
  if (isHost(host, "youtube.com")) {
    if (/^\/(?:pagead\/|api\/stats\/(?:ads|atr)|ptracking(?:\/|$)|get_midroll_info|api\/stats\/qoe)/.test(url.pathname)) {
      return "reklam";
    }
    if (/^\/youtubei\/v1\/(?:log_event|player\/ad_break)/.test(url.pathname)) return "reklam";
  }
  // YouTube'un reklam API'si ayrı alan adında da çalışır.
  if (host === "youtubei.googleapis.com" &&
      /^\/youtubei\/v1\/(?:log_event|player\/ad_break)/.test(url.pathname)) return "reklam";
  if (isHost(host, "googlevideo.com") &&
      (url.searchParams.get("source") === "yt_ads" ||
       url.searchParams.get("oad") === "1" ||
       /(?:^|&)ctier=/.test(url.search) && url.searchParams.get("source") === "yt_ads")) return "reklam";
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
  const observed = new WeakSet();
  const hosts = new Map();

  function site(raw) {
    try { return new URL(raw).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
  }
  function isPaused(raw) { return paused.has(site(raw)); }
  function record(id, raw, category) {
    if (!id || id < 0) return;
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
    wc.once("destroyed", () => { counters.delete(wc.id); hosts.delete(wc.id); });
  }
  function install(ses) {
    if (installed.has(ses)) return;
    installed.add(ses);
    ses.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (details, callback) => {
      try {
        const wc = details.webContents;
        const origin = details.initiator || details.referrer || wc?.getURL?.() || "";
        // Arşiv betiği ağdan veya başka kasa kaydından veri okuyamaz.
        if (isVaultUrl(origin) && details.resourceType !== "mainFrame") {
          const sameArchive = isVaultUrl(details.url) && idFromUrl(origin) === idFromUrl(details.url);
          const embedded = /^(data:|blob:)/.test(details.url);
          return callback({ cancel: !sameArchive && !embedded });
        }
        const page = hosts.get(details.webContentsId) || wc?.getURL?.() || origin;
        if (isPaused(page)) return callback({ cancel: false });
        // Statik `declarativeNetRequest` kuralları (uBlock Origin vb.) kalkan
        // listesinden önce uygulanır; motor yoksa hiçbir maliyet yoktur.
        const extension = extensionRules?.(details);
        if (extension?.cancel) {
          record(details.webContentsId, details.url, "eklenti");
          return callback({ cancel: true });
        }
        if (extension?.redirectURL) return callback({ redirectURL: extension.redirectURL });
        const category = categoryForRequest(details.url, details.resourceType, page);
        // YouTube'da reklam isteğini ağ katmanında kesmek anti-adblock
        // algılayıcısını tetikliyor. İstek geçer; MAIN-world betiği
        // (`youtube_ads.js`) oynatıcı yanıtındaki reklam alanlarını temizler.
        // "Engellendi" sayacı da yanıltıcı olmasın diye bu istek sayılmaz.
        const youtubeContext = isYoutubePage(page) || isYoutubePage(origin);
        // Zararlı alan adları bu istisnanın dışında: YouTube'da da engellenir.
        if (category && category !== "zararli" && youtubeContext) return callback({ cancel: false });
        if (category) record(details.webContentsId, details.url, category);
        callback({ cancel: Boolean(category) });
      } catch { callback({ cancel: false }); }
    });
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
  return { install, observe, setPaused, isPaused, snapshot, blockPopup };
}

module.exports = { createNetworkShield, categoryForRequest };
