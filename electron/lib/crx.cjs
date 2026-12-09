"use strict";

/**
 * Chrome Web Store uzantıları — gerçek `.crx` kurulumu.
 *
 * Akış:
 *
 *  1. Mağaza sayfasındaki "⚡ Cracknostu'ya İndir" düğmesi 32 karakterlik
 *     uzantı kimliğini (`[a-p]{32}`) ana sürece yollar.
 *  2. Paket Google'ın CRX uç noktasından indirilir.
 *  3. **CRX3 başlığı atılır** (`Cr24` + sürüm + başlık uzunluğu) ve kalan ZIP
 *     güvenli biçimde `userData/extensions/<ID>` klasörüne çıkarılır
 *     (zip-slip koruması: `..`, mutlak yol ve sürücü harfleri reddedilir).
 *  4. Kayıt `registry.json`'a yazılır (`enabled`, `pinned`, `access`).
 *     Uygulama her açıldığında etkin uzantılar otomatik yüklenir.
 *
 * Bu modül **Electron'suz** çalışır: indirme `fetchBuffer` olarak dışarıdan
 * verilir, böylece testler gerçek CRX/ZIP verisiyle koşabilir.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const AdmZip = require("adm-zip");

/** Chrome uzantı kimlikleri yalnızca a–p harflerinden oluşan 32 karakterdir. */
const ID_PATTERN = /^[a-p]{32}$/;
const CRX_MAGIC = Buffer.from("Cr24", "ascii");
const MAX_CRX_BYTES = 64 * 1024 * 1024;
const MAX_ENTRIES = 4000;

/** Mağaza adreslerinden kimliği çıkarır (yol ya da `?id=`). */
function extensionIdFromUrl(url) {
  const text = String(url || "");
  const fromPath = text.match(/\/([a-p]{32})(?:[/?#]|$)/);
  if (fromPath) return fromPath[1];
  const fromQuery = text.match(/[?&]id=([a-p]{32})(?:[&#]|$)/);
  if (fromQuery) return fromQuery[1];
  return null;
}

function isValidExtensionId(id) {
  return typeof id === "string" && ID_PATTERN.test(id);
}

/** Google CRX uç noktası (mağaza indirmesinin arkasındaki adres). */
function crxUrlFor(id) {
  if (!isValidExtensionId(id)) throw new Error("Geçersiz uzantı kimliği");
  return (
    "https://clients2.google.com/service/update2/crx?response=redirect" +
    "&prodversion=131.0.0.0&acceptformat=crx2,crx3" +
    `&x=id%3D${id}%26uc`
  );
}

/** Alternatif uç nokta: ilki 404 verirse denenir. */
function crxMirrorUrlFor(id) {
  if (!isValidExtensionId(id)) throw new Error("Geçersiz uzantı kimliği");
  return `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=131.0.0.0&x=id%3D${id}%26uc`;
}

/**
 * CRX başlığını atıp ZIP gövdesini döndürür.
 *
 * - CRX3: `Cr24` · uint32 sürüm=3 · uint32 başlık boyu · protobuf başlık · ZIP
 * - CRX2: `Cr24` · uint32 sürüm=2 · uint32 açık anahtar boyu · uint32 imza
 *   boyu · anahtar · imza · ZIP
 * - CRX değilse (ör. doğrudan ZIP) gövde olduğu gibi döner.
 */
function stripCrx(buffer) {
  const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (data.length < 16) throw new Error("Paket çok küçük");
  if (data.length > MAX_CRX_BYTES) throw new Error("Paket boyutu sınırı aşıldı");

  if (!data.subarray(0, 4).equals(CRX_MAGIC)) {
    if (data[0] === 0x50 && data[1] === 0x4b) return { zip: data, version: 0 };
    throw new Error("CRX imzası bulunamadı");
  }

  const version = data.readUInt32LE(4);
  if (version === 3) {
    const headerSize = data.readUInt32LE(8);
    const start = 12 + headerSize;
    if (headerSize <= 0 || start > data.length) throw new Error("CRX3 başlığı bozuk");
    return { zip: data.subarray(start), version };
  }

  if (version === 2) {
    const keySize = data.readUInt32LE(8);
    const sigSize = data.readUInt32LE(12);
    const start = 16 + keySize + sigSize;
    if (start >= data.length) throw new Error("CRX2 başlığı bozuk");
    return { zip: data.subarray(start), version };
  }

  throw new Error(`Desteklenmeyen CRX sürümü: ${version}`);
}

/** ZIP girdi adı güvenli mi? (`../`, `/etc/passwd`, `C:\…` reddedilir) */
function isSafeEntry(name) {
  const entry = String(name || "").replace(/\\/g, "/");
  if (!entry || entry.endsWith("/")) return false;
  if (entry.startsWith("/") || /^[a-zA-Z]:/.test(entry)) return false;
  if (entry.split("/").some((part) => part === ".." || part === ".")) return false;
  if (entry.includes("\0")) return false;
  return true;
}

/**
 * ZIP'i hedef klasöre çıkarır. Girdiler tek tek yazılır: hiçbir dosya hedef
 * klasörün dışına çıkamaz.
 */
function extractZip(zipBuffer, destDir) {
  const zip = new AdmZip(Buffer.isBuffer(zipBuffer) ? zipBuffer : Buffer.from(zipBuffer));
  const entries = zip.getEntries();
  if (!entries.length) throw new Error("ZIP boş");
  if (entries.length > MAX_ENTRIES) throw new Error("ZIP çok fazla dosya içeriyor");

  const root = path.resolve(destDir);
  fs.mkdirSync(root, { recursive: true });

  const written = [];
  for (const entry of entries) {
    const name = String(entry.entryName || "");
    if (!isSafeEntry(name)) {
      if (entry.isDirectory) continue;
      throw new Error(`Güvensiz ZIP girdisi: ${name}`);
    }
    const target = path.resolve(root, name);
    if (target !== root && !target.startsWith(root + path.sep)) {
      throw new Error(`Güvensiz ZIP yolu: ${name}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, zip.readFile(entry));
    written.push(name);
  }

  return written;
}

/** Yüklenen uzantının manifesti (yoksa/bozuksa `null`). */
function readManifest(dir) {
  try {
    const raw = fs.readFileSync(path.join(dir, "manifest.json"), "utf8");
    const manifest = JSON.parse(raw);
    if (!manifest || typeof manifest !== "object") return null;
    return manifest;
  } catch {
    return null;
  }
}

/**
 * Chrome kimliği yerine yerel kurulumlar için **kararlı** kimlik üretir.
 * Aynı girdi her zaman aynı `[a-p]{32}` kimliğini verir.
 */
function idFromSeed(seed) {
  const digest = crypto.createHash("sha256").update(String(seed)).digest();
  let id = "";
  for (let index = 0; index < 32; index += 1) {
    id += String.fromCharCode(97 + (digest[index] % 16));
  }
  return id;
}

function displayName(manifest, fallback) {
  const name = manifest?.name;
  if (typeof name === "string" && name.trim()) return name.trim().slice(0, 80);
  if (name && typeof name === "object" && typeof name.message === "string") {
    return name.message.trim().slice(0, 80);
  }
  return fallback;
}

function manifestVersion(manifest) {
  const version = manifest?.version;
  return typeof version === "string" && version.trim() ? version.trim().slice(0, 32) : "0.0.0";
}

/** popup/action adresi (`chrome-extension://<ID>/…`) — yoksa `null`. */
function popupPath(manifest) {
  const candidates = [manifest?.action?.default_popup, manifest?.browser_action?.default_popup];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) {
      return value.trim().replace(/^\/+/, "");
    }
  }
  return null;
}

/**
 * Manifest'teki `icons` girdilerini **büyükten küçüğe** sıralar.
 * (`action.default_icon` da kabul edilir.)
 */
function iconFiles(manifest) {
  const source = manifest?.icons && typeof manifest.icons === "object" ? manifest.icons : {};
  const entries = Object.entries(source)
    .map(([size, file]) => ({ size: Number(size) || 0, file: String(file || "").trim() }))
    .filter((entry) => entry.file);
  if (entries.length === 0) {
    const fallback = manifest?.action?.default_icon ?? manifest?.browser_action?.default_icon;
    if (typeof fallback === "string" && fallback.trim()) {
      entries.push({ size: 16, file: fallback.trim() });
    }
  }
  return entries.sort((a, b) => b.size - a.size);
}

/** Araç çubuğu için en büyük simge dosyası (klasöre göre, güvenli). */
function iconPath(manifest) {
  const best = iconFiles(manifest)[0];
  if (!best) return null;
  return isSafeEntry(best.file) ? best.file : null;
}

/**
 * @param {object} options
 * @param {string} options.dir `userData/extensions`
 * @param {(url: string) => Promise<Buffer>} [options.fetchBuffer] CRX indirici
 */
function createCrxStore({ dir, fetchBuffer = null }) {
  const root = dir;
  const registryPath = path.join(root, "registry.json");

  function readRegistry() {
    try {
      const parsed = JSON.parse(fs.readFileSync(registryPath, "utf8"));
      if (parsed && typeof parsed === "object" && parsed.extensions && typeof parsed.extensions === "object") {
        return parsed.extensions;
      }
    } catch {
      /* ilk çalıştırma */
    }
    return {};
  }

  function writeRegistry(extensions) {
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(registryPath, JSON.stringify({ version: 1, extensions }, null, 2), "utf8");
  }

  function entryDir(id) {
    return path.join(root, id);
  }

  function record(id) {
    const extensions = readRegistry();
    return extensions[id] || null;
  }

  /** Kurulu uzantılar (arayüz için sıralı: sabitlenenler önce). */
  function list() {
    const extensions = readRegistry();
    return Object.values(extensions)
      .filter((item) => item && isValidExtensionId(item.id))
      .map((item) => ({
        id: item.id,
        name: item.name,
        version: item.version,
        path: item.path,
        enabled: item.enabled !== false,
        pinned: Boolean(item.pinned),
        access: item.access === "request" ? "request" : "full",
        installedAt: item.installedAt || "",
        hasPopup: Boolean(popupPath(readManifest(item.path))),
        popup: popupPath(readManifest(item.path)),
        iconPath: iconPath(readManifest(item.path)),
        loaded: Boolean(item.loaded),
      }))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name, "tr"));
  }

  /** Kurulum: geçici klasöre çıkar → doğrula → kalıcı klasöre taşı. */
  function installFromBuffer(id, buffer, extra = {}) {
    const targetId = isValidExtensionId(id) ? id : idFromSeed(extra.seed || id || String(Date.now()));
    const staging = `${entryDir(targetId)}.tmp`;
    fs.rmSync(staging, { recursive: true, force: true });

    const { zip, version } = stripCrx(buffer);
    extractZip(zip, staging);

    const manifest = readManifest(staging);
    if (!manifest) {
      fs.rmSync(staging, { recursive: true, force: true });
      throw new Error("Uzantı paketinde geçerli manifest.json yok");
    }

    const destination = entryDir(targetId);
    fs.rmSync(destination, { recursive: true, force: true });
    fs.mkdirSync(root, { recursive: true });
    fs.renameSync(staging, destination);

    const extensions = readRegistry();
    const previous = extensions[targetId] || {};
    const item = {
      id: targetId,
      name: displayName(manifest, targetId),
      version: manifestVersion(manifest),
      path: destination,
      enabled: true,
      pinned: Boolean(previous.pinned),
      access: previous.access === "request" ? "request" : "full",
      installedAt: new Date().toISOString(),
      crxVersion: version,
      manifestVersion: Number(manifest.manifest_version) || 3,
    };
    extensions[targetId] = item;
    writeRegistry(extensions);
    return item;
  }

  /** `.crx` dosyasından kurulum (kimlik manifestten/parmak izinden türetilir). */
  function installFromFile(filePath) {
    const buffer = fs.readFileSync(filePath);
    const derived = idFromSeed(`${path.resolve(filePath)}:${buffer.length}`);
    return installFromBuffer(derived, buffer, { seed: filePath });
  }

  /** Klasörden kurulum: manifesti doğrular, klasörü kopyalar. */
  function installFromFolder(folder) {
    const manifest = readManifest(folder);
    if (!manifest) throw new Error("Klasörde geçerli manifest.json yok");
    const id = idFromSeed(path.resolve(folder));
    const destination = entryDir(id);
    fs.rmSync(destination, { recursive: true, force: true });
    fs.mkdirSync(destination, { recursive: true });
    fs.cpSync(folder, destination, { recursive: true });

    const extensions = readRegistry();
    const previous = extensions[id] || {};
    const item = {
      id,
      name: displayName(manifest, id),
      version: manifestVersion(manifest),
      path: destination,
      enabled: true,
      pinned: Boolean(previous.pinned),
      access: previous.access === "request" ? "request" : "full",
      installedAt: new Date().toISOString(),
      manifestVersion: Number(manifest.manifest_version) || 3,
    };
    extensions[id] = item;
    writeRegistry(extensions);
    return item;
  }

  /** Mağaza kimliğinden indirip kurar. */
  async function installFromStore(id, { urls = null } = {}) {
    if (!isValidExtensionId(id)) throw new Error("Geçersiz uzantı kimliği");
    if (typeof fetchBuffer !== "function") throw new Error("İndirme köprüsü yok");

    const candidates = urls || [crxUrlFor(id), crxMirrorUrlFor(id)];
    let lastError = null;
    for (const url of candidates) {
      try {
        const buffer = await fetchBuffer(url);
        if (!buffer || buffer.length < 512) throw new Error("İndirilen paket boş");
        return installFromBuffer(id, buffer, { seed: id });
      } catch (error) {
        lastError = error;
      }
    }
    throw new Error(`Uzantı indirilemedi: ${lastError ? lastError.message : "bilinmeyen hata"}`);
  }

  function update(id, patch) {
    if (!isValidExtensionId(id)) throw new Error("Geçersiz uzantı kimliği");
    const extensions = readRegistry();
    if (!extensions[id]) throw new Error("Uzantı kurulu değil");
    extensions[id] = { ...extensions[id], ...patch };
    writeRegistry(extensions);
    return extensions[id];
  }

  /** Kayıt + klasörü siler; `onRemove` ile oturumdan düşürülür. */
  function remove(id, { onRemove = null } = {}) {
    if (!isValidExtensionId(id)) throw new Error("Geçersiz uzantı kimliği");
    const extensions = readRegistry();
    const item = extensions[id];
    if (!item) return false;
    delete extensions[id];
    writeRegistry(extensions);
    fs.rmSync(entryDir(id), { recursive: true, force: true });
    if (typeof onRemove === "function") {
      try {
        onRemove(id);
      } catch {
        /* yok sayılır */
      }
    }
    return true;
  }

  function toggle(id, enabled) {
    return update(id, { enabled: Boolean(enabled) });
  }

  function pin(id, pinned) {
    return update(id, { pinned: Boolean(pinned) });
  }

  function setAccess(id, access) {
    return update(id, { access: access === "request" ? "request" : "full" });
  }

  function markLoaded(id, loaded) {
    try {
      return update(id, { loaded: Boolean(loaded) });
    } catch {
      return null;
    }
  }

  /** Açılışta yüklenecek uzantılar (etkin + klasörü duran). */
  function autoLoad() {
    return list()
      .filter((item) => item.enabled && item.path && fs.existsSync(path.join(item.path, "manifest.json")))
      .map((item) => ({ id: item.id, path: item.path }));
  }

  function popupUrl(id) {
    const item = record(id);
    if (!item) return null;
    const relative = popupPath(readManifest(item.path));
    return relative ? `chrome-extension://${id}/${relative}` : null;
  }

  return {
    dir: root,
    list,
    record,
    entryDir,
    installFromBuffer,
    installFromFile,
    installFromFolder,
    installFromStore,
    remove,
    toggle,
    pin,
    setAccess,
    markLoaded,
    autoLoad,
    popupUrl,
  };
}

module.exports = {
  ID_PATTERN,
  MAX_CRX_BYTES,
  extensionIdFromUrl,
  isValidExtensionId,
  crxUrlFor,
  crxMirrorUrlFor,
  stripCrx,
  extractZip,
  readManifest,
  popupPath,
  iconFiles,
  iconPath,
  idFromSeed,
  createCrxStore,
};
