/**
 * Gizlilik Kalkanı — gerçek ağ kararı + kozmetik katman.
 *
 *  • Reklam/izleyici alan adları engellenir (doubleclick, googlesyndication,
 *    google-analytics, facebook pixel, taboola, outbrain…).
 *  • Normal gezinme, YouTube oynatma akışı ve oturum API'leri **engellenmez**.
 *  • Ana belge (mainFrame) asla reklam kategorisi yüzünden iptal edilmez.
 *  • Kozmetik katman gerçek DOM'da reklam kabını gizler; oynatıcıya dokunmaz.
 *  • Duraklatma hem ağ hem kozmetik katmanı kapatır.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { categoryForRequest, createNetworkShield } = require(path.join(root, "electron", "lib", "shield.cjs"));
const sites = require(path.join(root, "electron", "lib", "sites.cjs"));

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* ---------------- 1) Ağ kategorileri ---------------- */

const blocked = [
  ["https://ad.doubleclick.net/ddm/ad.js", "reklam"],
  ["https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", "reklam"],
  ["https://www.google-analytics.com/g/collect?v=2", "izleyici"],
  ["https://connect.facebook.net/en_US/fbevents.js", "izleyici"],
  ["https://www.facebook.com/tr?id=1&ev=PageView", "izleyici"],
  ["https://cdn.taboola.com/libtrc/x/loader.js", "reklam"],
  ["https://widgets.outbrain.com/outbrain.js", "reklam"],
];
for (const [url] of blocked) {
  check(`engel: ${new URL(url).hostname}`, Boolean(categoryForRequest(url, "script")), String(categoryForRequest(url, "script")));
}

const allowed = [
  ["https://www.youtube.com/watch?v=abc", "mainFrame"],
  ["https://www.youtube.com/s/player/abc/player_ias.vflset/en_US/base.js", "script"],
  ["https://i.ytimg.com/vi/abc/hqdefault.jpg", "image"],
  ["https://rr3---sn-abc.googlevideo.com/videoplayback?itag=137&source=youtube", "media"],
  ["https://www.google.com/recaptcha/api.js", "script"],
  ["https://apis.google.com/js/platform.js", "script"],
  ["https://example.com/makale", "mainFrame"],
  ["https://cdn.example.com/video.mp4", "media"],
  ["https://www.facebook.com/", "mainFrame"],
  ["https://static.xx.fbcdn.net/rsrc.php/v3/y1/x.css", "stylesheet"],
];
for (const [url, type] of allowed) {
  check(`geçer: ${new URL(url).hostname} (${type})`, categoryForRequest(url, type) === null, String(categoryForRequest(url, type)));
}
check("korunan: youtube ana belgesi reklam sayılmaz", categoryForRequest("https://youtube.com/", "mainFrame") === null);
check("korunan: yt_ads dahil googlevideo akışları engellenmez", categoryForRequest("https://rr1---sn.googlevideo.com/videoplayback?source=yt_ads", "media") === null);
check("korunan: normal akış engellenmez", categoryForRequest("https://rr1---sn.googlevideo.com/videoplayback?itag=140", "media") === null);
check("kalkan: kural listesi yüklü", sites.ruleCount() > 50, String(sites.ruleCount()));

/* ---------------- 2) Ağ dinleyicisi ---------------- */

let listener = null;
const fakeSession = {
  webRequest: { onBeforeRequest: (_filter, handler) => { listener = handler; } },
};
const shield = createNetworkShield({
  loadPaused: () => ({}),
  savePaused: () => {},
});
shield.install(fakeSession);
shield.install(fakeSession); // tek dinleyici
check("ağ: tek webRequest dinleyicisi", typeof listener === "function");

const decision = (url, resourceType = "script", webContents = { id: 7, getURL: () => "https://example.com/", session: fakeSession }) =>
  new Promise((resolve) => listener({ url, resourceType, webContents, webContentsId: 7, initiator: "https://example.com/" }, resolve));

check("ağ: reklam isteği iptal edilir", (await decision("https://ad.doubleclick.net/x.js")).cancel === true);
check("ağ: normal istek geçer", (await decision("https://example.com/app.js")).cancel === false);
check("ağ: youtube oynatma isteği geçer", (await decision("https://rr3---sn-abc.googlevideo.com/videoplayback?itag=137&source=youtube", "media")).cancel === false);

// Yerleşik kalkan YouTube kararını Ghostery'ye bırakır.
const youtubeContents = { id: 11, getURL: () => "https://www.youtube.com/watch?v=abc", session: fakeSession };
check(
  "ağ: YouTube reklam kararı Ghostery’ye bırakılır",
  (await decision("https://ad.doubleclick.net/ddm/ad.js", "script", youtubeContents)).cancel === false,
);
check(
  "kalkan: YouTube'da ağ katmanı serbest, DOM kozmetiği sürer",
  fs.readFileSync(path.join(root, "src-tauri", "scripts", "shield_guard.js"), "utf8").includes("blockedBy(url, true)") &&
  fs.readFileSync(path.join(root, "src-tauri", "scripts", "shield_guard.js"), "utf8").includes("isYoutubePage()"),
);

const pausedContents = { id: 9, getURL: () => "https://haber.test/", session: fakeSession };
await decision("https://haber.test/", "mainFrame", pausedContents);
shield.setPaused(pausedContents, true);
check("ağ: bu site için duraklatıldı", (await decision("https://ad.doubleclick.net/x.js", "script", pausedContents)).cancel === false);
const afterStats = shield.snapshot(pausedContents);
check("ağ: sayaç siteye bağlı", afterStats.paused === true);

// The global switch stops the native listener and popup blocker without
// destroying per-site choices. Vault isolation is independently enforced.
const globalWc = { id: 40, getURL: () => "https://example.com/" };
const beforeGlobal = shield.snapshot(globalWc).total;
shield.setEnabled(false);
check("genel kalkan: istek serbest", (await decision("https://ad.doubleclick.net/x.js", "script", globalWc)).cancel === false);
check("genel kalkan: popup engellenmez", shield.blockPopup(globalWc, "https://ad.doubleclick.net/", false) === false);
shield.recordBlocked(globalWc.id, "https://ad.doubleclick.net/ad", "reklam", "late-event");
check("genel kalkan: sayaç artmaz", shield.snapshot(globalWc).total === beforeGlobal);
shield.setEnabled(true);
check("genel kalkan: geri açılır", (await decision("https://ad.doubleclick.net/x.js", "script", globalWc)).cancel === true);
check("genel kalkan: site tercihi korunur", shield.isPaused("https://haber.test/"));

/* ---------------- 3) Kozmetik katman (gerçek DOM) ---------------- */

let guard = fs.readFileSync(path.join(root, "src-tauri", "scripts", "shield_guard.js"), "utf8");
const blocklist = [
  ["doubleclick.net", "reklam"],
  ["google-analytics.com", "izleyici"],
  ["taboola.com", "reklam"],
];
const protectedHosts = ["googlevideo.com", "ytimg.com", "googleapis.com"];
guard = guard.replace("__CN_BLOCKLIST__", JSON.stringify(blocklist)).replace("__CN_PROTECTED__", JSON.stringify(protectedHosts));

const dom = new JSDOM(
  `<!doctype html><html><head><title>t</title></head><body>
    <div id="player"><video src="https://rr1---sn.googlevideo.com/videoplayback"></video></div>
    <div id="masthead-ad">reklam</div>
    <div class="taboola-widget">önerilen</div>
    <iframe src="https://ad.doubleclick.net/frame"></iframe>
    <script src="https://www.google-analytics.com/analytics.js"></script>
    <div class="icerik">makale</div>
  </body></html>`,
  { url: "https://www.youtube.com/watch?v=1", runScripts: "outside-only" },
);
const { window } = dom;
window.eval(guard);

const style = window.document.getElementById("cn-cosmetic-layer");
check("kozmetik: stil katmanı eklendi", Boolean(style));
const css = style?.textContent || "";
check("kozmetik: YouTube reklam yuvaları hedeflenir", ["ytd-display-ad-renderer", "ytd-in-feed-ad-layout-renderer", "ytd-enforcement-message-view-model", "#player-ads", "ytd-ad-slot-renderer", ".ytp-ad-module"].every((selector) => css.includes(selector)), css.slice(0, 80));
check("kozmetik: YouTube genel site seçicilerinden korunur", !css.includes(".taboola") && !css.includes(".OUTBRAIN"));
check("kozmetik: oynatıcı/içerik yanlışlıkla gizlenmez", !/#player(?![-\w])/.test(css) && !/\bvideo\s*[,{]/.test(css) && !css.includes(".icerik") && !css.includes("*{"), css.slice(0, 120));
check("kozmetik: genel iframe seçicileri YouTube'a uygulanmaz", !css.includes('iframe[src*="doubleclick.net"]'));

const snapshot = JSON.parse(window.__cnShield.snapshot());
check("kozmetik: sayaç raporlanır", snapshot.cosmetic >= 1, String(snapshot.cosmetic));
check("kalkan: reklam betiği DOM'dan kaldırıldı", !window.document.querySelector('script[src*="doubleclick"], script[src*="google-analytics"]'));
check("kalkan: reklam iframe'i kaldırıldı", !window.document.querySelector('iframe[src*="doubleclick"]'));
check("kalkan: normal içerik korunur", Boolean(window.document.querySelector(".icerik")) && Boolean(window.document.querySelector("#player video")));

window.__cnShield.setPaused(true);
check("duraklat: kozmetik katman kapanır", window.document.getElementById("cn-cosmetic-layer").disabled === true);
const pausedSnapshot = JSON.parse(window.__cnShield.snapshot());
check("duraklat: durum raporlanır", pausedSnapshot.paused === true);
window.__cnShield.setPaused(false);
check("devam: kozmetik katman geri açılır", window.document.getElementById("cn-cosmetic-layer").disabled === false);

/* ---------------- 4) Kablolama ve dürüstlük ---------------- */

const main = fs.readFileSync(path.join(root, "electron", "main.cjs"), "utf8");
const bridge = fs.readFileSync(path.join(root, "electron", "lib", "chrome-bridge.cjs"), "utf8");
check("kablolama: native webRequest oturuma bağlandı", main.includes("networkShield.install(tabSession)") && main.includes("networkShield.install(mainSession)"));
check("kablolama: duraklatma kalıcı", main.includes("shield-paused.json"));
check("kablolama: yeni sekmeler izlenir", main.includes("networkShield.observe(contents)"));
check("kablolama: popup politikası kullanıcı hareketi ister", main.includes("blockPopup(contents") && main.includes("openInTab"));
check(
  "dürüstlük: statik DNR kuralları uygulanır, sahte webRequest API'si yok",
  main.includes("createDnrEngine") &&
    main.includes("extensionRules: (details) => extensionRuleMatcher") &&
    bridge.includes('"declarativeNetRequest"') &&
    !bridge.includes('"webRequest"') &&
    bridge.includes("tabCapture"),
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
