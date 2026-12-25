"use strict";

/**
 * Çoklu sekme motoru — **gerçek Chromium** (`WebContentsView`).
 *
 * Mimari: pencerenin kendi `webContents`'i yalnızca arayüzü çizer. Her sekme,
 * `window.contentView.addChildView` ile eklenen ayrı bir `WebContentsView`
 * içinde açılır ve arayüzün gönderdiği panel dikdörtgenine yerleşir. Bu yüzden:
 *
 *  • Sayfalar gerçek bir tarayıcı gibi çalışır (X-Frame-Options/CSP engeli yok,
 *    çerez/oturum paylaşılır, YouTube ve Chrome Web Store sorunsuz açılır).
 *  • Bölünmüş ekran doğal olarak desteklenir: aynı anda birden çok panel.
 *  • Panel geometrisi **güvenli alana** kırpılır (`topInset`): araç çubuğu
 *    hiçbir koşulda örtülmez, sayfa tam olarak adres çubuğunun bittiği
 *    çizgiden başlar ve pencereyi boşluksuz doldurur.
 *
 * Belge başı betikleri (`shield_guard`, zapper, düzenleyici, bul, temiz okuma,
 * imleçler, turbo, kurtarma) `tab-preload.cjs` üzerinden enjekte edilir.
 */

const { WebContentsView } = require("electron");
const { hardenWebRTC } = require("./tor.cjs");

const { delay } = require("./util.cjs");
const tabMetrics = require("./tabmetrics.cjs");

/** Uykuya alınmadan önce oynatma durumunu ve kaydırma konumunu okur. */
const SLEEP_PROBE = `JSON.stringify({
  playing: (function () {
    if (navigator.mediaSession && navigator.mediaSession.playbackState === 'playing') return true;
    var media = document.querySelectorAll('video, audio');
    for (var i = 0; i < media.length; i += 1) {
      var item = media[i];
      if (!item.paused && !item.ended) return true;
    }
    return false;
  })(),
  dirty: (function () {
    var fields = document.querySelectorAll('input:not([type=hidden]), textarea, select');
    for (var i = 0; i < fields.length; i++) {
      var el = fields[i];
      if (el.tagName === 'SELECT') {
        var hasDefault = Array.from(el.options).some(function (option) { return option.defaultSelected; });
        for (var j = 0; j < el.options.length; j++) {
          var expected = el.options[j].defaultSelected || (!hasDefault && !el.multiple && j === 0);
          if (el.options[j].selected !== expected) return true;
        }
      } else if ((el.type === 'checkbox' || el.type === 'radio') ? el.checked !== el.defaultChecked : el.value !== el.defaultValue) return true;
    }
    return Array.from(document.querySelectorAll('[contenteditable="true"]')).some(function (el) { return !!el.textContent.trim(); });
  })(),
  y: (window.scrollY || window.pageYOffset || 0)
})`;

/** Bağlantı hatası kodunu kurtarma ekranının beklediği biçime çevirir. */
function failureCode(errorCode, errorDescription) {
  const description = String(errorDescription || "");
  if (/TIMED_OUT/i.test(description)) return "ERR_CONNECTION_TIMED_OUT";
  if (/NAME_NOT_RESOLVED|NAME_RESOLUTION/i.test(description)) return "ERR_NAME_NOT_RESOLVED";
  if (errorCode === -106) return "ERR_INTERNET_DISCONNECTED";
  return `ERR_FAILED_${Math.abs(Number(errorCode) || 0)}`;
}

/**
 * @param {object} options
 * @param {import('electron').BrowserWindow} options.win Arayüz penceresi.
 * @param {import('electron').Session} options.session Sekmelerin ortak oturumu.
 * @param {(url: string) => object} options.bundleFor URL'ye özel enjeksiyon paketi.
 * @param {(event: string, payload: unknown) => void} options.emit Arayüze olay.
 * @param {object} options.hooks `{ parseUrlInput, clampPaneArea, addressFor,
 *   isMalwareHost, isVaultUrl, extensionsApply, turbo, vault, shortcutFor,
 *   onShortcut }`.
 */
function createTabManager({
  win,
  session,
  bundleFor,
  emit,
  hooks,
  shellView = null,
  tabPreloadPath,
  autoRecoverFor = () => ({ enabled: false, retryMs: 3000 }),
  turboEnabledFor = () => true,
  torWindow = false,
}) {
  /** label → { view, url, title, loading, attached } */
  const views = new Map();
  /** Uyuyan sekmeler: label → { url, title, offset } */
  const sleeping = new Map();
  const mutedTabs = new Set();
  /** Sekme başına son adres (adres çubuğu filtresi için). */
  const lastAddress = new Map();
  let lastRequest = null;
  let overlayOnTop = false;
  let activeLabel = null;

  function show(entry, visible) {
    if (entry.visible === visible) return;
    entry.visible = visible;
    entry.view.setVisible(visible);
  }

  function place(entry, area) {
    const old = entry.bounds;
    if (old && ["x", "y", "width", "height"].every((key) => old[key] === area[key])) return;
    entry.bounds = { ...area };
    entry.view.setBounds(area);
  }

  /** Sayfa görünürlüğünden bağımsız: yalnızca kabuk ekranlarında medya molası. */
  function suspendMedia(entry, suspended, force = false) {
    if (!force && entry.mediaSuspended === suspended) return;
    const wc = entry.view.webContents;
    if (wc.isDestroyed()) return;
    if (suspended && !entry.mediaSuspended) {
      entry.wasMuted = Boolean(wc.isAudioMuted?.());
      wc.setAudioMuted?.(true); // IPC/iframe tamamlanana kadar dahi ses sızmaz.
    }
    entry.mediaSuspended = suspended;
    const code = `${hooks.mediaPauseScript || ""}; window.__cnMediaPause && window.__cnMediaPause.setSuspended(${Boolean(suspended)})`;
    entry.mediaQueue = (entry.mediaQueue || Promise.resolve()).catch(() => {}).then(async () => {
      if (wc.isDestroyed()) return;
      const frames = wc.mainFrame?.framesInSubtree;
      if (Array.isArray(frames) && frames.length) {
        await Promise.allSettled(frames.map((frame) => frame.executeJavaScript(code, true)));
      } else {
        await wc.executeJavaScript(code, true).catch(() => {});
      }
      if (!entry.mediaSuspended && !wc.isDestroyed()) wc.setAudioMuted?.(entry.wasMuted || false);
    });
  }

  /** Sayfalar canlı kalır; yalnızca saydam arayüz görünümü üste alınır. */
  function overlay(open) {
    if (!shellView || overlayOnTop === open || win.isDestroyed()) return;
    overlayOnTop = open;
    const count = win.contentView.children?.length || views.size + 1;
    win.contentView.addChildView(shellView, open ? Math.max(0, count - 1) : 0);
  }

  /* ---------------- yardımcılar ---------------- */

  function viewOf(label) {
    return views.get(label) || null;
  }

  function webContentsOf(label) {
    const entry = views.get(label);
    return entry ? entry.view.webContents : null;
  }

  /**
   * Yükleme göstergesini **kesin** olarak kapatır.
   *
   * `did-stop-loading`, `did-finish-load` ve `did-navigate-in-page` olayları
   * aynı yardımcıyı kullanır; SPA geçişlerinde (YouTube Shorts kaydırma,
   * History API) `did-finish-load` bir daha tetiklenmediği için spinner
   * sonsuza dönüyordu. Ayrıca 8 sn'lik güvenlik ağı vardır.
   */
  function settle(label, entry, url, title) {
    if (entry.watchdog) {
      clearTimeout(entry.watchdog);
      entry.watchdog = null;
    }
    if (!entry.loading) {
      // Zaten durmuşsa yalnız adres/başlık güncellenir (gereksiz yayın yok).
      if (url && url !== entry.url) {
        entry.url = url;
        safeSend(label, "loaded", url, title || entry.title);
      }
      return;
    }
    entry.loading = false;
    entry.url = url || entry.url;
    safeSend(label, "loaded", entry.url, title || entry.title);
  }

  /** Yükleme başladı: önceki sayaç sıfırlanır, 8 sn'lik güvenlik ağı kurulur. */
  function markLoading(label, entry, url, title) {
    if (entry.watchdog) clearTimeout(entry.watchdog);
    // Güvenlik ağı: ağ askıda kalsa/sayfa olay yaymasa da spinner durur.
    entry.watchdog = setTimeout(() => {
      const current = views.get(label);
      if (!current || !current.loading) return;
      settle(label, current, current.url, current.title);
      try {
        current.view.webContents.stop?.();
      } catch {
        /* yoksay */
      }
    }, 8000);
    entry.loading = true;
    safeSend(label, "loading", url, title);
  }

  function safeSend(label, kind, url, title) {
    emit("tab-event", {
      label,
      kind,
      url: url || "",
      title: title || "",
    });
  }

  async function evaluate(label, code, timeoutMs = 1200) {
    const webContents = webContentsOf(label);
    if (!webContents || webContents.isDestroyed()) return null;
    try {
      const result = await Promise.race([
        webContents.executeJavaScript(code, true),
        delay(timeoutMs).then(() => "__cn_timeout__"),
      ]);
      return result === "__cn_timeout__" ? null : result;
    } catch {
      return null;
    }
  }

  /** Sayfadan JSON okuyan yardımcı (Rust `eval_json` karşılığı). */
  async function evalJson(label, code, timeoutMs = 1200) {
    const raw = await evaluate(label, code, timeoutMs);
    if (raw === null || raw === undefined) return null;
    if (typeof raw === "object") return raw;

    const text = String(raw);
    const trimmed = text.trim();
    if (!trimmed || trimmed === "null" || trimmed === "undefined") return null;

    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "string") {
        try {
          return JSON.parse(parsed);
        } catch {
          return parsed;
        }
      }
      return parsed;
    } catch {
      return trimmed;
    }
  }

  /* ---------------- gezinme ---------------- */

  function shouldBlockNavigation(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return { block: true, kind: "blocked" };
    }

    // Yalnızca gerçek dış gezinmeler denetlenir.
    const scheme = parsed.protocol.replace(/:$/, "");
    const allowed =
      scheme === "http" ||
      scheme === "https" ||
      scheme === "about" ||
      scheme === "data" ||
      scheme === "blob" ||
      hooks.isVaultUrl(url) || hooks.isExtensionUrl?.(url);

    // Çevrimdışı kasa adresi bir web adresidir; engellenmez.
    if (!allowed) return { block: true, kind: "blocked" };

    if ((scheme === "http" || scheme === "https") && hooks.isMalwareHost(parsed.hostname)) {
      return { block: true, kind: "shield" };
    }

    return { block: false };
  }

  /**
   * HTML5 tam ekran (video) — Chrome'da olduğu gibi.
   *
   * Sayfa `requestFullscreen()` çağırdığında Chromium `enter-html-full-screen`
   * yayar: pencere çerçevesiz tam ekrana alınır ve arayüze
   * `html-fullscreen-change` gider (React tüm çubukları gizler).
   * `ESC` ya da sayfanın kendisi tam ekrandan çıktığında
   * `leave-html-full-screen` yayılır ve çubuklar anında geri gelir.
   */
  function setHtmlFullscreen(label, entry, on) {
    if (!entry || entry.htmlFullscreen === on) return;
    entry.htmlFullscreen = on;
    emit("html-fullscreen-change", { label, fullscreen: on });
    try {
      hooks.onHtmlFullscreen?.(label, on);
    } catch {
      /* pencere kapanmış olabilir */
    }
  }

  function attachHtmlFullscreen(label, entry) {
    const webContents = entry.view.webContents;

    webContents.on("enter-html-full-screen", () => setHtmlFullscreen(label, entry, true));
    webContents.on("leave-html-full-screen", () => setHtmlFullscreen(label, entry, false));

    // Sekme kapanırken/pencere kapanırken tam ekranda kalınmasın.
    webContents.once("destroyed", () => {
      if (entry.htmlFullscreen) setHtmlFullscreen(label, entry, false);
    });
  }

  function attachNavigation(label, entry) {
    const webContents = entry.view.webContents;

    webContents.on("did-start-navigation", (_event, url, _inPlace, isMainFrame) => {
      if (!isMainFrame) return;
      if (hooks.isVaultUrl(url)) {
        entry.url = url;
        safeSend(label, "navigate", url, entry.title);
        safeSend(label, "loading", url, entry.title);
        return;
      }

      const address = hooks.addressFor(url, lastAddress.get(label));
      if (address) {
        lastAddress.set(label, address);
        entry.url = address;
        safeSend(label, "navigate", address, entry.title);
      }
      // Yeni sayfa: eski kare artık yanlış içerik gösterirdi.
      markLoading(label, entry, url, entry.title);
    });

    webContents.on("did-finish-load", () => {
      settle(label, entry, webContents.getURL(), entry.title);

      // Uykudan dönen sekme: kaydırma konumu geri yüklenir.
      const stored = sleeping.get(label);
      if (stored && Number.isFinite(stored.offset) && stored.offset > 0) {
        webContents
          .executeJavaScript(`window.scrollTo(0, ${Math.round(stored.offset)})`, true)
          .catch(() => {});
      }
      sleeping.delete(label);
      if (entry.mediaSuspended) suspendMedia(entry, true, true);
    });

    // Ağ durdu: yükleme **kesin** biter (çerçeve/alt kaynak olsa da).
    webContents.on("did-stop-loading", () => {
      const address = hooks.addressFor(webContents.getURL(), lastAddress.get(label));
      if (address) lastAddress.set(label, address);
      settle(label, entry, address || entry.url, webContents.getTitle?.() || entry.title);
      if (entry.mediaSuspended) suspendMedia(entry, true, true);
    });

    // SPA geçişi (YouTube Shorts kaydırma, History API): yeni belge yüklenmez
    // ama sekme "yükleniyor" görünmemeli.
    webContents.on("did-navigate-in-page", (_event, url, isMainFrame) => {
      if (!isMainFrame) return;
      const address = hooks.addressFor(url, lastAddress.get(label));
      if (address) {
        lastAddress.set(label, address);
        safeSend(label, "navigate", address, entry.title);
      }
      settle(label, entry, address || entry.url, entry.title);
    });

    webContents.on("did-frame-finish-load", () => {
      if (entry.mediaSuspended) suspendMedia(entry, true, true);
    });
    webContents.on("focus", () => {
      activeLabel = label;
      hooks.onTabSelected?.(webContents, label);
      safeSend(label, "focus", entry.url, entry.title);
    });

    webContents.on("page-title-updated", (_event, title) => {
      entry.title = title;
      safeSend(label, "title", entry.url, title);
    });

    webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
      if (!isMainFrame) return;
      if (errorCode === -3) return; // ERR_ABORTED: kullanıcı gezinmeyi kendi iptal etti.
      settle(label, entry, entry.url, entry.title);
      entry.loading = false;

      const settings = autoRecoverFor() || {};
      if (!settings.enabled) return;

      const code = failureCode(errorCode, errorDescription);
      emit("turbo-event", {
        label,
        kind: "recovering",
        url: validatedUrl || entry.url,
        code,
        message: errorDescription || "",
        attempt: 1,
        latencyMs: 0,
        at: Date.now(),
      });

      // Kısa, tek denemeli yeniden yükleme: bağlantı geri geldiyse sekme kendini toparlar.
      const retryMs = Math.max(1000, Number(settings.retryMs) || 3000);
      setTimeout(() => {
        const current = views.get(label);
        if (!current || current.loading) return;
        current.view.webContents.reload();
        emit("turbo-event", {
          label,
          kind: "recovered",
          url: validatedUrl || entry.url,
          code,
          message: "Yeniden denendi",
          attempt: 2,
          latencyMs: retryMs,
          at: Date.now(),
        });
      }, retryMs);
    });

    // Zararlı/izinsiz gezinmeler engellenir (üst düzey belge).
    webContents.on("will-navigate", (event, url) => {
      const decision = shouldBlockNavigation(url);
      if (decision.block) {
        event.preventDefault();
        if (decision.kind === "shield") {
          safeSend(label, "shield", url, "");
        } else {
          safeSend(label, "blocked", url, "");
        }
      }
    });

    webContents.on("will-redirect", (event, url) => {
      const decision = shouldBlockNavigation(url);
      if (decision.block) {
        event.preventDefault();
        safeSend(label, decision.kind === "shield" ? "shield" : "blocked", url, "");
      }
    });

    // Aynı sekme oluşturucusu chrome.tabs.create ve window.open için kullanılır.
    webContents.setWindowOpenHandler((details) => {
      if (hooks.openWindow) return hooks.openWindow(webContents, details);
      if (/^https?:\/\//i.test(details.url || "")) safeSend(label, "new-window", details.url, "");
      else safeSend(label, "blocked", details.url || "", "");
      return { action: "deny" };
    });

    // Sertifika hataları varsayılan davranışa bırakılır; izin istemleri için
    // oturum politikası `main.cjs` içinde tanımlıdır.
  }

  /* ---------------- oluşturma / yok etme ---------------- */

  function create(label, url, area) {
    // `chrome-extension://` sayfaları (options/popup/yan panel) kendi uzantı
    // bağlamında çalışır: kabuk preload'u yüklenmez, sandbox kapalıdır. Aksi
    // hâlde Chromium uzantı sayfasını beyaz/siyah kare olarak bırakabiliyor.
    const extensionPage = /^chrome-extension:/i.test(url.toString());
    const view = new WebContentsView({
      webPreferences: {
        session,
        ...(extensionPage ? {} : { preload: tabPreloadPath }),
        // MV3 servis çalışanı ön yüklemeleri sandbox ister. Sayfaya Node/IPC yok.
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: extensionPage ? false : true,
        webSecurity: true,
        spellcheck: false,
        // Arka plan sekmesi de Chrome gibi canlı kalır: YouTube müziği başka
        // sekmede gezinirken kesilmez. Ses yalnızca kullanıcı susturduğunda
        // veya kasa/ayarlar tam ekranına geçildiğinde durdurulur.
        backgroundThrottling: false,
        images: true,
      },
    });

    view.webContents.setBackgroundThrottling?.(false);
    // Tor penceresinde her sekme proxy dışı UDP/WebRTC sızdırmaz.
    if (torWindow) hardenWebRTC(view.webContents);

    const entry = {
      view,
      label,
      url: url.toString(),
      title: "",
      loading: true,
      attached: false,
      visible: false,
      bounds: null,
      mediaSuspended: false,
      wasMuted: false,
      htmlFullscreen: false,
    };
    views.set(label, entry);
    if (mutedTabs.has(label)) view.webContents.setAudioMuted(true);

    attachNavigation(label, entry);
    attachHtmlFullscreen(label, entry);
    attachShortcuts(label);

    win.contentView.addChildView(view);
    entry.attached = true;
    place(entry, area);
    show(entry, true);
    hooks.onTabCreated?.(view.webContents, label);
    // Yeni sekme/popup açık bir katmanın üstünü kapatamaz.
    if (overlayOnTop && shellView) win.contentView.addChildView(shellView);

    view.webContents.loadURL(url.toString()).catch(() => {});
    return entry;
  }

  /**
   * **Sayfa odaktayken** çalışan kısayollar.
   *
   * Sekmenin `webContents`'i `before-input-event` yayar; bu olay sayfa
   * tarafından iptal edilemez ve tarayıcı kısayolları için tek doğru yerdir.
   * Eşleşen tuş `hooks.shortcutFor` ile çözülür, `preventDefault()` ile
   * sayfaya geçmesi engellenir ve arayüze `shortcut` olayı gider.
   *
   * `Ctrl+F`, `Ctrl+H` gibi tuşların sayfanın kendi kısayollarını (ör. site
   * içi arama) ezmemesi için eşleme **yalnızca** tarayıcı eylemleriyle
   * sınırlıdır; eşleşme yoksa olay sayfaya dokunulmadan geçer.
   */
  function attachShortcuts(label) {
    const entry = views.get(label);
    if (!entry) return;
    entry.view.webContents.on("before-input-event", (event, input) => {
      if (!hooks.shortcutFor) return;
      if (input && input.type && input.type !== "keyDown") return;
      const action = hooks.shortcutFor(input);
      if (!action) return;
      event.preventDefault();
      try {
        hooks.onShortcut?.(action, label);
      } catch {
        /* arayüz hatası sekme motorunu etkilemez */
      }
    });
  }

  function destroy(label, { keepMeta = false } = {}) {
    const entry = views.get(label);
    if (!entry) return;
    // Tam ekran video açıkken sekme kapanırsa pencere tam ekranda kalmasın.
    if (entry.htmlFullscreen) setHtmlFullscreen(label, entry, false);
    if (!keepMeta) {
      views.delete(label);
    }
    try {
      if (entry.attached) win.contentView.removeChildView(entry.view);
    } catch {
      /* pencere kapanmış olabilir */
    }
    hooks.onTabClosed?.(entry.view.webContents, label);
    try {
      entry.view.webContents.close();
    } catch {
      try {
        entry.view.webContents.destroy();
      } catch {
        /* yok sayılır */
      }
    }
  }

  /* ---------------- senkronizasyon ---------------- */

  function captureSnapshot(entry) {
    const wc = entry?.view?.webContents;
    if (!wc || wc.isDestroyed()) return null;
    try { return wc.capturePage(); } catch { return null; }
  }

  function toSnapshotUrl(image, size, options = {}) {
    if (!image || image.isEmpty?.()) return null;
    try {
      const actual = typeof image.getSize === "function" ? image.getSize() : size;
      const maxWidth = Math.min(1920, Math.max(160, Number(options.maxWidth) || 1280));
      const quality = Math.min(95, Math.max(20, Number(options.quality) || 72));
      const scaled = actual && actual.width > maxWidth && typeof image.resize === "function"
        ? image.resize({ width: maxWidth, quality: "good" }) : image;
      const buffer = scaled.toJPEG(quality);
      return buffer?.length ? `data:image/jpeg;base64,${buffer.toString("base64")}` : null;
    } catch { return null; }
  }

  /**
   * **Canlı paylaşım karesi** — oda sahibinin aktif sekmesi.
   *
   * Ortak Tarayıcı Oturumu'nda konuk, oda sahibinin ekranını bu karelerle
   * görür. Ekran izni (`getDisplayMedia`) veya sanal ekran gerekmez: kare
   * doğrudan sekmenin `webContents`'inden alınır, bu yüzden ekransız sanal
   * makinelerde de çalışır.
   *
   * @param {string} label Sekme etiketi.
   * @param {{ maxWidth?: number, quality?: number }} [options]
   * @returns {Promise<string|null>} `data:image/jpeg;base64,…`
   */
  async function frame(label, options = {}) {
    const entry = views.get(String(label || ""));
    if (!entry) {
      // Uyuyan/gizli sekme de paylaşılabilir: kayıtlı adresten yeniden kurulmaz.
      return null;
    }
    let bounds = null;
    try {
      bounds = entry.view.getBounds();
    } catch {
      return null;
    }
    let image = null;
    try {
      image = await Promise.resolve(captureSnapshot(entry));
    } catch {
      image = null;
    }
    return toSnapshotUrl(image, bounds, {
      maxWidth: Math.min(1280, Math.max(320, Number(options.maxWidth) || 960)),
      quality: Math.min(80, Math.max(30, Number(options.quality) || 55)),
    });
  }

  function sync(request) {
    const panes = Array.isArray(request?.panes) ? request.panes : [];
    const visible = request?.visible !== false;
    const topInset = Number(request?.topInset) || 0;
    const suspend = request?.suspendMedia === true;
    // Boyutlandırma, eski odak veya navigate isteğini tekrar oynatamaz.
    lastRequest = { ...request, panes: panes.map((pane) => ({ ...pane, navigate: false })), focus: null };
    overlay(Boolean(request?.overlay));

    if (suspend) for (const entry of views.values()) suspendMedia(entry, true);
    else for (const entry of views.values()) if (entry.mediaSuspended) suspendMedia(entry, false);
    if (!visible) {
      for (const entry of views.values()) show(entry, false);
      return;
    }

    const bounds = win.isDestroyed() ? { width: 0, height: 0 } : win.getContentBounds();
    const keep = new Set();
    for (const pane of panes) {
      const label = String(pane?.label || "");
      if (!label) continue;
      const area = hooks.clampPaneArea(
        { x: Number(pane.x), y: Number(pane.y), width: Number(pane.width), height: Number(pane.height) },
        topInset, { width: bounds.width, height: bounds.height },
      );
      if (!area) continue;
      let entry = views.get(label);
      if (entry && pane.navigate && pane.url && String(pane.url) !== entry.url) {
        try {
          const target = hooks.parseUrlInput(String(pane.url));
          entry.url = target.toString();
          entry.view.webContents.loadURL(entry.url).catch(() => {});
        } catch { /* geçersiz adres mevcut sayfayı bozmaz */ }
      }
      if (!entry) {
        const asleep = sleeping.get(label);
        const raw = asleep?.url || pane.url;
        if (!raw) continue;
        try { entry = create(label, hooks.parseUrlInput(String(raw)), area); }
        catch { continue; }
        if (asleep) entry.title = asleep.title || "";
      }
      place(entry, area);
      show(entry, true);
      if (!suspend && entry.mediaSuspended) suspendMedia(entry, false);
      keep.add(label);
    }
    for (const [label, entry] of views) if (!keep.has(label)) show(entry, false);

    if (request?.active && keep.has(request.active) && activeLabel !== request.active) {
      activeLabel = request.active;
      hooks.onTabSelected?.(views.get(activeLabel).view.webContents, activeLabel);
    }
    // İstatistik/başlık/menü/resize hiçbir zaman odak vermez. Zaten odaklı bir
    // webview (özellikle Duck.ai) varsa başka panele focus()/blur() yapılmaz.
    const focus = request?.focus;
    if (focus && keep.has(focus) && !request?.overlay && win.isFocused()) {
      const target = views.get(focus).view.webContents;
      if (!target.isFocused?.()) target.focus();
    }
    if (overlayOnTop && shellView) {
      const children = win.contentView.children || [];
      if (children[children.length - 1] !== shellView) win.contentView.addChildView(shellView);
    }
  }

  function relayout() {
    if (lastRequest) sync(lastRequest);
  }

  function createBackground(label, url) {
    const entry = create(label, hooks.parseUrlInput(url), { x: 0, y: 0, width: 2, height: 2 });
    show(entry, false);
    return entry.view.webContents;
  }

  /* ---------------- komutlar ---------------- */

  function setMuted(label, muted) {
    if (muted) mutedTabs.add(label); else mutedTabs.delete(label);
    const entry = views.get(label);
    if (!entry || entry.view.webContents.isDestroyed()) return;
    if (entry.mediaSuspended) entry.wasMuted = muted;
    else entry.view.webContents.setAudioMuted(muted);
  }

  function close(label) {
    mutedTabs.delete(label);
    destroy(label);
    sleeping.delete(label);
    lastAddress.delete(label);
  }

  function closeAll() {
    for (const label of [...views.keys()]) close(label);
    sleeping.clear();
    mutedTabs.clear();
    lastAddress.clear();
  }

  /**
   * Sekmeyi yeniler.
   * @param {string} label
   * @param {boolean} [hard] `true` → önbelleği atlayarak (`Ctrl+Shift+R`).
   */
  function reload(label, hard = false) {
    // Etiket verilmezse (ya da sekme henüz senkronlanmadıysa) **aktif**
    // `WebContentsView` yenilenir; böylece araç çubuğu düğmesi ve `F5` her
    // durumda görünen sayfaya bağlı kalır.
    const webContents = webContentsOf(label) || webContentsOf(activeLabel);
    if (!webContents || webContents.isDestroyed()) return false;
    if (hard === true) webContents.reloadIgnoringCache();
    else webContents.reload();
    return true;
  }

  /**
   * Aktif sekmenin `webContents`'ini yeniler (`reload` kısayolları için).
   *
   * Yalnızca **görünür** bir panel varsa yenilenir: dahili sayfalarda (kasa,
   * geçmiş, ayarlar) paneller gizlidir ve tuş arayüze bırakılmalıdır.
   */
  function reloadActive(hard = false) {
    const entry = views.get(activeLabel);
    const visible = Boolean(entry && entry.visible);
    if (!visible) return false;
    return reload(activeLabel, hard === true);
  }

  async function history(label, direction) {
    const webContents = webContentsOf(label);
    if (!webContents) return false;
    try {
      if (String(direction).toLowerCase() === "forward") {
        if (!webContents.navigationHistory.canGoForward()) return false;
        webContents.navigationHistory.goForward();
      } else {
        if (!webContents.navigationHistory.canGoBack()) return false;
        webContents.navigationHistory.goBack();
      }
      return true;
    } catch {
      return false;
    }
  }

  /** Arka plan sekmesini uyutur; oynatma sürüyorsa dokunmaz. */
  async function hibernate(label) {
    if (sleeping.has(label)) return true;
    const entry = views.get(label);
    if (!entry) return true;
    if (entry.visible || entry.mediaSuspended || entry.view.webContents.isCurrentlyAudible?.()) return false;

    const probe = await evalJson(label, SLEEP_PROBE, 1000);
    // Ölçüm sürerken sekme görünür, değiştirilmiş veya kapatılmış olabilir.
    if (views.get(label) !== entry || entry.visible || entry.mediaSuspended || entry.view.webContents.isCurrentlyAudible?.()) return false;
    if (!probe || probe.playing !== false) return false;
    if (probe.dirty) return false;
    // A child frame may play video even when the top document has none.
    const frames = entry.view.webContents.mainFrame?.framesInSubtree;
    if (Array.isArray(frames) && frames.length > 1) {
      const probes = await Promise.race([
        Promise.all(frames.map(async (frame) => {
          try { return JSON.parse(await frame.executeJavaScript(SLEEP_PROBE, true)); }
          catch { return null; }
        })),
        delay(1000).then(() => null),
      ]);
      if (!probes || probes.some((item) => !item || item.playing !== false || item.dirty)) return false;
    }
    if (views.get(label) !== entry || entry.visible || entry.mediaSuspended || entry.view.webContents.isCurrentlyAudible?.()) return false;

    sleeping.set(label, {
      url: entry.url,
      title: entry.title,
      offset: Number(probe?.y) || 0,
    });
    destroy(label);
    return true;
  }

  /* ---------------- sayfa içi araçlar ---------------- */

  /** Son arama sorgusu ve sonucu (``findNext`` ve adım sayacı için). */
  const lastQuery = new Map();
  const lastFind = new Map();

  /** Sayfa içinde arama başlatır; eşleşme sayısını döndürür. */
  function find(label, query) {
    const webContents = webContentsOf(label);
    const text = String(query || "");
    lastQuery.set(label, text);
    if (!webContents) return Promise.resolve({ matches: 0, index: 0, active: false });

    return new Promise((resolve) => {
      let settled = false;
      const requestId = webContents.findInPage(text);
      const done = (_event, result) => {
        if (result.requestId !== requestId) return;
        settled = true;
        webContents.removeListener("found-in-page", done);
        const answer = {
          matches: result.matches || 0,
          index: result.activeMatchOrdinal || 0,
          active: Boolean(result.finalUpdate),
        };
        lastFind.set(label, answer);
        resolve(answer);
      };
      webContents.on("found-in-page", done);
      setTimeout(() => {
        if (settled) return;
        webContents.removeListener("found-in-page", done);
        resolve({ matches: 0, index: 0, active: false });
      }, 1200);
    });
  }

  /** Bir sonraki/önceki eşleşmeye geçer (Chromium'un kendi araması). */
  function findStep(label, backward) {
    const webContents = webContentsOf(label);
    if (!webContents) return { matches: 0, index: 0, active: false };

    const query = lastQuery.get(label) || "";
    if (!query) return { matches: 0, index: 0, active: false };

    webContents.findInPage(query, { findNext: true, forward: !backward });
    return lastFind.get(label) || { matches: 0, index: 0, active: true };
  }

  /** Aramayı kapatır, vurguları temizler. */
  function findStop(label) {
    const webContents = webContentsOf(label);
    if (webContents) webContents.stopFindInPage("clearSelection");
    lastQuery.delete(label);
    lastFind.delete(label);
  }

  function zoom(label, scale) {
    const clamped = Math.min(3, typeof scale === "number" ? Math.max(0.25, scale) : 1);
    const webContents = webContentsOf(label);
    if (webContents) webContents.setZoomFactor(clamped);
    return clamped;
  }

  /** Etkin eklentileri açık sayfaya hemen uygular. */
  async function applyExtensions(label, url) {
    const code = hooks.extensionsApply(url);
    if (!code) return;
    await evaluate(label, code, 2000);
  }

  /**
   * Sekme başına **gerçek** bellek/ses ölçümü.
   *
   * `webContents.getProcessMemoryInfo()` her sekmenin kendi oluşturucusunun
   * kilobayt cinsinden özel/yerleşik kümesini verir; `appMetrics()` süreç
   * düzeyindeki çalışma kümesini ekler. Ölçüm başarısız olursa sekme yine
   * listelenir, yalnızca `memoryMB: 0` döner — uydurma değer yok.
   *
   * @param {(metrics: object[]) => Map<number, object>} [indexer]
   * @param {string|null} [onlyLabel] Yalnız bu sekme ölçülür (hover kartı).
   */
  async function metrics(indexer, onlyLabel = null) {
    const index = typeof indexer === "function" ? indexer() : null;
    const wanted = typeof onlyLabel === "string" && onlyLabel ? onlyLabel : null;
    const probes = [];
    for (const [label, entry] of views) {
      if (wanted && label !== wanted) continue;
      const wc = entry.view.webContents;
      if (!wc || wc.isDestroyed()) continue;
      probes.push(
        (async () => {
          let memory = null;
          try {
            memory = await wc.getProcessMemoryInfo();
          } catch {
            memory = null;
          }
          return {
            label,
            url: entry.url,
            title: entry.title,
            pid: typeof wc.getOSProcessId === "function" ? wc.getOSProcessId() : null,
            memory,
            audible: Boolean(wc.isCurrentlyAudible?.()),
            muted: Boolean(wc.isAudioMuted?.()),
            visible: Boolean(entry.visible),
          };
        })(),
      );
    }
    const live = await Promise.all(probes);
    for (const [label, item] of sleeping) {
      if (wanted && label !== wanted) continue;
      live.push({
        label,
        url: item.url,
        title: item.title,
        pid: null,
        memory: null,
        audible: false,
        muted: false,
        sleeping: true,
        visible: false,
      });
    }
    return tabMetrics.merge(live, index);
  }

  /** Turbo ayarlarını açık sekmelere iter. */
  async function broadcastTurbo(settings) {
    if (!turboEnabledFor()) return;
    const payload = JSON.stringify(settings);
    const code = `window.__cnTurbo && window.__cnTurbo.configure(${payload});`;
    for (const label of views.keys()) await evaluate(label, code, 800);
  }

  return {
    sync,
    frame,
    createBackground,
    activeWebContents: () => webContentsOf(activeLabel),
    activeVisibleWebContents: () => { const entry = views.get(activeLabel); return entry?.visible ? entry.view.webContents : null; },
    labelOf: (contents) => [...views.values()].find((entry) => entry.view.webContents === contents)?.label || null,
    relayout,
    close,
    closeAll,
    setMuted,
    reload,
    reloadActive,
    history,
    hibernate,
    evaluate,
    evalJson,
    find,
    findStep,
    findStop,
    zoom,
    metrics,
    applyExtensions,
    broadcastTurbo,
    webContentsOf,
    /** Arayüzün bildirdiği üst güvenli alan (araç çubuğu yüksekliği). */
    topInset: () => Number(lastRequest?.topInset) || 0,
    has: (label) => views.has(label) || sleeping.has(label),
    isSleeping: (label) => sleeping.has(label),
    labels: () => [...views.keys()],
    allWebContents: () => [...views.values()].map((entry) => entry.view.webContents),
    currentUrl: (label) => {
      const entry = views.get(label);
      if (entry) return entry.url;
      return sleeping.get(label)?.url || "";
    },
    flush: () => {
      for (const label of [...views.keys()]) destroy(label);
      views.clear();
    },
  };
}

module.exports = { createTabManager, SLEEP_PROBE, failureCode };
