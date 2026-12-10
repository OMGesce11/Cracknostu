"use strict";

/** Kullanıcı onaylı güncelleme indirmeleri. Renderer URL veya dosya yolu veremez. */
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { createReadStream } = require("node:fs");

const RELEASE_API = "https://api.github.com/repos/OMGesce11/Cracknostu/releases/latest";
const MAX_PACKAGE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_METADATA_BYTES = 2 * 1024 * 1024;
const REDIRECT_HOSTS = new Set([
  "github.com", "api.github.com", "release-assets.githubusercontent.com",
  "objects.githubusercontent.com", "github-releases.githubusercontent.com",
]);

function platformFor(platform, arch) {
  if (platform === "android") return "android";
  if (arch !== "x64" && arch !== "x86_64") return "unsupported";
  return platform === "win32" ? "windows" : platform === "linux" ? "linux" : "unsupported";
}

function safeReleaseUrl(raw, name) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname === "github.com" && !url.port &&
      !url.username && !url.password && !url.search && !url.hash &&
      /^\/OMGesce11\/Cracknostu\/releases\/download\/[^/]+\/[^/]+$/.test(url.pathname) &&
      decodeURIComponent(url.pathname.split("/").at(-1)) === name;
  } catch { return false; }
}

function safeRedirect(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && REDIRECT_HOSTS.has(url.hostname);
  } catch { return false; }
}

function trustedUiUrl(raw, indexUrl, devUrl = "") {
  try {
    const url = new URL(raw);
    const entry = new URL(devUrl || indexUrl);
    return !url.username && !url.password && url.protocol === entry.protocol &&
      url.host === entry.host && url.pathname === entry.pathname &&
      (devUrl ? ["http:", "https:"].includes(url.protocol) : url.protocol === "file:");
  } catch { return false; }
}

function packageMatches(name, platform) {
  const suffix = { windows: "-setup\\.exe", linux: "-x86_64\\.AppImage", android: "-universal\\.apk" }[platform];
  return typeof name === "string" && name.length <= 160 && Boolean(suffix) &&
    new RegExp(`^Cracknostu-\\d+\\.\\d+\\.\\d+(?:-[A-Za-z0-9.-]+)?${suffix}$`).test(name);
}

function checksumFromList(text, name) {
  const hashes = String(text).split(/\r?\n/).flatMap((line) => {
    const match = /^([a-fA-F0-9]{64})\s+\*?(?:\.\/)?(.+?)\s*$/.exec(line);
    return match && match[2] === name ? [match[1].toLowerCase()] : [];
  });
  if (hashes.length !== 1) throw new Error("Paket için tekil SHA-256 özeti bulunamadı");
  return hashes[0];
}

function createUpdater({ fetch, directory, reveal, platform = process.platform, arch = process.arch, now = Date.now }) {
  const targetPlatform = platformFor(platform, arch);
  let checked = null;
  let checkAt = 0;
  let checking = null;
  let downloading = null;
  let downloaded = null;
  let opening = false;

  async function request(url, signal) {
    if (!safeRedirect(url)) throw new Error("Güvenilmeyen güncelleme adresi");
    for (let i = 0; i < 6; i += 1) {
      const response = await fetch(url, {
        signal, redirect: "manual", credentials: "omit", cache: "no-store",
        headers: { accept: "application/vnd.github+json, application/octet-stream", "user-agent": "Cracknostu-Updater", "accept-encoding": "identity" },
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        const next = new URL(location || "", url).href;
        if (!location || !safeRedirect(next)) throw new Error("Güvenilmeyen indirme yönlendirmesi");
        url = next;
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`GitHub yanıtı: ${response.status}`);
      }
      return response;
    }
    throw new Error("Çok fazla indirme yönlendirmesi");
  }

  async function smallFile(url, limit = MAX_METADATA_BYTES) {
    const response = await request(url, AbortSignal.timeout(20_000));
    if (Number(response.headers.get("content-length")) > limit) {
      await response.body?.cancel();
      throw new Error("Güncelleme bilgisi fazla büyük");
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body || []) {
      bytes += chunk.byteLength;
      if (bytes > limit) throw new Error("Güncelleme bilgisi fazla büyük");
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString("utf8");
  }

  function trustedAsset(asset, packageOnly = false) {
    if (!asset || !Number.isSafeInteger(asset.id) || asset.id <= 0 || asset.state !== "uploaded" ||
        !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > MAX_PACKAGE_BYTES ||
        !safeReleaseUrl(asset.browser_download_url, asset.name) ||
        (packageOnly && !packageMatches(asset.name, targetPlatform))) {
      throw new Error("Geçersiz veya desteklenmeyen yayın paketi");
    }
    return asset;
  }

  async function check(force = false) {
    if (checking) return checking;
    if (checked && !force && now() - checkAt < 60_000) return { ...checked, platform: targetPlatform, arch };
    if (downloading || opening) throw new Error("Paket işlemi sürerken yayın değiştirilemez");
    checking = (async () => {
      const release = JSON.parse(await smallFile(RELEASE_API));
      if (!release || release.draft || release.prerelease || !Array.isArray(release.assets) || !release.published_at || !release.tag_name) {
        throw new Error("Kararlı yayın bulunamadı");
      }
      let manifest = null;
      const asset = release.assets.find((entry) => entry.name === "update-manifest.json");
      if (asset) manifest = JSON.parse(await smallFile(trustedAsset(asset).browser_download_url, 256 * 1024));
      checked = { release, manifest };
      checkAt = now();
      return { ...checked, platform: targetPlatform, arch };
    })();
    try { return await checking; } finally { checking = null; }
  }

  async function expectedHash(asset, snapshot) {
    const digest = /^sha256:([a-f0-9]{64})$/.exec(asset.digest || "")?.[1];
    const manifest = snapshot.manifest;
    if (manifest) {
      const entry = Array.isArray(manifest.assets) && manifest.assets.find((item) => item.name === asset.name);
      if (manifest.schema !== 1 || !entry || entry.size !== asset.size || !/^[a-f0-9]{64}$/.test(entry.sha256) || (digest && digest !== entry.sha256)) {
        throw new Error("Yayın bildirimi paketle eşleşmiyor");
      }
      return entry.sha256;
    }
    if (digest) return digest;
    const sums = snapshot.release.assets.find((entry) => entry.name === "SHA256SUMS.txt");
    if (!sums) throw new Error("SHA-256 bilgisi olmayan paket indirilemez");
    return checksumFromList(await smallFile(trustedAsset(sums).browser_download_url, 64 * 1024), asset.name);
  }

  async function download(assetId, progress = () => {}) {
    if (downloading || checking || opening) throw new Error("Bir güncelleme işlemi zaten sürüyor");
    const snapshot = checked;
    if (!snapshot) throw new Error("Önce güncellemeleri denetleyin");
    const asset = trustedAsset(snapshot.release.assets.find((entry) => entry.id === assetId), true);
    downloaded = null;
    downloading = (async () => {
      const hash = await expectedHash(asset, snapshot);
      await fs.mkdir(directory, { recursive: true, mode: 0o700 });
      const folder = await fs.mkdtemp(path.join(directory, "package-"));
      const file = path.join(folder, asset.name);
      const partial = `${file}.part`;
      let handle = null;
      let success = false;
      const abort = new AbortController();
      let idle = null;
      const touch = () => { clearTimeout(idle); idle = setTimeout(() => abort.abort(), 120_000); idle.unref?.(); };
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(30 * 60_000)]);
      const notify = (received, phase) => { try { progress({ assetId: asset.id, received, total: asset.size, phase }); } catch { /* Pencere kapanmış olabilir. */ } };
      try {
        touch();
        const response = await request(asset.browser_download_url, signal);
        const length = Number(response.headers.get("content-length"));
        if (length > 0 && length !== asset.size) { await response.body?.cancel(); throw new Error("Paket boyutu değişmiş"); }
        handle = await fs.open(partial, "wx", 0o600);
        const digest = createHash("sha256");
        let received = 0;
        let last = 0;
        notify(0, "downloading");
        for await (const chunk of response.body || []) {
          touch();
          received += chunk.byteLength;
          if (received > asset.size || received > MAX_PACKAGE_BYTES) throw new Error("Paket boyut sınırını aşıyor");
          digest.update(chunk);
          await handle.writeFile(chunk); // Parçalı yazım + geri basınç; paket RAM'e alınmaz.
          if (now() - last >= 100) { notify(received, "downloading"); last = now(); }
        }
        notify(received, "verifying");
        if (received !== asset.size || digest.digest("hex") !== hash) throw new Error("SHA-256 bütünlük doğrulaması başarısız");
        await handle.sync();
        await handle.close();
        handle = null;
        await fs.rename(partial, file);
        downloaded = { path: file, name: asset.name, sha256: hash, size: received };
        success = true;
        return { ...downloaded };
      } finally {
        clearTimeout(idle);
        abort.abort();
        await handle?.close().catch(() => {});
        if (!success) await fs.rm(folder, { recursive: true, force: true }).catch(() => {});
      }
    })();
    try { return await downloading; } finally { downloading = null; }
  }

  async function open() {
    if (downloading || checking || opening) throw new Error("Bir güncelleme işlemi zaten sürüyor");
    if (!downloaded) throw new Error("Doğrulanmış indirme yok");
    opening = true;
    try {
      const info = await fs.lstat(downloaded.path);
      const file = await fs.realpath(downloaded.path);
      const relative = path.relative(await fs.realpath(directory), file);
      if (!info.isFile() || info.isSymbolicLink() || info.size !== downloaded.size ||
          relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("İndirilen paket değişmiş veya taşınmış");
      const digest = createHash("sha256");
      for await (const chunk of createReadStream(file)) digest.update(chunk);
      if (digest.digest("hex") !== downloaded.sha256) throw new Error("İndirilen paket bütünlüğü değişmiş");
      // Yükleyici kendiliğinden çalıştırılmaz; sadece kullanıcı onaylı paket gösterilir.
      await reveal(file);
      return "revealed";
    } finally { opening = false; }
  }

  return { check, download, open };
}

module.exports = { createUpdater, platformFor, packageMatches, safeReleaseUrl, safeRedirect, trustedUiUrl, checksumFromList, RELEASE_API };
