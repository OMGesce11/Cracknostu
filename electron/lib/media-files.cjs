"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");

/** Tek HTTP byte range. Bozuk/çoklu/aralık dışı istek 416 olur. */
function byteRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match || (!match[1] && !match[2]) || size <= 0) return false;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] ? (match[2] ? Math.min(size - 1, Number(match[2])) : size - 1) : size - 1;
  if (![start, end].every(Number.isSafeInteger) || start < 0 || start >= size || end < start) return false;
  return { start, end };
}

/** Büyük videoları readFile/Buffer yerine akış ve Range ile diskten sunar. */
async function fileResponse(file, request = {}, { mime = "application/octet-stream", headers = {} } = {}) {
  let stat;
  try { stat = await fs.promises.stat(file); } catch { return new Response("Not found", { status: 404 }); }
  if (!stat.isFile()) return new Response("Not found", { status: 404 });
  const range = byteRange(new Headers(request.headers || {}).get("range"), stat.size);
  const common = { "content-type": mime, "accept-ranges": "bytes", ...headers };
  if (range === false) return new Response(null, { status: 416, headers: { ...common, "content-range": `bytes */${stat.size}` } });
  const start = range ? range.start : 0;
  const end = range ? range.end : stat.size - 1;
  const length = Math.max(0, end - start + 1);
  const responseHeaders = { ...common, "content-length": String(length) };
  if (range) responseHeaders["content-range"] = `bytes ${start}-${end}/${stat.size}`;
  if (request.method === "HEAD" || length === 0) return new Response(null, { status: range ? 206 : 200, headers: responseHeaders });
  return new Response(Readable.toWeb(fs.createReadStream(file, { start, end, highWaterMark: 256 * 1024 })), {
    status: range ? 206 : 200, headers: responseHeaders,
  });
}

/** Kullanıcının seçtiği medyayı uygulama deposuna sabit bellekle, atomik kopyalar. */
async function importBackground(source, directory) {
  const extension = path.extname(source).toLowerCase();
  if (!/\.(mp4|webm|ogv|ogg|mov|m4v|mkv|gif|png|jpe?g|webp|avif)$/.test(extension)) throw new Error("Desteklenmeyen medya dosyası");
  const stat = await fs.promises.stat(source);
  if (!stat.isFile() || stat.size <= 0) throw new Error("Medya dosyası boş veya okunamıyor");
  await fs.promises.mkdir(directory, { recursive: true });
  const target = path.join(directory, `${randomUUID()}${extension}`);
  const temporary = `${target}.part`;
  try {
    await pipeline(fs.createReadStream(source, { highWaterMark: 256 * 1024 }), fs.createWriteStream(temporary, { flags: "wx", mode: 0o600 }));
    await fs.promises.rename(temporary, target);
    return target;
  } catch (error) {
    await fs.promises.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

module.exports = { byteRange, fileResponse, importBackground };
