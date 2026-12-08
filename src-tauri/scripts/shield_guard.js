/*
 * Cracknostu Gizlilik Kalkanı — sayfa bağlamında çalışan hafif filtre.
 *
 * Rust tarafı bu betiği her sekme webview'ine "initialization script" olarak
 * enjekte eder; böylece sayfanın kendi betiklerinden ÖNCE çalışır.
 *
 * Engelleme katmanları:
 *   1. Ağ: fetch / XMLHttpRequest / sendBeacon / WebSocket / EventSource
 *   2. DOM: <script>, <img>, <iframe>, <link rel=stylesheet|preload|...>
 *   3. Sayaç: engellenen istekler kategori ve alan adına göre toplanır
 *
 * Duraklatma durumu sitenin kendi localStorage'ında tutulur; böylece
 * "bu site için kalkanı kapat" tercihi gezinmeler arasında korunur.
 */
(function () {
  "use strict";

  if (window.__cnShield) return;
  if (typeof location === "undefined") return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;

  var BLOCKLIST = __CN_BLOCKLIST__;
  // Hiçbir koşulda engellenmeyen alan adları (sitelerin içerik/medya API'leri).
  var PROTECTED = __CN_PROTECTED__;

  // Başlangıç betiği sayfayı **asla** bozmaz: tüm gövde korunur.
  try {
  var PAUSE_KEY = "__cn_shield_paused__";

  function siteHost() {
    try {
      return location.hostname.toLowerCase().replace(/^www\./, "");
    } catch (error) {
      return "";
    }
  }

  function hostOf(value) {
    if (!value) return "";
    try {
      return new URL(String(value), location.href).hostname.toLowerCase().replace(/^www\./, "");
    } catch (error) {
      return "";
    }
  }

  /**
   * Akış/medya dosyası mı? — HLS (`.m3u8`), DASH (`.mpd`), parçalar (`.m4s`,
   * `.ts`) ve doğrudan video dosyaları (`.mp4`, `.webm`) **asla** engellenmez:
   * tek bir parçayı kesmek oynatıcıyı sonsuz "hazırlanıyor" ekranında bırakır.
   */
  var MEDIA_EXT_RE =
    /\.(?:m3u8|mpd|m4s|m4v|mp4|webm|ogv|ogg|opus|mkv|mov|m4a|mp3|aac|flac|wav|vtt|ts|cmfv|cmfa)(?:[?#].*)?$/i;

  function isMediaUrl(value) {
    try {
      return MEDIA_EXT_RE.test(String(value || ""));
    } catch (error) {
      return false;
    }
  }

  /** Korunan alan adı mı? (YouTube, Google medya API'leri…) */
  function isProtected(host) {
    if (!host) return false;
    for (var i = 0; i < PROTECTED.length; i += 1) {
      var domain = PROTECTED[i];
      if (host === domain || host.slice(-domain.length - 1) === "." + domain) return true;
    }
    return false;
  }

  function matchHost(host) {
    if (!host) return null;
    for (var i = 0; i < BLOCKLIST.length; i += 1) {
      var domain = BLOCKLIST[i][0];
      if (host === domain || host.slice(-domain.length - 1) === "." + domain) {
        return BLOCKLIST[i][1];
      }
    }
    return null;
  }

  var state = {
    total: 0,
    byCategory: { reklam: 0, izleyici: 0, zararli: 0 },
    byHost: {}
  };

  function readPaused() {
    try {
      return window.localStorage.getItem(PAUSE_KEY) === "1";
    } catch (error) {
      return false;
    }
  }

  var paused = readPaused();

  function record(host, category) {
    state.total += 1;
    var key = category || "izleyici";
    state.byCategory[key] = (state.byCategory[key] || 0) + 1;
    state.byHost[host] = (state.byHost[host] || 0) + 1;
  }

  /** İstek engellenmeli mi? Engellenirse sayacı artırır. */
  function blockedBy(value) {
    if (paused) return false;
    var host = hostOf(value);
    // İçerik/medya API'leri ve akış dosyaları hiçbir zaman engellenmez.
    if (isProtected(host)) return false;
    if (isMediaUrl(value)) return false;
    var category = matchHost(host);
    if (!category) return false;
    record(host, category);
    return true;
  }

  function snapshot() {
    var hosts = [];
    for (var host in state.byHost) {
      if (Object.prototype.hasOwnProperty.call(state.byHost, host)) {
        hosts.push({ host: host, count: state.byHost[host] });
      }
    }
    hosts.sort(function (a, b) {
      return b.count - a.count;
    });

    return {
      total: state.total,
      paused: paused,
      site: siteHost(),
      byCategory: state.byCategory,
      hosts: hosts.slice(0, 6)
    };
  }

  window.__cnShield = {
    version: 1,
    snapshot: function () {
      return JSON.stringify(snapshot());
    },
    setPaused: function (value) {
      paused = Boolean(value);
      try {
        if (paused) window.localStorage.setItem(PAUSE_KEY, "1");
        else window.localStorage.removeItem(PAUSE_KEY);
      } catch (error) {
        /* depolama kapalıysa yalnızca bu sayfa için geçerli olur */
      }
    },
    isPaused: function () {
      return paused;
    }
  };

  /* ---------- 1. Ağ katmanı ---------- */

  var nativeFetch = window.fetch;
  if (typeof nativeFetch === "function") {
    window.fetch = function (input) {
      try {
        var url = typeof input === "string" ? input : input && input.url;
        if (url && blockedBy(url)) {
          return Promise.reject(new TypeError("Cracknostu kalkanı engelledi: " + url));
        }
      } catch (error) {
        /* kalkan hatası isteği engellemez */
      }
      return nativeFetch.apply(this, arguments);
    };
  }

  if (window.XMLHttpRequest) {
    var nativeOpen = window.XMLHttpRequest.prototype.open;
    var nativeSend = window.XMLHttpRequest.prototype.send;

    window.XMLHttpRequest.prototype.open = function (method, url) {
      if (url && blockedBy(url)) this.__cnBlocked = true;
      return nativeOpen.apply(this, arguments);
    };

    window.XMLHttpRequest.prototype.send = function () {
      if (this.__cnBlocked) {
        try {
          this.abort();
        } catch (error) {
          /* yoksay */
        }
        return undefined;
      }
      return nativeSend.apply(this, arguments);
    };
  }

  if (navigator.sendBeacon) {
    var nativeBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (blockedBy(url)) return true;
      return nativeBeacon(url, data);
    };
  }

  if (window.WebSocket) {
    var NativeWebSocket = window.WebSocket;
    var ShieldedWebSocket = function (url, protocols) {
      if (blockedBy(url)) throw new DOMException("Cracknostu kalkanı engelledi", "SecurityError");
      return protocols ? new NativeWebSocket(url, protocols) : new NativeWebSocket(url);
    };
    ShieldedWebSocket.prototype = NativeWebSocket.prototype;
    window.WebSocket = ShieldedWebSocket;
  }

  if (window.EventSource) {
    var NativeEventSource = window.EventSource;
    var ShieldedEventSource = function (url, config) {
      if (blockedBy(url)) throw new DOMException("Cracknostu kalkanı engelledi", "SecurityError");
      return new NativeEventSource(url, config);
    };
    ShieldedEventSource.prototype = NativeEventSource.prototype;
    window.EventSource = ShieldedEventSource;
  }

  /* ---------- 2. DOM katmanı ---------- */

  var WATCHED = {
    SCRIPT: "src",
    IFRAME: "src",
    IMG: "src",
    LINK: "href",
    OBJECT: "data",
    EMBED: "src"
  };

  var SELECTOR = "script[src],iframe[src],img[src],link[href],object[data],embed[src]";

  function shouldBlock(element) {
    if (paused || !element || element.nodeType !== 1) return false;
    var attribute = WATCHED[element.tagName];
    if (!attribute || !element.getAttribute) return false;

    if (element.tagName === "LINK") {
      var rel = (element.getAttribute("rel") || "").toLowerCase();
      if (
        rel.indexOf("stylesheet") === -1 &&
        rel.indexOf("preload") === -1 &&
        rel.indexOf("prefetch") === -1 &&
        rel.indexOf("icon") === -1
      ) {
        return false;
      }
    }

    var value = element.getAttribute(attribute);
    return value ? blockedBy(value) : false;
  }

  function neutralize(element) {
    var attribute = WATCHED[element.tagName];
    try {
      if (attribute) element.removeAttribute(attribute);
      element.setAttribute("data-cracknostu-blocked", "1");
    } catch (error) {
      /* yoksay */
    }
    try {
      if (element.parentNode) element.parentNode.removeChild(element);
    } catch (error) {
      /* yoksay */
    }
  }

  function scan(root) {
    if (!root) return;
    if (root.nodeType === 1) {
      if (shouldBlock(root)) {
        neutralize(root);
        return;
      }
      if (root.querySelectorAll) {
        var found = root.querySelectorAll(SELECTOR);
        for (var i = 0; i < found.length; i += 1) {
          if (shouldBlock(found[i])) neutralize(found[i]);
        }
      }
    }
  }

  try {
    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i += 1) {
        var mutation = mutations[i];
        if (mutation.type === "childList") {
          for (var j = 0; j < mutation.addedNodes.length; j += 1) scan(mutation.addedNodes[j]);
        } else if (mutation.type === "attributes" && shouldBlock(mutation.target)) {
          neutralize(mutation.target);
        }
      }
    });

    var startWatching = function () {
      if (!document.documentElement) return;
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["src", "href", "data"]
      });
      scan(document.documentElement);
    };

    if (document.documentElement) startWatching();
    else document.addEventListener("DOMContentLoaded", startWatching, { once: true });
  } catch (error) {
    /* gözlemci kurulamazsa ağ katmanı yine çalışır */
  }
} catch (error) {
    /* kalkan hatası isteği engellemez */
  }
})();
