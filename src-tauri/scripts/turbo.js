/*
 * Cracknostu — Akıllı Hızlandırma motoru (sayfa bağlamı).
 *
 * Rust tarafı bu betiği her sekme webview'ine "initialization script" olarak
 * enjekte eder; sayfanın kendi betiklerinden ÖNCE çalışır. Görevleri:
 *
 *   1. İstek aşamasında engelleme: reklam/izleme alan adları, reklam
 *      çerçeveleri, beacon'lar ve **aşırı büyük** kaynaklar (Content-Length >
 *      1,5 MB) daha yola çıkmadan kesilir.
 *   2. Yerel önbellek: statik bileşenler (css/js/font/görsel) Cache Storage'da
 *      tutulur, bir sonraki ziyarette ağa çıkmadan ekrana gelir.
 *   3. Ölçüm: engellenen istek, kazanılan bayt ve önbellek isabeti sayılır;
 *      Rust `window.__cnTurbo.snapshot()` ile okur.
 *   4. Metin modu: ağır görseller/betikler durdurulup yalnızca metin gösterilir
 *      ("⚡ Hızlı Okuma Moduna Geç").
 *
 * Yapılandırma Rust tarafından `__CN_TURBO_CONFIG__` yerine yerleştirilir.
 */
(function () {
  "use strict";

  if (window.__cnTurbo) return;
  if (typeof location === "undefined") return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;

  var CONFIG = __CN_TURBO_CONFIG__;

  var MAX_BYTES = 1500000;
  var CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
  var CACHE_NAME = "cracknostu-turbo-v1";
  var STATE_KEY = "__cn_turbo_state__";

  var settings = {
    enabled: CONFIG.enabled !== false,
    blockHeavy: CONFIG.blockHeavy !== false,
    cacheAssets: CONFIG.cacheAssets !== false,
    textMode: false
  };

  // Turbo kapalıysa hiçbir isteğe dokunulmaz; yalnızca sessiz bir yüzey kalır
  // (Rust sayaçları okumaya devam edebilsin).
  if (!settings.enabled) {
    window.__cnTurbo = {
      snapshot: function () {
        return JSON.stringify({
          blocked: 0,
          heavyBlocked: 0,
          cacheHits: 0,
          savedBytes: 0,
          textMode: false,
          site: "",
          enabled: false,
          topHosts: []
        });
      },
      configure: function (next) {
        if (next && next.enabled) {
          try {
            location.reload();
          } catch (error) {
            /* yoksay */
          }
        }
      },
      clearCache: function () {
        return 0;
      },
      textMode: function () {
        return false;
      },
      isTextMode: function () {
        return false;
      },
      config: CONFIG
    };
    return;
  }

  /* ------------------------------------------------------------------ *
   * Engelleme listeleri
   * ------------------------------------------------------------------ */

  var HEAVY_HOSTS = [
    "doubleclick.net", "googlesyndication.com", "googleadservices.com",
    "adservice.google.com", "amazon-adsystem.com", "adnxs.com", "adsrvr.org",
    "rubiconproject.com", "pubmatic.com", "openx.net", "criteo.com",
    "criteo.net", "taboola.com", "outbrain.com", "zedo.com", "adform.net",
    "smartadserver.com", "moatads.com", "media.net", "propellerads.com",
    "popads.net", "revcontent.com", "mgid.com", "adroll.com", "gumgum.com",
    "sizmek.com", "google-analytics.com", "googletagmanager.com",
    "scorecardresearch.com", "quantserve.com", "hotjar.com", "hotjar.io",
    "mixpanel.com", "segment.com", "segment.io", "amplitude.com",
    "fullstory.com", "mouseflow.com", "crazyegg.com", "clarity.ms",
    "connect.facebook.net", "analytics.tiktok.com", "analytics.twitter.com",
    "bat.bing.com", "intercom.io", "logrocket.io", "logrocket.com",
    "smartlook.com", "mc.yandex.ru", "demdex.net", "omtrdc.net", "2o7.net",
    "bluekai.com", "exelator.com", "tapad.com"
  ];

  var HEAVY_PATHS = [
    /\/ads?\//i, /\/adserver\//i, /\/advert/i, /\/banners?\//i,
    /\/prebid/i, /\/gpt\.js/i, /\/analytics\.js/i, /\/gtag\/js/i,
    /\/collect\?/i, /\/beacon\?/i, /\/pixel\?/i, /\/track(ing)?\?/i
  ];

  var ASSET_RE = /\.(?:css|js|mjs|woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|svg|ico)(?:[?#].*)?$/i;

  var stats = {
    blocked: 0,
    heavyBlocked: 0,
    cacheHits: 0,
    savedBytes: 0,
    blockedHosts: {}
  };

  /* ------------------------------------------------------------------ *
   * Yardımcılar
   * ------------------------------------------------------------------ */

  function hostOf(value) {
    try {
      return new URL(String(value), location.href).hostname.toLowerCase().replace(/^www\./, "");
    } catch (error) {
      return "";
    }
  }

  function heavyHost(value) {
    var host = hostOf(value);
    if (!host) return "";
    for (var i = 0; i < HEAVY_HOSTS.length; i += 1) {
      var domain = HEAVY_HOSTS[i];
      if (host === domain || host.slice(-(domain.length + 1)) === "." + domain) return domain;
    }
    return "";
  }

  function heavyPath(value) {
    try {
      var parsed = new URL(String(value), location.href);
      var target = parsed.pathname + parsed.search;
      for (var i = 0; i < HEAVY_PATHS.length; i += 1) {
        if (HEAVY_PATHS[i].test(target)) return true;
      }
    } catch (error) {
      /* yoksay */
    }
    return false;
  }

  /** İstek engellenmeli mi? Engellenirse sayaç artar. */
  function shouldBlock(value) {
    if (!settings.enabled || !settings.blockHeavy) return false;
    var raw = String(value || "");
    if (!/^https?:/i.test(raw)) return false;

    var domain = heavyHost(raw);
    if (!domain && !heavyPath(raw)) return false;

    stats.blocked += 1;
    var key = domain || hostOf(raw) || "yerel";
    stats.blockedHosts[key] = (stats.blockedHosts[key] || 0) + 1;
    return true;
  }

  function isAsset(value) {
    if (!settings.enabled || !settings.cacheAssets) return false;
    var raw = String(value || "");
    if (!/^https?:/i.test(raw)) return false;
    return ASSET_RE.test(raw);
  }

  function blockedError(url) {
    var error = new Error("Cracknostu Turbo: istek engellendi (" + url + ")");
    error.name = "CNTurboBlocked";
    error.code = "CN_TURBO_BLOCKED";
    return error;
  }

  /* ------------------------------------------------------------------ *
   * Yerel önbellek (Cache Storage, yoksa bellek)
   * ------------------------------------------------------------------ */

  var memoryCache = Object.create(null);
  var cacheStore = null;

  function openCache() {
    if (!settings.cacheAssets) return Promise.resolve(null);
    if (cacheStore) return Promise.resolve(cacheStore);
    if (typeof caches === "undefined" || !caches.open) return Promise.resolve(null);
    return caches
      .open(CACHE_NAME)
      .then(function (store) {
        cacheStore = store;
        return store;
      })
      .catch(function () {
        return null;
      });
  }

  function cacheGet(url) {
    var memory = memoryCache[url];
    if (memory && Date.now() - memory.at < CACHE_TTL) {
      stats.cacheHits += 1;
      stats.savedBytes += memory.size || 0;
      return Promise.resolve(memory);
    }

    return openCache().then(function (store) {
      if (!store) return null;
      return store.match(url).then(function (response) {
        if (!response) return null;
        var at = Number(response.headers.get("x-cn-at") || 0);
        if (!at || Date.now() - at > CACHE_TTL) return null;
        return response
          .clone()
          .text()
          .then(function (body) {
            var saved = { body: body, at: at, size: body.length, type: response.headers.get("content-type") || "" };
            memoryCache[url] = saved;
            stats.cacheHits += 1;
            stats.savedBytes += saved.size;
            return saved;
          });
      });
    });
  }

  function cachePut(url, body, type) {
    if (!settings.cacheAssets || !body || body.length > MAX_BYTES) return Promise.resolve(false);
    var record = { body: body, at: Date.now(), size: body.length, type: type || "" };
    memoryCache[url] = record;

    return openCache().then(function (store) {
      if (!store) return true;
      var headers = { "content-type": record.type || "text/plain", "x-cn-at": String(record.at) };
      return store
        .put(url, new Response(body, { status: 200, headers: headers }))
        .then(function () {
          return true;
        })
        .catch(function () {
          return true; // bellek kopyası yeterli
        });
    });
  }

  function clearCache() {
    var removed = Object.keys(memoryCache).length;
    memoryCache = Object.create(null);
    cacheStore = null;
    // Silme arka planda sürer; Rust senkron sayı okur.
    if (typeof caches !== "undefined" && caches.delete) {
      caches.delete(CACHE_NAME).catch(function () {
        /* yoksay */
      });
    }
    return removed;
  }

  /* ------------------------------------------------------------------ *
   * fetch / XHR sarmalayıcıları
   * ------------------------------------------------------------------ */

  var nativeFetch = typeof window.fetch === "function" ? window.fetch.bind(window) : null;

  if (nativeFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : input && input.url ? input.url : "";
      var method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
      var cacheable = method === "GET" && isAsset(url);

      if (shouldBlock(url)) return Promise.reject(blockedError(url));

      if (cacheable) {
        return cacheGet(url).then(function (hit) {
          if (hit) {
            return new Response(hit.body, {
              status: 200,
              headers: { "content-type": hit.type || "text/plain", "x-cn-cache": "hit" }
            });
          }
          return nativeFetch(input, init).then(function (response) {
            var length = Number(response.headers.get("content-length") || 0);
            if (length > MAX_BYTES) {
              stats.blocked += 1;
              stats.heavyBlocked += 1;
              return Promise.reject(blockedError(url));
            }
            response
              .clone()
              .text()
              .then(function (body) {
                return cachePut(url, body, response.headers.get("content-type") || "");
              })
              .catch(function () {});
            return response;
          });
        });
      }

      return nativeFetch(input, init).then(function (response) {
        var length = Number(response.headers.get("content-length") || 0);
        if (length > MAX_BYTES) {
          stats.blocked += 1;
          stats.heavyBlocked += 1;
          return Promise.reject(blockedError(url));
        }
        return response;
      });
    };
  }

  if (window.XMLHttpRequest) {
    var openNative = window.XMLHttpRequest.prototype.open;
    var sendNative = window.XMLHttpRequest.prototype.send;

    window.XMLHttpRequest.prototype.open = function (method, url) {
      this.__cnTurboUrl = String(url || "");
      this.__cnTurboBlocked = shouldBlock(this.__cnTurboUrl);
      return openNative.apply(this, arguments);
    };

    window.XMLHttpRequest.prototype.send = function () {
      if (this.__cnTurboBlocked) {
        try {
          this.abort();
        } catch (error) {
          /* yoksay */
        }
        return undefined;
      }
      var xhr = this;
      xhr.addEventListener("readystatechange", function () {
        if (xhr.readyState !== 2) return;
        var length = Number(xhr.getResponseHeader("content-length") || 0);
        if (length > MAX_BYTES) {
          stats.blocked += 1;
          stats.heavyBlocked += 1;
          try {
            xhr.abort();
          } catch (error) {
            /* yoksay */
          }
        }
      });
      return sendNative.apply(this, arguments);
    };
  }

  if (navigator.sendBeacon) {
    var sendBeaconNative = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (shouldBlock(url)) return false;
      return sendBeaconNative(url, data);
    };
  }

  /* ------------------------------------------------------------------ *
   * DOM: ağır reklam çerçeveleri ve büyük görseller
   * ------------------------------------------------------------------ */

  function cleanDom() {
    if (!settings.enabled || !settings.blockHeavy) return;

    var frames = document.querySelectorAll("iframe[src], frame[src]");
    for (var i = 0; i < frames.length; i += 1) {
      var frame = frames[i];
      if (!shouldBlock(frame.src)) continue;
      frame.setAttribute("data-cn-blocked", "1");
      frame.remove();
    }

    var scripts = document.querySelectorAll("script[src]");
    for (var s = 0; s < scripts.length; s += 1) {
      var script = scripts[s];
      if (!shouldBlock(script.src)) continue;
      script.setAttribute("data-cn-blocked", "1");
      script.remove();
    }

    // Görseller: görünmeyen alttaki görseller tembel yüklenir.
    var images = document.querySelectorAll("img:not([loading])");
    for (var k = 0; k < images.length; k += 1) {
      images[k].setAttribute("loading", "lazy");
      images[k].setAttribute("decoding", "async");
    }
  }

  /** 1,5 MB üstü kaynakları hatırla: bir sonraki istekte engellenir. */
  var oversized = Object.create(null);

  function observeResources() {
    if (typeof PerformanceObserver === "undefined") return;
    try {
      var observer = new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (entry) {
          if (!entry || !entry.name) return;
          var size = Number(entry.transferSize || entry.decodedBodySize || 0);
          if (size <= MAX_BYTES) return;
          if (oversized[entry.name]) return;
          oversized[entry.name] = true;
          stats.blocked += 1;
          stats.heavyBlocked += 1;
          stats.savedBytes += size;
        });
      });
      observer.observe({ type: "resource", buffered: true });
    } catch (error) {
      /* eski motor: sessiz */
    }
  }

  /* ------------------------------------------------------------------ *
   * Metin modu (kural 3)
   * ------------------------------------------------------------------ */

  var TEXT_MODE_CSS =
    "html[data-cn-text-mode] img,html[data-cn-text-mode] picture," +
    "html[data-cn-text-mode] video,html[data-cn-text-mode] iframe," +
    "html[data-cn-text-mode] canvas,html[data-cn-text-mode] object," +
    "html[data-cn-text-mode] embed,html[data-cn-text-mode] svg{" +
    "display:none !important}" +
    "html[data-cn-text-mode] body{background:#fbfaf6 !important;color:#16202c !important;" +
    "max-width:46rem !important;margin:0 auto !important;padding:1.6rem 1.2rem 4rem !important;" +
    "font:400 18px/1.75 Georgia,'Times New Roman',serif !important}" +
    "html[data-cn-text-mode] *{background-image:none !important;" +
    "box-shadow:none !important;animation:none !important;transition:none !important}" +
    "html[data-cn-text-mode] a{color:#0b5cad !important;text-decoration:underline}" +
    "html[data-cn-text-mode] h1,html[data-cn-text-mode] h2,html[data-cn-text-mode] h3{" +
    "font-family:inherit !important;line-height:1.3 !important;margin:1.2em 0 .5em !important}";

  function textMode() {
    if (settings.textMode) return true;
    settings.textMode = true;

    // Bekleyen ağır istekleri durdur.
    try {
      window.stop();
    } catch (error) {
      /* yoksay */
    }

    var style = document.createElement("style");
    style.setAttribute("data-cn-text-mode-style", "1");
    style.textContent = TEXT_MODE_CSS;
    (document.head || document.documentElement).appendChild(style);

    var heavy = document.querySelectorAll("img, picture, video, iframe, canvas, object, embed, svg");
    for (var i = 0; i < heavy.length; i += 1) {
      heavy[i].setAttribute("data-cn-skipped", "1");
      heavy[i].remove();
    }

    var lazy = document.querySelectorAll("link[rel='preload'], link[rel='prefetch'], link[as='script']");
    for (var l = 0; l < lazy.length; l += 1) lazy[l].remove();

    document.documentElement.setAttribute("data-cn-text-mode", "1");
    stats.textMode = true;
    return true;
  }

  /* ------------------------------------------------------------------ *
   * Dışa açık yüzey (Rust eval ile okur)
   * ------------------------------------------------------------------ */

  function snapshot() {
    return JSON.stringify({
      blocked: stats.blocked,
      heavyBlocked: stats.heavyBlocked,
      cacheHits: stats.cacheHits,
      savedBytes: stats.savedBytes,
      textMode: !!settings.textMode,
      site: hostOf(location.href),
      enabled: !!settings.enabled,
      topHosts: Object.keys(stats.blockedHosts).slice(0, 5)
    });
  }

  function configure(next) {
    if (!next) return snapshot();
    if (typeof next.enabled === "boolean") settings.enabled = next.enabled;
    if (typeof next.blockHeavy === "boolean") settings.blockHeavy = next.blockHeavy;
    if (typeof next.cacheAssets === "boolean") settings.cacheAssets = next.cacheAssets;
    if (!settings.cacheAssets) {
      memoryCache = Object.create(null);
    }
    return snapshot();
  }

  window.__cnTurbo = {
    snapshot: snapshot,
    configure: configure,
    clearCache: clearCache,
    textMode: textMode,
    isTextMode: function () {
      return !!settings.textMode;
    },
    shouldBlock: function (url) {
      return heavyHost(url) !== "" || heavyPath(url);
    },
    config: CONFIG
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", cleanDom, { once: true });
  } else {
    cleanDom();
  }

  observeResources();

  // Sekme kapanırken sayaçlar kaybolmasın diye küçük bir özet bırakılır.
  window.addEventListener("pagehide", function () {
    try {
      window.sessionStorage.setItem(STATE_KEY, snapshot());
    } catch (error) {
      /* yoksay */
    }
  });
})();
