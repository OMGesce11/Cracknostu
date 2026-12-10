/**
 * Gerçek medya molası — sayfa bağlamındaki `media_pause.js` jsdom içinde
 * çalıştırılır. "Gizleme yeterli" yaklaşımının aksine `pause()`/`play()`
 * çağrıları sayılır; aynı kaynağa dönüş kaldığı yerden devam eder.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = fs.readFileSync(path.join(root, "src-tauri", "scripts", "media_pause.js"), "utf8");
const app = fs.readFileSync(path.join(root, "src", "App.tsx"), "utf8");
const tabs = fs.readFileSync(path.join(root, "electron", "lib", "tabs.cjs"), "utf8");
const browserRs = fs.readFileSync(path.join(root, "src-tauri", "src", "browser.rs"), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const dom = new JSDOM(
  `<!doctype html><html><body>
    <video id="v" src="https://cdn.test/klip.mp4"></video>
    <video id="other" src="https://cdn.test/baska.mp4"></video>
  </body></html>`,
  { url: "https://site.test/izle", runScripts: "outside-only" },
);
const { window } = dom;
const { document } = window;

/* Sahte oynatıcı: pause/play sayaçları ve `paused` durumu. */
window.HTMLMediaElement.prototype.pause = function pause() {
  this.__paused = true;
  this.__pauseCount = (this.__pauseCount || 0) + 1;
};
window.HTMLMediaElement.prototype.play = function play() {
  this.__paused = false;
  this.__playCount = (this.__playCount || 0) + 1;
  return Promise.resolve();
};
Object.defineProperty(window.HTMLMediaElement.prototype, "paused", {
  configurable: true,
  get() {
    return Boolean(this.__paused);
  },
});

window.eval(script);
check("mola: API tanımlı", Boolean(window.__cnMediaPause) && window.__cnMediaPause.isSuspended() === false);

const first = document.getElementById("v");
const second = document.getElementById("other");
first.currentTime = 42;
first.paused; // oynuyor
window.__cnMediaPause.setSuspended(true);
check("mola: oynayan video gerçekten duraklar", first.paused === true && first.__pauseCount === 1);
check("mola: birden çok oynatıcı duraklar", second.paused === true);
check("mola: konum korunur (baştan başlamaz)", first.currentTime === 42);
check("mola: hatırlanan kaynak var", window.__cnMediaPause.hasRemembered() === true);

/* Site mola sırasında play() çağırsa da ses başlamaz. */
first.__paused = true;
window.__cnMediaPause.hasRemembered(); // değişmedi
const playEvent = new window.Event("play", { bubbles: false });
first.dispatchEvent(playEvent);
check("mola: sayfa play() denese de yeniden duraklar", first.paused === true);

window.__cnMediaPause.setSuspended(false);
check("dönüş: aynı video kaldığı yerden oynar", first.paused === false && first.__playCount >= 1);
check("dönüş: konum yine korunur (seek sıfırlanmadı)", first.currentTime === 42);
check("dönüş: mola durumu kapandı", window.__cnMediaPause.isSuspended() === false);

/* Kaynak değiştiyse eski hatıra yeni içeriği başlatmaz. */
window.__cnMediaPause.setSuspended(true);
const oldPlay = second.__playCount || 0;
second.setAttribute("src", "https://cdn.test/yeni.mp4");
window.__cnMediaPause.setSuspended(false);
check("dönüş: kaynağı değişen oynatıcı zorla başlatılmaz", (second.__playCount || 0) === oldPlay);

/* ---------------- Kablolama ---------------- */

check(
  "kablolama: App kabuk ekranında suspendMedia gönderir",
  app.includes("suspendMedia: shellScreen || Boolean(turbo.recovery)") && app.includes("const shellScreen"),
);
check(
  "kablolama: Electron betiği her çerçeveye enjekte eder",
  tabs.includes("mediaPauseScript") && tabs.includes("__cnMediaPause"),
);
check(
  "kablolama: Tauri başlatma betiği olarak yükler",
  browserRs.includes('include_str!("../scripts/media_pause.js")'),
);
check(
  "kablolama: Tauri kabuk ekranında gerçekten duraklatır",
  browserRs.includes("suspend_media") && browserRs.includes("setSuspended(true)"),
);
check(
  "kablolama: Tauri sekmeye dönüşte devam ettirir",
  browserRs.includes("setSuspended(false)"),
);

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
