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
  // Electron's shared Ghostery session supplies its own YouTube filters.
  // Tauri and isolated sessions retain the existing local fallback.
  var ghosteryManaged = false; /*__CN_GHOSTERY_MANAGED__*/

  function siteHost() {
    try {
      return location.hostname.toLowerCase().replace(/^www\./, "");
    } catch (error) {
      return "";
    }
  }

  /**
   * YouTube sayfası mı? Bu sayfada reklam isteklerini **ağ katmanında**
   * durdurmak anti-adblock algılayıcısını tetikler; isteklerin geçmesine izin
   * verilir. DOM kozmetiği (reklam kutuları) uygulanmaya devam eder.
   */
  function isYoutubePage() {
    var host = siteHost();
    return (
      host === "youtube.com" ||
      host === "youtube-nocookie.com" ||
      host.slice(-12) === ".youtube.com" ||
      host.slice(-21) === ".youtube-nocookie.com"
    );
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

  function isThirdPartyHost(host) {
    var page = siteHost();
    if (!page) return true;
    return !(
      host === page ||
      host.slice(-page.length - 1) === "." + page ||
      page.slice(-host.length - 1) === "." + host
    );
  }

  function matchHost(host) {
    if (!host) return null;
    for (var i = 0; i < BLOCKLIST.length; i += 1) {
      var domain = BLOCKLIST[i][0];
      if (host === domain || host.slice(-domain.length - 1) === "." + domain) {
        // Canlı listelerdeki `$third-party` kuralı yalnızca sayfadan farklı
        // bir alan adına giden isteklerde uygulanır.
        if (BLOCKLIST[i][2] && !isThirdPartyHost(host)) continue;
        return BLOCKLIST[i][1];
      }
    }
    return null;
  }

  var state = {
    total: 0,
    cosmetic: 0,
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

  var paused = readPaused(); /*__CN_SITE_PAUSE__*/
  var globallyEnabled = true; /*__CN_SHIELD_DISABLED__*/
  function inactive() { return paused || !globallyEnabled; }

  function record(host, category) {
    state.total += 1;
    var key = category || "izleyici";
    state.byCategory[key] = (state.byCategory[key] || 0) + 1;
    state.byHost[host] = (state.byHost[host] || 0) + 1;
  }

  /**
   * İstek engellenmeli mi? Engellenirse sayacı artırır.
   * `network` yalnızca fetch/XHR/beacon/WebSocket gibi ağ katmanı için true.
   * YouTube'da ağ isteği kesilmez; DOM kozmetiği etkilenmez.
   */
  function blockedBy(value, network) {
    if (inactive() || (ghosteryManaged && isYoutubePage())) return false;
    var host = hostOf(value);
    // İçerik/medya API'leri ve akış dosyaları hiçbir zaman engellenmez.
    if (isProtected(host)) return false;
    if (isMediaUrl(value)) return false;
    var category = matchHost(host);
    if (!category) return false;
    if (network && category !== "zararli" && isYoutubePage()) return false;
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
      total: state.total + state.cosmetic,
      cosmetic: state.cosmetic,
      paused: inactive(),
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
        var layer = document.getElementById("cn-cosmetic-layer");
        if (layer) layer.disabled = !cosmeticOn();
      } catch (error) {
        /* yoksay */
      }
      try {
        if (paused) window.localStorage.setItem(PAUSE_KEY, "1");
        else window.localStorage.removeItem(PAUSE_KEY);
      } catch (error) {
        /* depolama kapalıysa yalnızca bu sayfa için geçerli olur */
      }
    },
    isPaused: function () {
      return inactive();
    },
    setGlobalEnabled: function (value) {
      globallyEnabled = Boolean(value);
      var layer = document.getElementById("cn-cosmetic-layer");
      if (layer) layer.disabled = !cosmeticOn();
    }
  };

  /* ---------- 0. Kozmetik katman (reklam yuvaları) ---------- */
  /*
   * Yalnızca açıkça reklam olduğu bilinen kaplar gizlenir. İçerik, oynatıcı,
   * yorum veya gezinme öğeleri hedeflenmez; yanlış pozitif oynatmayı bozmasın
   * diye video/akış kaynakları ve oynatıcı kökü hiç seçilmez.
   */
  var COSMETIC_SELECTORS = [
    "#masthead-ad",
    "#player-ads",
    "ytd-enforcement-message-view-model",
    "#panels ytd-companion-slot-renderer",
    "ytd-display-ad-renderer",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-promoted-video-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-ad-slot-renderer",
    "ytd-banner-promo-renderer",
    "ytm-promoted-sparkles-web-renderer",
    ".ytp-ad-overlay-container",
    ".ytp-ad-image-overlay",
    ".ytp-ad-text-overlay",
    ".ytp-ad-skip-button-container ~ .ytp-ad-overlay-slot",
    "[data-ad-slot]",
    "[data-ad-unit]",
    "[id^=\"div-gpt-ad\"]",
    "[id^=\"google_ads\"]",
    ".adsbygoogle",
    ".taboola",
    ".trc_rbox",
    ".OUTBRAIN",
    "[class^=\"taboola-\"]",
    "[class^=\"outbrain-\"]",
    "iframe[src*=\"doubleclick.net\"]",
    "iframe[src*=\"googlesyndication.com\"]",
    "ins.adsbygoogle"
  ].join(",");
  // Never target content cards, their containers, or the player on YouTube.
  if (isYoutubePage()) COSMETIC_SELECTORS = [
    "ytd-ad-slot-renderer", "ytd-display-ad-renderer", "ytd-promoted-video-renderer",
    "ytd-promoted-sparkles-web-renderer", "ytd-in-feed-ad-layout-renderer",
    "#player-ads", "#masthead-ad", "ytd-enforcement-message-view-model",
    ".ytp-ad-overlay-container", ".ytp-ad-image-overlay", ".ytp-ad-text-overlay"
  ].join(",");

  function cosmeticOn() {
    return !inactive();
  }

  function installCosmetic() {
    try {
      if (!document.documentElement) return;
      var style = document.getElementById("cn-cosmetic-layer");
      if (!style) {
        style = document.createElement("style");
        style.id = "cn-cosmetic-layer";
        style.setAttribute("data-cracknostu", "cosmetic");
        // `:has` ayrı kural: desteklemeyen motorlarda ana seçici listesi bozulmaz.
        style.textContent =
          COSMETIC_SELECTORS +
          "{display:none !important;}" +
          (isYoutubePage() ? ".ytp-ad-module{display:none !important;}" : "") +
          "tp-yt-paper-dialog:has(ytd-enforcement-message-view-model)," +
          "ytd-popup-container:has(ytd-enforcement-message-view-model)" +
          "{display:none !important;}";
        (document.head || document.documentElement).appendChild(style);
      }
      style.disabled = !cosmeticOn();

      var seen = typeof WeakSet === "function" ? new WeakSet() : null;
      var hide = function (root) {
        if (!cosmeticOn() || !root) return;
        var nodes = [];
        if (root.nodeType === 1 && root.matches && root.matches(COSMETIC_SELECTORS)) nodes.push(root);
        if (root.querySelectorAll) {
          nodes = nodes.concat(Array.prototype.slice.call(root.querySelectorAll(COSMETIC_SELECTORS)));
        }
        for (var i = 0; i < nodes.length; i += 1) {
          var node = nodes[i];
          if (!node || (seen && seen.has(node))) continue;
          if (seen) seen.add(node);
          state.cosmetic += 1;
        }
      };

      hide(document.documentElement);
      if (typeof MutationObserver === "function") {
        var observer = new MutationObserver(function (mutations) {
          if (!cosmeticOn()) return;
          for (var i = 0; i < mutations.length; i += 1) {
            for (var j = 0; j < mutations[i].addedNodes.length; j += 1) hide(mutations[i].addedNodes[j]);
          }
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
      }
    } catch (error) {
      /* kozmetik katman kurulamazsa ağ katmanı yine çalışır */
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", installCosmetic, { once: true });
  } else {
    installCosmetic();
  }

  /* Only act inside an explicitly ad-showing YouTube player. Never seek
   * normal videos, live/unknown-duration streams, or a paused shield. */
  if (isYoutubePage() && !ghosteryManaged) {
    var adCheckTimer = 0;
    function skipYoutubeAd() {
      adCheckTimer = 0;
      if (inactive()) return;
      try {
        var players = document.querySelectorAll(".html5-video-player.ad-showing");
        for (var i = 0; i < players.length; i += 1) {
          var player = players[i];
          var skip = player.querySelector(".ytp-ad-skip-button, .ytp-ad-skip-button-modern");
          var video = player.querySelector("video.html5-main-video");
          if (video && Number.isFinite(video.duration) && video.duration > 0 &&
              Number.isFinite(video.currentTime) && video.currentTime < video.duration - 0.1) {
            try { video.currentTime = video.duration; } catch (error) { /* unseekable ad */ }
          }
          if (player.classList.contains("ad-showing") && skip && !skip.disabled) skip.click();
        }
      } catch (error) { /* never interfere with the player on failure */ }
    }
    function scheduleYoutubeAdCheck() {
      if (!inactive() && !adCheckTimer) adCheckTimer = window.setTimeout(skipYoutubeAd, 50);
    }
    function observeYoutubeAds() {
      if (!document.documentElement) return;
      scheduleYoutubeAdCheck();
      document.addEventListener("loadedmetadata", scheduleYoutubeAdCheck, true);
      document.addEventListener("timeupdate", scheduleYoutubeAdCheck, true);
      if (typeof MutationObserver === "function") {
        var adObserver = new MutationObserver(function (mutations) {
          for (var i = 0; i < mutations.length; i += 1) {
            var target = mutations[i].target;
            if (target.nodeType === 1 && ((target.matches && target.matches(".html5-video-player")) ||
                (target.closest && target.closest(".html5-video-player.ad-showing")))) {
              scheduleYoutubeAdCheck();
              break;
            }
            var added = mutations[i].addedNodes || [];
            for (var j = 0; j < added.length; j += 1) {
              var node = added[j];
              if (node.nodeType === 1 && ((node.matches && node.matches(".html5-video-player.ad-showing")) ||
                  (node.querySelector && node.querySelector(".html5-video-player.ad-showing")))) {
                scheduleYoutubeAdCheck();
                break;
              }
            }
          }
        });
        adObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
      }
    }
    if (document.documentElement) observeYoutubeAds();
    else document.addEventListener("DOMContentLoaded", observeYoutubeAds, { once: true });
  }

  /* ---------- 1. Ağ katmanı ---------- */

  var nativeFetch = window.fetch;
  if (typeof nativeFetch === "function") {
    window.fetch = function (input) {
      try {
        var url = typeof input === "string" ? input : input && input.url;
        if (url && blockedBy(url, true)) {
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
      if (url && blockedBy(url, true)) this.__cnBlocked = true;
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
      if (blockedBy(url, true)) return true;
      return nativeBeacon(url, data);
    };
  }

  if (window.WebSocket) {
    var NativeWebSocket = window.WebSocket;
    var ShieldedWebSocket = function (url, protocols) {
      if (blockedBy(url, true)) throw new DOMException("Cracknostu kalkanı engelledi", "SecurityError");
      return protocols ? new NativeWebSocket(url, protocols) : new NativeWebSocket(url);
    };
    ShieldedWebSocket.prototype = NativeWebSocket.prototype;
    window.WebSocket = ShieldedWebSocket;
  }

  if (window.EventSource) {
    var NativeEventSource = window.EventSource;
    var ShieldedEventSource = function (url, config) {
      if (blockedBy(url, true)) throw new DOMException("Cracknostu kalkanı engelledi", "SecurityError");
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
    if (inactive() || !element || element.nodeType !== 1) return false;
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
