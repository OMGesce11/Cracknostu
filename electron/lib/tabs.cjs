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

const { delay } = require("./util.cjs");

/** Uykuya alınmadan önce oynatma durumunu ve kaydırma konumunu okur. */
const SLEEP_PROBE = `JSON.stringify({
  playing: (function () {
    var media = document.querySelectorAll('video, audio');
    for (var i = 0; i < media.length; i += 1) {
      var item = media[i];
      if (!item.paused && !item.ended && item.readyState > 0) return true;
    }
    return false;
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
  tabPreloadPath,
  autoRecoverFor = () => ({ enabled: false, retryMs: 3000 }),
  turboEnabledFor = () => true,
}) {
  /** label → { view, url, title, loading, attached } */
  const views = new Map();
  /** Uyuyan sekmeler: label → { url, title, offset } */
  const sleeping = new Map();
  /** Sekme başına son adres (adres çubuğu filtresi için). */
  const lastAddress = new Map();
  let lastRequest = null;
  /** Arayüze donmuş görüntü gönderildi mi? (görünür olunca temizlenir) */
  let snapshotShown = false;
  /**
   * Sekme başına **hazır** son kare: `label → { dataUrl, x, y, width, height }`.
   * Sayfa yüklendiğinde arka planda tazelenir; menü açılınca beklemeden
   * gösterilir (ekranda boş kare oluşmaz).
   */
  const snapshots = new Map();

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
      hooks.isVaultUrl(url);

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
      snapshots.delete(label);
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
      scheduleSnapshot(label);
    });

    // Ağ durdu: yükleme **kesin** biter (çerçeve/alt kaynak olsa da).
    webContents.on("did-stop-loading", () => {
      const address = hooks.addressFor(webContents.getURL(), lastAddress.get(label));
      if (address) lastAddress.set(label, address);
      settle(label, entry, address || entry.url, webContents.getTitle?.() || entry.title);
      scheduleSnapshot(label);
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

    // `target=_blank` / `window.open`: yeni sekmede açılır.
    webContents.setWindowOpenHandler(({ url }) => {
      if (url && (url.startsWith("http://") || url.startsWith("https://"))) {
        safeSend(label, "new-window", url, "");
      } else {
        safeSend(label, "blocked", url || "", "");
      }
      return { action: "deny" };
    });

    // Sertifika hataları varsayılan davranışa bırakılır; izin istemleri için
    // oturum politikası `main.cjs` içinde tanımlıdır.
  }

  /* ---------------- oluşturma / yok etme ---------------- */

  function create(label, url, area) {
    const view = new WebContentsView({
      webPreferences: {
        session,
        preload: tabPreloadPath,
        // `contextIsolation: false` + `nodeIntegration: false`: preload belge
        // başında sayfanın kendi bağlamına betik enjekte edebilir, sayfa ise
        // `require` göremez.
        contextIsolation: false,
        nodeIntegration: false,
        sandbox: false,
        webSecurity: true,
        spellcheck: false,
        backgroundThrottling: true,
        images: true,
      },
    });

    const entry = {
      view,
      label,
      url: url.toString(),
      title: "",
      loading: true,
      attached: false,
      htmlFullscreen: false,
    };
    views.set(label, entry);

    attachNavigation(label, entry);
    attachHtmlFullscreen(label, entry);
    attachShortcuts(label);

    win.contentView.addChildView(view);
    entry.attached = true;
    view.setBounds(area);
    view.setVisible(true);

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
    snapshots.delete(label);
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

  /**
   * Görünen panelleri senkronize eder (`tab_sync`).
   *
   * @param {{panes: object[], visible: boolean, focus: string|null, topInset: number}} request
   */
  /**
   * Görünür panellerin **ekran görüntüsünü** alır (menü açılmadan hemen önce).
   *
   * `WebContentsView` katmanı menü/popover açılınca gizlenmek zorunda (native
   * katman HTML'in üstüne çizilir). Sayfa boş kalmasın diye son kare JPEG
   * olarak arayüze gönderilir ve menü kapanana kadar arka planda gösterilir.
   *
   * - En geniş kenar 1280 px'e ölçeklenir, JPEG kalite 72 → tipik 60–150 KB.
   * - Yakalama başarısız olursa `null` döner (arayüz katmanı hiç çizilmez).
   */
  /**
   * Sayfa yüklendikten kısa süre sonra kareyi yakalar ve önbelleğe alır.
   *
   * `capturePage()` ilk boyamadan önce boş dönebildiği için 300 ms beklenir;
   * uyuyan/gizli sekmelerde yakalama yapılmaz.
   */
  function scheduleSnapshot(label, delay = 300) {
    setTimeout(() => {
      const entry = views.get(label);
      if (!entry || entry.loading) return;
      try {
        if (typeof entry.view.getVisible === "function" && !entry.view.getVisible()) return;
      } catch {
        return;
      }
      refreshSnapshot(entry);
    }, delay);
  }

  /** Kareyi yakalar, hata olursa önbellek temizlenir. */
  function refreshSnapshot(entry) {
    try {
      // Gizli görünüm yakalanırsa **boş** kare gelir: önbelleği bozmasın.
      if (typeof entry.view.getVisible === "function" && !entry.view.getVisible()) return;
      if (entry.view.webContents?.isDestroyed?.()) return;
      const bounds = entry.view.getBounds();
      const image = captureSnapshot(entry);
      Promise.resolve(image)
        .then((frame) => {
          const dataUrl = toSnapshotUrl(frame, bounds);
          if (!dataUrl || !bounds || bounds.width < 2 || bounds.height < 2) {
            snapshots.delete(entry.label);
            return;
          }
          snapshots.set(entry.label, {
            label: entry.label,
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
            dataUrl,
          });
        })
        .catch(() => snapshots.delete(entry.label));
    } catch {
      snapshots.delete(entry.label);
    }
  }

  function captureSnapshot(entry) {
    try {
      const wc = entry?.view?.webContents;
      if (!wc || wc.isDestroyed()) return null;
      const image = wc.capturePage();
      return image;
    } catch {
      return null;
    }
  }

  /** Yakalamayı JPEG data URL'e çevirir (senkron ya da Promise kabul eder). */
  function toSnapshotUrl(image, size, options = {}) {
    if (!image || (typeof image.isEmpty === "function" && image.isEmpty())) return null;
    try {
      const actual = typeof image.getSize === "function" ? image.getSize() : size;
      const maxWidth = Math.min(1920, Math.max(160, Number(options.maxWidth) || 1280));
      const quality = Math.min(95, Math.max(20, Number(options.quality) || 72));
      const scaled =
        actual && actual.width > maxWidth && typeof image.resize === "function"
          ? image.resize({ width: maxWidth, quality: "good" })
          : image;
      const buffer = scaled.toJPEG(quality);
      return buffer && buffer.length ? `data:image/jpeg;base64,${buffer.toString("base64")}` : null;
    } catch {
      return null;
    }
  }

  /**
   * Tüm görünür panelleri gizler; istenirse **önce** ekran görüntüsü alır.
   *
   * Gizleme, yakalama tamamlandıktan (ya da 600 ms zaman aşımından) sonra
   * yapılır: böylece menü açılırken sayfa bir kare bile boş görünmez.
   */
  function hideAll({ snapshot = false, ticket = 0 } = {}) {
    const visibleEntries = [];
    for (const entry of views.values()) {
      try {
        const bounds = entry.view.getBounds();
        if (bounds && bounds.width > 0 && bounds.height > 0) visibleEntries.push(entry);
      } catch {
        /* görünürlük okunamadı: gizlemeden devam */
      }
    }

    const hide = () => {
      for (const entry of views.values()) {
        try {
          entry.view.setVisible(false);
        } catch {
          /* yok sayılır */
        }
      }
    };

    if (!snapshot || visibleEntries.length === 0) {
      hide();
      return;
    }

    // 1) **Hazır kare** varsa beklemeden göster ve gizle: menü açılırken ekranda
    //    tek bir boş kare bile oluşmaz. Geometri güncel sınırlardan alınır.
    const cached = [];
    for (const entry of visibleEntries) {
      const frame = snapshots.get(entry.label);
      if (!frame || !frame.dataUrl) continue;
      let bounds = null;
      try {
        bounds = entry.view.getBounds();
      } catch {
        bounds = null;
      }
      if (!bounds) continue;
      cached.push({ ...frame, x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
    }

    if (ticket && ticket !== syncTicket) return;

    if (cached.length > 0) {
      snapshotShown = true;
      try {
        emit("tab-snapshot", { rects: cached });
      } catch {
        /* arayüz yoksa yok sayılır */
      }
      hide();
      return;
    }

    const frameOf = async (entry) => {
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
      const dataUrl = toSnapshotUrl(image, bounds);
      if (!dataUrl || !bounds) return null;
      return {
        label: entry.label,
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        dataUrl,
      };
    };

    const captured = Promise.all(visibleEntries.map(frameOf)).then((frames) =>
      frames.filter((frame) => frame && frame.dataUrl),
    );

    // Yakalama takılırsa gizlemeyi engellemesin.
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 600));

    Promise.race([captured, timeout])
      .then((frames) => {
        // Bu arada sayfa yeniden görünür olduysa gizlemeyi/karesi boşuna yapma.
        if (ticket && ticket !== syncTicket) return;
        if (Array.isArray(frames) && frames.length > 0) {
          snapshotShown = true;
          try {
            emit("tab-snapshot", { rects: frames });
          } catch {
            /* arayüz yoksa yok sayılır */
          }
        }
      })
      .finally(() => {
        if (!ticket || ticket === syncTicket) hide();
      });
  }

  let lastSnapshotAt = 0;
  /** Her `sync` çağrısında artar: gecikmiş yakalama eski isteği ezmesin. */
  let syncTicket = 0;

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
    const topInset = Number(request?.topInset);
    lastRequest = { panes, visible, topInset: Number.isFinite(topInset) ? topInset : 0 };
    const ticket = ++syncTicket;

    if (!visible) {
      hideAll({ snapshot: request?.snapshot === true, ticket });
      return;
    }

    // Sayfa yeniden görünür: arayüzdeki donmuş görüntü katmanı temizlenir.
    if (snapshotShown) {
      snapshotShown = false;
      try {
        emit("tab-snapshot", { rects: [] });
      } catch {
        /* yok sayılır */
      }
    }

    const bounds = win.isDestroyed() ? { width: 0, height: 0 } : win.getContentBounds();
    const keep = new Set();

    for (const pane of panes) {
      const label = String(pane?.label || "");
      if (!label) continue;

      const area = hooks.clampPaneArea(
        { x: Number(pane.x), y: Number(pane.y), width: Number(pane.width), height: Number(pane.height) },
        lastRequest.topInset,
        { width: bounds.width, height: bounds.height },
      );
      if (!area) continue;

      const existing = views.get(label);
      if (existing) {
        if (pane.navigate && pane.url) {
          try {
            const target = hooks.parseUrlInput(String(pane.url));
            existing.url = target.toString();
            existing.loading = true;
            existing.view.webContents.loadURL(target.toString()).catch(() => {});
          } catch {
            /* geçersiz adres: mevcut sayfa korunur */
          }
        }
        existing.view.setBounds(area);
        existing.view.setVisible(true);
        keep.add(label);
        continue;
      }

      // Uyuyan sekme: kayıtlı adresle yeniden oluşturulur, konum korunur.
      const asleep = sleeping.get(label);
      const rawUrl = asleep?.url || pane.url;
      if (!rawUrl) continue;

      let target;
      try {
        target = hooks.parseUrlInput(String(rawUrl));
      } catch {
        continue;
      }

      create(label, target, area);
      if (asleep) {
        const entry = views.get(label);
        if (entry) entry.title = asleep.title || "";
      }
      keep.add(label);
    }

    for (const [label, entry] of views.entries()) {
      if (keep.has(label)) continue;
      try {
        entry.view.setVisible(false);
      } catch {
        /* yok sayılır */
      }
    }

    // Menü açılmadan önce hazır kare bulunsun: görünür paneller 2 sn'de bir
    // tazelenir (yakalama yalnızca görünür ve yüklemesi bitmiş panellerde).
    const now = Date.now();
    if (now - lastSnapshotAt > 2000) {
      lastSnapshotAt = now;
      for (const label of keep) {
        const entry = views.get(label);
        if (entry) refreshSnapshot(entry);
      }
    }

    const focusLabel = request?.focus;
    if (focusLabel && keep.has(focusLabel)) {
      const entry = views.get(focusLabel);
      if (entry) {
        try {
          win.contentView.addChildView(entry.view);
          entry.view.setVisible(true);
          // Yalnızca pencere zaten aktifken odak verilir: arka planda çalışan
          // senkronizasyon, başka bir uygulamadayken pencereyi öne çıkarmasın.
          if (win.isFocused()) entry.view.webContents.focus();
        } catch {
          /* yok sayılır */
        }
      }
    }
  }

  /** Pencere yeniden boyutlandığında panelleri yeniden yerleştirir. */
  function relayout() {
    if (!lastRequest) return;
    sync(lastRequest);
  }

  /* ---------------- komutlar ---------------- */

  function close(label) {
    destroy(label);
    sleeping.delete(label);
    lastAddress.delete(label);
  }

  function closeAll() {
    for (const label of [...views.keys()]) close(label);
    sleeping.clear();
    lastAddress.clear();
  }

  /**
   * Sekmeyi yeniler.
   * @param {string} label
   * @param {boolean} [hard] `true` → önbelleği atlayarak (`Ctrl+Shift+R`).
   */
  function reload(label, hard = false) {
    const webContents = webContentsOf(label);
    if (!webContents) return;
    if (hard) webContents.reloadIgnoringCache();
    else webContents.reload();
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

    const probe = await evalJson(label, SLEEP_PROBE, 1000);
    if (probe && probe.playing) return false;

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
    relayout,
    close,
    closeAll,
    reload,
    history,
    hibernate,
    evaluate,
    evalJson,
    find,
    findStep,
    findStop,
    zoom,
    applyExtensions,
    broadcastTurbo,
    webContentsOf,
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
