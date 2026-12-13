/**
 * YouTube reklam güçlendirmesi — **oynatıcı içi reklamları atlar, ağ yanıtını
 * temizler ve anti-adblock katmanını kaldırır**.
 *
 * Neden ağ isteğini kesmiyoruz?
 * YouTube, reklam uç noktalarına giden istekler `cancel` edildiğinde bunu
 * "reklam engelleyici" olarak algılayıp "Reklam engelleyiciler YouTube'un
 * Hizmet Şartları'nı ihlal ediyor" penceresini açıyor. Bu betik isteği
 * **kesmez**; ana dünyada (MAIN world) sayfanın kendi `fetch` / XHR /
 * `JSON.parse` çağrılarından geçen oynatıcı yanıtındaki reklam alanlarını
 * sessizce siler. Böylece YouTube reklamın neden gelmediğini anlamaz.
 *
 * Katmanlar:
 *   1. `ytInitialPlayerResponse`, `/youtubei/v1/player` ve JSON.parse üzerinden
 *      `adPlacements`, `playerAds`, `adSlots`, `adBreakHeartbeatParams` silinir.
 *   2. Enforcement (`ytd-enforcement-message-view-model`) ve reklam kutuları
 *      DOM'dan anında kaldırılır; CSS ile de gizlenir.
 *   3. Reklam/uyarı yüzünden duran oynatıcı `player.playVideo()` ile devam eder.
 *
 * Bu betik yalnız YouTube sayfalarında çalışır; diğer sitelerde hiçbir şey
 * yapmaz. Video/akış kaynaklarına, içerik oynatımına veya sayfa API'lerine
 * dokunmaz; yalnız reklam alanlarını temizler.
 */
(function () {
  "use strict";

  function isYoutubeHost() {
    try {
      var host = String(location.hostname || "").toLowerCase();
      return (
        host === "youtube.com" ||
        host === "youtube-nocookie.com" ||
        host.slice(-12) === ".youtube.com" ||
        host.slice(-21) === ".youtube-nocookie.com"
      );
    } catch (error) {
      return false;
    }
  }

  if (!isYoutubeHost()) return;
  if (window.__cnYtAds) return;
  try {
    Object.defineProperty(window, "__cnYtAds", {
      value: true,
      configurable: true,
      enumerable: false
    });
  } catch (error) {
    window.__cnYtAds = true;
  }

  /* ------------------------------------------------------------------ *
   * 1. Oynatıcı yanıtını sessizce temizle (MAIN world)
   * ------------------------------------------------------------------ */

  var AD_KEYS = [
    "adPlacements",
    "playerAds",
    "adSlots",
    "adBreakHeartbeatParams"
  ];
  var AD_KEY_RE = /"(?:adPlacements|playerAds|adSlots|adBreakHeartbeatParams)"/;

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  /**
   * Reklam alanlarını yerinde siler. Nesne kimliği ve diğer alanlar korunur;
   * YouTube'un beklediği yanıt şekli bozulmaz (alanlar yoksa da normaldir).
   */
  function sanitize(value, seen) {
    if (!value || typeof value !== "object") return value;
    if (!seen && typeof WeakSet === "function") seen = new WeakSet();
    if (seen) {
      if (seen.has(value)) return value;
      seen.add(value);
    }
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i += 1) sanitize(value[i], seen);
      return value;
    }
    for (var key in value) {
      if (!hasOwn(value, key)) continue;
      if (AD_KEYS.indexOf(key) !== -1) {
        try {
          delete value[key];
        } catch (error) {
          try {
            value[key] = undefined;
          } catch (ignored) {
            /* yoksay */
          }
        }
      } else {
        try {
          sanitize(value[key], seen);
        } catch (error) {
          /* tek bir alan temizlenemezse yanıt korunur */
        }
      }
    }
    return value;
  }

  function clean(value) {
    return sanitize(value, typeof WeakSet === "function" ? new WeakSet() : null);
  }

  function resolveUrl(value) {
    try {
      return new URL(String(value || ""), location.href);
    } catch (error) {
      return null;
    }
  }

  /** Yalnızca oynatıcı uç noktası; `/player/ad_break` buraya girmez. */
  function isPlayerUrl(value) {
    var url = resolveUrl(value);
    if (!url) return false;
    var host = url.hostname.toLowerCase();
    var youtube =
      host === "youtube.com" ||
      host === "youtube-nocookie.com" ||
      host.slice(-12) === ".youtube.com" ||
      host.slice(-21) === ".youtube-nocookie.com" ||
      host === "youtubei.googleapis.com";
    return youtube && /\/youtubei\/v1\/player\/?$/.test(url.pathname);
  }

  var nativeParse = JSON.parse;

  function installJsonHook() {
    if (typeof nativeParse !== "function") return;
    function parse(text, reviver) {
      var value = nativeParse.call(this, text, reviver);
      try {
        if (typeof text === "string" && AD_KEY_RE.test(text)) return clean(value);
      } catch (error) {
        /* ayrıştırılan değer sayfaya aynen döner */
      }
      return value;
    }
    try {
      parse.toString = function () {
        return nativeParse.toString();
      };
    } catch (error) {
      /* yoksay */
    }
    try {
      JSON.parse = parse;
    } catch (error) {
      /* yoksay */
    }
  }

  function installFetchHook() {
    var nativeFetch = window.fetch;
    if (typeof nativeFetch !== "function") return;

    function wrappedFetch(input, init) {
      var requested = "";
      try {
        requested =
          typeof input === "string"
            ? input
            : input && input.url
              ? String(input.url)
              : input && input.href
                ? String(input.href)
                : "";
      } catch (error) {
        requested = "";
      }

      var result;
      try {
        result = nativeFetch.apply(this, arguments);
      } catch (error) {
        return Promise.reject(error);
      }
      if (!isPlayerUrl(requested)) return result;

      return result.then(function (response) {
        if (!response || !response.ok || response.bodyUsed) return response;
        if (typeof Response !== "function") return response;
        try {
          return response
            .clone()
            .json()
            .then(function (data) {
              var body = JSON.stringify(clean(data));
              var headers = response.headers;
              try {
                headers = new Headers(response.headers);
                headers.delete("content-encoding");
                headers.delete("content-length");
              } catch (error) {
                headers = response.headers;
              }
              var cleanResponse = new Response(body, {
                status: response.status,
                statusText: response.statusText,
                headers: headers
              });
              try {
                Object.defineProperty(cleanResponse, "url", {
                  value: response.url,
                  configurable: true
                });
              } catch (error) {
                /* yoksay */
              }
              return cleanResponse;
            })
            .catch(function () {
              return response;
            });
        } catch (error) {
          return response;
        }
      });
    }

    try {
      wrappedFetch.toString = function () {
        return nativeFetch.toString();
      };
    } catch (error) {
      /* yoksay */
    }
    try {
      window.fetch = wrappedFetch;
    } catch (error) {
      /* yoksay */
    }
  }

  function cleanXhr(xhr) {
    if (!xhr) return;
    var url = "";
    try {
      url = xhr.responseURL || xhr.__cnYtUrl || "";
    } catch (error) {
      url = "";
    }
    if (!isPlayerUrl(url)) return;

    var data = null;
    try {
      if (xhr.responseType === "json") {
        data = xhr.response;
      } else if (xhr.responseType === "" || xhr.responseType === "text") {
        data = nativeParse(xhr.responseText);
      }
    } catch (error) {
      return;
    }
    if (!data || typeof data !== "object") return;

    var cleaned = clean(data);
    try {
      if (xhr.responseType === "json") {
        Object.defineProperty(xhr, "response", {
          configurable: true,
          get: function () {
            return cleaned;
          }
        });
      } else {
        var text = JSON.stringify(cleaned);
        Object.defineProperty(xhr, "responseText", {
          configurable: true,
          get: function () {
            return text;
          }
        });
        Object.defineProperty(xhr, "response", {
          configurable: true,
          get: function () {
            return text;
          }
        });
      }
    } catch (error) {
      /* tarayıcı salt okunur tanımlayıcı verirse yanıt aynen kalır */
    }
  }

  function installXhrHook() {
    var proto = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
    if (!proto) return;
    var nativeOpen = proto.open;
    var nativeSend = proto.send;

    proto.open = function (method, url) {
      try {
        var resolved = resolveUrl(url);
        this.__cnYtUrl = resolved ? resolved.href : String(url || "");
        if (isPlayerUrl(this.__cnYtUrl) && this.addEventListener) {
          this.addEventListener("load", function () {
            cleanXhr(this);
          });
        }
      } catch (error) {
        /* yoksay */
      }
      return nativeOpen.apply(this, arguments);
    };

    proto.send = function () {
      return nativeSend.apply(this, arguments);
    };

    try {
      proto.open.toString = function () {
        return nativeOpen.toString();
      };
      proto.send.toString = function () {
        return nativeSend.toString();
      };
    } catch (error) {
      /* yoksay */
    }
  }

  /**
   * YouTube `ytInitialPlayerResponse` değişkenini sayfaya yazdığı anda
   * yakalar. Inline HTML'de gelen yanıt da bu yüzden temizlenir.
   */
  function installInitialHook() {
    var current;
    try {
      var descriptor = Object.getOwnPropertyDescriptor(window, "ytInitialPlayerResponse");
      if (descriptor && !descriptor.configurable) return;
      Object.defineProperty(window, "ytInitialPlayerResponse", {
        configurable: true,
        enumerable: true,
        get: function () {
          return current;
        },
        set: function (value) {
          try {
            current = clean(value);
          } catch (error) {
            current = value;
          }
        }
      });
    } catch (error) {
      /* tarayıcı tanımlayıcıyı kabul etmezse cleanInitial devreye girer */
    }
  }

  function cleanPlayerInitial() {
    try {
      sanitize(window.ytInitialPlayerResponse, null);
    } catch (error) {
      /* yoksay */
    }
  }

  function cleanInitial() {
    cleanPlayerInitial();
    // `ytInitialData` büyük olabilir; yalnız sayfa kurulurken/gezinmede taranır.
    try {
      sanitize(window.ytInitialData, null);
    } catch (error) {
      /* yoksay */
    }
  }

  try {
    installJsonHook();
    installFetchHook();
    installXhrHook();
    installInitialHook();
    cleanInitial();
  } catch (error) {
    /* temizleme katmanı kurulamasa bile DOM/atla katmanı çalışır */
  }

  /* ------------------------------------------------------------------ *
   * 2. Kozmetik katman ve anında kaldırma
   * ------------------------------------------------------------------ */

  var SKIP_SELECTORS = [
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-modern",
    ".ytp-skip-ad-button",
    "button.ytp-ad-skip-button-modern",
    "ytd-button-renderer#skip-button"
  ].join(",");

  var HIDE_SELECTORS = [
    ".ytp-ad-player-overlay",
    ".ytp-ad-player-overlay-layout",
    ".ytp-ad-text-overlay",
    ".ytp-ad-image-overlay",
    ".ytp-ad-overlay-container",
    ".ytp-ad-overlay-slot",
    ".ytp-ad-progress",
    ".ytp-ad-progress-list",
    ".ytp-ad-survey",
    ".ytp-ad-persistent-progress-bar-container",
    "#player-ads",
    "#masthead-ad",
    "ytd-display-ad-renderer",
    "ytd-ad-slot-renderer",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-promoted-video-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-banner-promo-renderer",
    "ytd-companion-slot-renderer",
    "ytd-action-companion-ad-renderer",
    "ytd-engagement-panel-section-list-renderer[target-id='engagement-panel-ads']",
    "ytmusic-mealbar-promo-renderer",
    /* Anti-adblock uyarısı. `:has` kuralları ayrı yazılır: eski motorlarda
       tüm seçici listesini geçersiz kılmasın. */
    "ytd-enforcement-message-view-model"
  ].join(",");

  var AD_BOX_SELECTORS = [
    "#player-ads",
    "#masthead-ad",
    "ytd-ad-slot-renderer",
    "ytd-display-ad-renderer",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-promoted-video-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-companion-slot-renderer",
    "ytd-action-companion-ad-renderer",
    "ytd-engagement-panel-section-list-renderer[target-id='engagement-panel-ads']"
  ].join(",");

  var ENFORCEMENT_SELECTOR = "ytd-enforcement-message-view-model";

  function installStyle() {
    try {
      if (document.getElementById("cn-yt-ad-style")) return;
      var style = document.createElement("style");
      style.id = "cn-yt-ad-style";
      style.setAttribute("data-cracknostu", "youtube-ads");
      style.textContent =
        HIDE_SELECTORS +
        "{display:none !important;visibility:hidden !important;}" +
        ".html5-video-player:not(.ad-showing) .ytp-ad-module{display:none !important;}" +
        "ytd-rich-item-renderer:has(ytd-ad-slot-renderer)," +
        "ytd-rich-item-renderer:has(ytd-promoted-sparkles-web-renderer)," +
        "ytd-rich-item-renderer:has(ytd-display-ad-renderer){display:none !important;}" +
        "tp-yt-paper-dialog:has(ytd-enforcement-message-view-model)," +
        "ytd-popup-container:has(ytd-enforcement-message-view-model){display:none !important;}" +
        "tp-yt-iron-overlay-backdrop.show:has(~ ytd-popup-container ytd-enforcement-message-view-model){display:none !important;}";
      (document.head || document.documentElement).appendChild(style);
    } catch (error) {
      /* yoksay */
    }
  }

  function player() {
    return document.querySelector(".html5-video-player");
  }

  function adShowing() {
    var root = player();
    return Boolean(
      root && (root.classList.contains("ad-showing") || root.classList.contains("ad-interrupting"))
    );
  }

  /** Reklam süresini sona sarar; içerik videosuna dokunmaz. */
  function finishAd() {
    if (!adShowing()) return false;
    var video = document.querySelector(".html5-main-video") || document.querySelector("video");
    if (!video) return false;
    try {
      var end = Number(video.duration);
      if (Number.isFinite(end) && end > 0 && video.currentTime < end - 0.4) {
        video.currentTime = Math.max(0, end - 0.1);
        return true;
      }
    } catch (error) {
      /* süre henüz bilinmiyorsa atla düğmesi denenir */
    }
    return false;
  }

  function pressSkip() {
    var button = document.querySelector(SKIP_SELECTORS);
    if (!button) return false;
    try {
      button.click();
      return true;
    } catch (error) {
      return false;
    }
  }

  /** Reklam/uyarı yüzünden duran oynatıcıyı devam ettirir. */
  var resumeUntil = 0;

  function resumePlayback(force) {
    var root = player();
    if (!root) return false;
    if (force) resumeUntil = Date.now() + 3000;
    var blocked =
      force ||
      Date.now() < resumeUntil ||
      root.classList.contains("ad-showing") ||
      root.classList.contains("ad-interrupting") ||
      Boolean(document.querySelector(ENFORCEMENT_SELECTOR));
    if (!blocked) return false;

    try {
      if (typeof root.playVideo === "function") root.playVideo();
    } catch (error) {
      /* oynatıcı henüz hazır değilse video.play denenir */
    }
    var video = document.querySelector(".html5-main-video") || document.querySelector("video");
    if (video && video.paused) {
      try {
        var playing = video.play();
        if (playing && typeof playing.catch === "function") {
          playing.catch(function () {
            /* kullanıcı hareketi bekleniyorsa sessizce bekle */
          });
        }
      } catch (error) {
        /* yoksay */
      }
    }
    return true;
  }

  /** Enforcement açık gölge kökünde (open shadow root) olabilir. */
  function findShadowEnforcement() {
    var found = [];
    var hosts;
    try {
      hosts = document.querySelectorAll(
        "tp-yt-paper-dialog, ytd-popup-container, ytd-enforcement-message-view-model, tp-yt-iron-overlay-backdrop"
      );
    } catch (error) {
      return found;
    }
    for (var i = 0; i < hosts.length; i += 1) {
      try {
        if (!hosts[i].shadowRoot) continue;
        var matches = hosts[i].shadowRoot.querySelectorAll(ENFORCEMENT_SELECTOR);
        for (var j = 0; j < matches.length; j += 1) found.push(matches[j]);
      } catch (error) {
        /* yoksay */
      }
    }
    return found;
  }

  function removeEnforcement() {
    var nodes = [];
    try {
      nodes = Array.prototype.slice.call(document.querySelectorAll(ENFORCEMENT_SELECTOR));
    } catch (error) {
      nodes = [];
    }
    if (!nodes.length) nodes = findShadowEnforcement();
    var removed = false;
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      var victim = node;
      try {
        var dialog = node.closest && node.closest("tp-yt-paper-dialog");
        if (dialog) victim = dialog;
        // Gölge kökü içindeyse asıl kaldırılacak öğe kökün sahibidir.
        var rootNode = node.getRootNode && node.getRootNode();
        if (rootNode && rootNode.host) {
          var hostDialog = rootNode.host.closest && rootNode.host.closest("tp-yt-paper-dialog");
          victim = hostDialog || rootNode.host;
        }
      } catch (error) {
        /* yoksay */
      }
      try {
        if (victim.parentNode) victim.parentNode.removeChild(victim);
        removed = true;
      } catch (error) {
        /* yoksay */
      }
    }
    if (removed && !document.querySelector("tp-yt-paper-dialog")) {
      // Uyarı penceresinin arkasındaki tıklama engelleyen katman da kalmasın.
      // Başka bir iletişim kutusu açıksa arka planı kaldırma.
      try {
        var backdrops = document.querySelectorAll("tp-yt-iron-overlay-backdrop.show");
        for (var j = 0; j < backdrops.length; j += 1) {
          if (backdrops[j].parentNode) backdrops[j].parentNode.removeChild(backdrops[j]);
        }
      } catch (error) {
        /* yoksay */
      }
    }
    return removed;
  }

  function removeAdBoxes() {
    var nodes;
    try {
      nodes = document.querySelectorAll(AD_BOX_SELECTORS);
    } catch (error) {
      return;
    }
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      var victim = node;
      try {
        /* Akıştaki reklam kartını boş bir kutu bırakmadan tamamen kaldır. */
        var card = node.closest && node.closest("ytd-rich-item-renderer");
        if (card) victim = card;
      } catch (error) {
        /* yoksay */
      }
      try {
        if (victim.parentNode) victim.parentNode.removeChild(victim);
      } catch (error) {
        /* yoksay */
      }
    }
  }

  function sweep() {
    installStyle();
    var enforcement = removeEnforcement();
    removeAdBoxes();
    if (adShowing()) {
      pressSkip();
      finishAd();
      // "Atlanamayan" reklamda oynatıcıyı hızlandırmak yerine yalnızca gizle.
      var overlay = document.querySelector(".ytp-ad-player-overlay-layout, .ytp-ad-player-overlay");
      if (overlay) overlay.setAttribute("data-cn-ad-hidden", "1");
      resumePlayback(true);
    } else if (enforcement) {
      // Uyarı penceresi kaldırıldıysa video duraklatılmış kalmasın.
      resumePlayback(true);
    } else {
      // Oynatıcı geçişi gecikirse kısa süre daha devam ettirmeyi dene.
      resumePlayback(false);
    }
  }

  var timer = null;
  var cleanTimer = null;

  function start() {
    installStyle();
    if (!timer) timer = setInterval(sweep, 350);
    if (!cleanTimer) cleanTimer = setInterval(cleanPlayerInitial, 1500);
  }

  try {
    var observer = new MutationObserver(function (mutations) {
      installStyle();
      if (adShowing() || document.querySelector(ENFORCEMENT_SELECTOR)) sweep();
    });
    var attach = function () {
      if (!document.documentElement) return;
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "src"]
      });
      start();
      sweep();
      cleanInitial();
    };
    if (document.documentElement) attach();
    else document.addEventListener("DOMContentLoaded", attach, { once: true });
  } catch (error) {
    start();
    sweep();
  }

  /* Oynatıcı olayları: reklam/uyarı başlar başlamaz müdahale et. */
  ["yt-navigate-finish", "yt-page-data-updated", "yt-player-updated"].forEach(function (name) {
    window.addEventListener(name, function () {
      cleanInitial();
      setTimeout(sweep, 200);
      setTimeout(sweep, 900);
    });
  });
  window.addEventListener("load", function () {
    cleanInitial();
    setTimeout(sweep, 300);
  });

  var api = {
    adShowing: adShowing,
    sweep: sweep,
    clean: clean,
    isPlayerUrl: isPlayerUrl,
    removeEnforcement: removeEnforcement,
    resume: resumePlayback
  };
  try {
    Object.defineProperty(window, "__cnYtAdsApi", {
      value: api,
      configurable: true,
      enumerable: false
    });
  } catch (error) {
    window.__cnYtAdsApi = api;
  }
})();
