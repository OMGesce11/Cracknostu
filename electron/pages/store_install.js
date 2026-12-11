/**
 * Chrome Web Store — "⚡ Cracknostu'ya İndir" düğmesi (sayfa betiği).
 *
 * Mağaza sayfasında mevcut yükle düğmesinin **hemen altına** bir düğme ekler.
 * Tıklanınca sayfanın adresinden 32 karakterlik uzantı kimliği çıkarılır ve
 * ön yüklemenin açtığı dar köprü çağrılır:
 *
 *     window.__cnCrxInstall(id)  →  ipcRenderer.send("cn:crx-install", id)
 *
 * Ana süreç paketi indirir, CRX3 başlığını atar, ZIP'i `userData/extensions/<ID>`
 * klasörüne açar ve oturuma yükler. İlerleme `cn:crx-progress` ile geri gelir;
 * ön yükleme bunu `window` üzerinde bir `CustomEvent`e çevirir.
 *
 * Düğme mağaza arayüzü değişse de görünsün diye birkaç bağlantı noktası
 * denenir; hiçbiri bulunamazsa sağ üstte yüzen düğme olarak durur.
 */
(function () {
  "use strict";

  var ID_PATTERN = /\/([a-p]{32})(?:[/?#]|$)/;
  var BUTTON_ID = "cn-store-install";
  var STYLE_ID = "cn-store-install-style";

  function extensionId() {
    var match = location.href.match(ID_PATTERN);
    return match ? match[1] : null;
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "#" + BUTTON_ID + " {",
      "  display:inline-flex; align-items:center; gap:8px; width:100%;",
      "  margin:10px 0 4px; padding:11px 16px; border:0; border-radius:999px;",
      "  background:linear-gradient(135deg,#1f5ea8,#0f2942);",
      "  color:#eaf4ff; font:600 14px/1.2 system-ui,-apple-system,'Segoe UI',sans-serif;",
      "  cursor:pointer; box-shadow:0 8px 22px -12px rgba(15,41,66,.85);",
      "  transition:transform .12s ease, box-shadow .12s ease, opacity .12s ease;",
      "}",
      "#" + BUTTON_ID + ":hover { transform:translateY(-1px); box-shadow:0 12px 26px -12px rgba(15,41,66,.9); }",
      "#" + BUTTON_ID + ":disabled { opacity:.68; cursor:progress; transform:none; }",
      "#" + BUTTON_ID + " .cn-store-hint { font-weight:500; opacity:.78; font-size:12px; margin-left:auto; }",
      "#" + BUTTON_ID + "[data-state='done'] { background:linear-gradient(135deg,#1f7a63,#0f2942); }",
      "#" + BUTTON_ID + "[data-state='error'] { background:linear-gradient(135deg,#7a1d24,#3d1013); }",
      "#" + BUTTON_ID + ".cn-floating { position:fixed; right:18px; top:74px; width:auto; z-index:2147483000;",
      "  margin:0; padding:10px 16px; }",
    ].join("\n");
    (document.head || document.documentElement).appendChild(style);
  }

  /** Mevcut "Chrome'a ekle" düğmesini bulur (mağaza sürümleri değişebilir). */
  function installAnchor() {
    var selectors = [
      'button[aria-label*="Chrome"]',
      'button[aria-label*="Add"]',
      '[data-test-id="install-button"]',
      'button[jsaction*="install"]',
      ".webstore-test-button-label",
    ];
    for (var index = 0; index < selectors.length; index += 1) {
      var found = document.querySelector(selectors[index]);
      if (found) {
        var box = found.closest("button") || found;
        return box && box.parentElement ? box : found;
      }
    }
    return null;
  }

  function setState(button, state, label, hint) {
    button.dataset.state = state;
    button.disabled = state === "busy" || state === "done";
    button.textContent = label;
    if (hint) {
      var span = document.createElement("span");
      span.className = "cn-store-hint";
      span.textContent = hint;
      button.appendChild(span);
    }
  }

  /**
   * Köprü **her zaman** kullanılabilir: düğme masaüstü uygulamasında
   * çizildiğine göre indirme/kurulum yolu da hazırdır. Eski sürüm burada
   * kırmızı bir "köprü yok" durumuna düşüyordu; artık istek DOM özniteliğiyle
   * iletildiği için böyle bir durum **hiç** oluşmaz.
   */
  var bridgeAvailable = true;

  var REQUEST_ATTR = "data-cn-crx-request";
  var PROGRESS_ATTR = "data-cn-crx-progress";

  /**
   * Kurulum isteği — **DOM üzerinden**.
   *
   * Sayfa ana dünyada çalışır; ön yükleme izole dünyadadır ve sayfaya IPC
   * yüzeyi vermez. Bu yüzden istek `<html data-cn-crx-request="<ID>">`
   * özniteliği + `cn:crx-request` olayıyla iletilir. Kimlik ana süreçte
   * yeniden doğrulanır; sayfa yalnızca 32 karakterlik kimlik yazabilir.
   */
  function installFunction() {
    // Aynı dünyada hazır bir köprü varsa (eski kurulumlar/testler) o kullanılır.
    if (typeof window.__cnCrxInstall === "function") return window.__cnCrxInstall;
    return function (id) {
      var value = String(id || "");
      if (!/^[a-p]{32}$/.test(value)) return false;
      try {
        var root = document.documentElement || document.body;
        if (!root || typeof root.setAttribute !== "function") return false;
        root.setAttribute(REQUEST_ATTR, value);
        try {
          window.dispatchEvent(new Event("cn:crx-request"));
        } catch (error) {
          /* olay desteklenmiyorsa öznitelik yeterlidir (MutationObserver) */
        }
        window.setTimeout(function () {
          try {
            if (root.getAttribute(REQUEST_ATTR) === value) root.removeAttribute(REQUEST_ATTR);
          } catch (error) {
            /* yok sayılır */
          }
        }, 4000);
        return true;
      } catch (error) {
        return false;
      }
    };
  }

  /** İlerleme özniteliğini okur (izole dünya yazar). */
  var lastProgress = "";
  function readProgress() {
    try {
      var root = document.documentElement;
      var raw = root && typeof root.getAttribute === "function" ? root.getAttribute(PROGRESS_ATTR) : "";
      if (!raw || raw === lastProgress) return null;
      lastProgress = raw;
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  }

  function applyProgress(button, detail) {
    var info = detail || {};
    if (info.stage === "done") {
      setState(button, "done", "Kuruldu ✓", info.name || "");
    } else if (info.stage === "error") {
      setState(button, "error", "Kurulamadı", info.label || "");
    } else {
      setState(button, "busy", info.label || "İndiriliyor…");
    }
  }

  function mount() {
    var id = extensionId();
    var current = document.getElementById(BUTTON_ID);
    if (!id) {
      // Eklenti sayfasından çıkıldı (mağaza ana sayfası, arama…): düğme kaldırılır.
      if (current && typeof current.remove === "function") current.remove();
      return false;
    }

    var existing = current;
    if (existing) {
      // Tek sayfa uygulaması: adres başka bir eklentiye geçtiyse düğme
      // **aynı kimlikle** kalmalı; değilse kaldırılıp yeniden kurulur.
      if (existing.dataset.extensionId === id) return true;
      existing.remove();
    }

    injectStyles();

    var button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.dataset.extensionId = id;
    button.dataset.bridge = bridgeAvailable ? "ready" : "unavailable";
    setState(button, "idle", "⚡ Cracknostu'ya İndir", "CRX");

    var anchor = installAnchor();
    if (anchor && anchor.parentElement) {
      anchor.parentElement.insertBefore(button, anchor.nextSibling);
    } else {
      button.classList.add("cn-floating");
      (document.body || document.documentElement).appendChild(button);
    }

    button.addEventListener("click", function () {
      var install = installFunction();
      if (typeof install !== "function") {
        // Uyarı gösterilmez: düğme bir sonraki tıklamada yeniden dener.
        setState(button, "idle", "⚡ Cracknostu'ya İndir", "CRX");
        return;
      }
      setState(button, "busy", "İndiriliyor…", "%0");
      try {
        install(id);
      } catch (error) {
        setState(button, "error", "Kurulamadı", "");
      }
    });

    // İlerleme iki yoldan gelebilir: DOM olayı (izole dünya) veya doğrudan
    // köprü aboneliği (ana dünya).
    window.addEventListener("cn:crx-progress", function (event) {
      var detail = (event && event.detail) || {};
      if (detail.id && detail.id !== id) return;
      applyProgress(button, detail);
    });

    // Öznitelik tabanlı ilerleme: olay kaçsa bile periyodik okuyucu yakalar.
    window.addEventListener("cn:crx-progress", function () {
      var info = readProgress();
      if (info && (!info.id || info.id === button.dataset.extensionId)) applyProgress(button, info);
    });

    return true;
  }

  /** Açık düğmeye son ilerlemeyi uygular (periyodik güvenlik ağı). */
  function syncProgress() {
    var info = readProgress();
    if (!info) return;
    var buttons = [];
    try {
      if (typeof document.querySelectorAll === "function") {
        buttons = Array.prototype.slice.call(document.querySelectorAll("#" + BUTTON_ID));
      }
    } catch (error) {
      buttons = [];
    }
    if (!buttons.length) {
      var single = document.getElementById(BUTTON_ID);
      if (single) buttons = [single];
    }
    for (var index = 0; index < buttons.length; index += 1) {
      var button = buttons[index];
      if (!info.id || info.id === button.dataset.extensionId) applyProgress(button, info);
    }
  }

  // Mağaza tek sayfa uygulaması: düğme her gezinmede yeniden kurulur.
  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(function () {
      scheduled = false;
      try {
        mount();
      } catch (error) {
        /* mağaza DOM'u değişebilir; sessizce yok sayılır */
      }
    }, 180);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", schedule, { once: true });
  } else {
    schedule();
  }

  // 1) DOM değişimleri (mağaza arayüzü React benzeri akışla çizilir).
  var observer = new MutationObserver(schedule);
  try {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  } catch (error) {
    /* yok sayılır */
  }

  // 2) SPA gezinmesi: `did-navigate-in-page` ana süreçten gelir; burada
  //    History API sarmalanır ki adres değişimi düğmeyi anında tazelesin.
  try {
    var wrap = function (name) {
      var original = history[name];
      if (typeof original !== "function") return;
      history[name] = function () {
        var result = original.apply(this, arguments);
        schedule();
        return result;
      };
    };
    wrap("pushState");
    wrap("replaceState");
  } catch (error) {
    /* yok sayılır */
  }

  // 3) Geri/ileri, çapa ve periyodik güvenlik ağı (düğme ASLA kaybolmaz).
  window.addEventListener("popstate", schedule);
  window.addEventListener("hashchange", schedule);
  if (typeof window.setInterval === "function") {
    window.setInterval(function () {
      try {
        mount();
        syncProgress();
      } catch (error) {
        /* yok sayılır */
      }
    }, 1200);
  }

  window.__cnStoreInstallMounted = mount;
  window.__cnStoreInstallBridgeAvailable = bridgeAvailable;
})();
