/**
 * YouTube reklam güçlendirmesi — gerçek betik davranışı testi.
 *
 * Betik gerçek bir YouTube belgesinde (JSDOM) çalıştırılır ve şunlar kilitlenir:
 *  • oynatıcı yanıtındaki reklam alanları sessizce silinir (fetch/JSON.parse),
 *  • `ytInitialPlayerResponse` yazıldığı anda temizlenir,
 *  • anti-adblock uyarısı ve reklam kutuları DOM'dan kaldırılır,
 *  • uyarı yüzünden duran oynatıcı `playVideo()` ile devam eder,
 *  • betik YouTube dışındaki sayfalarda hiçbir şey yapmaz.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "src-tauri", "scripts", "youtube_ads.js"), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

function youtubeDom() {
  const dom = new JSDOM(
    `<!doctype html><html><head></head><body>
      <div class="html5-video-player" id="movie_player">
        <video class="html5-main-video" paused></video>
        <div class="ytp-ad-skip-button">Atla</div>
      </div>
      <tp-yt-paper-dialog>
        <ytd-enforcement-message-view-model>Reklam engelleyiciler…</ytd-enforcement-message-view-model>
      </tp-yt-paper-dialog>
      <ytd-rich-item-renderer><ytd-ad-slot-renderer>reklam</ytd-ad-slot-renderer></ytd-rich-item-renderer>
      <div id="player-ads">reklam</div>
    </body></html>`,
    { url: "https://www.youtube.com/watch?v=abc", runScripts: "outside-only", pretendToBeVisual: true },
  );
  const { window } = dom;
  window.HTMLMediaElement.prototype.play = function play() {
    return Promise.resolve();
  };
  let played = 0;
  window.document.querySelector(".html5-video-player").playVideo = () => {
    played += 1;
  };
  window.Response = globalThis.Response;
  window.Headers = globalThis.Headers;
  window.fetch = () =>
    Promise.resolve(
      new Response(JSON.stringify({ playerResponse: { adPlacements: [{ ad: 1 }], keep: true } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  window.eval(source);
  return { dom, window, played: () => played };
}

const main = youtubeDom();
const { window } = main;

check("YouTube: betik yüklenir", Boolean(window.__cnYtAds) && Boolean(window.__cnYtAdsApi));
check(
  "YouTube: oynatıcı yanıtı alanları silinir",
  (() => {
    const data = window.__cnYtAdsApi.clean({
      playerResponse: { adPlacements: [{ ad: 1 }], playerAds: { x: 1 }, keep: "a" },
      adSlots: [1],
      adBreakHeartbeatParams: "x",
    });
    return (
      !("adPlacements" in data.playerResponse) &&
      !("playerAds" in data.playerResponse) &&
      !("adSlots" in data) &&
      !("adBreakHeartbeatParams" in data) &&
      data.playerResponse.keep === "a"
    );
  })(),
);
check(
  "YouTube: JSON.parse reklam alanlarını temizler",
  (() => {
    const data = window.JSON.parse('{"adPlacements":[1],"playerAds":{},"adSlots":[],"keep":2}');
    return !("adPlacements" in data) && !("playerAds" in data) && !("adSlots" in data) && data.keep === 2;
  })(),
);
check("YouTube: oynatıcı URL'si doğru ayırt edilir", window.__cnYtAdsApi.isPlayerUrl("https://www.youtube.com/youtubei/v1/player?key=1") && !window.__cnYtAdsApi.isPlayerUrl("https://www.youtube.com/youtubei/v1/player/ad_break"));

window.ytInitialPlayerResponse = { adPlacements: [{ ad: 1 }], keep: 3 };
check("YouTube: ytInitialPlayerResponse yazılırken temizlenir", !("adPlacements" in window.ytInitialPlayerResponse) && window.ytInitialPlayerResponse.keep === 3);

window.__cnYtAdsApi.sweep();
check("YouTube: anti-adblock uyarısı kaldırılır", !window.document.querySelector("ytd-enforcement-message-view-model") && !window.document.querySelector("tp-yt-paper-dialog"));
check("YouTube: reklam kutuları kaldırılır", !window.document.querySelector("ytd-ad-slot-renderer") && !window.document.querySelector("#player-ads"));
check("YouTube: oynatıcı playVideo ile sürer", main.played() > 0, String(main.played()));

let fetchCleaned = false;
try {
  fetchCleaned = await window
    .fetch("https://www.youtube.com/youtubei/v1/player?key=1")
    .then((response) => response.json())
    .then((data) => !("adPlacements" in data.playerResponse) && data.playerResponse.keep === true);
} catch (error) {
  fetchCleaned = false;
}
check("YouTube: fetch yanıtı temizlenir", fetchCleaned);

main.dom.window.close();

const other = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://example.com/",
  runScripts: "outside-only",
});
const originalParse = other.window.JSON.parse;
other.window.eval(source);
check("diğer siteler: betik hiçbir şey yapmaz", !other.window.__cnYtAds && other.window.JSON.parse === originalParse);
other.window.close();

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
