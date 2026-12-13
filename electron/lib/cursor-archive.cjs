"use strict";
const AdmZip = require("adm-zip");
const { inflateRawSync } = require("node:zlib");
const { crc32 } = require("adm-zip/util");
const LIMIT = 600_000, TOTAL = 8_000_000;
function unpackCursorZip(encoded) {
  if (typeof encoded !== "string" || encoded.length > 12_000_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw new Error("İmleç paketi geçersiz veya çok büyük");
  const zip = new AdmZip(Buffer.from(encoded, "base64")), entries = zip.getEntries();
  if (entries.length > 500) throw new Error("ZIP içinde çok fazla dosya var");
  let total = 0; const result = [];
  for (const entry of entries) {
    const name = entry.entryName.split(/[\\/]/).pop() || "";
    if (entry.isDirectory || !/\.(?:cur|ani|png|svg|gif)$/i.test(name)) continue;
    if (entry.header.encrypted || ![0, 8].includes(entry.header.method)) throw new Error("Şifreli veya desteklenmeyen ZIP girdisi");
    if (entry.header.size < 1 || entry.header.size > LIMIT || (total += entry.header.size) > TOTAL || result.length >= 100) throw new Error("ZIP içindeki imleçler çok büyük veya çok fazla");
    const compressed = entry.getCompressedData();
    const data = entry.header.method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: LIMIT });
    if (data.length !== entry.header.size || (crc32(data) >>> 0) !== (entry.header.crc >>> 0)) throw new Error("ZIP içeriği bozuk");
    result.push({ name: name.slice(0, 160), base64: data.toString("base64") });
  }
  if (!result.length) throw new Error("ZIP içinde desteklenen imleç bulunamadı");
  return result;
}
module.exports = { unpackCursorZip };
