/*
 * Cracknostu · uBlock Tarzı Gelişmiş Reklam & İzleyici Engelleyici
 *
 * Ağ katmanına erişim olmadığı için üç savunma hattı birlikte kullanılır:
 *
 *  1. **Görsel engelleme** — yaygın reklam/izleyici seçicileri bir stil
 *     sayfasıyla gizlenir (yerleşim kaymasın diye `display: none`).
 *  2. **Dinamik temizlik** — `MutationObserver` ile sayfaya sonradan eklenen
 *     reklam iframe'leri, 1×1 izleme pikselleri ve sponsor blokları kaldırılır.
 *  3. **Açılır pencere kalkanı** — kullanıcı etkileşimi olmadan çağrılan
 *     `window.open` engellenir (tıklama/klavye ile açılan pencereler serbest).
 *
 * Kapatılınca stil, gözlemci ve `window.open` yaması geri alınır.
 */
(function (onCleanup) {
  var ID = "cracknostu-adblock";

  // Sık kullanılan reklam/izleyici kapsayıcıları.
  var SELECTORS = [
    '[id^="google_ads"]',
    '[id^="div-gpt-ad"]',
    '[id^="aswift_"]',
    '[id*="taboola"]',
    '[class*="taboola"]',
    '[id*="outbrain"]',
    '[class*="outbrain"]',
    '[class*="sponsored-content"]',
    '[class*="ad-slot"]',
    '[class*="ad_container"]',
    '[class*="adsbygoogle"]',
    '[data-ad-slot]',
    '[data-ad-client]',
    '[aria-label="Advertisement" i]',
    '[aria-label="Reklam" i]',
    'iframe[src*="doubleclick.net"]',
    'iframe[src*="googlesyndication.com"]',
    'iframe[src*="adservice.google"]',
    'iframe[src*="taboola.com"]',
    'img[src*="/pixel?"]',
    'img[src*="facebook.com/tr"]',
    'img[src*="analytics"]'
  ];

  var CSS = SELECTORS.map(function (selector) {
    return selector + " { display: none !important; }";
  }).join("\n");

  // Sonradan eklenen düğümlerde aranan izler.
  var DYNAMIC = [
    "doubleclick.net",
    "googlesyndication.com",
    "adservice.google",
    "amazon-adsystem.com",
    "taboola.com",
    "outbrain.com",
    "criteo",
    "facebook.com/tr",
    "scorecardresearch"
  ];

  var style = null;
  var observer = null;
  var timer = null;
  var lastGesture = 0;
  var removedCount = 0;
  var originalOpen = null;

  function installStyle() {
    var root = document.documentElement;
    if (!root || document.getElementById(ID)) return;
    style = document.createElement("style");
    style.id = ID;
    style.textContent = CSS;
    (document.head || root).appendChild(style);
  }

  function looksLikeAd(node) {
    if (!node || node.nodeType !== 1) return false;

    var haystack = (node.getAttribute("src") || "") + " " + (node.getAttribute("href") || "");
    if (haystack.trim()) {
      for (var i = 0; i < DYNAMIC.length; i++) {
        if (haystack.indexOf(DYNAMIC[i]) >= 0) return true;
      }
    }

    // 1×1 izleme pikselleri.
    if (node.tagName === "IMG") {
      var width = node.getAttribute("width");
      var height = node.getAttribute("height");
      if (width === "1" && height === "1") return true;
    }

    // Reklam işaretli kapsayıcılar.
    var marker = (node.id || "") + " " + (node.className || "");
    return /\b(adsbygoogle|google_ads|div-gpt-ad|ad-slot|sponsored)\b/i.test(String(marker));
  }

  function sweep(element) {
    if (!element || element.nodeType !== 1) return;
    var candidates = element.querySelectorAll
      ? element.querySelectorAll("iframe, img, ins, script[src], div[data-ad-slot]")
      : [];

    for (var i = 0; i < candidates.length; i++) {
      if (looksLikeAd(candidates[i]) && candidates[i].parentNode) {
        candidates[i].parentNode.removeChild(candidates[i]);
        removedCount++;
      }
    }
  }

  function onMutations(records) {
    for (var i = 0; i < records.length; i++) {
      var added = records[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        sweep(added[j].parentNode || added[j]);
      }
    }
  }

  function armObserver() {
    if (typeof MutationObserver !== "function" || observer) return;
    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  // Kullanıcı etkileşimini izle: yalnızca "sessiz" açılır pencereler engellenir.
  function markGesture() {
    lastGesture = Date.now();
  }

  function installPopupGuard() {
    originalOpen = window.open;
    if (typeof originalOpen !== "function") return;

    window.open = function () {
      var recent = Date.now() - lastGesture < 1200;
      var activation = window.navigator && window.navigator.userActivation;
      var active = activation ? activation.isActive : false;
      if (!recent && !active) return null;
      return originalOpen.apply(window, arguments);
    };
  }

  function start() {
    installStyle();
    armObserver();
    installPopupGuard();
    sweep(document.body);
    // Geç yüklenen reklam ağları için kısa bir hatırlatma turu.
    timer = window.setInterval(function () {
      sweep(document.body);
    }, 2500);
  }

  function stop() {
    var node = document.getElementById(ID);
    if (node && node.parentNode) node.parentNode.removeChild(node);
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (timer) {
      window.clearInterval(timer);
      timer = null;
    }
    if (originalOpen) {
      window.open = originalOpen;
      originalOpen = null;
    }
    document.removeEventListener("pointerdown", markGesture, true);
    document.removeEventListener("keydown", markGesture, true);
  }

  document.addEventListener("pointerdown", markGesture, true);
  document.addEventListener("keydown", markGesture, true);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }

  // Teşhis: kaç düğümün temizlendiğini dışarıdan okuyabilmek için.
  window.__cnAdblock = function () {
    return removedCount;
  };

  onCleanup(stop);
})(onCleanup);
