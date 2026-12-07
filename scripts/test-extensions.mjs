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

function makeDom(html, url = "https://ornek.test/sayfa") {
  const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true, url });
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

/* ---------------- 6) Reklam engelleyici ---------------- */
{
  const html = `<html><head></head><body>
    <div id="google_ads_iframe_1">reklam</div>
    <iframe src="https://ads.doubleclick.net/path/ad"></iframe>
    <img src="https://www.facebook.com/tr?id=1" width="1" height="1">
    <div id="icerik">Makale metni</div>
  </body></html>`;
  const dom = makeDom(html);
  const originalOpen = dom.window.open;
  const cleanup = runExtension(dom.window, "adblock.js");

  const style = dom.window.document.getElementById("cracknostu-adblock");
  check("reklam: gizleme stili eklendi", Boolean(style));
  check(
    "reklam: bilinen reklam seçicileri gizleniyor",
    (style?.textContent ?? "").includes('iframe[src*="doubleclick.net"]'),
  );
  check("reklam: dinamik izleyici iframe'i kaldırıldı", !dom.window.document.querySelector('iframe[src*="doubleclick"]'));
  check("reklam: 1x1 izleme pikseli kaldırıldı", !dom.window.document.querySelector('img[width="1"]'));
  check("reklam: sayfa içeriği korunuyor", Boolean(dom.window.document.getElementById("icerik")));
  check("reklam: açılır pencere kalkanı kuruldu", dom.window.open !== originalOpen);

  cleanup();
  check("reklam: kapatınca stil kalkar", !dom.window.document.getElementById("cracknostu-adblock"));
  check("reklam: kapatınca window.open geri gelir", dom.window.open === originalOpen);
}

/* ---------------- 7) Video hızlandırıcı ---------------- */
{
  const dom = makeDom("<html><body><video id=\"klip\"></video></body></html>");
  const video = dom.window.document.getElementById("klip");
  const cleanup = runExtension(dom.window, "video_speed.js");

  check("video: varsayılan 1,75× hız uygulandı", Math.abs(video.playbackRate - 1.75) < 0.001, String(video.playbackRate));

  const faster = new dom.window.KeyboardEvent("keydown", { key: ".", shiftKey: true, bubbles: true });
  dom.window.document.dispatchEvent(faster);
  check("video: Shift+. hızı artırır", Math.abs(video.playbackRate - 2) < 0.001, String(video.playbackRate));

  const slower = new dom.window.KeyboardEvent("keydown", { key: ",", shiftKey: true, bubbles: true });
  dom.window.document.dispatchEvent(slower);
  check("video: Shift+, hızı azaltır", Math.abs(video.playbackRate - 1.75) < 0.001, String(video.playbackRate));

  check(
    "video: hız rozeti gösterildi",
    Boolean(dom.window.document.getElementById("cracknostu-speed-badge")),
  );

  cleanup();
  check("video: kapatınca hız 1×'e döner", Math.abs(video.playbackRate - 1) < 0.001, String(video.playbackRate));
  check("video: kapatınca rozet kalkar", !dom.window.document.getElementById("cracknostu-speed-badge"));
}

/* ---------------- 8) Anlık sayfa çevirici ---------------- */
{
  const dom = makeDom(
    `<html><body><p id="paragraf">Bu sayfadaki uzun bir metin parçasıdır.</p></body></html>`,
  );
  const requested = [];
  dom.window.fetch = async (url) => {
    requested.push(String(url));
    return {
      ok: true,
      json: async () => [[["Çevrilmiş uzun metin", "Bu sayfadaki uzun bir metin parçasıdır.", null, null]]],
    };
  };

  const cleanup = runExtension(dom.window, "page_translate.js");
  const button = dom.window.document.getElementById("cracknostu-translate-button");
  check("çeviri: düğme eklendi", Boolean(button));
  check("çeviri: düğme metni 'Çevir'", (button?.textContent ?? "").includes("Çevir"));

  button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 500));

  check("çeviri: istek Google uç noktasına gitti", requested.some((url) => url.includes("translate.googleapis.com")));
  check("çeviri: hedef dil Türkçe", requested.some((url) => url.includes("tl=tr")));
  check(
    "çeviri: metin çeviriyle değişti",
    dom.window.document.getElementById("paragraf").textContent === "Çevrilmiş uzun metin",
    dom.window.document.getElementById("paragraf").textContent,
  );
  check("çeviri: düğme 'Özgün' oldu", (button?.textContent ?? "").includes("Özgün"));

  button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  check(
    "çeviri: ikinci tıkla özgün metin geri gelir",
    dom.window.document.getElementById("paragraf").textContent === "Bu sayfadaki uzun bir metin parçasıdır.",
  );

  cleanup();
  check("çeviri: kapatınca düğme kalkar", !dom.window.document.getElementById("cracknostu-translate-button"));
}

/* ---------------- 9) Hatalı yanıtta metin bozulmaz ---------------- */
{
  const dom = makeDom(`<html><body><p id="p2">Çeviri servisi kapalıyken bu metin korunmalı.</p></body></html>`);
  dom.window.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });

  const cleanup = runExtension(dom.window, "page_translate.js");
  const button = dom.window.document.getElementById("cracknostu-translate-button");
  button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 400));

  check(
    "çeviri: servis hatasında metin bozulmaz",
    dom.window.document.getElementById("p2").textContent.includes("korunmalı"),
  );
  cleanup();
}

/* ---------------- 10) Tüm hazır betikler sözdizimsel olarak geçerli ---------------- */
{
  const vm = await import("node:vm");
  const files = fs.readdirSync(EXT).filter((name) => name.endsWith(".js"));
  const broken = [];
  for (const file of files) {
    try {
      new vm.Script(fs.readFileSync(path.join(EXT, file), "utf8"), { filename: file });
    } catch (error) {
      broken.push(`${file}: ${error.message}`);
    }
  }
  check("tüm hazır betikler sözdizimsel olarak geçerli", broken.length === 0, broken.join("; "));
  check("mağaza rafı en az 7 hazır betik içeriyor", files.length >= 7, `${files.length} dosya`);
}

const failed = results.filter(([ok]) => !ok).length;
for (const [ok, name, extra] of results) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  ${extra}` : ""}`);
}
console.log(`\n${results.length - failed} PASS / ${failed} FAIL`);
process.exit(failed === 0 ? 0 : 1);
