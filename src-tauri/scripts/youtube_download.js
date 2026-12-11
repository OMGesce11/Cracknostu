/**
 * YouTube oynatıcı içi **indirici düğmesi** (⬇ İndir).
 *
 * Oynatıcının sağ alt kontrol şeridine — ayarlar ve tam ekran düğmelerinin
 * yanına — gerçek bir düğme ekler. Kalite menüsü üç seçenek sunar:
 * **1080p MP4**, **720p MP4**, **En İyi Ses MP3**. İndirmeyi yt-dlp yapar
 * (`electron/lib/ytdlp.cjs`); sayfa yalnızca DOM özniteliğiyle istek yazar,
 * uzak sayfaya hiçbir IPC/JS köprüsü açılmaz.
 *
 * Akış:
 *
 *   düğme → <html data-cn-ytdlp-request='{"quality":"1080","url":…}'>
 *     → izole dünya (tab-preload) → ana süreç (kimlik + adres doğrulanır)
 *     → yt-dlp (İndirilenler) → <html data-cn-ytdlp-progress='{"percent":…}'>
 *     → bu betik ilerleme çipini günceller
 */
(function () {
  if (window.__cnYtDlp) return;
  window.__cnYtDlp = true;

  var REQUEST_ATTR = "data-cn-ytdlp-request";
  var PROGRESS_ATTR = "data-cn-ytdlp-progress";
  var ROOT_ID = "cn-ytdlp";
  var QUALITIES = [
    { id: "1080", label: "1080p MP4", hint: "Tam çözünürlük" },
    { id: "720", label: "720p MP4", hint: "Daha küçük dosya" },
    { id: "audio", label: "En İyi Ses MP3", hint: "Yalnızca ses" }
  ];

  function isWatch() {
    try {
      // `youtu.be/<id>` ve `/embed/<id>` de oynatıcı sayfasıdır: düğme
      // yalnız `/watch` ile sınırlı kalsaydı kısa bağlantılarda görünmezdi.
      if (/(^|\.)youtu\.be$/i.test(location.hostname)) return true;
      if (/(^|\.)youtube\.com$/i.test(location.hostname)) {
        return /^\/(watch|shorts|live|embed|v)(\/|$)/.test(location.pathname);
      }
      return false;
    } catch (error) {
      return false;
    }
  }

  function css() {
    if (document.getElementById(ROOT_ID + "-style")) return;
    var style = document.createElement("style");
    style.id = ROOT_ID + "-style";
    style.textContent = [
      "#" + ROOT_ID + "{position:relative;display:inline-flex;align-items:center;height:100%;margin:0 4px}",
      "#" + ROOT_ID + " .cn-dl-btn{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 10px;border:0;border-radius:16px;",
      "background:rgba(255,255,255,.14);color:#fff;font:600 12px/1 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;",
      "cursor:pointer;letter-spacing:.01em;transition:background .15s ease,transform .12s ease;white-space:nowrap}",
      "#" + ROOT_ID + " .cn-dl-btn:hover{background:rgba(255,255,255,.26)}",
      "#" + ROOT_ID + " .cn-dl-btn:active{transform:scale(.96)}",
      "#" + ROOT_ID + " .cn-dl-btn[data-busy='1']{opacity:.85;cursor:progress}",
      "#" + ROOT_ID + " .cn-dl-menu{position:absolute;bottom:calc(100% + 8px);right:0;min-width:196px;padding:6px;border-radius:12px;",
      "background:rgba(28,28,28,.97);box-shadow:0 18px 44px rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.12);",
      "display:none;z-index:2147483000;backdrop-filter:blur(6px)}",
      "#" + ROOT_ID + " .cn-dl-menu[data-open='1']{display:block}",
      "#" + ROOT_ID + " .cn-dl-head{padding:5px 9px 7px;color:#aaa;font:600 10px/1.2 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase}",
      "#" + ROOT_ID + " .cn-dl-item{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:8px 9px;",
      "border:0;border-radius:8px;background:transparent;color:#f1f1f1;font:500 12px/1.2 system-ui,sans-serif;cursor:pointer;text-align:left}",
      "#" + ROOT_ID + " .cn-dl-item:hover{background:rgba(255,255,255,.12)}",
      "#" + ROOT_ID + " .cn-dl-item span{color:#9e9e9e;font-size:10px;font-weight:400}",
      "#" + ROOT_ID + " .cn-dl-pill{position:absolute;bottom:calc(100% + 8px);right:0;min-width:180px;padding:7px 10px;border-radius:10px;",
      "background:rgba(15,41,66,.96);color:#ddf0ff;font:600 11px/1.35 system-ui,sans-serif;box-shadow:0 10px 26px rgba(0,0,0,.4);",
      "display:none;z-index:2147483000;border:1px solid rgba(196,225,251,.25)}",
      "#" + ROOT_ID + " .cn-dl-pill[data-open='1']{display:block}",
      "#" + ROOT_ID + " .cn-dl-bar{height:3px;margin-top:6px;border-radius:2px;background:rgba(221,240,255,.2);overflow:hidden}",
      "#" + ROOT_ID + " .cn-dl-bar i{display:block;height:100%;width:0;background:#7cc4ff;transition:width .25s ease}",
      "@media (max-width:656px){#" + ROOT_ID + " .cn-dl-btn span{display:none}}"
    ].join("");
    (document.head || document.documentElement).appendChild(style);
  }

  /**
   * İndirme oku (SVG) — `innerHTML` **kullanılmaz**.
   *
   * YouTube bazı sayfalarda Trusted Types (`require-trusted-types-for
   * 'script'`) uygular; `innerHTML` ataması orada `TypeError` fırlatır ve
   * düğme hiç görünmezdi. DOM düğümleri doğrudan oluşturulur.
   */
  function arrowIcon() {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", "14");
    svg.setAttribute("height", "14");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    ["M12 3v12", "m7 10 5 5 5-5", "M5 21h14"].forEach(function (d) {
      var path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    return svg;
  }

  function build() {
    var wrap = document.createElement("div");
    wrap.id = ROOT_ID;
    wrap.setAttribute("data-cn-ytdlp", "1");

    var button = document.createElement("button");
    button.type = "button";
    button.className = "cn-dl-btn";
    button.title = "⬇ İndir (yt-dlp)";
    button.setAttribute("aria-label", "⬇ İndir");
    button.setAttribute("aria-haspopup", "menu");
    button.appendChild(arrowIcon());
    var buttonText = document.createElement("span");
    buttonText.textContent = "İndir";
    button.appendChild(buttonText);

    var menu = document.createElement("div");
    menu.className = "cn-dl-menu";
    menu.setAttribute("role", "menu");
    var head = document.createElement("div");
    head.className = "cn-dl-head";
    head.textContent = "İndirme kalitesi";
    menu.appendChild(head);

    QUALITIES.forEach(function (quality) {
      var item = document.createElement("button");
      item.type = "button";
      item.className = "cn-dl-item";
      item.setAttribute("role", "menuitem");
      item.setAttribute("data-quality", quality.id);
      var label = document.createElement("b");
      label.textContent = quality.label;
      var hint = document.createElement("span");
      hint.textContent = quality.hint;
      item.appendChild(label);
      item.appendChild(hint);
      item.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        request(quality.id, button, menu, pill);
      });
      menu.appendChild(item);
    });

    var pill = document.createElement("div");
    pill.className = "cn-dl-pill";
    pill.setAttribute("role", "status");
    var pillText = document.createElement("span");
    pillText.className = "cn-dl-text";
    pillText.textContent = "Hazırlanıyor…";
    var pillBar = document.createElement("div");
    pillBar.className = "cn-dl-bar";
    pillBar.appendChild(document.createElement("i"));
    pill.appendChild(pillText);
    pill.appendChild(pillBar);

    button.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      var open = menu.getAttribute("data-open") === "1";
      menu.setAttribute("data-open", open ? "0" : "1");
      pill.setAttribute("data-open", "0");
    });

    wrap.appendChild(button);
    wrap.appendChild(menu);
    wrap.appendChild(pill);

    document.addEventListener("click", function (event) {
      if (!wrap.contains(event.target)) menu.setAttribute("data-open", "0");
    });
    return { wrap: wrap, button: button, menu: menu, pill: pill };
  }

  function setPill(pill, text, percent, tone) {
    var label = pill.querySelector(".cn-dl-text");
    var bar = pill.querySelector(".cn-dl-bar");
    var fill = pill.querySelector(".cn-dl-bar i");
    if (label) label.textContent = text;
    pill.style.color = tone === "error" ? "#ffd2d2" : tone === "done" ? "#b9f5c9" : "#ddf0ff";
    pill.setAttribute("data-open", "1");
    if (bar) bar.style.display = typeof percent === "number" ? "block" : "none";
    if (fill && typeof percent === "number") fill.style.width = Math.max(0, Math.min(100, percent)) + "%";
  }

  var activeRequest = null;

  function request(quality, button, menu, pill) {
    var url = location.href;
    if (!isWatch()) {
      setPill(pill, "Önce bir video açın.", undefined, "error");
      return;
    }
    menu.setAttribute("data-open", "0");
    button.setAttribute("data-busy", "1");
    activeRequest = {
      quality: quality,
      url: url,
      id: "cn-" + Date.now().toString(36),
      startedAt: Date.now()
    };
    setPill(pill, "İndirme hazırlanıyor…", 0);
    try {
      var root = document.documentElement;
      root.setAttribute(REQUEST_ATTR, JSON.stringify(activeRequest));
      window.dispatchEvent(new CustomEvent("cn:ytdlp-request", { detail: activeRequest }));
      // Öznitelik aynı değerle tekrar yazılabilsin diye kısa süre sonra temizlenir.
      setTimeout(function () {
        try {
          root.removeAttribute(REQUEST_ATTR);
        } catch (error) {
          /* yoksay */
        }
      }, 800);
    } catch (error) {
      setPill(pill, "İstek gönderilemedi.", undefined, "error");
      button.removeAttribute("data-busy");
    }
  }

  function onProgress(payload) {
    var pill = document.querySelector("#" + ROOT_ID + " .cn-dl-pill");
    var button = document.querySelector("#" + ROOT_ID + " .cn-dl-btn");
    if (!pill) return;
    var data = payload || {};
    if (!activeRequest || (data.id && data.id !== activeRequest.id)) return;
    var quality = (activeRequest && activeRequest.quality) || "";
    if (data.stage === "preparing") {
      setPill(pill, quality === "audio" ? "Ses akışı hazırlanıyor…" : "Video akışı hazırlanıyor…", 0);
    } else if (data.stage === "installing") {
      setPill(pill, "yt-dlp indiriliyor… %" + Math.round(Number(data.progress) || 0), Number(data.progress) || 0);
    } else if (data.stage === "downloading") {
      var percent = Number(data.progress) || 0;
      var extra = data.speed ? " · " + data.speed : "";
      setPill(pill, "İndiriliyor %" + Math.round(percent) + extra, percent);
    } else if (data.stage === "merging") {
      setPill(pill, "Birleştiriliyor / dönüştürülüyor…", 99);
    } else if (data.stage === "done") {
      setPill(pill, "✓ İndirilenler: " + (data.name || "dosya"), 100, "done");
      if (button) button.removeAttribute("data-busy");
      activeRequest = null;
      setTimeout(function () {
        pill.setAttribute("data-open", "0");
      }, 8000);
    } else if (data.stage === "error") {
      setPill(pill, "⚠ " + (data.message || "İndirilemedi"), undefined, "error");
      if (button) button.removeAttribute("data-busy");
      activeRequest = null;
      setTimeout(function () {
        pill.setAttribute("data-open", "0");
      }, 9000);
    }
  }

  var PROGRESS_ATTR = "data-cn-ytdlp-progress";

  /** Öznitelik yolu: izole dünya CustomEvent ayrıntısını paylaşmasa da çalışır. */
  function readProgressAttribute() {
    try {
      var root = document.documentElement;
      if (!root || typeof root.getAttribute !== "function") return;
      var raw = root.getAttribute(PROGRESS_ATTR) || "";
      if (!raw) return;
      root.removeAttribute(PROGRESS_ATTR);
      onProgress(JSON.parse(raw));
    } catch (error) {
      /* geçersiz JSON yok sayılır */
    }
  }

  try {
    var observer = new MutationObserver(readProgressAttribute);
    if (document.documentElement) {
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: [PROGRESS_ATTR]
      });
    }
    readProgressAttribute();
  } catch (error) {
    /* gözlemci kurulamazsa olay yolu yine çalışır */
  }

  try {
    window.addEventListener("cn:ytdlp-progress", function (event) {
      onProgress(event.detail);
    });
    // Öznitelik yolu: CustomEvent kaçarsa (ör. izole dünya yeniden yüklendi).
    window.addEventListener("cn:ytdlp-progress-attr", function (event) {
      onProgress(event.detail);
    });
  } catch (error) {
    /* yoksay */
  }

  var mounted = null;

  function mount() {
    if (!isWatch()) {
      if (mounted && mounted.wrap.parentNode) mounted.wrap.parentNode.removeChild(mounted.wrap);
      mounted = null;
      return;
    }
    var controls = document.querySelector(".ytp-right-controls");
    if (!controls) return;
    css();
    if (mounted && controls.contains(mounted.wrap)) return;
    if (mounted && mounted.wrap.parentNode) mounted.wrap.parentNode.removeChild(mounted.wrap);
    mounted = build();
    var fullscreen = controls.querySelector(".ytp-fullscreen-button");
    var settings = controls.querySelector(".ytp-settings-button");
    if (settings && settings.nextSibling) controls.insertBefore(mounted.wrap, settings.nextSibling);
    else if (fullscreen && fullscreen.parentNode === controls) controls.insertBefore(mounted.wrap, fullscreen);
    else controls.appendChild(mounted.wrap);
  }

  function tick() {
    try {
      mount();
    } catch (error) {
      /* oynatıcı hazır değilse sonraki tur dener */
    }
  }

  var observer = null;
  try {
    observer = new MutationObserver(function () {
      if (observer.__cn) return;
      observer.__cn = true;
      setTimeout(function () {
        observer.__cn = false;
        tick();
      }, 120);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  } catch (error) {
    /* yoksay */
  }

  window.addEventListener("yt-navigate-finish", function () {
    setTimeout(tick, 250);
  });
  window.addEventListener("yt-page-data-updated", function () {
    setTimeout(tick, 250);
  });
  window.addEventListener("popstate", function () {
    setTimeout(tick, 250);
  });
  // Kullanıcı isteği: oynatıcı kontrol şeridi **her 1 saniyede** kontrol
  // edilir; YouTube DOM'u yenilese bile düğme geri gelir.
  setInterval(tick, 1000);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", tick, { once: true });
  } else {
    tick();
  }

  /* Testler için saf yüzey (sayfada davranış değiştirmez). */
  window.__cnYtDlpApi = {
    qualities: QUALITIES,
    isWatch: isWatch,
    parse: null,
    // Ana süreç `did-finish-load` / `did-navigate-in-page` sonrası düğmeyi
    // beklemeden yerleştirir; aynı betik ikinci kez enjekte edilirse yalnız
    // bu hafif yüzey çalışır (yeniden tanımlama yok).
    mount: tick,
    tick: tick,
  };
})();
