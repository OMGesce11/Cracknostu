"use strict";

/**
 * Chrome MV3 platform köprülerinin **Electron'suz** yardımcıları.
 *
 * Uzantı ön yüklemesi (`extension-capture-preload.cjs`) ve ana süreç aynı
 * sözleşmeyi kullanır: burada yalnızca URL, yer imi ve geri çağrı verisi
 * dönüştürülür; gerçek pencere/IPC işlemleri ana süreçte kalır. Böylece
 * kimlik doğrulama yönlendirmesi ve yer imi ağacı düz Node testleriyle
 * doğrulanabilir.
 */

const EXTENSION_ID = /^[a-p]{32}$/;

/** Yer imi kök kimlikleri (Chrome sözleşmesi). */
const BOOKMARK_ROOT = "0";
const BOOKMARK_BAR = "1";
const BOOKMARK_OTHER = "2";

function isExtensionId(value) {
  return typeof value === "string" && EXTENSION_ID.test(value);
}

/** `https://<id>.chromiumapp.org` — Chrome'un `chrome.identity` geri dönüşü. */
function extensionRedirect(extensionId, suffix = "") {
  if (!isExtensionId(extensionId)) throw new Error("Geçersiz uzantı kimliği");
  const clean = String(suffix || "").replace(/^\/+/, "");
  return `https://${extensionId}.chromiumapp.org/${clean}`;
}

/**
 * OAuth geri dönüş URL'sini ayrıştırır. Yalnızca **bu uzantının**
 * `chromiumapp.org` kökeni kabul edilir; başka bir uzantının token'ı okunamaz.
 */
function identityCallback(extensionId, raw) {
  if (!isExtensionId(extensionId)) return null;
  const text = String(raw || "");
  const origin = `https://${extensionId}.chromiumapp.org`;
  if (text !== origin && !text.startsWith(`${origin}/`) && !text.startsWith(`${origin}?`) && !text.startsWith(`${origin}#`)) {
    return null;
  }
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  const params = url.searchParams;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const pick = (name) => hash.get(name) || params.get(name) || "";
  return {
    url: url.toString(),
    token: pick("access_token"),
    code: pick("code"),
    state: pick("state"),
    error: pick("error"),
    errorDescription: pick("error_description"),
    expiresIn: Number(pick("expires_in")) || 0,
  };
}

/**
 * Google OAuth (Chrome `getAuthToken` akışı) URL'si.
 *
 * `response_type=token` kullanılır: istemci sırrı gerektirmez ve token doğrudan
 * `chromiumapp.org` parçasında döner. `client_id` uzantının manifestindeki
 * `oauth2.client_id` değeridir; yoksa çağrı anlamli bir hata verir.
 */
function buildAuthUrl({ extensionId, clientId, scopes = [], redirectUri = "", interactive = true, loginHint = "" }) {
  if (!isExtensionId(extensionId)) throw new Error("Geçersiz uzantı kimliği");
  if (typeof clientId !== "string" || !clientId.trim()) throw new Error("Uzantıda oauth2.client_id yok");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId.trim());
  url.searchParams.set("response_type", "token");
  url.searchParams.set("redirect_uri", redirectUri || extensionRedirect(extensionId));
  const list = [...new Set((Array.isArray(scopes) ? scopes : []).filter((item) => typeof item === "string" && item.trim()))];
  if (list.length) url.searchParams.set("scope", list.join(" "));
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("prompt", interactive ? "select_account" : "none");
  if (loginHint) url.searchParams.set("login_hint", String(loginHint).slice(0, 320));
  return url.toString();
}

/** Uzantının güvenli bir yer imi URL'si mi? */
function normalizeBookmarkUrl(raw) {
  const text = String(raw || "").trim();
  if (!text || text.length > 4096) return null;
  try {
    const url = new URL(text);
    if (!/^https?:$/.test(url.protocol)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function bookmarkData(record) {
  try {
    const data = JSON.parse(String(record?.data || "{}"));
    if (!data || typeof data !== "object") return null;
    const url = normalizeBookmarkUrl(data.url);
    if (!url) return null;
    const title = String(data.title || url).trim().slice(0, 512) || url;
    const created = String(data.created || record?.at || "");
    const parent = data.parentId === BOOKMARK_OTHER ? BOOKMARK_OTHER : BOOKMARK_BAR;
    return {
      id: String(record.code || ""),
      parentId: parent,
      title,
      url,
      created,
      dateAdded: Number(Date.parse(created)) || 0,
    };
  } catch {
    return null;
  }
}

/** Kayıtları Chrome `BookmarkTreeNode` düğümlerine çevirir. */
function bookmarkNodes(records) {
  const list = Array.isArray(records) ? records : [];
  return list
    .map((record) => bookmarkData(record))
    .filter(Boolean)
    .map((item, index) => ({
      id: item.id,
      parentId: item.parentId,
      index,
      title: item.title,
      url: item.url,
      dateAdded: item.dateAdded,
    }));
}

/**
 * `chrome.bookmarks.getTree` çıktısı: 0 → [1 Yer imleri çubuğu, 2 Diğer].
 * Kayıtlar `parentId` ile ilgili köke dağıtılır.
 */
function bookmarkTree(records) {
  const nodes = bookmarkNodes(records);
  const bar = nodes.filter((item) => item.parentId === BOOKMARK_BAR);
  const other = nodes.filter((item) => item.parentId === BOOKMARK_OTHER);
  return [{
    id: BOOKMARK_ROOT,
    title: "",
    children: [
      { id: BOOKMARK_BAR, parentId: BOOKMARK_ROOT, index: 0, title: "Yer imleri çubuğu", children: bar },
      { id: BOOKMARK_OTHER, parentId: BOOKMARK_ROOT, index: 1, title: "Diğer yer imleri", children: other },
    ],
  }];
}

/** `get`, `getChildren`, `getSubTree` için düz düğüm listesi. */
function flattenBookmarks(records) {
  return bookmarkNodes(records);
}

/** `chrome.bookmarks.search` — başlık ve URL'de büyük/küçük harf duyarsız arama. */
function searchBookmarks(records, query) {
  const raw = query && typeof query === "object" ? query.query : query;
  const text = String(raw || "").trim().toLowerCase();
  if (!text) return [];
  return bookmarkNodes(records).filter(
    (item) => item.title.toLowerCase().includes(text) || item.url.toLowerCase().includes(text),
  );
}

/** Yer imi oluşturma girdisini doğrular. */
function normalizeBookmarkInput(input = {}) {
  if (!input || typeof input !== "object") throw new Error("Yer imi girdisi geçersiz");
  const url = normalizeBookmarkUrl(input.url);
  if (!url) throw new Error("Yer imi yalnızca http(s) URL'si olabilir");
  const title = String(input.title || url).trim().slice(0, 512) || url;
  const parentId = input.parentId === BOOKMARK_OTHER ? BOOKMARK_OTHER : BOOKMARK_BAR;
  return { url, title, parentId };
}

function isBookmarkRoot(id) {
  return id === BOOKMARK_ROOT || id === BOOKMARK_BAR || id === BOOKMARK_OTHER;
}

/**
 * `chrome.offscreen.createDocument` URL'si: yalnızca **aynı uzantı** kökeni.
 * Göreli yollar `chrome-extension://<id>/…` biçimine çevrilir; `..`, başka
 * şema ve başka uzantı reddedilir.
 */
function normalizeOffscreenUrl(extensionId, raw) {
  if (!isExtensionId(extensionId)) return null;
  let text = String(raw || "").trim();
  if (!text) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith("//")) {
    if (!/^chrome-extension:\/\//i.test(text)) return null;
    try {
      const url = new URL(text);
      if (url.protocol !== "chrome-extension:" || url.hostname !== extensionId) return null;
      text = url.pathname + url.search + url.hash;
    } catch {
      return null;
    }
  }
  if (text.split(/[\\/]/).includes("..")) return null;
  const relative = text.replace(/^\/+/, "");
  if (!relative || relative.endsWith("/")) return null;
  try {
    const url = new URL(`chrome-extension://${extensionId}/${relative}`);
    if (url.protocol !== "chrome-extension:" || url.hostname !== extensionId) return null;
    if (url.pathname === "/" || url.pathname.endsWith("/")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

module.exports = {
  BOOKMARK_ROOT,
  BOOKMARK_BAR,
  BOOKMARK_OTHER,
  extensionRedirect,
  identityCallback,
  buildAuthUrl,
  normalizeBookmarkUrl,
  bookmarkData,
  bookmarkNodes,
  bookmarkTree,
  flattenBookmarks,
  searchBookmarks,
  normalizeBookmarkInput,
  isBookmarkRoot,
  normalizeOffscreenUrl,
};
