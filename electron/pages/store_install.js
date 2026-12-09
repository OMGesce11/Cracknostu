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

  function mount() {
    if (document.getElementById(BUTTON_ID)) return true;
    var id = extensionId();
    if (!id) return false;

    injectStyles();

    var button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.dataset.extensionId = id;
    setState(button, "idle", "⚡ Cracknostu'ya İndir", "CRX");

    var anchor = installAnchor();
    if (anchor && anchor.parentElement) {
      anchor.parentElement.insertBefore(button, anchor.nextSibling);
    } else {
      button.classList.add("cn-floating");
      (document.body || document.documentElement).appendChild(button);
    }

    button.addEventListener("click", function () {
      if (typeof window.__cnCrxInstall !== "function") {
        setState(button, "error", "Köprü yok", "masaüstü gerekir");
        return;
      }
      setState(button, "busy", "İndiriliyor…", "%0");
      window.__cnCrxInstall(id);
    });

    window.addEventListener("cn:crx-progress", function (event) {
      var detail = (event && event.detail) || {};
      if (detail.id && detail.id !== id) return;
      if (detail.stage === "done") {
        setState(button, "done", "Kuruldu ✓", detail.name || "");
      } else if (detail.stage === "error") {
        setState(button, "error", "Kurulamadı", detail.label || "");
      } else {
        setState(button, "busy", detail.label || "İndiriliyor…");
      }
    });

    return true;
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

  var observer = new MutationObserver(schedule);
  try {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  } catch (error) {
    /* yok sayılır */
  }

  window.addEventListener("popstate", schedule);
  window.__cnStoreInstallMounted = mount;
})();
