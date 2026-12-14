import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";
const require = createRequire(import.meta.url);
const { createConverter, safeStem, durationSeconds, parseProgress, COMBINATIONS } = require("../electron/lib/converter.cjs");
const result = await build({ entryPoints: ["src/lib/imageEncode.ts"], bundle: true, write: false, format: "cjs", platform: "node", logLevel: "silent" });
const testFile = path.resolve("node_modules/.cache-image-encode-test.cjs"); fs.writeFileSync(testFile,result.outputFiles[0].text);
const { rgbaToBmp, pngToIco } = require(testFile);
const bmp = rgbaToBmp(1, 2, new Uint8ClampedArray([255,0,0,255, 0,0,255,128]));
assert.equal(Buffer.from(bmp).toString("ascii", 0, 2), "BM");
const v = new DataView(bmp.buffer); assert.equal(v.getUint32(14,true),108); assert.equal(v.getUint32(30,true),3); assert.deepEqual([...bmp.slice(122)], [255,0,0,128, 0,0,255,255]);
const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/XioAAAAASUVORK5CYII=", "base64"));
const ico = pngToIco(png,1,1); const iv = new DataView(ico.buffer); assert.equal(iv.getUint16(2,true),1); assert.equal(iv.getUint32(18,true),22); assert.deepEqual(ico.slice(22),png);
assert.throws(() => pngToIco(new Uint8Array([1,2,3]),1,1)); assert.throws(() => rgbaToBmp(0,1,new Uint8ClampedArray()));
assert.equal(durationSeconds("  Duration: 01:02:03.50, start: 0"),3723.5);
assert.equal(parseProgress("out_time_us=5000000",10),50); assert.equal(parseProgress("out_time_ms=100000000",10),99); assert.equal(parseProgress("out_time_us=1",0),null);
assert.ok(COMBINATIONS.mp4.includes("mp3") && COMBINATIONS.mp4.includes("mkv") && COMBINATIONS.mp4.includes("gif"));
for (const input of ["mp3", "wav", "ogg", "flac", "aac", "m4a", "opus", "wma", "aiff"]) {
  for (const output of ["mp3", "wav", "ogg", "flac", "aac", "m4a", "opus", "wma", "aiff"]) if (input !== output) assert.ok(COMBINATIONS[input].includes(output));
} assert.equal(safeStem("../../unsafe?.json"),"unsafe"); assert.equal(safeStem("con.txt"),"dosya");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),"cn-converter-test-"));
let loaded = "", preferences = null, destroyed = false;
class PdfWindow {
  constructor(options) { preferences = options.webPreferences; this.webContents = { printToPDF: async () => Buffer.from("%PDF-test") }; }
  async loadURL(url) { loaded = decodeURIComponent(url); }
  isDestroyed() { return false; } destroy() { destroyed = true; }
}
const app = { getPath: () => tmp, getAppPath: () => tmp };
const converter = createConverter({app,BrowserWindow:PdfWindow, dialog:{ showOpenDialog:async()=>({canceled:true}) }, shell:{}, notify:()=>{}});
try {
  let dialogOptions;
  const pathJson = path.join(tmp, "test.json"); fs.writeFileSync(pathJson, '{"ok":true}');
  const pickFile = createConverter({app, BrowserWindow: PdfWindow, dialog: { showOpenDialog: async (_window, options) => { dialogOptions = options; return { canceled: false, filePaths: [pathJson] }; } }, shell: {}, notify: () => {}});
  const pickedJson = await pickFile.chooseInput({win: {}}); assert.equal(pickedJson.name, "test.json"); assert.equal(Buffer.from(pickedJson.base64, "base64").toString(), '{"ok":true}');
  assert.deepEqual(dialogOptions.filters[0].extensions, ["*"]);
  const pathVideo = path.join(tmp, "movie.mp4"); fs.writeFileSync(pathVideo, 'x');
  const pickVideo = createConverter({app, BrowserWindow: PdfWindow, dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [pathVideo] }) }, shell: {}, notify: () => {}});
  const pickedVideo = await pickVideo.chooseInput({win: {}}); assert.ok(pickedVideo.id); assert.ok(pickedVideo.formats.includes("mp3")); assert.equal(pickedVideo.base64, undefined);
  const one = await converter.saveData("../test.json", "csv", Buffer.from("a,b").toString("base64"));
  const two = await converter.saveData("../test.json", "csv", Buffer.from("c,d").toString("base64"));
  assert.equal(one.name,"test.csv"); assert.equal(two.name,"test (1).csv"); assert.equal(fs.readFileSync(one.path,"utf8"),"a,b");
  await assert.rejects(converter.saveData("test", "exe", "AAAA"));
  await assert.rejects(converter.saveData("test", "csv", "%%%"));
  await assert.rejects(converter.transcode({},"fake","mp3"));
  const pdf = await converter.pdf("notes.txt", "<pre>hello</pre>"); assert.equal(fs.readFileSync(pdf.path,"utf8"),"%PDF-test");
  assert.equal(preferences.sandbox,true); assert.equal(preferences.javascript,false); assert.equal(preferences.nodeIntegration,false); assert.match(loaded,/default-src 'none'/); assert.equal(destroyed,true);
  console.log("✓ Dönüştürücü: BMP/ICO baytları, benzersiz kayıt, PDF yalıtımı, ffmpeg süre ve gerçek ilerleme hesabı");
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
