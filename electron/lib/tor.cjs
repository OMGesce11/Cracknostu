"use strict";

/**
 * Dahili Tor desteği.
 *
 * Kullanıcı **Tor Ağını Başlat**'a bastığında sırayla denenir:
 *
 *  1. `CN_TOR_SOCKS` ortam değişkeni (açık bir SOCKS5 portu),
 *  2. sistemde çalışan Tor servisi → `127.0.0.1:9050`,
 *  3. Tor Browser'ın kendi SOCKS5 çıkışı → `127.0.0.1:9150`,
 *  4. `tor` / Tor Browser ikilisi varsa arka planda başlatılır ve port beklenir.
 *
 * Bulunan port tüm tarayıcı oturumlarına `session.setProxy` ile uygulanır:
 * sekme gezinmesi, alt kaynaklar ve WebSocket'ler SOCKS5 üzerinden gider.
 * Tor yoksa kullanıcıya **hemen** resmî indirme bağlantısı gösterilir.
 *
 * Yerel `127.0.0.1` adresleri (kasa protokolü, dahili sayfalar) ağa çıkmadığı
 * için proxy'den etkilenmez; `<-loopback>` kuralı yalnızca Chrome'un örtük
 * yerel atlamasını kaldırır ve gerçek trafiğin Tor'dan kaçmasını engeller.
 */

const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
const { spawn, spawnSync } = require("node:child_process");

const TOR_PORTS = [9050, 9150];
const PROBE_TIMEOUT = 900;
const DOWNLOAD_URL = "https://www.torproject.org/download/";
const DOWNLOAD_TR = "https://www.torproject.org/tr/download/";

/**
 * Tor yokken/koptuğunda kullanılan **kapalı devre** proxy.
 *
 * 127.0.0.1:1 üzerinde hiçbir servis dinlemez; Chromium her isteği buraya
 * yönlendirir ve bağlantı başarısız olur. `{ mode: "direct" }` **asla**
 * kullanılmaz: Tor penceresi normal internete sessizce düşemez.
 */
function blockedProxy() {
  return {
    mode: "fixed_servers",
    proxyRules: "socks5://127.0.0.1:1",
    proxyBypassRules: "<-loopback>",
  };
}

/** Tor pencerelerinde WebRTC'nin proxy dışına UDP sızdırmasını kapatır. */
function hardenWebRTC(webContents) {
  try {
    webContents?.setWebRTCIPHandlingPolicy?.("disable_non_proxied_udp");
  } catch {
    /* eski Electron sürümü: proxy yine fail-closed kalır */
  }
}

/** SOCKS5 proxy yapılandırması. */
function proxyFor(port) {
  const value = Number(port);
  if (!Number.isInteger(value) || value <= 0 || value > 65535) return null;
  return {
    proxyRules: `socks5://127.0.0.1:${value}`,
    // Chrome varsayılan olarak localhost'u proxy dışında bırakır; bunu kaldır.
    proxyBypassRules: "<-loopback>",
  };
}

/** Tek portu yoklar; açıksa `true`. */
function probePort(port, timeout = PROBE_TIMEOUT) {
  return new Promise((resolve) => {
    let settled = false;
    const socket = net.connect({ host: "127.0.0.1", port: Number(port) });
    const done = (value) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        /* yok sayılır */
      }
      resolve(value);
    };
    socket.setTimeout(timeout);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

/**
 * Açık SOCKS5 portunu bulur.
 *
 * @param {{ports?: number[], envPort?: string, probe?: (port: number) => Promise<boolean>}} options
 * @returns {Promise<number|null>}
 */
async function detectPort({ ports = TOR_PORTS, envPort, probe = probePort } = {}) {
  const wanted = Number(envPort);
  if (Number.isInteger(wanted) && wanted > 0) {
    if (await probe(wanted)) return wanted;
  }
  const results = await Promise.all(
    ports.map(async (port) => ({ port, open: await probe(port).catch(() => false) })),
  );
  const open = results.find((item) => item.open);
  return open ? open.port : null;
}

/** Tor ikilisinin olası yolları (sistem + Tor Browser). */
function binaryCandidates({ platform = process.platform, home = os.homedir(), env = process.env } = {}) {
  const list = [];
  if (env.CN_TOR_BINARY) list.push(env.CN_TOR_BINARY);
  if (platform === "win32") {
    list.push(path.join(home, "Desktop", "Tor Browser", "Browser", "TorBrowser", "Tor", "tor.exe"));
    list.push(path.join(home, "Downloads", "Tor Browser", "Browser", "TorBrowser", "Tor", "tor.exe"));
    list.push("C:\\Program Files\\Tor Browser\\Browser\\TorBrowser\\Tor\\tor.exe");
  } else if (platform === "darwin") {
    list.push("/Applications/Tor Browser.app/Contents/MacOS/Tor/tor");
    list.push(path.join(home, "Applications", "Tor Browser.app", "Contents", "MacOS", "Tor", "tor"));
  } else {
    list.push(path.join(home, "tor-browser", "Browser", "TorBrowser", "Tor", "tor"));
    list.push("/usr/bin/tor", "/usr/local/bin/tor", "/snap/bin/tor");
  }
  list.push("tor");
  return list;
}

/** Yoldan çalıştırılabilir dosya var mı? */
function existsExecutable(candidate) {
  if (!candidate) return false;
  if (candidate === "tor") {
    const probe = spawnSync(process.platform === "win32" ? "where" : "which", ["tor"], {
      encoding: "utf8",
      timeout: 2500,
    });
    return probe.status === 0 && Boolean(String(probe.stdout || "").trim());
  }
  try {
    fs.accessSync(candidate, fs.constants.X_OK);
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

/**
 * Tor motoru — durum makinesi.
 *
 * @param {object} options
 * @param {() => import('electron').Session[]} options.sessions Proxy uygulanacak oturumlar.
 * @param {(port: number) => Promise<boolean>} [options.probe]
 * @param {typeof spawn} [options.spawnImpl]
 * @param {() => void} [options.onChange] Durum değişince arayüze haber verir.
 */
function createTor({
  sessions = () => [],
  torSessions = () => [],
  probe = probePort,
  spawnImpl = spawn,
  detect = detectPort,
  platform = process.platform,
  home = os.homedir(),
  env = process.env,
  onChange = () => {},
  log = () => {},
} = {}) {
  const state = {
    /** `idle` | `starting` | `active` | `missing` */
    status: "idle",
    port: null,
    message: "",
    /** Tor Browser ikilisi bulundu mu? */
    localBinary: false,
    startedAt: null,
  };
  let child = null;

  function snapshot() {
    return {
      status: state.status,
      active: state.status === "active",
      port: state.port,
      message: state.message,
      localBinary: state.localBinary,
      startedAt: state.startedAt,
      downloadUrl: DOWNLOAD_URL,
      ports: TOR_PORTS,
    };
  }

  function set(patch) {
    Object.assign(state, patch);
    try {
      onChange(snapshot());
    } catch {
      /* arayüz hatası motoru durdurmaz */
    }
    return snapshot();
  }

  async function applyProxy(port, enabled) {
    const targets = [...new Set(sessions().filter(Boolean))];
    const torTargets = new Set(torSessions().filter(Boolean));
    await Promise.all(
      targets.map(async (target) => {
        try {
          if (target.isDestroyed?.()) return;
          // Tor oturumları, Tor kapalıyken **doğrudan bağlantıya düşmez**;
          // erişilemeyen yerel SOCKS5 adresine kilitlenir (kill-switch).
          const config = enabled && port
            ? proxyFor(port)
            : torTargets.has(target)
              ? blockedProxy()
              : { mode: "direct" };
          await target.setProxy(config);
        } catch (error) {
          log(`proxy uygulanamadı: ${error?.message || error}`);
        }
      }),
    );
    return targets.length;
  }

  /** Var olan portu benimser ve proxy'yi uygular. */
  async function adopt(port, message = "") {
    const applied = await applyProxy(port, true);
    return set({
      status: "active",
      port,
      message: message || `SOCKS5 127.0.0.1:${port} · ${applied} oturum`,
      startedAt: Date.now(),
    });
  }

  /** `tor` sürecini başlatır ve portu bekler. */
  async function launch(seconds = 25) {
    const candidate = binaryCandidates({ platform, home, env }).find(existsExecutable);
    if (!candidate) return null;
    state.localBinary = true;
    try {
      child = spawnImpl(candidate, ["--SocksPort", "9050", "--DataDirectory", path.join(os.tmpdir(), "cracknostu-tor")], {
        detached: false,
        stdio: "ignore",
        windowsHide: true,
      });
      child.once("error", (error) => log(`tor başlatılamadı: ${error?.message || error}`));
    } catch (error) {
      log(`tor başlatılamadı: ${error?.message || error}`);
      return null;
    }
    const deadline = Date.now() + seconds * 1000;
    while (Date.now() < deadline) {
      // eslint-disable-next-line no-await-in-loop
      const port = await detect({ ports: TOR_PORTS, probe });
      if (port) return port;
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    return null;
  }

  /**
   * Tor ağını başlatır. Zaten aktifse yeniden yoklar.
   * @returns {Promise<ReturnType<typeof snapshot>>}
   */
  async function start() {
    if (state.status === "starting") return snapshot();
    state.status = "starting";
    state.message = "Tor ağı aranıyor…";
    onChange(snapshot());

    try {
      let port = await detect({ ports: TOR_PORTS, envPort: env.CN_TOR_SOCKS, probe });
      if (port) return adopt(port, `Hazır SOCKS5 servisi bulundu · 127.0.0.1:${port}`);

      port = await launch();
      if (port) return adopt(port, `Tor arka planda başlatıldı · 127.0.0.1:${port}`);

      return set({
        status: "missing",
        port: null,
        message: "Tor servisi bulunamadı. Tor Browser'ı kurun ya da başlatın.",
      });
    } catch (error) {
      return set({
        status: "missing",
        port: null,
        message: `Tor başlatılamadı: ${error?.message || error}`,
      });
    }
  }

  /** Proxy'yi kaldırır (doğrudan bağlantı) ve başlattığımız süreci kapatır. */
  async function stop() {
    if (child && !child.killed) {
      try {
        child.kill("SIGTERM");
      } catch {
        /* yok sayılır */
      }
    }
    child = null;
    await applyProxy(null, false);
    return set({ status: "idle", port: null, message: "Tor ağı kapatıldı.", startedAt: null });
  }

  /** Yeni açılan pencerenin oturumuna da uygula. */
  async function refresh() {
    if (state.status !== "active" || !state.port) return snapshot();
    await applyProxy(state.port, true);
    return snapshot();
  }

  return { snapshot, start, stop, refresh, state };
}

module.exports = {
  TOR_PORTS,
  DOWNLOAD_URL,
  DOWNLOAD_TR,
  proxyFor,
  blockedProxy,
  hardenWebRTC,
  probePort,
  detectPort,
  binaryCandidates,
  existsExecutable,
  createTor,
};
