import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { PDFDocument, StandardFonts } from "pdf-lib";
const require = createRequire(import.meta.url), AdmZip = require("adm-zip");
async function bundle(entry, name, extra = {}) {
  const output = await build({ entryPoints: [entry], bundle: true, platform: "node", format: "cjs", write: false, logLevel: "silent", ...extra });
  const file = path.resolve(`node_modules/.cache-${name}.cjs`); fs.writeFileSync(file, output.outputFiles[0].text); return require(file);
}
const { convertData } = await bundle("src/lib/dataConvert.ts", "convert-data");
const json = '{"root":{"item":[{"@_id":"a","#text":"one & two"},{"@_id":"b","#text":"three"}]}}';
const xml = convertData(json, "json", "xml"); assert.match(xml, /one &amp; two/);
assert.deepEqual(JSON.parse(convertData(xml, "xml", "json")), JSON.parse(json));
assert.deepEqual(JSON.parse(convertData(convertData(json, "json", "yaml"), "yaml", "json")), JSON.parse(json));
const csv = convertData(json, "json", "csv"); assert.deepEqual(JSON.parse(convertData(csv, "csv", "json")), JSON.parse(json));
for (const from of ["json", "xml", "yaml", "csv"]) {
  const value = from === "json" ? json : convertData(json, "json", from);
  for (const to of ["json", "xml", "yaml", "csv"].filter(x => x !== from)) assert.ok(convertData(value, from, to));
}
assert.throws(() => convertData('<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>', "xml", "json"));
assert.throws(() => convertData('{"invalid name":"x"}', "json", "xml"));
assert.throws(() => convertData('x: 1\nx: 2', "yaml", "json"));
const { extractPdfText } = await bundle("src/lib/pdfExtract.ts", "pdf-extract", { external: ["pdfjs-dist/legacy/build/pdf.mjs"], plugins: [{ name: "worker-test", setup(b) { b.onResolve({ filter: /pdf\.worker\.min\.mjs\?url$/ }, () => ({ path: "worker", namespace: "test" })); b.onLoad({ filter: /.*/, namespace: "test" }, () => ({ contents: `export default ${JSON.stringify(path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs'))}`, loader: "js" })); } }] });
const document = await PDFDocument.create(), font = await document.embedFont(StandardFonts.Helvetica); document.addPage().drawText("PDF extraction test", { font }); document.addPage().drawText("Second page", { font });
const text = await extractPdfText(new Uint8Array(await document.save())); assert.match(text, /PDF extraction test/); assert.match(text, /Second page/);
await assert.rejects(extractPdfText(Uint8Array.of(1, 2, 3)));
const { createConverter } = require("../electron/lib/converter.cjs");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cn-zip-"));
try {
  const first = path.join(tmp, "a.txt"), second = path.join(tmp, "b.txt"); fs.writeFileSync(first, "hello"); fs.writeFileSync(second, "world");
  const converter = createConverter({ app: { getPath: () => tmp }, dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [first, second] }) }, shell: {} });
  const packed = await converter.zipChoose({ win: {} }); const zip = new AdmZip(packed.path); assert.equal(zip.readAsText("a.txt"), "hello"); assert.equal(zip.readAsText("b.txt"), "world");
  const nested = new AdmZip(); nested.addFile("folder/a.txt", Buffer.from("nested"));
  const extracted = await converter.extract("archive.zip", nested.toBuffer().toString("base64")); assert.equal(fs.readFileSync(path.join(extracted.path, "folder/a.txt"), "utf8"), "nested");
  const zipPath = path.join(tmp, "selected.zip"); fs.writeFileSync(zipPath, nested.toBuffer());
  const picker = createConverter({ app: { getPath: () => tmp }, dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [zipPath] }) }, shell: {} });
  const owner = { win: {} }; const selection = await picker.chooseInput(owner); assert.deepEqual(selection.formats, ["extract"]); assert.equal(selection.base64, undefined);
  const selectedOutput = await picker.extractSelected(owner, selection.id); assert.equal(fs.readFileSync(path.join(selectedOutput.path, "folder/a.txt"), "utf8"), "nested");
  await assert.rejects(picker.extractSelected({ win: {} }, selection.id));
  const simple = await converter.zipData("sample.txt", Buffer.from("hi").toString("base64")); assert.equal(new AdmZip(simple.path).readAsText("sample.txt"), "hi");
  // Replace an equal-length entry name to construct a traversal archive.
  const evil = new AdmZip(); evil.addFile("aa/x.txt", Buffer.from("bad")); const raw = evil.toBuffer();
  for (let i = 0; i < raw.length - 8; i++) if (raw.subarray(i, i + 8).toString() === "aa/x.txt") raw.write("../x.txt", i);
  await assert.rejects(converter.extract("evil.zip", raw.toString("base64")), /güvenli olmayan/);
  assert.equal(fs.existsSync(path.join(tmp, "x.txt")), false);
  const corrupted = Buffer.from(nested.toBuffer());
  const central = corrupted.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); assert.ok(central >= 0);
  corrupted.writeUInt32LE((corrupted.readUInt32LE(central + 16) ^ 1) >>> 0, central + 16);
  await assert.rejects(converter.extract("corrupt.zip", corrupted.toString("base64")), /bozuk/);
  assert.equal(fs.existsSync(path.join(tmp, "corrupt")), false);
  const large = new AdmZip(); large.addFile("large.txt", Buffer.alloc(32 * 1024 * 1024 + 1));
  const unpacked = await converter.extract("large.zip", large.toBuffer().toString("base64"));
  assert.equal(fs.statSync(path.join(unpacked.path, "large.txt")).size, 32 * 1024 * 1024 + 1);
  const largeFile = path.join(tmp, "large.bin"); fs.writeFileSync(largeFile, Buffer.alloc(32 * 1024 * 1024 + 1));
  const bigConverter = createConverter({ app: { getPath: () => tmp }, dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [largeFile] }) }, shell: {} });
  const bigZip = await bigConverter.zipChoose({ win: {} }); assert.equal(new AdmZip(bigZip.path).getEntry("large.bin").header.size, 32 * 1024 * 1024 + 1);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
const { downloadCursor } = require("../electron/lib/cursor-download.cjs");
for (const url of ["http://example.com/a.png", "https://127.0.0.1/a.png", "https://[::1]/a.png", "https://localhost/a.png", "https://user:pass@example.com/a.png", "https://example.com:444/a.png"]) await assert.rejects(downloadCursor(url));
console.log("✓ PDF metin çıkarma, XML/JSON/YAML/CSV, ZIP paketleme/çıkarma ve güvenlik sınırları");
