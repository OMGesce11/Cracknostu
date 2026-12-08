/*
 * Cracknostu — Akıllı Kurtarma Ekranı (sayfa bağlamı).
 *
 * Tarayıcının "çirkin" ağ hata sayfası yerine, sayfanın üzerine Cracknostu'nun
 * kendi kurtarma ekranını çizer. Üç otomatik seçenek sunar:
 *
 *   1. Çevrimdışı Kasadan Aç        → kasa kaydı varsa `vault://` kopyası
 *   2. Web Arşivinden Getir         → Wayback Machine'in son çalışan kopyası
 *   3. Akıllı Otomatik Yeniden Dene → 3 sn'de bir hafif kontrol, sunucu
 *                                     gelince sayfa kendiliğinden açılır
 *
 * Tetikleyiciler:
 *   • sayfa `timeoutMs` (10 sn) içinde yüklenmezse                 → zaman aşımı
 *   • sunucu 502/503/504 ya da Cloudflare 52x hata sayfası dönerse → sunucu hatası
 *   • sayfa zaten bir tarayıcı ağ hatası gösteriyorsa              → ağ hatası
 *
 * Yapılandırma Rust tarafından `__CN_TURBO_CONFIG__` yerine yerleştirilir.
 */
(function () {
  "use strict";

  if (window.__cnRecovery) return;
  if (typeof location === "undefined" || typeof document === "undefined") return;
  // Alt çerçevelerde (reklam iframe'leri) kurtarma ekranı gösterilmez.
  if (typeof window.top !== "undefined" && window.top !== window.self) return;
  if (window.self !== window.top) return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  if (/(^|\.)vault\.localhost$/.test(location.hostname)) return;

  var CONFIG = __CN_TURBO_CONFIG__;

  // Başlangıç betiği sayfayı **asla** bozmaz: tüm gövde korunur.
  try {

  var SLOW_MS = 4000;
  var TIMEOUT_MS = Number(CONFIG.timeoutMs) > 0 ? Number(CONFIG.timeoutMs) : 10000;
  var RETRY_MS = Number(CONFIG.retryMs) > 0 ? Number(CONFIG.retryMs) : 3000;
  var AUTO = CONFIG.autoRecover !== false;

  var host = (function () {
    try {
      return location.hostname.replace(/^www\./, "");
    } catch (error) {
      return location.href;
    }
  })();

  // Yapılandırma sekmenin İLK adresi için hazırlanır (kasa eşleşmesi birebir
  // adrese göredir). Sayfa başka bir adrese geçtiyse kasa teklifi düşer,
  // arşiv adresi güncel adres için yeniden üretilir.
  (function refreshConfig() {
    var trim = function (value) {
      return String(value || "").replace(/\/+$/, "");
    };
    if (trim(CONFIG.siteUrl) === trim(location.href)) return;

    CONFIG.siteUrl = location.href;
    CONFIG.vaultUrl = null;
    CONFIG.archiveUrl = /^https?:\/\/([a-z0-9-]+\.)*archive\.org\//i.test(location.href)
      ? null
      : "https://web.archive.org/web/" + location.href;
  })();

  var state = {
    visible: false,
    code: "",
    attempts: 0,
    retrying: false,
    loaded: false,
    autoTarget: "",
    autoTimer: 0,
    retryTimer: 0,
    probeBusy: false
  };

  var root = null;
  var statusEl = null;
  var vaultButton = null;
  var retryButton = null;

  /* ------------------------------------------------------------------ *
   * Hata algılama
   * ------------------------------------------------------------------ */

  function detectFromText(text, isTitle) {
    var body = String(text || "").slice(0, 4000);

    if (/ERR_CONNECTION_TIMED_OUT|ERR_TIMED_OUT|zaman aşımına uğradı/i.test(body)) {
      return "ERR_CONNECTION_TIMED_OUT";
    }
    if (/ERR_NAME_NOT_RESOLVED|sunucu IP adresi bulunamadı|DNS_PROBE/i.test(body)) {
      return "ERR_NAME_NOT_RESOLVED";
    }
    if (/ERR_CONNECTION_REFUSED|ERR_CONNECTION_CLOSED|ERR_EMPTY_RESPONSE/i.test(body)) {
      return "ERR_EMPTY_RESPONSE";
    }
    if (/This site can.t be reached|Bu siteye ulaşılamıyor/i.test(body)) {
      return "ERR_CONNECTION_TIMED_OUT";
    }

    // 5xx yalnızca kısa hata sayfalarında (ya da başlıkta) güvenilirdir:
    // içerik sayfalarında geçen "502" bir hata değildir.
    if (!isTitle && body.trim().length > 900) return "";
    var match = body.match(/\b(502|503|504|520|521|522|523|524)\b/);
    if (!match) return "";
    if (isTitle) return "HTTP_" + match[1];
    if (/(error|hata|unavailable|gateway|geçidi|bakım|service)/i.test(body)) {
      return "HTTP_" + match[1];
    }
    return "";
  }

  function detectFromDocument() {
    var title = (document.title || "").slice(0, 200);
    var fromTitle = detectFromText(title, true);
    if (fromTitle) return fromTitle;

    var body = document.body;
    if (!body) return "";
    var text = (body.innerText || "").slice(0, 3000);
    // Uzun içerik: gerçek sayfa (ağır sitelerde yanlış alarm olmasın).
    if (text.trim().length > 1200) return "";
    return detectFromText(text, false);
  }

  /* ------------------------------------------------------------------ *
   * Navigasyon (test edilebilir tek nokta)
   * ------------------------------------------------------------------ */

  function navigate(url) {
    if (!url) return;
    try {
      location.assign(url);
    } catch (error) {
      location.href = url;
    }
  }

  /* ------------------------------------------------------------------ *
   * Arayüz
   * ------------------------------------------------------------------ */

  var CSS = [
    ".cn-rec{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;",
    "justify-content:center;padding:24px;background:#0b0f16;",
    "font:14px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;",
    "color:#e8eef8;-webkit-font-smoothing:antialiased}",
    ".cn-rec *{box-sizing:border-box}",
    ".cn-rec-card{width:min(560px,100%);max-height:92vh;overflow:auto;padding:22px;",
    "border-radius:14px;background:#121a26;border:1px solid #24344a;",
    "box-shadow:0 30px 80px rgba(0,0,0,.55)}",
    ".cn-rec-top{display:flex;align-items:center;gap:9px;margin-bottom:4px}",
    ".cn-rec-mark{display:grid;place-items:center;width:26px;height:26px;border-radius:7px;",
    "background:#f59e0b;color:#1a1205;font-weight:700;font-size:15px}",
    ".cn-rec h1{margin:0;font-size:15.5px;letter-spacing:.01em}",
    ".cn-rec-badge{margin-left:auto;padding:2px 7px;border-radius:999px;font-size:10.5px;",
    "font-weight:700;letter-spacing:.04em;text-transform:uppercase;",
    "background:rgba(245,158,11,.16);color:#fbbf24;border:1px solid rgba(245,158,11,.4)}",
    ".cn-rec-host{font-size:12.5px;color:#93a4bb;word-break:break-all;margin:6px 0 14px}",
    ".cn-rec-hint{margin:0 0 14px;padding:10px 12px;border-radius:9px;font-size:12px;",
    "background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.35);color:#fecaca}",
    ".cn-rec-opt{display:grid;grid-template-columns:26px 1fr auto;gap:10px;align-items:center;",
    "padding:11px 12px;margin-bottom:9px;border-radius:10px;background:#0e1620;",
    "border:1px solid #22303f}",
    ".cn-rec-opt b{font-size:12.8px}",
    ".cn-rec-opt p{margin:1px 0 0;font-size:11.5px;color:#8ea3ba}",
    ".cn-rec-num{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;",
    "background:rgba(96,165,250,.18);color:#93c5fd;font-size:11.5px;font-weight:700}",
    ".cn-rec-opt button{padding:7px 12px;border-radius:8px;border:1px solid #2f4763;",
    "background:#1a2a3d;color:#dbeafe;font:inherit;font-size:12px;font-weight:600;cursor:pointer}",
    ".cn-rec-opt button:hover:not(:disabled){background:#24405c;border-color:#3b82f6}",
    ".cn-rec-opt button:disabled{opacity:.45;cursor:not-allowed}",
    ".cn-rec-opt.is-auto{border-color:rgba(245,158,11,.55);",
    "background:rgba(245,158,11,.08)}",
    ".cn-rec-status{margin-top:6px;padding:9px 11px;border-radius:9px;font-size:12px;",
    "background:rgba(96,165,250,.1);border:1px solid rgba(96,165,250,.3);color:#bfdbfe}",
    ".cn-rec-foot{display:flex;align-items:center;gap:10px;margin-top:14px;font-size:11px;",
    "color:#7b8ca3}",
    ".cn-rec-foot button{margin-left:auto;background:transparent;border:1px solid #263445;",
    "color:#a8bacf;border-radius:7px;padding:5px 10px;font:inherit;cursor:pointer}",
    ".cn-rec-foot button:hover{border-color:#3b82f6;color:#dbeafe}"
  ].join("");

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function option(index, title, description, action, enabled, auto) {
    var row = el("div", "cn-rec-opt" + (auto ? " is-auto" : ""));
    row.setAttribute("data-cn-recovery-option", String(index));
    var num = el("span", "cn-rec-num", "⚡");
    var copy = el("div");
    copy.appendChild(el("b", "", title));
    copy.appendChild(el("p", "", description));
    var button = el("button", "", enabled ? "Aç" : "Kapalı");
    button.type = "button";
    button.disabled = !enabled;
    button.setAttribute("data-cn-recovery-action", ["vault", "archive", "retry"][index - 1]);
    if (!enabled) button.title = description;
    button.addEventListener("click", action);
    row.appendChild(num);
    row.appendChild(copy);
    row.appendChild(button);
    return { row: row, button: button };
  }

  function build() {
    var style = el("style");
    style.setAttribute("data-cn-recovery-style", "1");
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);

    root = el("div", "cn-rec");
    root.setAttribute("data-cn-recovery", "1");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");

    var card = el("div", "cn-rec-card");
    var top = el("div", "cn-rec-top");
    top.appendChild(el("span", "cn-rec-mark", "⚡"));
    top.appendChild(el("h1", "", "Cracknostu Akıllı Kurtarma Ekranı"));
    top.appendChild(el("span", "cn-rec-badge", "otomatik"));
    card.appendChild(top);
    card.appendChild(el("div", "cn-rec-host", host + " yanıt vermedi · " + (state.code || "ağ hatası")));

    var hint = el("p", "cn-rec-hint", "");
    hint.setAttribute("data-cn-recovery-hint", "1");
    hint.textContent =
      state.code === "ERR_NAME_NOT_RESOLVED"
        ? "Alan adı çözümlenemedi: site kapanmış ya da adres yanlış olabilir. Arşiv kopyasını deneyin."
        : "Sunucu 10 saniye içinde yanıt vermedi. Aşağıdaki üç yoldan biri siteyi kurtarır.";
    card.appendChild(hint);

    var vaultAvailable = Boolean(CONFIG.vaultUrl);
    var vaultAuto = AUTO && vaultAvailable;

    var vault = option(
      1,
      "1. Çevrimdışı Kasadan Aç",
      vaultAvailable
        ? "Diskteki yerel kopya anında açılır, ağ gerekmez."
        : "Bu site için kasa kaydı yok (Kasa’ya kaydedince burada görünür).",
      function () {
        stopAuto();
        openVault();
      },
      vaultAvailable,
      vaultAuto
    );
    vaultButton = vault.button;
    card.appendChild(vault.row);

    var archive = option(
      2,
      "2. Web Arşivinden (Wayback Machine) Getir",
      "Wayback Machine’deki en son çalışan kopya yüklenir.",
      function () {
        stopAuto();
        openArchive();
      },
      Boolean(CONFIG.archiveUrl),
      false
    );
    card.appendChild(archive.row);

    var retry = option(
      3,
      "3. Akıllı Otomatik Yeniden Deneme",
      "3 saniyede bir hafif kontrol; sunucu gelince sayfa kendiliğinden açılır.",
      function () {
        stopAuto();
        startRetry(true);
      },
      true,
      AUTO && !vaultAvailable
    );
    retryButton = retry.button;
    card.appendChild(retry.row);

    statusEl = el("div", "cn-rec-status", "");
    statusEl.setAttribute("data-cn-recovery-status", "1");
    statusEl.hidden = true;
    card.appendChild(statusEl);

    var foot = el("div", "cn-rec-foot");
    foot.appendChild(el("span", "", "Turbo açık · istekler yerelde süzülür"));
    var later = el("button", "", "Yine de bekleyeyim");
    later.type = "button";
    later.addEventListener("click", function () {
      stopAuto();
      hide();
    });
    foot.appendChild(later);
    card.appendChild(foot);

    root.appendChild(card);
    (document.body || document.documentElement).appendChild(root);
  }

  function setStatus(text) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.hidden = !text;
  }

  /* ------------------------------------------------------------------ *
   * Eylemler
   * ------------------------------------------------------------------ */

  function openVault() {
    if (!CONFIG.vaultUrl) return false;
    setStatus("Çevrimdışı kopya açılıyor…");
    window.__cnRecovery.navigate(CONFIG.vaultUrl);
    return true;
  }

  function openArchive() {
    if (!CONFIG.archiveUrl) return false;
    setStatus("Web Arşivi’nden en son kopya getiriliyor…");
    window.__cnRecovery.navigate(CONFIG.archiveUrl);
    return true;
  }

  /** Sunucu kendine geldi mi? (no-cors istek: yalnızca ağ hatası reddeder) */
  function probe() {
    if (typeof fetch !== "function") return Promise.resolve(false);
    if (state.probeBusy) return Promise.resolve(false);
    state.probeBusy = true;

    return fetch(location.href, { mode: "no-cors", cache: "no-store", redirect: "follow" })
      .then(function () {
        state.probeBusy = false;
        return true;
      })
      .catch(function () {
        state.probeBusy = false;
        return false;
      });
  }

  function startRetry(manual) {
    if (state.retrying) return;
    state.retrying = true;
    if (retryButton) retryButton.textContent = "Deniyor…";

    var tick = function () {
      if (!state.retrying) return;
      state.attempts += 1;
      setStatus(
        (manual ? "Akıllı yeniden deneme · " : "Otomatik kurtarma · ") +
          state.attempts +
          ". deneme · " +
          Math.round(RETRY_MS / 1000) +
          " sn aralıkla"
      );

      probe().then(function (online) {
        if (!state.retrying) return;
        if (!online) return;
        setStatus("Sunucu yanıt verdi! Sayfa yükleniyor…");
        state.retrying = false;
        window.clearInterval(state.retryTimer);
        state.retryTimer = 0;
        window.setTimeout(function () {
          window.__cnRecovery.navigate(location.href);
        }, 260);
      });
    };

    tick();
    state.retryTimer = window.setInterval(tick, RETRY_MS);
  }

  function stopRetry() {
    state.retrying = false;
    if (state.retryTimer) {
      window.clearInterval(state.retryTimer);
      state.retryTimer = 0;
    }
    if (retryButton) retryButton.textContent = "Aç";
  }

  /** Otomatik kurtarma: kasa varsa 1,5 sn sonra aç (vazgeçilebilir). */
  function startAuto() {
    if (!AUTO) return;
    if (CONFIG.vaultUrl) {
      state.autoTarget = "vault";
      setStatus("Çevrimdışı kopya 1,5 saniye içinde otomatik açılacak · vazgeçmek için “Yine de bekleyeyim”.");
      state.autoTimer = window.setTimeout(function () {
        state.autoTimer = 0;
        if (!state.visible) return;
        if (!openVault()) {
          startRetry(false);
        }
      }, 1500);
      return;
    }
    startRetry(false);
  }

  function stopAuto() {
    if (state.autoTimer) {
      window.clearTimeout(state.autoTimer);
      state.autoTimer = 0;
    }
    state.autoTarget = "";
    if (state.retrying && state.attempts >= 0) stopRetry();
  }

  /* ------------------------------------------------------------------ *
   * Göster / gizle
   * ------------------------------------------------------------------ */

  function show(code) {
    if (state.visible) return;
    state.code = code || "ERR_CONNECTION_TIMED_OUT";
    state.visible = true;
    if (!root) build();
    root.style.display = "flex";
    var badge = root.querySelector(".cn-rec-host");
    if (badge) {
      badge.textContent = host + " yanıt vermedi · " + state.code;
    }
    if (CONFIG.vaultUrl && vaultButton) {
      vaultButton.disabled = false;
      vaultButton.closest(".cn-rec-opt").className = "cn-rec-opt is-auto";
    }
    startAuto();
  }

  function hide() {
    state.visible = false;
    state.retrying = false;
    if (state.retryTimer) {
      window.clearInterval(state.retryTimer);
      state.retryTimer = 0;
    }
    if (root) root.style.display = "none";
  }

  function visible() {
    return state.visible;
  }

  window.__cnRecovery = {
    show: show,
    hide: hide,
    visible: visible,
    navigate: navigate,
    startRetry: function () {
      startRetry(true);
    },
    stopRetry: stopRetry,
    host: host,
    config: CONFIG,
    state: function () {
      return {
        visible: state.visible,
        code: state.code,
        attempts: state.attempts,
        retrying: state.retrying
      };
    }
  };

  /* ------------------------------------------------------------------ *
   * Tetikleyiciler
   * ------------------------------------------------------------------ */

  /**
   * Sayfada gerçek içerik var mı?
   *
   * Ağır siteler (YouTube, X, Discord…) `load` olayını 10 saniyeden çok sonra
   * tetikleyebilir; iskelet hâlinde **çalışan** bir sayfaya kurtarma ekranı
   * basmak sayfayı büsbütün kilitler. Bu yüzden içerik varsa beklenir.
   */
  function hasContent() {
    try {
      var body = document.body;
      if (!body) return false;
      if (body.querySelector("video, article, main, form, table, [role='main']")) return true;
      var text = (body.innerText || "").replace(/\s+/g, " ").trim();
      return text.length >= 160;
    } catch (error) {
      return false;
    }
  }

  var loadTimer = window.setTimeout(function () {
    if (state.loaded) return;
    if (hasContent()) return;
    if (document.readyState === "complete") return;
    show("ERR_CONNECTION_TIMED_OUT");
  }, TIMEOUT_MS);

  window.addEventListener("load", function () {
    state.loaded = true;
    window.clearTimeout(loadTimer);
    try {
      var detected = detectFromDocument();
      if (detected) show(detected);
    } catch (error) {
      /* algılama başarısız: sayfaya dokunulmaz */
    }
  });

  document.addEventListener("DOMContentLoaded", function () {
    // Sunucu hata sayfası erken görülebilir (502/503/504).
    try {
      var detected = detectFromDocument();
      if (detected) show(detected);
    } catch (error) {
      /* algılama başarısız: sayfaya dokunulmaz */
    }
  });
} catch (error) {
    /* kurtarma ekranı hatası sayfayı engellemez */
  }
})();
