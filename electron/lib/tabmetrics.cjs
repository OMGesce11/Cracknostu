"use strict";

/**
 * Sekme başına **gerçek** bellek ve ses ölçümü.
 *
 * Sekme hover kartı "tahmini" değer göstermez: her sekmenin `WebContents`
 * süreç kimliği (`pid`), Chromium'un `getProcessMemoryInfo()` çağrısından gelen
 * özel çalışma kümesi ve `app.getAppMetrics()` çıktısındaki süreç toplamı
 * birleştirilir. Kart, tarayıcı süreçleri arasında **eşleşen pid** üzerinden
 * okur; eşleşme yoksa yalnızca sekmenin kendi ölçümü gösterilir.
 *
 * Saf yardımcılar (`normalize`, `classify`, `merge`) burada tutulur; Electron
 * API'sine dokunmadıkları için `npm test` altında doğrudan denenebilir.
 */

/** Chromium `getProcessMemoryInfo()` kilobayt döndürür. */
const KB = 1024;

/** Kartın "yüksek bellek" eşiği (MB) — Chrome görev yöneticisiyle uyumlu. */
const HIGH_MEMORY_MB = 400;
/** Uyarı tonu için ikinci eşik. */
const WARN_MEMORY_MB = 220;

function toMb(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.round(number / KB);
}

/**
 * `app.getAppMetrics()` satırlarını `pid → {workingSetMB, type, name}` sözlüğüne
 * çevirir. `memory.workingSetSize` KB'dir; bazı sürümlerde alan yoktur.
 */
function processIndex(metrics) {
  const index = new Map();
  for (const item of Array.isArray(metrics) ? metrics : []) {
    const pid = Number(item?.pid);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    const memory = item?.memory || {};
    index.set(pid, {
      pid,
      type: String(item?.type || ""),
      name: String(item?.name || ""),
      workingSetMB: toMb(memory.workingSetSize ?? memory.residentSet ?? memory.private),
      peakSetMB: toMb(memory.peakWorkingSetSize),
      privateMB: toMb(memory.privateBytes ?? memory.private),
    });
  }
  return index;
}

/**
 * Sekme ölçümünü normalize eder.
 *
 * @param {object} input Ham ölçüm (`label`, `url`, `title`, `pid`, `memory`,
 *   `audible`, `muted`, `sleeping`).
 * @param {Map<number, object>} [index] `processIndex()` çıktısı.
 */
/**
 * `webContents.getProcessMemoryInfo()` çıktısı sürüme göre `residentSet`,
 * `workingSetSize`, `private` veya `shared` alanlarını döndürür. Özel + paylaşılan
 * ayrı geldiğinde toplam kullanılır; tek başına en büyük alan yedektir.
 */
function ownMemoryMB(own) {
  const value = (name) => {
    const number = Number(own?.[name]);
    return Number.isFinite(number) && number > 0 ? number : 0;
  };
  const resident = value("residentSet") || value("workingSetSize");
  if (resident) return toMb(resident);
  const privateKB = value("privateBytes") || value("private");
  const sharedKB = value("shared");
  if (privateKB || sharedKB) return toMb(privateKB + sharedKB);
  return 0;
}

function normalize(input, index) {
  const label = String(input?.label || "");
  const pid = Number.isInteger(input?.pid) && input.pid > 0 ? input.pid : null;
  const own = input?.memory || {};
  const process = pid && index ? index.get(pid) : null;

  // Sıra: sürecin çalışma kümesi → sekmenin kendi ölçümü. Hiçbiri yoksa 0
  // döner; kart gerçek değer yoksa "ölçülemedi" der, uydurma sayı göstermez.
  const memoryMB = (process && process.workingSetMB) || ownMemoryMB(own) || 0;

  return {
    label,
    url: String(input?.url || ""),
    title: String(input?.title || ""),
    pid,
    memoryMB,
    audible: Boolean(input?.audible),
    muted: Boolean(input?.muted),
    sleeping: Boolean(input?.sleeping),
    visible: Boolean(input?.visible),
    /** `tasarruf` | `normal` | `uyarı` | `yüksek` — kartın rengi. */
    level: classify(memoryMB, Boolean(input?.sleeping)),
  };
}

/** Bellek sınıfı: renk ve metin bu sınıftan türetilir. */
function classify(memoryMB, sleeping = false) {
  if (sleeping) return "tasarruf";
  const mb = Number(memoryMB) || 0;
  if (mb >= HIGH_MEMORY_MB) return "yüksek";
  if (mb >= WARN_MEMORY_MB) return "uyarı";
  return "normal";
}

/** Kart başlığındaki insan dili: "Yüksek bellek kullanımı: 412 MB". */
function memoryLabel(memoryMB, sleeping = false) {
  if (sleeping) return "Uyuyor — bellekten boşaltıldı";
  const mb = Math.round(Number(memoryMB) || 0);
  if (mb <= 0) return "Bellek ölçülüyor…";
  if (mb >= HIGH_MEMORY_MB) return `Yüksek bellek kullanımı: ${mb} MB`;
  if (mb >= WARN_MEMORY_MB) return `Bellek kullanımı: ${mb} MB`;
  return `Bellek kullanımı: ${mb} MB`;
}

/** Ses satırı: Chrome ile aynı ifade. */
function audioLabel(audible, muted) {
  if (!audible && !muted) return "";
  if (muted) return "🔇 Bu sekmede ses kapalı";
  return "🔊 Bu sekmede ses çalınıyor";
}

/**
 * Ölçüm listesini arayüzün beklediği sıraya çevirir: canlı sekmeler önce,
 * uyuyanlar sonra. Etiket bazında tekrar varsa ilk kayıt korunur.
 */
function merge(list, index) {
  const seen = new Set();
  const live = [];
  const asleep = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const item = normalize(raw, index);
    if (!item.label || seen.has(item.label)) continue;
    seen.add(item.label);
    (item.sleeping ? asleep : live).push(item);
  }
  return [...live, ...asleep];
}

/** Toplam bellek (MB) — kart alt bilgisi ve testler için. */
function totalMB(items) {
  return (Array.isArray(items) ? items : []).reduce((sum, item) => sum + (Number(item?.memoryMB) || 0), 0);
}

module.exports = {
  HIGH_MEMORY_MB,
  WARN_MEMORY_MB,
  toMb,
  processIndex,
  normalize,
  classify,
  memoryLabel,
  audioLabel,
  merge,
  totalMB,
};
