/**
 * Hazır eklentilerin (src-tauri/scripts/extensions/*.js) davranış testi.
 *
 * Betikler tarayıcıda sayfaya enjekte edilir; burada jsdom ile gerçek bir DOM
 * kurulup aynı sarmalayıcı (`onCleanup` kancası) ile çalıştırılır:
 *
 *  - gece modu stil enjekte eder ve kapatınca kaldırır,
 *  - yakınlaştırıcı %112 zoom uygular ve geri alır,
 *  - çerez reddedici "reddet / sadece gerekli" düğmesine basar, "kabul et"e asla,
 *  - çerez bildiriminde yalnızca kabul varsa hiçbir şeye basmaz,
 *  - YouTube betiği hatasız yüklenir ve temizlenir.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXT = path.join(root, "src-tauri", "scripts", "extensions");

const results = [];
const check = (name, condition, extra = "") => {
  results.push([Boolean(condition), name, extra]);
};

function makeDom(html) {
  const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true });
  // jsdom yerleşim yapmaz: görünürlük kontrolü için sahte ölçü ver.
  dom.window.Element.prototype.getClientRects = function () {
    return [{ width: 100, height: 20, top: 0, left: 0 }];
  };
  return dom;
}

function runExtension(window, file) {
  const code = fs.readFileSync(path.join(EXT, file), "utf8");
  const cleanups = [];
  window.__cleanups = cleanups;
  window.eval(`(function (onCleanup) { ${code} })(function (fn) { __cleanups.push(fn); });`);
  return () => cleanups.forEach((fn) => fn());
}

/* ---------------- 1) Gece modu ---------------- */
{
  const dom = makeDom("<html><head></head><body><h1>Merhaba</h1></body></html>");
  const cleanup = runExtension(dom.window, "dark_mode.js");
  const style = dom.window.document.getElementById("cracknostu-dark-mode");
  check("gece modu: stil enjekte edildi", Boolean(style));
  check("gece modu: ters çevirme kuralı var", (style?.textContent ?? "").includes("invert"));
  check("gece modu: görseller geri çevriliyor", (style?.textContent ?? "").includes("img, picture, video"));
  cleanup();
  check(
    "gece modu: kapatınca stil kalkar",
    !dom.window.document.getElementById("cracknostu-dark-mode"),
  );
}

/* ---------------- 2) Yakınlaştırma ---------------- */
{
  const dom = makeDom("<html><head></head><body><p>metin</p></body></html>");
  const cleanup = runExtension(dom.window, "zoom_boost.js");
  const style = dom.window.document.getElementById("cracknostu-zoom");
  check("yakınlaştırma: stil eklendi", Boolean(style));
  check("yakınlaştırma: %112 zoom", (style?.textContent ?? "").includes("zoom: 1.12"));
  cleanup();
  check(
    "yakınlaştırma: kapatınca temizlenir",
    !dom.window.document.getElementById("cracknostu-zoom"),
  );
}

/* ---------------- 3) Çerez reddedici ---------------- */
{
  const html = `<html><body>
    <div id="cookie-banner" style="position:fixed;bottom:0">
      <p>Çerezleri kullanıyoruz</p>
      <button id="accept">Tümünü kabul et</button>
      <button id="reject">Sadece gerekli</button>
    </div>
  </body></html>`;
  const dom = makeDom(html);
  const clicked = [];
  dom.window.document.querySelectorAll("button").forEach((node) => {
    node.addEventListener("click", () => clicked.push(node.id));
  });
  const cleanup = runExtension(dom.window, "cookie_decline.js");
  check("çerez: kabul düğmesine basılmadı", !clicked.includes("accept"), JSON.stringify(clicked));
  check("çerez: reddet düğmesine basıldı", clicked.includes("reject"), JSON.stringify(clicked));
  cleanup();
}

/* ---------------- 4) Yalnızca kabul varsa susar ---------------- */
{
  const html = `<html><body>
    <div id="consent" style="position:fixed;bottom:0">
      <button id="accept">Accept all</button>
    </div>
  </body></html>`;
  const dom = makeDom(html);
  const clicked = [];
  dom.window.document.querySelectorAll("button").forEach((node) => {
    node.addEventListener("click", () => clicked.push(node.id));
  });
  const cleanup = runExtension(dom.window, "cookie_decline.js");
  check("çerez: yalnızca kabul varsa hiçbir şeye basmaz", clicked.length === 0, JSON.stringify(clicked));
  cleanup();
}

/* ---------------- 5) YouTube betiği ---------------- */
{
  const dom = makeDom('<html><body><video></video><div class="ad-showing"></div></body></html>');
  let loaded = true;
  let cleanup = () => {};
  try {
    cleanup = runExtension(dom.window, "youtube_clean.js");
  } catch (error) {
    loaded = false;
  }
  check("youtube: betik hatasız yüklendi", loaded);
  cleanup();
  check("youtube: temizlik sonrası hata yok", true);
}

const failed = results.filter(([ok]) => !ok).length;
for (const [ok, name, extra] of results) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  ${extra}` : ""}`);
}
console.log(`\n${results.length - failed} PASS / ${failed} FAIL`);
process.exit(failed === 0 ? 0 : 1);
