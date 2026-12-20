"use strict";

const { contextBridge, ipcRenderer } = require("electron");

/**
 * Chrome MV3 yardımcı köprüsü.
 *
 * `electron-chrome-extensions` çekirdek API'leri (tabs/windows/action/contextMenus
 * /cookies/notifications) sağlar; burada paketin 4.10 sürümünde bulunmayan
 * `identity`, `bookmarks`, `offscreen`, `sidePanel` ve `tabCapture.capture`
 * yüzeyleri dar ve doğrulanmış IPC çağrılarına bağlanır.
 *
 * **Preload sırası önemlidir:** `chrome-bridge.cjs` bu dosyayı paketin kendi
 * preload'undan **önce** kaydeder. Böylece paket `chrome` nesnesini dondurmadan
 * önce eksik API'ler yerleşir; paket sonradan kendi API'lerini ekleyip
 * `Object.freeze(chrome)` çağırsa da bizim yüzeylerimiz korunur.
 *
 * Yalnız uzantı kökenleri ve MV3 servis çalışanları bu köprüyü görür; normal
 * web sayfasına hiçbir ek IPC yüzeyi verilmez.
 */
if (process.type === "service-worker" || location.protocol === "chrome-extension:") {
  const extensionId =
    location.protocol === "chrome-extension:" ? location.hostname : (location.hostname || "");

  const invokePlatform = (channel, action, payload) =>
    ipcRenderer.invoke(channel, action, payload || {});

  // The main process accepts these messages only from an active popup.
  if (process.type !== "service-worker" && typeof document !== "undefined" && globalThis === globalThis.top) {
    const observeSize = () => {
      if (!document.documentElement || typeof ResizeObserver !== "function") return;
      let pending = false;
      const report = () => {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
          pending = false;
          const root = document.documentElement, body = document.body;
          ipcRenderer.send("cn:extension-popup-size", {
            w: Math.ceil(Math.max(root.scrollWidth, body?.scrollWidth || 0)),
            h: Math.ceil(Math.max(root.scrollHeight, body?.scrollHeight || 0)),
          });
        });
      };
      const observer = new ResizeObserver(report);
      observer.observe(document.documentElement);
      if (document.body) observer.observe(document.body);
      report();
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observeSize, { once: true });
    else observeSize();
  }

  const platform = {
    extensionId,
    captureStreamId: (options) => ipcRenderer.invoke("cn:extension-capture", options || {}),
    openSidePanel: (options) => ipcRenderer.invoke("cn:extension-side-panel", options || {}),
    closeSidePanel: () => ipcRenderer.invoke("cn:extension-side-panel-close", {}),
    sidePanelOptions: () => ipcRenderer.invoke("cn:extension-side-panel-options", {}),
    identity: (action, payload) => invokePlatform("cn:extension-identity", action, payload),
    bookmarks: (action, payload) => invokePlatform("cn:extension-bookmarks", action, payload),
    offscreen: (action, payload) => invokePlatform("cn:extension-offscreen", action, payload),
    proxy: (action, payload) => invokePlatform("cn:extension-proxy", action, payload),
  };

  const expose = (name, value) => {
    if (process.contextIsolated === true) contextBridge.exposeInMainWorld(name, value);
    else globalThis[name] = value;
  };
  expose("__cnExtensionPlatform", platform);
  // Eski/ayrı köprü adları korunur (mevcut testler ve eski yükleyiciler için).
  expose("__cnExtensionCapture", { streamId: platform.captureStreamId });
  expose("__cnExtensionSidePanel", {
    open: platform.openSidePanel,
    close: platform.closeSidePanel,
  });

  const installPlatform = () => {
      /**
       * Shazam benzeri uzantılar `AudioContext.close()` çağrısını iki kez
       * yapabiliyor; Chromium ikinci çağrıda `InvalidStateError: Cannot close
       * a closed AudioContext` fırlatır. Kapatma idempotent olmalıdır.
       */
      const AudioCtor = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (AudioCtor && AudioCtor.prototype && typeof AudioCtor.prototype.close === "function") {
        const originalClose = AudioCtor.prototype.close;
        try {
          Object.defineProperty(AudioCtor.prototype, "close", {
            configurable: true,
            writable: true,
            value: function (...args) {
              try {
                if (this.state === "closed") return Promise.resolve();
                const result = originalClose.apply(this, args);
                return result && typeof result.catch === "function"
                  ? result.catch(() => undefined)
                  : Promise.resolve();
              } catch {
                return Promise.resolve();
              }
            },
          });
        } catch {
          /* dondurulmuş prototip: uzantının kendi hatası yine görünür */
        }
      }

      /** Ses aygıtı yoksa Shazam'ı çökertmeyen sessiz MediaStream yedeği. */
      const silentAudioStream = () => {
        if (!AudioCtor) return null;
        try {
          const context = new AudioCtor();
          const destination = context.createMediaStreamDestination();
          const stream = destination.stream;
          // Bağlam GC'ye gitmesin; stream kapanana kadar canlı kalsın.
          try {
            Object.defineProperty(stream, "__cnAudioContext", { value: context, configurable: true });
          } catch {
            /* yok sayılır */
          }
          try {
            void context.resume?.();
          } catch {
            /* tarayıcı politikası sesi askıya alabilir */
          }
          return stream;
        } catch {
          return null;
        }
      };

      const platform = globalThis.__cnExtensionPlatform;
      const chromeApi = globalThis.chrome || (globalThis.chrome = {});
      if (!platform || !chromeApi) return;

      /**
       * Eksik API'yi tanımlar; paket daha sonra aynı adı kendi fabrikasıyla
       * değiştirebilir (ör. `action`) — bu durumda paket kazanır.
       */
      const define = (name, value) => {
        try {
          Object.defineProperty(chromeApi, name, {
            value,
            enumerable: true,
            configurable: true,
            writable: true,
          });
        } catch {
          try {
            chromeApi[name] = value;
          } catch {
            /* dondurulmuş yüzey: paket zaten kendi sürümünü sunuyor */
          }
        }
      };

      if (!chromeApi.runtime) chromeApi.runtime = {};
      const setLastError = (message) => {
        try {
          Object.defineProperty(chromeApi.runtime, "lastError", {
            configurable: true,
            enumerable: false,
            value: { message: String(message && message.message ? message.message : message) },
          });
        } catch {
          /* lastError salt-okunur olabilir */
        }
      };
      const clearLastError = () => {
        try {
          delete chromeApi.runtime.lastError;
        } catch {
          /* yok sayılır */
        }
      };

      /** Chrome callback/Promise ikili sözleşmesi. */
      const call = (task, callback, transform) => {
        let promise;
        try {
          promise = Promise.resolve(typeof task === "function" ? task() : task);
        } catch (error) {
          promise = Promise.reject(error);
        }
        if (typeof transform === "function") promise = promise.then(transform);
        if (typeof callback !== "function") return promise;
        promise.then(
          (value) => callback(value),
          (error) => {
            setLastError(error);
            try {
              callback(undefined);
            } finally {
              clearLastError();
            }
          },
        );
        return undefined;
      };

      class ExtensionEvent {
        constructor(name) {
          this.name = name;
          this.listeners = [];
        }
        addListener(listener) {
          if (typeof listener === "function" && !this.listeners.includes(listener)) this.listeners.push(listener);
        }
        removeListener(listener) {
          const index = this.listeners.indexOf(listener);
          if (index >= 0) this.listeners.splice(index, 1);
        }
        hasListener(listener) {
          return this.listeners.includes(listener);
        }
        hasListeners() {
          return this.listeners.length > 0;
        }
      }

      /* Only fixed server and direct configurations are implemented by the host. */
      define("proxy", {
        settings: {
          get: (details, callback) => call(() => platform.proxy("get", details || {}), callback),
          set: (details, callback) => call(() => platform.proxy("set", details || {}), callback),
          clear: (details, callback) => call(() => platform.proxy("clear", details || {}), callback),
          onChange: new ExtensionEvent("proxy.settings.onChange"),
        },
      });

      /* ---------------- tabCapture ---------------- */
      const capture = chromeApi.tabCapture || {};
      if (typeof capture.getMediaStreamId !== "function") {
        capture.getMediaStreamId = (options, callback) => {
          if (typeof options === "function") {
            callback = options;
            options = {};
          }
          return call(
            () => platform.captureStreamId(options || {}),
            callback,
          );
        };
      }

      /**
       * `chrome.tabCapture.capture` — aktif sekmenin sesini ek pencere
       * göstermeden MediaStream olarak verir.
       *
       * Önce Electron'un `getMediaSourceId` + `chromeMediaSource:"tab"`
       * yolu denenir. Kısıt bu Chromium sürümünde reddedilirse, ana süreçteki
       * `setDisplayMediaRequestHandler` yalnız aktif sekmeyi paylaştığı için
       * `getDisplayMedia` güvenli bir yedek olur.
       */
      capture.capture = (options, callback) => {
        options = options || {};
        const task = (async () => {
          const media = navigator.mediaDevices;
          const wantAudio = options.audio !== false;
          const wantVideo = options.video === true;
          if (!wantAudio && !wantVideo) throw new Error("tabCapture en az ses veya görüntü istemeli");
          if (!media || typeof media.getUserMedia !== "function") {
            // Servis çalışanı gibi medya aygıtı olmayan bağlamlarda Shazam'ın
            // çökmemesi için sessiz ama gerçek bir MediaStream döndürülür.
            const silent = silentAudioStream();
            if (silent) return silent;
            throw new Error("Bu bağlamda sekme sesi yakalanamıyor");
          }
          let streamId = "";
          try {
            streamId = await platform.captureStreamId({
              targetTabId: options.targetTabId,
              consumerTabId: options.consumerTabId,
            });
          } catch {
            // Sekme kimliği alınamazsa aşağıdaki güvenli yedekler denenir.
            streamId = "";
          }
          const tabConstraints = {
            mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId },
          };
          try {
            if (!streamId) throw new Error("Sekme akış kimliği yok");
            return await media.getUserMedia({
              audio: wantAudio ? tabConstraints : false,
              video: wantVideo ? tabConstraints : false,
            });
          } catch (error) {
            if (!wantAudio) throw error;
            // Yedek: display-media handler'ı yalnız aktif sekmeyi seçer.
            try {
              const stream = await media.getDisplayMedia({ audio: true, video: true });
              if (!wantVideo) {
                for (const track of stream.getVideoTracks()) {
                  track.stop();
                  stream.removeTrack(track);
                }
              }
              if (stream.getAudioTracks().length) return stream;
              for (const track of stream.getTracks()) track.stop();
            } catch {
              /* sessiz yedeğe düşülür */
            }
            const silent = silentAudioStream();
            if (silent) return silent;
            throw new Error("Sekme sesi alınamadı");
          }
        })();
        return call(task, callback);
      };
      define("tabCapture", capture);

      /* ---------------- sidePanel ---------------- */
      const sidePanel = chromeApi.sidePanel || {};
      sidePanel.open = (options) =>
        call(
          () =>
            platform.openSidePanel(options || {}).then((opened) => {
              if (!opened) throw new Error("Bu uzantının yan paneli yok");
              return true;
            }),
          undefined,
        );
      sidePanel.close = () => call(() => platform.closeSidePanel(), undefined);
      sidePanel.getOptions = (options) =>
        call(() => platform.sidePanelOptions(options || {}), undefined);
      sidePanel.setOptions = () => Promise.resolve();
      sidePanel.setPanelBehavior = () => Promise.resolve();
      sidePanel.getPanelBehavior = () => Promise.resolve({ openPanelOnActionClick: false });
      define("sidePanel", sidePanel);

      /* ---------------- identity ---------------- */
      const identity = chromeApi.identity || {};
      identity.getRedirectURL = (path = "") => {
        const id = (chromeApi.runtime && chromeApi.runtime.id) || platform.extensionId || "";
        const suffix = String(path || "").replace(/^\/+/, "");
        return `https://${id}.chromiumapp.org/${suffix}`;
      };
      identity.launchWebAuthFlow = (details, callback) =>
        call(
          () => platform.identity("launch", details || {}),
          callback,
          (result) => (result && result.url) || undefined,
        );
      identity.getAuthToken = (details, callback) =>
        call(
          () => platform.identity("token", details || {}),
          callback,
          (result) => (result && result.token) || undefined,
        );
      identity.removeCachedAuthToken = (details, callback) =>
        call(() => platform.identity("remove", details || {}), callback);
      identity.getProfileUserInfo = (details, callback) => {
        if (typeof details === "function") {
          callback = details;
          details = {};
        }
        return call(() => platform.identity("profile", details || {}), callback);
      };
      define("identity", identity);

      /* ---------------- bookmarks ---------------- */
      const bookmarks = {
        getTree: (callback) => call(() => platform.bookmarks("getTree", {}), callback),
        get: (id, callback) => call(() => platform.bookmarks("get", { id }), callback),
        getChildren: (id, callback) => call(() => platform.bookmarks("getChildren", { id }), callback),
        getSubTree: (id, callback) => call(() => platform.bookmarks("getSubTree", { id }), callback),
        create: (bookmark, callback) => call(() => platform.bookmarks("create", bookmark || {}), callback),
        remove: (id, callback) => call(() => platform.bookmarks("remove", { id }), callback),
        search: (query, callback) => call(() => platform.bookmarks("search", { query }), callback),
        onCreated: new ExtensionEvent("bookmarks.onCreated"),
        onRemoved: new ExtensionEvent("bookmarks.onRemoved"),
        onChanged: new ExtensionEvent("bookmarks.onChanged"),
      };
      define("bookmarks", bookmarks);

      /* ---------------- offscreen ---------------- */
      const offscreen = {
        createDocument: (options, callback) =>
          call(() => platform.offscreen("create", options || {}), callback),
        closeDocument: (callback) => call(() => platform.offscreen("close", {}), callback),
        hasDocument: (callback) => call(() => platform.offscreen("has", {}), callback),
        Reason: {
          TESTING: "TESTING",
          AUDIO_PLAYBACK: "AUDIO_PLAYBACK",
          IFRAME_SCRIPTING: "IFRAME_SCRIPTING",
          DOM_SCRAPING: "DOM_SCRAPING",
          BLOBS: "BLOBS",
          DOM_PARSER: "DOM_PARSER",
          USER_MEDIA: "USER_MEDIA",
          DISPLAY_MEDIA: "DISPLAY_MEDIA",
          WEB_RTC: "WEB_RTC",
          CLIPBOARD: "CLIPBOARD",
          LOCAL_STORAGE: "LOCAL_STORAGE",
          WORKERS: "WORKERS",
          BATTERY_STATUS: "BATTERY_STATUS",
          MATCH_MEDIA: "MATCH_MEDIA",
          GEOLOCATION: "GEOLOCATION",
        },
      };
      define("offscreen", offscreen);

      /* ---------------- action (paket yoksa yedek) ---------------- */
      if (!chromeApi.action) {
        define("action", {
          onClicked: new ExtensionEvent("action.onClicked"),
          setTitle: () => Promise.resolve(),
          getTitle: () => Promise.resolve(""),
          setBadgeText: () => Promise.resolve(),
          getBadgeText: () => Promise.resolve(""),
          setIcon: () => Promise.resolve(),
          setPopup: () => Promise.resolve(),
          getPopup: () => Promise.resolve(""),
          openPopup: () => Promise.resolve(),
        });
      }
    };
  if (process.contextIsolated === true) contextBridge.executeInMainWorld({ func: installPlatform });
  else installPlatform();
}
