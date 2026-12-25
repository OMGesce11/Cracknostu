"use strict";
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const AdmZip = require("adm-zip");
const yazl = require("yazl");
const { pipeline } = require("node:stream/promises");
const yauzl = require("yauzl");
const { crc32 } = require("node:zlib");
const { Transform } = require("node:stream");

const AUDIO = ["mp3", "wav", "ogg", "flac", "aac", "m4a", "opus", "wma", "aiff"];
const VIDEO = ["mp4", "mkv", "avi", "mov", "webm", "flv", "wmv", "3gp", "gif"];
const FORMATS = new Set(["png", "jpg", "webp", "bmp", "ico", "json", "csv", "html", "pdf", "txt", "xml", "yaml", "zip", ...AUDIO, ...VIDEO]);
const COMBINATIONS = Object.fromEntries([
  ...AUDIO.map((ext) => [ext, [...AUDIO.filter((format) => format !== ext), "zip"]]),
  ...VIDEO.map((ext) => [ext, [...VIDEO.filter((format) => format !== ext), ...AUDIO, "zip"]]),
]);
function safeStem(input) {
  let stem = path.basename(String(input || "file")).replace(/\.[^.]*$/, "").replace(/[<>:"/\\|?*\x00-\x1f]/g, " ").replace(/[. ]+$/g, "").trim().slice(0, 100);
  if (!stem || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem)) stem = "dosya";
  return stem;
}
async function writeUnique(dir, name, ext, bytes) {
  if (!FORMATS.has(ext)) throw new Error("Desteklenmeyen çıktı biçimi");
  await fsp.mkdir(dir, { recursive: true });
  const stem = safeStem(name);
  for (let i = 0; i < 10000; i++) {
    const filename = `${stem}${i ? ` (${i})` : ""}.${ext}`;
    const output = path.join(dir, filename);
    try { await fsp.writeFile(output, bytes, { flag: "wx", mode: 0o600 }); return { name: filename, path: output }; }
    catch (error) { if (error.code !== "EEXIST") throw error; }
  }
  throw new Error("Çıktı için boş dosya adı bulunamadı");
}
// Stream selected files into ZIP instead of buffering their entire contents.
async function zipFiles(dir, name, files) {
  await fsp.mkdir(dir, { recursive: true });
  const stem = safeStem(name); let output, handle;
  for (let i = 0; i < 10000; i++) {
    const filename = `${stem}${i ? ` (${i})` : ""}.zip`;
    try { output = path.join(dir, filename); handle = await fsp.open(output, "wx", 0o600); break; }
    catch (error) { if (error.code !== "EEXIST") throw error; }
  }
  if (!handle) throw new Error("Çıktı için boş dosya adı bulunamadı");
  const zip = new yazl.ZipFile();
  zip.on("error", (error) => zip.outputStream.destroy(error));
  const writing = pipeline(zip.outputStream, handle.createWriteStream());
  try {
    for (const file of files) zip.addFile(file.path, file.name);
    zip.end(); await writing;
    return { name: path.basename(output), path: output };
  } catch (error) {
    zip.outputStream.destroy(); await writing.catch(() => {});
    await fsp.unlink(output).catch(() => {}); throw error;
  }
}
function durationSeconds(line) {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}
function parseProgress(line, duration) {
  const m = /^out_time_(?:us|ms)=(\d+)$/.exec(line.trim());
  return m && duration > 0 ? Math.min(99, Math.max(0, Number(m[1]) / 1e6 / duration * 100)) : null;
}
function checkBinary(binary) {
  return new Promise((resolve) => {
    let child;
    try { child = spawn(binary, ["-version"], { windowsHide: true, stdio: "ignore" }); } catch { resolve(false); return; }
    const timer = setTimeout(() => { child.kill(); resolve(false); }, 2000); timer.unref?.();
    child.once("error", () => { clearTimeout(timer); resolve(false); });
    child.once("close", (code) => { clearTimeout(timer); resolve(code === 0); });
  });
}
function createConverter({ app, BrowserWindow, dialog, shell, notify }) {
  const selections = new WeakMap(), overrides = new WeakMap();
  const downloads = () => app.getPath("downloads");
  async function findFfmpeg(entry) {
    const candidates = [overrides.get(entry), process.env.CN_FFMPEG, path.join(app.getPath("userData"), "bin", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"), path.join(process.resourcesPath || app.getAppPath(), process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"), path.join(path.dirname(process.execPath), process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"), "ffmpeg"].filter(Boolean);
    for (const candidate of candidates) if (await checkBinary(candidate)) return candidate;
    return null;
  }
  async function chooseInput(entry) {
    const picked = await dialog.showOpenDialog(entry.win, { title: "Dönüştürülecek dosyayı seç", properties: ["openFile"], filters: [{ name: "Tüm Desteklenen Dosyalar (*.*)", extensions: ["*"] }] });
    if (picked.canceled || !picked.filePaths[0]) return null;
    const input = picked.filePaths[0], ext = path.extname(input).slice(1).toLowerCase();
    const stat = await fsp.stat(input);
    if (!stat.isFile()) throw new Error("Seçilen dosya okunamıyor");
    if (ext === "zip") {
      const id = randomUUID(); selections.set(entry, { id, input, ext });
      return { id, name: path.basename(input), formats: ["extract"] };
    }
    if (!COMBINATIONS[ext]) {
      return { name: path.basename(input), base64: (await fsp.readFile(input)).toString("base64") };
    }
    const id = randomUUID(); selections.set(entry, { id, input, ext });
    return { id, name: path.basename(input), formats: COMBINATIONS[ext] };
  }
  async function chooseFfmpeg(entry) {
    const picked = await dialog.showOpenDialog(entry.win, { title: "ffmpeg çalıştırılabilir dosyasını seç", properties: ["openFile"] });
    if (picked.canceled || !picked.filePaths[0]) return false;
    if (!await checkBinary(picked.filePaths[0])) throw new Error("Seçilen dosya ffmpeg olarak çalıştırılamadı");
    overrides.set(entry, picked.filePaths[0]); return true;
  }
  async function saveData(name, ext, base64) {
    if (typeof base64 !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) throw new Error("Dosya verisi geçersiz veya çok büyük");
    return writeUnique(downloads(), name, ext, Buffer.from(base64, "base64"));
  }
  function decode(base64) {
    if (typeof base64 !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) throw new Error("Dosya verisi geçersiz veya çok büyük");
    return Buffer.from(base64, "base64");
  }
  async function zipData(name, base64) {
    const zip = new AdmZip();
    const filename = path.basename(String(name || "dosya").replace(/\\/g, "/")).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 160) || "dosya";
    zip.addFile(filename, decode(base64));
    return writeUnique(downloads(), name, "zip", zip.toBuffer());
  }
  async function zipSelected(entry, id) {
    const selected = selections.get(entry);
    if (!selected || selected.id !== id) throw new Error("Önce geçerli bir dosya seçin");
    const stat = await fsp.stat(selected.input);
    if (!stat.isFile()) throw new Error("Seçilen dosya okunamıyor");
    return zipFiles(downloads(), path.basename(selected.input), [{ path: selected.input, name: path.basename(selected.input) }]);
  }
  async function zipChoose(entry) {
    const picked = await dialog.showOpenDialog(entry.win, { title: "ZIP içine eklenecek dosyaları seç", properties: ["openFile", "multiSelections"] });
    if (picked.canceled || !picked.filePaths.length) return null;
    const names = new Set(), files = [];
    for (const file of picked.filePaths) {
      const stat = await fsp.stat(file);
      if (!stat.isFile()) throw new Error("Seçilen dosya okunamıyor");
      const name = path.basename(file).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
      if (names.has(name.toLowerCase())) throw new Error("Aynı adlı dosyalar birlikte paketlenemez.");
      names.add(name.toLowerCase()); files.push({ path: file, name });
    }
    return zipFiles(downloads(), "arsiv", files);
  }
  async function extract(name, base64) { return extractZip(name, decode(base64)); }
  async function extractSelected(entry, id) {
    const selected = selections.get(entry);
    if (!selected || selected.id !== id || selected.ext !== "zip") throw new Error("Önce geçerli bir ZIP dosyası seçin");
    return extractZip(path.basename(selected.input), selected.input);
  }
  async function extractZip(name, input) {
    const zip = await new Promise((resolve, reject) => {
      const options = { lazyEntries: true, autoClose: false, validateEntrySizes: true };
      const callback = (error, value) => error ? reject(error) : resolve(value);
      if (Buffer.isBuffer(input)) yauzl.fromBuffer(input, options, callback); else yauzl.open(input, options, callback);
    });
    // Never let an emitted ZIP parser error crash the main process.
    zip.on("error", () => {});
    const next = () => new Promise((resolve, reject) => {
      const cleanup = () => { zip.off("entry", onEntry); zip.off("end", onEnd); zip.off("error", onError); };
      const onEntry = (entry) => { cleanup(); resolve(entry); };
      const onEnd = () => { cleanup(); resolve(null); };
      const onError = (error) => { cleanup(); reject(error); };
      zip.once("entry", onEntry); zip.once("end", onEnd); zip.once("error", onError); zip.readEntry();
    });
    await fsp.mkdir(downloads(), { recursive: true });
    let dir; const stem = safeStem(name), names = new Set(); let count = 0;
    try {
      for (let i = 0; i < 10000; i++) { const candidate = path.join(downloads(), `${stem}${i ? ` (${i})` : ""}`); try { await fsp.mkdir(candidate); dir = candidate; break; } catch (error) { if (error.code !== "EEXIST") throw error; } }
      if (!dir) throw new Error("Boş klasör adı bulunamadı.");
      while (true) {
        let entry;
        try { entry = await next(); } catch { throw new Error("ZIP içinde güvenli olmayan dosya yolu veya bozuk içerik var."); }
        if (!entry) break;
        const raw = entry.fileName.replace(/\\/g, "/"), parts = raw.split("/");
        if (raw.startsWith("/") || parts.some((part, i) => (!part && i !== parts.length - 1) || part === "." || part === ".." || /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new Error("ZIP içinde güvenli olmayan dosya yolu var.");
        if ((entry.externalFileAttributes >>> 16 & 0o170000) === 0o120000 || (entry.generalPurposeBitFlag & 1) || ![0, 8].includes(entry.compressionMethod)) throw new Error("ZIP içeriği desteklenmiyor.");
        if (raw.endsWith("/")) continue;
        if (names.has(raw.toLowerCase())) throw new Error("ZIP içinde yinelenen dosya var.");
        names.add(raw.toLowerCase()); count++;
        const disk = await fsp.statfs(dir);
        const free = Number(disk.bavail) * Number(disk.bsize);
        if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0 || entry.uncompressedSize > Math.max(0, free - 16 * 1024 * 1024)) throw new Error("ZIP için yeterli boş disk alanı yok.");
        const dest = path.join(dir, ...parts); await fsp.mkdir(path.dirname(dest), { recursive: true });
        const input = await new Promise((resolve, reject) => zip.openReadStream(entry, (error, stream) => error ? reject(error) : resolve(stream)));
        let checksum = 0, bytes = 0;
        const verify = new Transform({ transform(chunk, _encoding, callback) { bytes += chunk.length; checksum = crc32(chunk, checksum); callback(null, chunk); } });
        await pipeline(input, verify, fs.createWriteStream(dest, { flags: "wx", mode: 0o600 }));
        if (bytes !== entry.uncompressedSize || (checksum >>> 0) !== (entry.crc32 >>> 0)) throw new Error("ZIP içeriği bozuk.");
      }
      if (!count) throw new Error("ZIP içinde dosya bulunamadı.");
      return { name: path.basename(dir), path: dir };
    } catch (error) { if (dir) await fsp.rm(dir, { recursive: true, force: true }); throw error; }
    finally { zip.close(); }
  }
  async function pdf(name, html) {
    if (typeof html !== "string") throw new Error("Belge çok büyük");
    const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, devTools: false } });
    try {
      const document = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><style>body{font-family:sans-serif;line-height:1.5;overflow-wrap:anywhere}pre{white-space:pre-wrap}img{max-width:100%}</style></head><body>${html}</body></html>`;
      await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(document)}`);
      return await writeUnique(downloads(), name, "pdf", await window.webContents.printToPDF({ printBackground: true }));
    } finally { if (!window.isDestroyed()) window.destroy(); }
  }
  async function transcode(entry, id, ext, bitrate = 192) {
    const selected = selections.get(entry);
    if (!selected || selected.id !== id || !COMBINATIONS[selected.ext]?.includes(ext)) throw new Error("Önce geçerli bir medya dosyası seçin");
    if (![128, 192, 320].includes(bitrate)) throw new Error("Desteklenmeyen ses bit hızı");
    const binary = await findFfmpeg(entry);
    if (!binary) throw new Error("ffmpeg bulunamadı; ffmpeg dosyasını seçin veya indirme sayfasını açın.");
    await fsp.mkdir(downloads(), { recursive: true });
    const temp = path.join(downloads(), `.cracknostu-${randomUUID()}.${ext}`);
    const args = ["-hide_banner", "-nostdin", "-n", "-protocol_whitelist", "file,pipe", "-i", selected.input, "-map_metadata", "-1", ...(["mp3", "ogg", "aac", "m4a", "opus", "wma"].includes(ext) ? ["-b:a", `${bitrate}k`] : []), ...(AUDIO.includes(ext) ? ["-vn"] : []), "-progress", "pipe:1", "-nostats", temp];
    let duration = 0, stderr = "", pendingOut = "", pendingErr = "", last = -1;
    const publish = (percent) => { if (percent !== null && Math.floor(percent) !== last) { last = Math.floor(percent); notify(entry, { id, percent: last }); } };
    try {
      await new Promise((resolve, reject) => {
        const child = spawn(binary, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
        child.stdout.on("data", (chunk) => { pendingOut = (pendingOut + chunk.toString()).slice(-65536); const lines = pendingOut.split(/\r?\n/); pendingOut = lines.pop(); for (const line of lines) publish(parseProgress(line, duration)); });
        child.stderr.on("data", (chunk) => { const text = chunk.toString(); stderr = (stderr + text).slice(-6000); pendingErr = (pendingErr + text).slice(-65536); const lines = pendingErr.split(/\r?\n/); pendingErr = lines.pop(); for (const line of lines) duration ||= durationSeconds(line); });
        child.once("error", reject); child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg dönüştüremedi: ${stderr.slice(-600)}`)));
      });
      // COPYFILE_EXCL prevents overwriting an existing file. The temporary file stays in Downloads.
      const stem = safeStem(path.basename(selected.input));
      for (let i = 0; i < 10000; i++) {
        const name = `${stem}${i ? ` (${i})` : ""}.${ext}`, destination = path.join(downloads(), name);
        try { await fsp.copyFile(temp, destination, fs.constants.COPYFILE_EXCL); publish(100); return { name, path: destination }; }
        catch (error) { if (error.code !== "EEXIST") throw error; }
      }
      throw new Error("Çıktı için boş dosya adı bulunamadı");
    } finally { await fsp.unlink(temp).catch(() => {}); }
  }
  return { chooseInput, chooseFfmpeg, ffmpegStatus: async (entry) => Boolean(await findFfmpeg(entry)), openFfmpeg: () => shell.openExternal("https://ffmpeg.org/download.html"), saveData, pdf, transcode, zipData, zipSelected, zipChoose, extract, extractSelected };
}
module.exports = { createConverter, safeStem, writeUnique, durationSeconds, parseProgress, COMBINATIONS };
