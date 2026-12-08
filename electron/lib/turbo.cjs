"use strict";

/**
 * Akıllı Hızlandırma + Bağlantı Kurtarma motoru (`turbo.rs` portu).
 *
 * Saf mantık: ayar normalleştirme, sayfa yapılandırması, arşiv adresi ve
 * TCP tabanlı hafif bağlantı kontrolü. Sayfaya enjekte edilen betik
 * `src-tauri/scripts/turbo.js` dosyasının kendisidir.
 */

const net = require("node:net");
const path = require("node:path");

const { hostOf, nowMs, readJson, writeJson, delay } = require("./util.cjs");

/** Bu süreden uzun süren yüklemede ilerleme gösterilir. */
const SLOW_MS = 4_000;
const SETTINGS_FILE = "turbo.json";

const DEFAULT_SETTINGS = {
  enabled: true,
  autoRecover: true,
  blockHeavy: true,
  cacheAssets: true,
  timeoutMs: 10_000,
  retryMs: 3_000,
  sleepTabs: true,
  sleepAfterMs: 5 * 60 * 1000,
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Bozuk/eski kayıtları güvenli aralığa çeker (`normalizeTurbo` ile aynı). */
function normalizeSettings(input) {
  const raw = input && typeof input === "object" ? input : {};
  const bool = (value, fallback) => (typeof value === "boolean" ? value : fallback);

  const timeoutMs =
    typeof raw.timeoutMs === "number" && Number.isFinite(raw.timeoutMs)
      ? Math.round(clamp(raw.timeoutMs, 3_000, 60_000))
      : DEFAULT_SETTINGS.timeoutMs;

  const retryMs =
    typeof raw.retryMs === "number" && Number.isFinite(raw.retryMs)
      ? Math.round(clamp(raw.retryMs, 1_000, 30_000))
      : DEFAULT_SETTINGS.retryMs;

  const sleepAfterMs =
    typeof raw.sleepAfterMs === "number" && Number.isFinite(raw.sleepAfterMs)
      ? Math.round(clamp(raw.sleepAfterMs, 30_000, 60 * 60 * 1000))
      : DEFAULT_SETTINGS.sleepAfterMs;

  return {
    enabled: bool(raw.enabled, DEFAULT_SETTINGS.enabled),
    autoRecover: bool(raw.autoRecover, DEFAULT_SETTINGS.autoRecover),
    blockHeavy: bool(raw.blockHeavy, DEFAULT_SETTINGS.blockHeavy),
    cacheAssets: bool(raw.cacheAssets, DEFAULT_SETTINGS.cacheAssets),
    timeoutMs,
    retryMs,
    sleepTabs: bool(raw.sleepTabs, DEFAULT_SETTINGS.sleepTabs),
    sleepAfterMs,
  };
}

/**
 * @param {object} options
 * @param {string} options.dir App veri klasörü (`turbo.json` buraya yazılır).
 */
function createTurbo({ dir }) {
  const settingsPath = path.join(dir, SETTINGS_FILE);
  let cached = null;

  function settings() {
    if (cached) return cached;
    cached = normalizeSettings(readJson(settingsPath, null));
    return cached;
  }

  function saveSettings(input) {
    cached = normalizeSettings(input);
    writeJson(settingsPath, cached);
    return cached;
  }

  /** Web Arşivi (Wayback Machine) adresi — arşiv sitesinin kendisi için `null`. */
  function archiveUrl(url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname;
    if (host === "web.archive.org" || host.endsWith(".archive.org")) return null;
    return `https://web.archive.org/web/${url}`;
  }

  /**
   * Sayfaya gömülen yapılandırma (`PageConfig`).
   *
   * @param {string} url
   * @param {{ vaultUrl?: string|null }} [extra]
   */
  function pageConfig(url, extra = {}) {
    const current = settings();
    return {
      enabled: current.enabled,
      autoRecover: current.autoRecover,
      blockHeavy: current.blockHeavy,
      cacheAssets: current.cacheAssets,
      timeoutMs: current.timeoutMs,
      retryMs: current.retryMs,
      slowMs: SLOW_MS,
      siteUrl: String(url || ""),
      vaultUrl: extra.vaultUrl ?? null,
      archiveUrl: archiveUrl(url),
    };
  }

  return { dir, settings, saveSettings, archiveUrl, pageConfig };
}

/* ------------------------------------------------------------------ */
/* Bağlantı kontrolü                                                   */
/* ------------------------------------------------------------------ */

/**
 * Sunucu ayakta mı? Yalnızca **TCP el sıkışması** yapılır; HTTP yanıtı
 * beklenmez, bu yüzden hızlıdır ve yan etkisi yoktur.
 */
function probe(url, timeoutMs = 2_500) {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint();
    const at = nowMs();

    const fallback = (host, port, message) =>
      resolve({ online: false, host, port, latencyMs: 0, at, message });

    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return fallback("", 0, "Adres okunamadı");
    }

    const host = parsed.hostname;
    if (!host) return fallback("", 0, "Adreste alan adı yok");

    const port = parsed.port ? Number(parsed.port) : parsed.protocol === "http:" ? 80 : 443;
    const socket = new net.Socket();
    let settled = false;

    const finish = (online, message) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      const latencyMs = online ? Number((process.hrtime.bigint() - started) / 1000000n) : 0;
      resolve({ online, host, port, latencyMs, at, message });
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true, `TCP bağlantısı kuruldu (${port})`));
    socket.once("timeout", () => finish(false, "Bağlantı zaman aşımı"));
    socket.once("error", (error) => finish(false, `Bağlantı hatası: ${error.code || error.message}`));
    socket.connect(port, host);
  });
}

/** Kurtarma ekranında gösterilecek hata kodu. */
function failureCode(result) {
  if (!result || !result.online) {
    return result && result.message && result.message.includes("zaman aşımı")
      ? "ERR_CONNECTION_TIMED_OUT"
      : "ERR_NAME_NOT_RESOLVED";
  }
  return "ERR_CONNECTION_RESET";
}

/** Geri çekilerek yeniden deneme döngüsü (etiket başına tek döngü). */
function createRetryLoop({ onTick }) {
  const loops = new Map();
  let counter = 0;

  function start(label, url) {
    if (!label || !url) return false;
    stop(label);
    counter += 1;
    const token = counter;
    const state = { token, cancelled: false };
    loops.set(label, state);

    (async () => {
      let attempt = 0;
      while (!state.cancelled && loops.get(label) === state && attempt < 6) {
        attempt += 1;
        await delay(1_000 * attempt);
        if (state.cancelled || loops.get(label) !== state) return;
        await onTick({ label, url, attempt });
      }
      if (loops.get(label) === state) loops.delete(label);
    })();

    return true;
  }

  function stop(label) {
    const state = loops.get(label);
    if (state) state.cancelled = true;
    loops.delete(label);
  }

  return { start, stop, has: (label) => loops.has(label) };
}

module.exports = {
  createTurbo,
  normalizeSettings,
  probe,
  failureCode,
  createRetryLoop,
  DEFAULT_SETTINGS,
  SLOW_MS,
  hostOf,
};
