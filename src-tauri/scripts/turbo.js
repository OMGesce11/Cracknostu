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

  // Başlangıç betiği sayfayı **asla** bozmaz: tüm gövde korunur.
  try {

  /**
   * Ağır/DOM işlerini ilk çizimden **sonra** çalıştırır.
   *
   * `requestIdleCallback` varsa tarayıcının boşta olduğu ana bırakır, yoksa
   * `DOMContentLoaded`, o da olmazsa `setTimeout(0)`. Amaç: hiçbir özellik
   * sayfanın ilk boyamasını (YouTube'un oynatıcı kabuğu dâhil) bekletmesin.
   */
  function later(fn) {
    function run() {
      try {
        fn();
      } catch (error) {
        /* iş sayfayı etkilemez */
      }
    }
    try {
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(run, { timeout: 900 });
        return;
      }
    } catch (error) {
      /* yoksay */
    }
    try {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", run, { once: true });
        return;
      }
    } catch (error) {
      /* yoksay */
    }
    setTimeout(run, 0);
  }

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

  /*
   * **Asla engellenmeyen** alan adları: sitelerin kendi içerik ve medya
   * API'leri. YouTube'un oynatıcısı `youtubei.googleapis.com` (JSON API),
   * `googlevideo.com` (medya), `ytimg.com` / `ggpht.com` (küçük resim) ve
   * `gstatic.com` (statik varlık) kullanır. Bu liste engel kurallarından
   * **önce** bakılır; böylece hiçbir yol deseni bu trafiği kesemez.
   */
  var PROTECTED_HOSTS = [
    "youtube.com",
    "youtube-nocookie.com",
    "youtu.be",
    "ytimg.com",
    "ggpht.com",
    "googlevideo.com",
    "googleapis.com",
    "gstatic.com",
    "googleusercontent.com",
    "gvt1.com",
    "gvt2.com"
  ];

  /*
   * Medya/CDN alan adları: HLS/DASH parçaları ve video akışları buralardan
   * gelir. Reklam CDN'i gibi görünseler bile **asla** engellenmezler; bir
   * parçayı kesmek oynatıcıyı sonsuz "hazırlanıyor" durumunda bırakır.
   */
  var MEDIA_HOSTS = [
    "cloudfront.net",
    "akamaihd.net",
    "akamaized.net",
    "akamai.net",
    "fastly.net",
    "fastlylb.net",
    "b-cdn.net",
    "cdn77.org",
    "cloudflarestream.com",
    "videodelivery.net",
    "mux.com",
    "vimeocdn.com",
    "vimeo.com",
    "jwplatform.com",
    "jwplayer.com",
    "brightcove.net",
    "ttvnw.net",
    "twitch.tv",
    "scdn.co",
    "sndcdn.com",
    "spotifycdn.com",
    "soundcloud.com",
    "dailymotion.com",
    "dmcdn.net"
  ];

  /**
   * Akış/medya dosya uzantıları: URL'nin sonuna bakılır (sorgu dizesi
   * yok sayılır). `.m3u8` (HLS manifesti), `.mpd` (DASH), `.m4s`/`.ts`
   * (parça), `.mp4`/`.webm` (dosya) hiçbir zaman engellenmez.
   */
  var MEDIA_EXT_RE = /\.(?:m3u8|mpd|m4s|m4v|mp4|webm|ogv|ogg|opus|mkv|mov|m4a|mp3|aac|flac|wav|vtt|ts|cmfv|cmfa)(?:[?#].*)?$/i;

  var HEAVY_PATHS = [
    /\/ads?\//i, /\/adserver\//i, /\/advert/i, /\/banners?\//i,
    /\/prebid/i, /\/gpt\.js/i, /\/analytics\.js/i, /\/gtag\/js/i,
    /\/collect\?/i, /\/beacon\?/i, /\/pixel\?/i, /\/track(ing)?\?/i
  ];

  /*
   * Önbelleğe alınabilir statikler: yalnızca **içerik değişimi yavaş** olan
   * türler. JavaScript (`.js`, `.mjs`) bilinçli olarak dışarıda: eski bir
   * betik kopyası, dinamik sitelerin (YouTube, X, Discord…) uygulama
   * paketini sürüm uyumsuz hâle getirip sayfayı iskelette bırakabiliyor.
   */
  var CACHEABLE_RE = /\.(?:css|woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|svg|ico)(?:[?#].*)?$/i;

  /** Uzantı → MIME: yanıt başlığı eksikse doğru türle sunulur. */
  var MIME_BY_EXT = {
    css: "text/css; charset=utf-8",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
    otf: "font/otf",
    eot: "application/vnd.ms-fontobject",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    avif: "image/avif",
    svg: "image/svg+xml",
    ico: "image/x-icon"
  };

  /** Adresten MIME tahmini (başlık `text/plain` ya da boşsa). */
  function mimeOf(url, declared) {
    var type = String(declared || "").toLowerCase();
    if (type && type.indexOf("text/plain") !== 0 && type !== "application/octet-stream") return type;
    var match = String(url || "").match(/\.([a-z0-9]+)(?:[?#].*)?$/i);
    var ext = match ? match[1].toLowerCase() : "";
    return MIME_BY_EXT[ext] || (type || "application/octet-stream");
  }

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

  /**
   * YouTube sayfası mı? YouTube reklam istekleri `cancel` edilince anti-adblock
   * uyarısı açılıyor. Bu sayfada yalnızca **ağ katmanı** serbest bırakılır;
   * yanıt `youtube_ads.js` içinde temizlenir. Diğer sitelerde engelleme sürer.
   */
  function isYoutubePage() {
    var host = hostOf(location.href);
    return (
      host === "youtube.com" ||
      host === "youtube-nocookie.com" ||
      host.slice(-12) === ".youtube.com" ||
      host.slice(-21) === ".youtube-nocookie.com"
    );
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

  /** Kaba kayıt alanı (son iki etiket): `www.youtube.com` → `youtube.com`. */
  function siteOf(host) {
    if (!host) return "";
    var parts = host.split(".");
    return parts.slice(-2).join(".");
  }

  /** İstek sayfanın kendi alanına mı gidiyor? */
  function sameSite(value) {
    var host = hostOf(value);
    var site = hostOf(location.href);
    if (!host || !site) return false;
    return siteOf(host) === siteOf(site);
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

  /** Korunan (asla engellenmeyen) bir alan adı mı? */
  function protectedHost(value) {
    var raw = String(value || "");
    var host = hostOf(raw);
    if (!host) return false;
    // 1) Akış/medya dosyası: uzantı tek başına yeterli.
    if (MEDIA_EXT_RE.test(raw)) return true;
    // 2) Medya/CDN alan adı.
    for (var m = 0; m < MEDIA_HOSTS.length; m += 1) {
      var media = MEDIA_HOSTS[m];
      if (host === media || host.slice(-(media.length + 1)) === "." + media) return true;
    }
    // 3) Site API'leri (YouTube, Google).
    for (var i = 0; i < PROTECTED_HOSTS.length; i += 1) {
      var domain = PROTECTED_HOSTS[i];
      if (host === domain || host.slice(-(domain.length + 1)) === "." + domain) return true;
    }
    return false;
  }

  /** Ağ katmanı: YouTube'da reklam isteği kesilmez (anti-adblock). */
  function shouldBlockNetwork(value) {
    if (isYoutubePage()) return false;
    return shouldBlock(value);
  }

  function shouldBlock(value) {
    if (!settings.enabled || !settings.blockHeavy) return false;
    var raw = String(value || "");
    if (!/^https?:/i.test(raw)) return false;
    // İçerik/medya API'leri hiçbir koşulda engellenmez.
    if (protectedHost(raw)) return false;

    var domain = heavyHost(raw);
    if (!domain) {
      // Yol desenleri yalnızca **üçüncü taraf** isteklerde uygulanır: sitenin
      // kendi içerik yolları (`/ads/` benzeri) yanlışlıkla kesilmez.
      if (!heavyPath(raw)) return false;
      if (sameSite(raw)) return false;
    }

    stats.blocked += 1;
    var key = domain || hostOf(raw) || "yerel";
    stats.blockedHosts[key] = (stats.blockedHosts[key] || 0) + 1;
    return true;
  }

  function isCacheable(value) {
    if (!settings.enabled || !settings.cacheAssets) return false;
    var raw = String(value || "");
    if (!/^https?:/i.test(raw)) return false;
    if (shouldBlock(raw)) return false;
    return CACHEABLE_RE.test(raw);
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

    // Önbellek okuması **asla** isteği engellemez: hata hâlinde `null` döner
    // ve çağıran ağa çıkar.
    return openCache()
      .then(function (store) {
        if (!store) return null;
        return store.match(url).then(function (response) {
          if (!response) return null;
          var at = Number(response.headers.get("x-cn-at") || 0);
          if (!at || Date.now() - at > CACHE_TTL) return null;
          var type = response.headers.get("content-type") || "";
          return response.arrayBuffer().then(function (buffer) {
            var saved = {
              body: buffer,
              at: at,
              size: buffer.byteLength,
              type: mimeOf(url, type)
            };
            memoryCache[url] = saved;
            stats.cacheHits += 1;
            stats.savedBytes += saved.size;
            return saved;
          });
        });
      })
      .catch(function () {
        return null;
      });
  }

  /** Önbellek kaydından taze bir yanıt üretir (yanlış MIME üretmez). */
  function cachedResponse(url, hit) {
    try {
      return new Response(hit.body, {
        status: 200,
        headers: { "content-type": mimeOf(url, hit.type), "x-cn-cache": "hit" }
      });
    } catch (error) {
      return null;
    }
  }

  function cachePut(url, buffer, type) {
    if (!settings.cacheAssets || !buffer) return Promise.resolve(false);
    var size = buffer.byteLength || 0;
    if (!size || size > MAX_BYTES) return Promise.resolve(false);

    var record = { body: buffer, at: Date.now(), size: size, type: mimeOf(url, type) };
    memoryCache[url] = record;

    return openCache()
      .then(function (store) {
        if (!store) return true;
        var headers = { "content-type": record.type, "x-cn-at": String(record.at) };
        return store
          .put(url, new Response(buffer, { status: 200, headers: headers }))
          .then(function () {
            return true;
          })
          .catch(function () {
            return true; // bellek kopyası yeterli
          });
      })
      .catch(function () {
        return false;
      });
  }

  /** Yanıtı arka planda önbelleğe alır; hiçbir hata çağırana sızmaz. */
  function remember(url, response) {
    try {
      if (!response || !response.ok || response.type === "opaque") return;
      var control = (response.headers.get("cache-control") || "").toLowerCase();
      if (control.indexOf("no-store") !== -1 || control.indexOf("private") !== -1) return;
      var length = Number(response.headers.get("content-length") || 0);
      if (length > MAX_BYTES) return;

      response
        .clone()
        .arrayBuffer()
        .then(function (buffer) {
          return cachePut(url, buffer, response.headers.get("content-type") || "");
        })
        .catch(function () {
          /* ikili okuma başarısız: önbelleğe alınmaz */
        });
    } catch (error) {
      /* yoksay */
    }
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

  /** Ağ çağrısı: sarmalayıcı hiçbir koşulda isteği kaybettirmez. */
  function safeFetch(input, init) {
    if (!nativeFetch) return Promise.reject(new TypeError("fetch kullanılamıyor"));
    try {
      return nativeFetch(input, init);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  if (nativeFetch) {
    window.fetch = function (input, init) {
      var url = "";
      try {
        url = typeof input === "string" ? input : input && input.url ? String(input.url) : "";
      } catch (error) {
        url = "";
      }

      var method = "GET";
      try {
        method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
      } catch (error) {
        method = "GET";
      }

      // 1) Yalnızca reklam/izleyici istekleri ağa çıkmadan reddedilir.
      if (url && shouldBlockNetwork(url)) return Promise.reject(blockedError(url));

      // 2) Önbellek yalnızca güvenli statiklerde ve **her zaman** ağa düşecek
      //    biçimde çalışır: bir aksaklık isteği asla bozmaz.
      if (method !== "GET" || !isCacheable(url)) return safeFetch(input, init);

      return Promise.resolve()
        .then(function () {
          return cacheGet(url);
        })
        .catch(function () {
          return null;
        })
        .then(function (hit) {
          if (hit) {
            var cached = cachedResponse(url, hit);
            if (cached) return cached;
          }
          return safeFetch(input, init).then(function (response) {
            // Yanıt indikten sonra **boyut nedeniyle reddetme yok**: büyük bir
            // yanıtı geri çevirmek indirmeyi geri almaz, yalnızca sayfayı
            // kilitler (dinamik sitelerin iskelette kalma nedeni buydu).
            remember(url, response);
            return response;
          });
        });
    };
  }

  if (window.XMLHttpRequest) {
    var openNative = window.XMLHttpRequest.prototype.open;
    var sendNative = window.XMLHttpRequest.prototype.send;

    try {
      window.XMLHttpRequest.prototype.open = function (method, url) {
        this.__cnTurboUrl = String(url || "");
        this.__cnTurboBlocked = shouldBlockNetwork(this.__cnTurboUrl);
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
        return sendNative.apply(this, arguments);
      };
    } catch (error) {
      /* XHR sarmalanamazsa sayfa yine çalışır */
    }
  }

  if (navigator.sendBeacon) {
    var sendBeaconNative = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (shouldBlockNetwork(url)) return false;
      return sendBeaconNative(url, data);
    };
  }

  /* ------------------------------------------------------------------ *
   * DOM: ağır reklam çerçeveleri ve büyük görseller
   * ------------------------------------------------------------------ */

  function cleanDom() {
    if (!settings.enabled || !settings.blockHeavy) return;

    // DOM müdahalesi hiçbir zaman sayfayı durdurmaz: hata yutulur.
    try {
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
    } catch (error) {
      /* yoksay */
    }
  }

  /**
   * 1,5 MB üstü kaynaklar yalnızca **sayılır**: getirildikten sonra geri
   * çevrilemezler, geri çevirmek ise medya API'lerini (YouTube) kilitler.
   * Sayaç, panelde "kazanılan veri" olarak gösterilir.
   */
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
    shouldBlock: shouldBlock,
    config: CONFIG
  };

  // DOM temizliği ve kaynak gözlemcisi **boşta** kurulur: ilk çizim beklemez.
  later(cleanDom);
  later(observeResources);

  // Sekme kapanırken sayaçlar kaybolmasın diye küçük bir özet bırakılır.
  window.addEventListener("pagehide", function () {
    try {
      window.sessionStorage.setItem(STATE_KEY, snapshot());
    } catch (error) {
      /* yoksay */
    }
  });
} catch (error) {
    /* Turbo bir aksaklıkta kendini kapatır, sayfa çalışmaya devam eder */
  }
})();
