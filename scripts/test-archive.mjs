/**
 * Çevrimdışı arşiv — **gerçek dosya** testi.
 *
 *  • CSS/JS/font/resim/video kasa klasörüne (`assets/`) yazılıyor mu?
 *  • Belgedeki adresler yerel göreli yollara dönüşüyor mu (ağ yok)?
 *  • `data:` görselleri ayrı dosyaya çıkarılıyor mu, satır dışı betik korunuyor mu?
 *  • Protokol `Range` ile 206/416 döndürüyor mu (video ileri/geri sarılır)?
 *  • Her kayıt kendi origin'inde mi (`vault://<id>.localhost`)?
 *  • Yol kaçışı reddediliyor mu?
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { buildArchive } = require(path.join(root, "electron", "lib", "vault-archive.cjs"));
const { byteRange, fileResponse, importBackground } = require(path.join(root, "electron", "lib", "media-files.cjs"));
const vaultLib = require(path.join(root, "electron", "lib", "vault.cjs"));

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cn-archive-"));

/* ---------------- 1) Varlıklar diske iniyor ---------------- */

const png = Buffer.from("89504e470d0a1a0a0000", "hex");
const files = {
  "https://example.com/app.js": { mime: "text/javascript", bytes: Buffer.from("console.log('arşiv')") },
  "https://example.com/s.css": { mime: "text/css", bytes: Buffer.from("@import url('/extra.css'); body{background:url('/bg.png')}") },
  "https://example.com/extra.css": { mime: "text/css", bytes: Buffer.from(".x{background:url(bg2.png)}") },
  "https://example.com/bg.png": { mime: "image/png", bytes: png },
  "https://example.com/bg2.png": { mime: "image/png", bytes: png },
  "https://example.com/a.png": { mime: "image/png", bytes: png },
  "https://example.com/b.png": { mime: "image/png", bytes: png },
  "https://example.com/v.mp4": { mime: "video/mp4", bytes: Buffer.alloc(4096, 7) },
  "https://example.com/p.jpg": { mime: "image/jpeg", bytes: png },
  "https://example.com/f.woff2": { mime: "font/woff2", bytes: Buffer.from("woff2") },
};

const html = `<!doctype html><html><head>
<meta http-equiv="refresh" content="30">
<link rel="preload" href="/app.js">
<link rel="stylesheet" href="/s.css" integrity="sha256-x" crossorigin>
<link rel="icon" href="/p.jpg">
<style>@font-face{font-family:X;src:url(/f.woff2)} .hero{background:url('/bg.png')}</style>
</head><body>
<img src="/a.png" srcset="/a.png 1x, /b.png 2x">
<img src="data:image/png;base64,${png.toString("base64")}">
<video src="/v.mp4" poster="/p.jpg" controls></video>
<script src="/app.js" integrity="sha256-y"></script>
<script>window.inline = 1;</script>
<div style="background:url(/bg2.png)">gövde</div>
</body></html>`;

const fetchBinary = async (url) => files[url] || null;
const fetched = [];
const dir = path.join(tmp, "arsiv-1");
const archived = await buildArchive({
  dir,
  html,
  baseUrl: "https://example.com/makale",
  fetchBinary: async (url) => {
    fetched.push(url);
    return fetchBinary(url);
  },
  fetchText: async () => null,
  download: async (url, target) => {
    fetched.push(url);
    const item = files[url];
    if (!item) throw new Error("yok");
    await fs.promises.writeFile(target, item.bytes);
    return { mime: item.mime, size: item.bytes.length };
  },
});

const out = archived.html;
const assetFiles = fs.readdirSync(path.join(dir, "assets"));
check("arşiv: varlık klasörü oluşturuldu", fs.existsSync(path.join(dir, "assets")));
check("arşiv: JS/CSS/font/resim/video dosyaları yazıldı", [
  ".js", ".css", ".woff2", ".jpg", ".mp4",
].every((ext) => assetFiles.some((name) => name.endsWith(ext))), assetFiles.join(","));
check("arşiv: belge yerel göreli yollar kullanır", out.includes('src="assets/') && out.includes('href="assets/'));
check("arşiv: uzak http adresi kalmadı", !/["'(]https?:\/\//.test(out), out.match(/https?:\/\/[^"']+/g)?.slice(0, 3)?.join(",") || "");
check("arşiv: dış script korunur", /<script[^>]+src="assets\/[^"]+\.js"/.test(out));
check("arşiv: satır içi script korunur", out.includes("window.inline = 1"));
check("arşiv: integrity/crossorigin temizlendi", !out.includes("integrity=") && !out.includes("crossorigin"), out.match(/[^>]*(?:integrity|crossorigin)[^>]*>/)?.[0] || "");
check("arşiv: ön yükleme ipuçları atıldı", !out.includes('rel="preload"'));
check("arşiv: meta refresh atıldı", !out.includes("http-equiv=\"refresh\""));
check("arşiv: data: görsel ayrı dosyaya çıkarıldı", !out.includes("data:image/png;base64") && assetFiles.length >= 6);
check("arşiv: srcset yerelleştirildi", /srcset="assets\/[^"]+ 1x, assets\/[^"]+ 2x"/.test(out), out.match(/srcset="[^"]*"/)?.[0] || "");
check("arşiv: video kaynağı ve poster yerel", /<video[^>]+src="assets\/[^"]+\.mp4"/.test(out) && /poster="assets\/[^"]+\.jpg"/.test(out));
check("arşiv: satır içi stil url() yerelleştirildi", /style="background:url\(assets\/[^)]+\)"/.test(out), out.match(/style="[^"]*"/)?.[0] || "");
check("arşiv: CSS @import ve url() zinciri yerelleştirildi", assetFiles.filter((name) => name.endsWith(".css")).length >= 2);
check("arşiv: iç içe CSS dosyasında uzak ref kalmadı", assetFiles.filter((name) => name.endsWith(".css")).every((name) => !/https?:\/\//.test(fs.readFileSync(path.join(dir, "assets", name), "utf8"))));
check("arşiv: sayaç ve boyut raporlanır", archived.assets >= 6 && archived.bytes > 0, `${archived.assets}/${archived.bytes}`);
check("arşiv: base URL göreli çözümleme yapıldı", fetched.some((url) => url === "https://example.com/bg.png"));

/* ---------------- 2) Range ve akış ---------------- */

const video = fs.readdirSync(path.join(dir, "assets")).find((name) => name.endsWith(".mp4"));
const videoPath = path.join(dir, "assets", video);
const full = await fileResponse(videoPath, { method: "GET", headers: {} });
check("range: tam yanıt 200", full.status === 200 && Number(full.headers.get("content-length")) === 4096);
check("range: accept-ranges duyurulur", full.headers.get("accept-ranges") === "bytes");
const partial = await fileResponse(videoPath, { method: "GET", headers: { range: "bytes=100-199" } });
check("range: tek aralık 206", partial.status === 206);
check("range: content-range doğru", partial.headers.get("content-range") === "bytes 100-199/4096", partial.headers.get("content-range") || "");
check("range: parça uzunluğu 100", Number(partial.headers.get("content-length")) === 100);
const suffix = await fileResponse(videoPath, { method: "GET", headers: { range: "bytes=-16" } });
check("range: sonek aralığı", suffix.status === 206 && suffix.headers.get("content-range") === "bytes 4080-4095/4096");
const openEnded = await fileResponse(videoPath, { method: "GET", headers: { range: "bytes=4000-" } });
check("range: açık uçlu aralık", openEnded.status === 206 && openEnded.headers.get("content-range") === "bytes 4000-4095/4096");
const invalid = await fileResponse(videoPath, { method: "GET", headers: { range: "bytes=9999-10000" } });
check("range: aralık dışı 416", invalid.status === 416 && invalid.headers.get("content-range") === "bytes */4096");
const bad = await fileResponse(videoPath, { method: "GET", headers: { range: "bytes=0-1,5-6" } });
check("range: çoklu aralık reddedilir", bad.status === 416);
const head = await fileResponse(videoPath, { method: "HEAD", headers: {} });
check("range: HEAD gövdesiz", head.status === 200 && !head.body);
check("byteRange: eksik başlık null", byteRange(null, 10) === null);
const missing = await fileResponse(path.join(dir, "yok.mp4"), {});
check("range: olmayan dosya 404", missing.status === 404);

/* Atomik medya kopyası: kaynak silinse bile hedef kalır. */
const source = path.join(tmp, "buyuk.mp4");
fs.writeFileSync(source, Buffer.alloc(256 * 1024, 3));
const imported = await importBackground(source, path.join(tmp, "backgrounds"));
check("medya: akışla kopyalandı", fs.existsSync(imported) && fs.statSync(imported).size === 256 * 1024);
check("medya: .part artığı yok", !fs.existsSync(`${imported}.part`));
check("medya: yalnızca medya uzantıları", await importBackground(path.join(tmp, "not.txt"), path.join(tmp, "b")).then(() => false, () => true).catch(() => true));

/* ---------------- 3) Protokol, origin izolasyonu, CSP ---------------- */

const vaultDir = path.join(tmp, "vault");
const vault = vaultLib.createVault({ dir: vaultDir });
const entry = vault.write({
  url: "https://example.com/makale",
  title: "Arşiv",
  host: "example.com",
  html: "<!doctype html><html><head></head><body>gövde</body></html>",
});
await fs.promises.mkdir(path.join(vaultDir, entry.id, "assets"), { recursive: true });
await fs.promises.writeFile(path.join(vaultDir, entry.id, "assets", "a.css"), "body{color:red}");
fs.writeFileSync(path.join(vaultDir, entry.id, "index.html"), out, "utf8");

const url = vault.pageUrl(entry.id);
check("kasa: her kayıt kendi origin'inde", url === `vault://${entry.id}.localhost/index.html`, url);
check("kasa: kimlik adresten geri okunur", vaultLib.idFromUrl(url) === entry.id);
check("kasa: eski yol biçimi de tanınır", vaultLib.isVaultUrl(`vault://localhost/${entry.id}/index.html`));

const page = vault.serve(url);
const pageText = String(page.body);
check("kasa: HTML 200", page.status === 200 && page.mime.startsWith("text/html"));
check("kasa: CSP yerel betik/stil ve medyaya izin verir", pageText.includes("script-src 'self'") && pageText.includes("media-src 'self'") && pageText.includes("connect-src 'none'"), pageText.slice(0, 120));
const css = vault.serve(`vault://${entry.id}.localhost/assets/a.css`);
check("kasa: varlık dosya olarak sunulur", css.status === 200 && css.file?.endsWith("a.css") && css.mime === "text/css");
const traversal = vault.serve(`vault://${entry.id}.localhost/../../seal/x`);
check("kasa: yol kaçışı reddedildi", traversal.status !== 200);
const other = vault.serve(`vault://${entry.id}.localhost/assets/../meta.json`);
check("kasa: assets dışına çıkış reddedildi", other.status !== 200, String(other.status));
check("kasa: bilinmeyen kayıt 404", vault.serve("vault://yok-boyle.localhost/index.html").status === 404);

fs.rmSync(tmp, { recursive: true, force: true });

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);
if (failed.length) {
  console.error(`\n${failed.length} kontrol başarısız`);
  process.exit(1);
}
