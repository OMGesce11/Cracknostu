"use strict";

/**
 * RAM Modu ve bellek koruması.
 *
 * Kullanıcı **Ayarlar → Performans** altında üç moddan birini seçer:
 *
 * | Mod | Amaç | Tipik kullanım |
 * | --- | --- | --- |
 * | `tasarruf` (Tasarruf Modu) | en az RAM, agresif uyku | 4 GB ve altı makineler |
 * | `dengeli` (Dengeli) | varsayılan denge | günlük kullanım |
 * | `hiz` (Maksimum Hız) | en yüksek akıcılık, geç uyku | 16 GB+ makineler |
 *
 * Mod, Chromium **başlatma bayraklarını** (JS yığın sınırı, işlem sayısı,
 * arka plan kısıtlaması) ve **uyku eşiğini** belirler. Bayraklar süreç
 * başlarken uygulanır; mod değişince uyku eşiği anında, bayraklar bir sonraki
 * açılışta geçerli olur (arayüz bunu kullanıcıya açıkça söyler).
 */

const MODES = ["tasarruf", "dengeli", "hiz"];

const LABELS = {
  tasarruf: "Tasarruf Modu",
  dengeli: "Dengeli",
  hiz: "Maksimum Hız",
};

/** Mod başına uyku eşiği (ms). */
const SLEEP_AFTER = {
  tasarruf: 2 * 60 * 1000,
  dengeli: 5 * 60 * 1000,
  hiz: 15 * 60 * 1000,
};

/** JS yığın sınırı (MB). */
const HEAP_MB = { tasarruf: 512, dengeli: 1024, hiz: 2048 };
/** Eşzamanlı işleyici süreç sınırı. */
const RENDERER_LIMIT = { tasarruf: 4, dengeli: 6, hiz: 10 };

function normalizeMode(mode) {
  const value = String(mode || "").trim().toLowerCase();
  return MODES.includes(value) ? value : "dengeli";
}

/**
 * Her modda uygulanan ortak bayraklar.
 *
 * `--process-per-site` aynı siteye ait sekmelerin **tek süreç** paylaşmasını
 * sağlar: her sekme için ayrı Chromium süreci açılmaz, RAM belirgin düşer.
 * Telemetri/servis bayrakları boşta CPU ve ağ trafiğini keser.
 */
const COMMON_FLAGS = [
  ["process-per-site", null],
  ["enable-gpu-rasterization", null],
  ["autoplay-policy", "no-user-gesture-required"],
  ["disable-background-networking", null],
  ["disable-component-update", null],
  ["disable-domain-reliability", null],
  ["disable-client-side-phishing-detection", null],
  ["disable-sync", null],
  ["disable-breakpad", null],
  ["no-pings", null],
  ["metrics-recording-only", null],
  // Chromium'ın kendi sekmeleri yok; ekran okuyucu servisleri boşta çalışmasın.
  ["disable-features", "MediaRouter,OptimizationHints,CalculateNativeWinOcclusion,Translate"],
];

/**
 * Moda özgü bayraklar.
 *
 * @returns {Array<[string, string|null]>} `[anahtar, değer]` çiftleri.
 */
function flagsFor(mode) {
  const normalized = normalizeMode(mode);
  const flags = COMMON_FLAGS.map((item) => [...item]);

  flags.push(["js-flags", `--max-old-space-size=${HEAP_MB[normalized]}`]);
  flags.push(["renderer-process-limit", String(RENDERER_LIMIT[normalized])]);

  if (normalized === "tasarruf") {
    flags.push(["aggressive-cache-discard", null]);
    // Arka plan zamanlayıcıları kısılır: boştaki sekmeler CPU yakmaz.
    const features = flags.find(([key]) => key === "disable-features");
    if (features) features[1] += ",BackForwardCache";
  }

  if (normalized === "hiz") {
    flags.push(["enable-zero-copy", null]);
    flags.push(["disable-background-timer-throttling", null]);
    flags.push(["disable-renderer-backgrounding", null]);
    flags.push(["enable-features", "CanvasOopRasterization"]);
  }

  return flags;
}

/** Uyku eşiği: mod ile kullanıcı ayarının küçük olanı. */
function sleepAfterFor(mode, turboSleepAfterMs) {
  const base = SLEEP_AFTER[normalizeMode(mode)];
  const custom = Number(turboSleepAfterMs);
  if (!Number.isFinite(custom) || custom <= 0) return base;
  return Math.min(base, custom);
}

/** Arayüz için mod listesi. */
function modeOptions() {
  return MODES.map((id) => ({ id, label: LABELS[id], sleepAfterMs: SLEEP_AFTER[id], heapMb: HEAP_MB[id] }));
}

module.exports = {
  MODES,
  LABELS,
  SLEEP_AFTER,
  HEAP_MB,
  RENDERER_LIMIT,
  normalizeMode,
  flagsFor,
  sleepAfterFor,
  modeOptions,
  COMMON_FLAGS,
};
