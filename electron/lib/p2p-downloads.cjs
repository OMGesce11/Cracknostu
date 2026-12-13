"use strict";
/**
 * Ayrı ve dar P2P disk yetkisi. Güncelleme sistemiyle hiçbir yetki/yol paylaşmaz.
 *
 * Gelen parçalar RAM'de biriktirilmez: her dosya için **İndirilenler**
 * klasöründe `fs.createWriteStream` açılır, parça doğrudan akışa yazılır ve
 * geri basınç (`drain`) beklenir. En fazla tek 64 KiB parça bellekte durur.
 */
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const MAX_CHUNK = 64 * 1024;

function safeName(value) {
  if (typeof value !== "string" || value.length > 1024) throw new Error("Geçersiz dosya adı");
  let name = value.replace(/[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "-").replace(/^[. ]+|[. ]+$/g, "") || "dosya";
  const ext = /\.[\p{L}\p{N}]{1,16}$/u.exec(name)?.[0] || "";
  let stem = name.slice(0, name.length - ext.length);
  while (Buffer.byteLength(stem + ext) > 200) stem = Array.from(stem).slice(0, -1).join("");
  name = stem + ext;
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ? `_${name}` : name;
}
function trustedP2PUi(event, owner, packagedUrl, devUrl) {
  if (!owner || owner.win.webContents !== event?.sender || !event.senderFrame || event.senderFrame.parent || event.senderFrame !== event.sender.mainFrame) return false;
  try {
    const url = new URL(event.senderFrame.url);
    const expected = new URL(devUrl || packagedUrl);
    return url.origin === expected.origin && url.protocol === expected.protocol && url.host === expected.host && url.pathname === expected.pathname && url.username === "" && url.password === "";
  } catch { return false; }
}
function createP2PDownloads({ downloadDir }) {
  const entries = new Map();
  const lookup = (owner, token) => {
    const entry = typeof token === "string" && entries.get(token);
    if (!entry || entry.owner !== owner || entry.aborted) throw new Error("Dosya yetkisi geçersiz");
    return entry;
  };
  const removePartial = async (entry) => {
    try { await entry.opening; } catch { /* begin hatası */ }
    try { entry.stream?.destroy(); } catch { /* zaten kapalı */ }
    try { await fs.unlink(entry.partial); } catch { /* oluşturulmadı */ }
  };
  const exclusive = async (entry, operation) => {
    if (entry.busy) throw new Error("Önceki disk yazımı tamamlanmadı");
    entry.busy = true;
    const task = (async () => {
      await entry.opening;
      if (entry.aborted) throw new Error("Dosya iptal edildi");
      if (entry.streamError) throw entry.streamError;
      return operation();
    })();
    entry.task = task;
    try { return await task; } finally { entry.busy = false; }
  };
  /** `stream.write` geri basıncı: tampon boşalana kadar yeni parça kabul edilmez. */
  const writeChunk = (entry, bytes) => new Promise((resolve, reject) => {
    if (entry.streamError) { reject(entry.streamError); return; }
    if (entry.stream.write(bytes)) { resolve(); return; }
    const cleanup = () => {
      entry.stream.removeListener("drain", onDrain);
      entry.stream.removeListener("error", onError);
    };
    const onDrain = () => { cleanup(); resolve(); };
    const onError = (error) => { cleanup(); reject(error); };
    entry.stream.once("drain", onDrain);
    entry.stream.once("error", onError);
  });
  const abort = async (owner, token) => {
    const entry = entries.get(token);
    if (!entry || entry.owner !== owner) return;
    entry.aborted = true;
    entries.delete(token);
    try { await entry.task; } catch { /* başarısız yazım da temizlenir */ }
    await removePartial(entry);
  };
  return {
    async begin(owner, { fileName, fileSize }) {
      const name = safeName(fileName);
      if (!Number.isSafeInteger(fileSize) || fileSize < 0) throw new Error("Geçersiz dosya boyutu");
      if (entries.size >= 32 || [...entries.values()].filter((item) => item.owner === owner).length >= 8) throw new Error("Çok fazla açık dosya");
      const root = path.resolve(downloadDir());
      const token = randomUUID();
      const entry = { owner, token, name, root, partial: path.join(root, `.cracknostu-${token}.part`), size: fileSize, offset: 0,
        stream: null, opening: null, task: null, busy: false, aborted: false, streamError: null };
      entries.set(token, entry);
      entry.opening = (async () => {
        await fs.mkdir(root, { recursive: true });
        entry.stream = fsSync.createWriteStream(entry.partial, { flags: "wx", mode: 0o600, highWaterMark: MAX_CHUNK });
        entry.stream.on("error", (error) => { entry.streamError = error; });
        await new Promise((resolve, reject) => {
          entry.stream.once("open", resolve);
          entry.stream.once("error", reject);
        });
      })();
      try {
        await entry.opening;
        if (entry.aborted) throw new Error("Pencere kapandı");
        return token;
      } catch (error) {
        entries.delete(token);
        await removePartial(entry);
        throw error;
      }
    },
    async write(owner, { token, offset, data }) {
      const entry = lookup(owner, token);
      // IPC'den en fazla TEK 64 KiB parça; sıralı yazım bitmeden yeni kredi yok.
      if (!Number.isSafeInteger(offset) || offset !== entry.offset || typeof data !== "string" || data.length > Math.ceil(MAX_CHUNK / 3) * 4 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)) throw new Error("Geçersiz dosya parçası");
      const bytes = Buffer.from(data, "base64");
      if (!bytes.length || bytes.length > MAX_CHUNK || entry.offset + bytes.length > entry.size) throw new Error("Dosya boyutu aşıldı");
      return exclusive(entry, async () => {
        await writeChunk(entry, bytes);
        entry.offset += bytes.length;
        return entry.offset;
      });
    },
    async finish(owner, { token }) {
      const entry = lookup(owner, token);
      return exclusive(entry, async () => {
        if (entry.offset !== entry.size) throw new Error("Eksik dosya tamamlanamaz");
        await new Promise((resolve, reject) => {
          if (entry.streamError) { reject(entry.streamError); return; }
          entry.stream.end(resolve);
          entry.stream.once("error", reject);
        });
        if (entry.streamError) throw entry.streamError;
        // Disk üzerindeki `.part` dosyası kalıcı olarak senkronlanır.
        const handle = await fs.open(entry.partial, "r+");
        try { await handle.sync(); } finally { await handle.close(); }
        const ext = path.extname(entry.name);
        const stem = entry.name.slice(0, entry.name.length - ext.length);
        for (let suffix = 0; ; suffix++) {
          if (entry.aborted) throw new Error("Dosya iptal edildi");
          const target = path.join(entry.root, suffix ? `${stem} (${suffix})${ext}` : entry.name);
          try {
            // link + unlink: var olan dosya/symlink ASLA ezilmez (rename POSIX'te ezer).
            await fs.link(entry.partial, target);
          } catch (error) { if (error.code === "EEXIST") continue; throw error; }
          await fs.unlink(entry.partial);
          entries.delete(token);
          return target;
        }
      });
    },
    abort: (owner, { token }) => abort(owner, token),
    async abortOwner(owner) { await Promise.all([...entries.values()].filter((entry) => entry.owner === owner).map((entry) => abort(owner, entry.token))); },
  };
}
module.exports = { createP2PDownloads, trustedP2PUi, safeName, MAX_CHUNK };
