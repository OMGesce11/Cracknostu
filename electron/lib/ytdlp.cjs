"use strict";

/**
 * YouTube oynatıcı içi indirici — **yt-dlp** arka ucu.
 *
 * Oynatıcıya enjekte edilen düğme (`src-tauri/scripts/youtube_download.js`)
 * kaliteyi seçer ve sayfadan yalnızca DOM özniteliğiyle istek yazar. Gerçek
 * indirme burada yapılır:
 *
 *  • sistemde `yt-dlp` varsa **doğrudan** o kullanılır (`PATH`, `CN_YTDLP`),
 *  • yoksa GitHub Releases'ten platforma uygun tek dosyalık ikili indirilir,
 *    `userData/bin/` altına atomik olarak yazılır ve çalıştırma izni verilir,
 *  • hedef klasör **İndirilenler**'dir (`app.getPath("downloads")`).
 *
 * ffmpeg varsa 1080p/720p ayrı görüntü+ses akışları birleştirilir; yoksa
 * oynatıcının sunduğu **progressive** MP4 akışı seçilir ki indirme bozulmasın.
 * Ses kalitesi ffmpeg yokken MP3'e çevrilemez; m4a olarak iner ve arayüz
 * bunu açıkça bildirir.
 */

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn, spawnSync } = require("node:child_process");

const QUALITIES = [
  { id: "1080", label: "1080p MP4", kind: "video", height: 1080 },
  { id: "720", label: "720p MP4", kind: "video", height: 720 },
  { id: "audio", label: "En İyi Ses MP3", kind: "audio" },
];

const QUALITY_IDS = QUALITIES.map((item) => item.id);
const RELEASE_BASE = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";

function qualityOf(id) {
  return QUALITIES.find((item) => item.id === String(id)) || null;
}

/** Platforma göre ikili adı ve indirme adresi. */
function binaryFor(platform = process.platform, arch = process.arch) {
  if (platform === "win32") {
    return {
      name: arch === "ia32" ? "yt-dlp_x86.exe" : "yt-dlp.exe",
      url: `${RELEASE_BASE}/${arch === "ia32" ? "yt-dlp_x86.exe" : "yt-dlp.exe"}`,
    };
  }
  if (platform === "darwin") {
    return { name: "yt-dlp_macos", url: `${RELEASE_BASE}/yt-dlp_macos` };
  }
  // Linux: Python gerektirmeyen tek dosyalık derlenmiş ikili.
  if (arch === "arm64") {
    return { name: "yt-dlp_linux_aarch64", url: `${RELEASE_BASE}/yt-dlp_linux_aarch64` };
  }
  if (arch === "arm") {
    return { name: "yt-dlp_linux_armv7l", url: `${RELEASE_BASE}/yt-dlp_linux_armv7l` };
  }
  return { name: "yt-dlp_linux", url: `${RELEASE_BASE}/yt-dlp_linux` };
}

/** İndirilen dosyanın diskteki adı (kullanıcıya gösterilir). */
function fileLabel(name, ext = "mp4") {
  return `${name}.${ext}`;
}

/**
 * Başlığı güvenli dosya adına çevirir. Windows'ta yasak karakterler
 * (`<>:"/\|?*`) ve kontrol karakterleri temizlenir; kalan boşluklar teklenir.
 */
function safeTitle(value, fallback = "video") {
  const cleaned = String(value || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "");
  if (!cleaned) return fallback;
  return cleaned.slice(0, 120);
}

/**
 * yt-dlp argümanları.
 *
 * @param {{url: string, quality: string, outputDir: string, hasFfmpeg: boolean,
 *   title?: string}} options
 * @returns {string[]|null}
 */
function buildArgs({ url, quality, outputDir, hasFfmpeg = false }) {
  const item = qualityOf(quality);
  if (!item) return null;
  const target = String(url || "");
  if (!/^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(target)) return null;

  const args = [
    "--no-playlist",
    "--newline",
    "--no-warnings",
    "--no-colors",
    "--no-part",
    "--restrict-filenames",
    "--progress",
    "--no-mtime",
    "--paths",
    String(outputDir),
    "--output",
    "%(title).120B [%(id)s].%(ext)s",
    ...(hasFfmpeg ? ["--merge-output-format", "mp4"] : []),
  ];

  if (item.kind === "audio") {
    if (hasFfmpeg) args.push("-f", "ba/b", "-x", "--audio-format", "mp3", "--audio-quality", "0");
    // ffmpeg yoksa dönüştürme yapılamaz: YouTube'un her videoda sunduğu m4a
    // ses akışı indirilir (dosya uzantısı .m4a olur, arayüz bunu söyler).
    else args.push("-f", "ba[ext=m4a]/ba");
  } else if (hasFfmpeg) {
    // Ayrı video+ses akışı en yüksek kaliteyi verir; başarısızsa progressive.
    args.push(
      "-f",
      `bv*[height<=${item.height}]+ba/b[height<=${item.height}]/bv*[height<=${item.height}]/b`,
    );
  } else {
    args.push("-f", `b[height<=${item.height}][ext=mp4]/b[height<=${item.height}]/b`);
  }

  args.push("--", target);
  return args;
}

/** yt-dlp ilerleme satırını ayrıştırır: `[download]  42.3% of 12.3MiB at 2.1MiB/s ETA 00:04`. */
function parseProgress(line) {
  const text = String(line || "");
  const match = text.match(/\[download\]\s+(\d{1,3}(?:[.,]\d+)?)%/);
  if (!match) return null;
  const percent = Math.max(0, Math.min(100, Number(String(match[1]).replace(",", "."))));
  const speed = text.match(/\bat\s+([^\s]+)/);
  const eta = text.match(/\bETA\s+([0-9:]+)/);
  return {
    percent: Math.round(percent * 10) / 10,
    speed: speed ? speed[1] : "",
    eta: eta ? eta[1] : "",
    raw: text,
  };
}

/** ffmpeg var mı? (`ffmpeg -version` 2 sn içinde başarılı olmalı) */
function hasFfmpeg({ env = process.env, spawnSyncImpl = spawnSync } = {}) {
  if (env.CN_FFMPEG === "0") return false;
  const probe = spawnSyncImpl(env.CN_FFMPEG || "ffmpeg", ["-version"], { timeout: 2000, encoding: "utf8" });
  return probe.status === 0;
}

/** Sistemde kurulu yt-dlp yolunu bulur. */
function findSystemBinary({ env = process.env, platform = process.platform, spawnSyncImpl = spawnSync } = {}) {
  if (env.CN_YTDLP && fs.existsSync(env.CN_YTDLP)) return env.CN_YTDLP;
  const probe = spawnSyncImpl(platform === "win32" ? "where" : "which", ["yt-dlp"], {
    encoding: "utf8",
    timeout: 2500,
  });
  if (probe.status !== 0) return null;
  const first = String(probe.stdout || "").split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  return first || null;
}

/** İndirilenler/… klasörünü garanti eder. */
function ensureDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * İkili indirme (tek dosya, atomik, izinli)
 * ------------------------------------------------------------------ */

/**
 * `https`/`fetch` akışını dosyaya yazar.
 *
 * @param {string} url
 * @param {string} file
 * @param {(received: number, total: number) => void} [onProgress]
 */
async function downloadFile(url, file, { onProgress = () => {}, fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== "function") throw new Error("Ağ erişimi yok");
  let target = url;
  let response = null;
  for (let hop = 0; hop < 6; hop += 1) {
    // eslint-disable-next-line no-await-in-loop
    response = await fetchImpl(target, { redirect: "follow" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (typeof response.arrayBuffer === "function") {
      // eslint-disable-next-line no-await-in-loop
      const buffer = Buffer.from(await response.arrayBuffer());
      const total = Number(response.headers?.get?.("content-length")) || buffer.length;
      onProgress(buffer.length, total);
      const tmp = `${file}.part`;
      fs.writeFileSync(tmp, buffer, { mode: 0o755 });
      fs.renameSync(tmp, file);
      try {
        fs.chmodSync(file, 0o755);
      } catch {
        /* Windows'ta gerek yok */
      }
      return file;
    }
    break;
  }
  throw new Error("İndirme akışı desteklenmiyor");
}

/* ------------------------------------------------------------------ *
 * Motor
 * ------------------------------------------------------------------ */

/**
 * @param {object} options
 * @param {string} options.userData `app.getPath("userData")`
 * @param {string} options.downloadsDir `app.getPath("downloads")`
 * @param {() => string|null} [options.onOpen] tamamlanınca dosyayı aç (opsiyonel)
 */
function createYtdlp({ userData, downloadsDir, fetchImpl = globalThis.fetch, platform = process.platform, env = process.env, log = () => {} }) {
  const binDir = path.join(userData, "bin");
  const { name } = binaryFor(platform);
  const bundled = path.join(binDir, name);
  const ffmpeg = hasFfmpeg({ env });
  /** Aktif indirmeler: kimlik → süreç. */
  const running = new Map();
  let downloading = false;
  let installPromise = null;

  function binaryPath() {
    const system = findSystemBinary({ env, platform });
    if (system) return { path: system, source: "system" };
    if (fs.existsSync(bundled)) return { path: bundled, source: "bundled" };
    return { path: null, source: "missing" };
  }

  function status() {
    const binary = binaryPath();
    return {
      available: Boolean(binary.path),
      source: binary.source,
      binary: binary.path,
      ffmpeg,
      downloading,
      installing: Boolean(installPromise),
      downloadsDir,
      binDir,
      qualities: QUALITIES.map((item) => ({ ...item })),
    };
  }

  /** İkilisi yoksa indirir. Aynı anda tek indirme çalışır. */
  async function ensureBinary(onProgress = () => {}) {
    const existing = binaryPath();
    if (existing.path) return existing;
    if (installPromise) return installPromise;
    installPromise = (async () => {
      ensureDir(binDir);
      const info = binaryFor(platform);
      log(`yt-dlp ikilisi indiriliyor: ${info.url}`);
      await downloadFile(info.url, bundled, {
        fetchImpl,
        onProgress: (received, total) => onProgress({ received, total }),
      });
      return { path: bundled, source: "bundled" };
    })()
      .catch((error) => {
        log(`yt-dlp ikilisi indirilemedi: ${error?.message || error}`);
        return { path: null, source: "missing" };
      })
      .finally(() => {
        installPromise = null;
      });
    return installPromise;
  }

  /**
   * İndirme başlatır.
   *
   * @param {{url: string, quality: string, id?: string}} request
   * @param {(event: object) => void} report
   */
  async function download({ url, quality, id = `yt-${Date.now()}` }, report = () => {}) {
    const item = qualityOf(quality);
    if (!item) {
      report({ id, stage: "error", message: "Geçersiz kalite" });
      return { ok: false, message: "Geçersiz kalite" };
    }
    if (!ensureDir(downloadsDir)) {
      report({ id, stage: "error", message: "İndirilenler klasörü açılamadı" });
      return { ok: false, message: "İndirilenler klasörü açılamadı" };
    }

    const args = buildArgs({ url, quality: item.id, outputDir: downloadsDir, hasFfmpeg: ffmpeg });
    if (!args) {
      report({ id, stage: "error", message: "YouTube adresi değil" });
      return { ok: false, message: "YouTube adresi değil" };
    }

    downloading = true;
    report({ id, stage: "preparing", quality: item.id, label: item.label, progress: 0 });

    const binary = await ensureBinary(({ received, total }) => {
      report({
        id,
        stage: "installing",
        received,
        total,
        progress: total ? Math.min(99, Math.round((received / total) * 100)) : 0,
      });
    });
    if (!binary.path) {
      downloading = false;
      report({
        id,
        stage: "error",
        message: "yt-dlp indirilemedi. İnternet bağlantısını denetleyin.",
      });
      return { ok: false, message: "yt-dlp indirilemedi" };
    }

    return new Promise((resolve) => {
      let stderrTail = "";
      let output = "";
      let child;
      try {
        child = spawn(binary.path, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      } catch (error) {
        downloading = false;
        report({ id, stage: "error", message: `yt-dlp başlatılamadı: ${error?.message || error}` });
        resolve({ ok: false, message: String(error?.message || error) });
        return;
      }
      running.set(id, child);
      report({ id, stage: "downloading", quality: item.id, progress: 0, source: binary.source });

      const onLine = (line) => {
        const text = line.trim();
        if (!text) return;
        const percent = parseProgress(text);
        if (percent) {
          report({
            id,
            stage: "downloading",
            quality: item.id,
            progress: percent.percent,
            speed: percent.speed,
            eta: percent.eta,
          });
          return;
        }
        if (/\[Merger\]|\[ExtractAudio\]|\[FixupM/.test(text)) {
          report({ id, stage: "merging", quality: item.id, progress: 99, detail: text });
          return;
        }
        const dest = text.match(/^\[download\] Destination: (.+)$/);
        if (dest) output = dest[1].trim();
        const merger = text.match(/^\[Merger\] Merging formats into "(.+)"$/);
        if (merger) output = merger[1].trim();
      };

      const wire = (stream, sink) => {
        let buffer = "";
        stream.setEncoding?.("utf8");
        stream.on("data", (chunk) => {
          buffer += chunk;
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || "";
          for (const line of lines) {
            onLine(line);
            sink(line);
          }
        });
        stream.on("end", () => {
          if (buffer) onLine(buffer);
        });
      };
      wire(child.stdout, () => {});
      wire(child.stderr, (line) => {
        stderrTail = `${stderrTail}\n${line}`.slice(-1200);
      });

      child.once("error", (error) => {
        running.delete(id);
        downloading = false;
        report({ id, stage: "error", message: String(error?.message || error) });
        resolve({ ok: false, message: String(error?.message || error) });
      });
      child.once("close", (code) => {
        running.delete(id);
        downloading = false;
        if (code === 0) {
          const file = output || "";
          report({
            id,
            stage: "done",
            quality: item.id,
            progress: 100,
            file,
            name: file ? path.basename(file) : fileLabel(safeTitle("video"), item.kind === "audio" ? (ffmpeg ? "mp3" : "m4a") : "mp4"),
          });
          resolve({ ok: true, file });
        } else {
          const reason = /Sign in to confirm|bot/i.test(stderrTail)
            ? "YouTube bu isteği doğrulama istedi. Tarayıcıda oturum açıp yeniden deneyin."
            : stderrTail.trim().split(/\r?\n/).slice(-2).join(" ") || `yt-dlp çıkış kodu ${code}`;
          report({ id, stage: "error", message: reason });
          resolve({ ok: false, message: reason });
        }
      });
    });
  }

  function cancel(id) {
    const child = running.get(id);
    if (!child) return false;
    try {
      child.kill("SIGTERM");
    } catch {
      return false;
    }
    return true;
  }

  function cancelAll() {
    for (const id of [...running.keys()]) cancel(id);
  }

  return { status, ensureBinary, download, cancel, cancelAll, binaryPath, buildArgs, qualityOf };
}

module.exports = {
  QUALITIES,
  QUALITY_IDS,
  qualityOf,
  binaryFor,
  buildArgs,
  parseProgress,
  safeTitle,
  hasFfmpeg,
  findSystemBinary,
  downloadFile,
  createYtdlp,
};
