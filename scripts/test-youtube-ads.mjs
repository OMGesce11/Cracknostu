/** Ghostery integration and YouTube playback regression tests; no network required. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const Module = require("node:module");
const originalLoad = Module._load;
const handlers = new Map();
// Real Ghostery engine, with only Electron's IPC API replaced by a test double.
Module._load = function (name, ...rest) {
  if (name === "electron") return { ipcMain: { handle: (key, fn) => handlers.set(key, fn), removeHandler: (key) => handlers.delete(key) } };
  return originalLoad.call(this, name, ...rest);
};
const { ElectronBlocker } = require("@ghostery/adblocker-electron");
Module._load = originalLoad;
const { createAdblock, UBLOCK_LISTS } = require("../electron/lib/adblock.cjs");
const { createNetworkShield, isYoutubePlaybackRequest } = require("../electron/lib/shield.cjs");
const yt = "https://www.youtube.com/watch?v=one";
const mainSource = fs.readFileSync(path.join(root, "electron/main.cjs"), "utf8");
const toggleSource = mainSource.slice(mainSource.indexOf("  shield_toggle:"), mainSource.indexOf("  /* ---- zapper ---- */"));
assert.ok(!toggleSource.includes("sharedAdblock?.setEnabled"), "a site toggle must not disable the shared engine");
assert.equal(isYoutubePlaybackRequest("https://youtubei.googleapis.com/youtubei/v1/player?key=1", yt), true);
assert.equal(isYoutubePlaybackRequest("https://rr1.googlevideo.com/videoplayback?source=youtube", yt), true);
assert.equal(isYoutubePlaybackRequest("https://rr1.googlevideo.com/videoplayback?source=yt_ads", yt), true);
assert.equal(isYoutubePlaybackRequest("https://rr1.googlevideo.com/videoplayback?oad=1", yt), true);
assert.equal(isYoutubePlaybackRequest("https://i.ytimg.com/vi/abc/hqdefault.jpg", yt), true);
assert.equal(isYoutubePlaybackRequest("https://evilgooglevideo.com/videoplayback", yt), false);
assert.equal(isYoutubePlaybackRequest("https://youtube.com.evil.test/youtubei/v1/player", yt), false);
assert.equal(isYoutubePlaybackRequest("https://youtube.com/youtubei/v1/player/ad_break", yt), true);
assert.equal(isYoutubePlaybackRequest("https://youtube.com/youtubei/v1/player/alternate?x=1", yt), true);
assert.equal(isYoutubePlaybackRequest("https://youtube.com/youtubei/v1/log_event", yt), false);
assert.equal(isYoutubePlaybackRequest("https://youtube.com/pagead/ads", yt), false);
assert.equal(isYoutubePlaybackRequest("https://youtube.com/youtubei/v1/player", "https://example.com/"), true);
assert.equal(isYoutubePlaybackRequest("http://youtube.com/youtubei/v1/player", yt), false);
let listener;
let headerListener;
let preload = 0;
const session = {
  webRequest: {
    onBeforeRequest: (filter, fn) => { listener = fn || (typeof filter === "function" ? filter : null); },
    onHeadersReceived: (filter, fn) => { headerListener = fn || (typeof filter === "function" ? filter : null); },
  },
  registerPreloadScript: () => ++preload,
  unregisterPreloadScript: () => {},
};
const wc = { id: 19, getURL: () => "https://www.youtube.com/watch?v=one" };
const shield = createNetworkShield({ extensionRules: (details) =>
  details.url.includes("extension-rule.invalid") ? { cancel: true } : null });
shield.install(session);
const engine = ElectronBlocker.parse([
  "||ghostery-test.invalid^",
  "||doubleclick.net^",
  "||youtubei.googleapis.com/youtubei/v1/log_event^",
  "||googlevideo.com^",
  "||ytimg.com^",
  "||youtube.com^",
  "||youtube.com/youtubei/v1/player^",
  "||youtube.com^$csp=media-src 'none'",
].join("\n"));
let complete;
class Engine {
  static fromLists(fetch, lists, _config, cache) {
    assert.equal(typeof fetch, "function");
    assert.ok(UBLOCK_LISTS.every((url) => lists.includes(url)));
    assert.match(cache.path, /ghostery-ublock-engine\.bin$/);
    return new Promise((resolve) => { complete = () => resolve(engine); });
  }
}
const adblock = createAdblock({ session, shield, cacheDir: root, Blocker: Engine, fetchImpl: async () => {}, warn: () => {} });
const starting = adblock.start();
await adblock.setEnabled(false); // turning it off during list load must stay off
complete();
await starting;
assert.equal(engine.isBlockingEnabled(session), false);
adblock.setEnabled(true);
assert.equal(engine.isBlockingEnabled(session), true);
const request = async (url, id = 1) => new Promise((resolve) => listener({ id, url, resourceType: "script", webContents: wc, webContentsId: wc.id, referrer: wc.getURL() }, resolve));
assert.equal((await request("https://ghostery-test.invalid/ad.js")).cancel, true);
assert.equal(shield.snapshot(wc).total, 1);
const vaultContents = { id: 20, getURL: () => "vault://localhost/archive/index.html" };
const vaultResult = await new Promise((resolve) => listener({ id: 11, url: "https://example.com/private", resourceType: "script", webContents: vaultContents, webContentsId: 20, initiator: vaultContents.getURL() }, resolve));
assert.equal(vaultResult.cancel, true); // vault isolation survives the combined pipeline
assert.equal((await request("https://extension-rule.invalid/script.js", 12)).cancel, true);
assert.equal(shield.snapshot(wc).total, 2);
assert.notEqual((await request("https://www.youtube.com/s/player/base.js", 2)).cancel, true);
assert.notEqual((await request("https://www.youtube.com/youtubei/v1/player?key=abc", 3)).cancel, true);
assert.notEqual((await request("https://rr1.googlevideo.com/videoplayback?source=youtube", 30)).cancel, true);
assert.notEqual((await request("https://rr1.googlevideo.com/initplayback?key=1", 31)).cancel, true);
assert.notEqual((await request("https://rr1.googlevideo.com/videoplayback?source=yt_ads", 32)).cancel, true);
assert.notEqual((await request("https://rr1.googlevideo.com/videoplayback?oad=1", 37)).cancel, true);
assert.notEqual((await request("https://i.ytimg.com/vi/abc/hqdefault.jpg", 38)).cancel, true);
const mainDocument = await new Promise((resolve) => listener({ id: 39, url: "https://www.youtube.com/watch?v=abc", resourceType: "mainFrame", webContents: wc, webContentsId: wc.id, referrer: wc.getURL() }, resolve));
assert.notEqual(mainDocument.cancel, true);
assert.notEqual((await request("https://www.youtube.com/youtubei/v1/player/ad_break", 33)).cancel, true);
const otherPage = { id: 21, getURL: () => "https://example.com/" };
const nonYoutube = await new Promise((resolve) => listener({ id: 35, url: "https://rr1.googlevideo.com/videoplayback?source=youtube", resourceType: "media", webContents: otherPage, webContentsId: 21, referrer: otherPage.getURL() }, resolve));
assert.notEqual(nonYoutube.cancel, true, "embedded Google video streams also remain available");
const explicitExtension = createNetworkShield({ extensionRules: () => ({ cancel: true }) });
const extensionResponse = await new Promise((resolve) => explicitExtension.handler({ id: 36, url: "https://www.youtube.com/youtubei/v1/player", resourceType: "xhr", webContents: wc, webContentsId: wc.id, referrer: wc.getURL() }, resolve));
assert.equal(extensionResponse.cancel, true, "user extension rules remain authoritative");
const headers = await new Promise((resolve) => headerListener({ id: 34, url: wc.getURL(), resourceType: "mainFrame", webContents: wc, webContentsId: wc.id, referrer: wc.getURL(), responseHeaders: { "Content-Security-Policy": ["default-src 'self'"] } }, resolve));
assert.deepEqual(headers, {}); // no filter-injected CSP; origin headers remain unchanged
shield.setPaused(wc, true);
assert.equal((await request("https://ghostery-test.invalid/ad.js", 4)).cancel, false);
const otherBlocked = await new Promise((resolve) => listener({ id: 40, url: "https://ghostery-test.invalid/ad.js", resourceType: "script", webContents: otherPage, webContentsId: otherPage.id, referrer: otherPage.getURL() }, resolve));
assert.equal(otherBlocked.cancel, true, "pausing YouTube must not disable protection on another site");
assert.equal(engine.isBlockingEnabled(session), true, "site pause must not detach Ghostery from the shared session");
shield.setPaused(wc, false);
adblock.setEnabled(false);
assert.equal(engine.isBlockingEnabled(session), false);
assert.equal(headerListener, null);
assert.equal((await request("https://ghostery-test.invalid/ad.js", 5)).cancel, false);
adblock.setEnabled(true);
assert.equal((await request("https://ghostery-test.invalid/ad.js", 6)).cancel, true);
assert.equal(shield.snapshot(wc).total, 3);

// Full-engine filter matches still apply to ad/telemetry routes.
for (const [index, url] of [
  "https://googleads.g.doubleclick.net/pagead/ads",
  "https://www.youtube.com/pagead/interaction/",
  "https://www.youtube.com/api/stats/ads?x=1",
  "https://www.youtube.com/ptracking?x=1",
  "https://youtubei.googleapis.com/youtubei/v1/log_event",
].entries()) assert.equal((await request(url, 100 + index)).cancel, true, url);
// Playback protection also applies when Electron supplies no frame or referrer.
for (const url of ["https://i.ytimg.com/vi/a/1.jpg", "https://rr1.googlevideo.com/videoplayback?oad=1", "https://youtubei.googleapis.com/youtubei/v1/player"]) {
  const result = await new Promise((resolve) => listener({ id: 150, url, resourceType: "xhr" }, resolve));
  assert.notEqual(result.cancel, true, url);
}

// Enabling waits for in-flight list loading; a later off still wins the race.
const raceSession = {
  webRequest: { onBeforeRequest() {}, onHeadersReceived() {} },
  registerPreloadScript: () => 1, unregisterPreloadScript() {},
};
const raceShield = createNetworkShield();
const raceEngine = ElectronBlocker.parse("||race.invalid^");
let release;
class RaceEngine {
  static fromLists() { return new Promise((resolve) => { release = () => resolve(raceEngine); }); }
}
const race = createAdblock({ session: raceSession, shield: raceShield, cacheDir: root, Blocker: RaceEngine, fetchImpl: async () => {}, warn: () => {} });
const loadingRace = race.start();
let settled = false;
const enabling = race.setEnabled(true).then(() => { settled = true; });
await Promise.resolve();
assert.equal(settled, false);
await race.setEnabled(false);
release();
await Promise.all([enabling, loadingRace]);
assert.equal(raceEngine.isBlockingEnabled(raceSession), false);
await race.setEnabled(true);
assert.equal(raceEngine.isBlockingEnabled(raceSession), true);
await race.setEnabled(false);

// The bundled patch no longer exists in either desktop shell.
assert.equal(fs.existsSync(path.join(root, "src-tauri/scripts/youtube_ads.js")), false);
for (const file of ["electron/lib/scripts.cjs", "src-tauri/src/browser.rs"]) {
  assert.equal(fs.readFileSync(path.join(root, file), "utf8").includes("youtube_ads.js"), false);
}
assert.match(fs.readFileSync(path.join(root, "electron/lib/scripts.cjs"), "utf8"), /youtube_download\.js/);

// The injected guard hides only ad elements and seeks only a confirmed ad.
{
  const source = fs.readFileSync(path.join(root, "src-tauri/scripts/shield_guard.js"), "utf8")
    .replace("__CN_BLOCKLIST__", "[]").replace("__CN_PROTECTED__", '[]');
  const dom = new JSDOM('<!doctype html><div class="html5-video-player"><video class="html5-main-video"></video><div class="ytp-ad-module"><button class="ytp-ad-skip-button">Skip</button></div></div>',
    { url: yt, runScripts: "outside-only" });
  const { window } = dom;
  const player = window.document.querySelector(".html5-video-player");
  const video = player.querySelector("video");
  let duration = 30;
  Object.defineProperty(video, "duration", { get: () => duration });
  let clicks = 0;
  player.querySelector("button").addEventListener("click", () => clicks++);
  window.eval(source);
  window.document.dispatchEvent(new window.Event("DOMContentLoaded"));
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(video.currentTime, 0, "ordinary content is never seeked");
  assert.equal(clicks, 0);
  assert.match(window.document.getElementById("cn-cosmetic-layer").textContent, /\.ytp-ad-module/);
  player.classList.add("ad-showing");
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(video.currentTime, 30);
  assert.ok(clicks > 0);
  window.__cnShield.setPaused(true);
  video.currentTime = 1;
  const previous = clicks;
  video.dispatchEvent(new window.Event("timeupdate", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(video.currentTime, 1, "paused shield does not seek ads");
  assert.equal(clicks, previous);
  window.__cnShield.setPaused(false);
  duration = Infinity;
  video.dispatchEvent(new window.Event("timeupdate", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(video.currentTime, 1, "live or unknown duration must not be seeked");
  dom.window.close();
}

// Shared Ghostery sessions suppress only the local YouTube patch; other sessions retain it.
{
  const { createScripts } = require("../electron/lib/scripts.cjs");
  const scripts = createScripts({ dir: path.join(root, "src-tauri/scripts") });
  const managedGuard = scripts.shieldGuard(true);
  const adguard = fs.readFileSync(path.join(root, "electron/pages/youtube_adguard.js"), "utf8");
  assert.ok(scripts.pageBundle({}, { youtube: true, ghosteryManaged: true }).includes(adguard));
  assert.ok(!scripts.pageBundle({}, { youtube: false }).includes(adguard));
  const dom = new JSDOM('<!doctype html><div class="html5-video-player ad-showing"><video class="html5-main-video"></video><button class="ytp-ad-skip-button">Skip</button></div>', { url: yt, runScripts: "outside-only" });
  const { window } = dom;
  const video = window.document.querySelector("video");
  Object.defineProperty(video, "duration", { get: () => 30 });
  let clicks = 0;
  window.document.querySelector("button").addEventListener("click", () => clicks++);
  window.eval(managedGuard);
  window.document.dispatchEvent(new window.Event("DOMContentLoaded"));
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(video.currentTime, 0, "local YouTube seek is disabled with Ghostery");
  assert.equal(clicks, 0, "local YouTube skip is disabled with Ghostery");
  assert.equal(window.document.getElementById("cn-cosmetic-layer").disabled, false, "YouTube uses the narrow local cosmetic layer");
  dom.window.close();
}

// Failure to fetch the lists uses the real engine and the packaged rules offline.
adblock.setEnabled(false);
class OfflineEngine extends ElectronBlocker {
  static async fromLists() { throw new Error("offline"); }
}
const offline = createAdblock({ session, shield, cacheDir: root, Blocker: OfflineEngine, fetchImpl: async () => {}, warn: () => {} });
const fallback = await offline.start();
assert.ok(fallback instanceof ElectronBlocker);
assert.equal(offline.isFullEnabled(), false, "offline local fallback is not the full engine");
assert.equal((await request("https://ad.doubleclick.net/ad.js", 7)).cancel, true);
offline.setEnabled(false);

// A serialized prebuilt cache is usable without network on a later launch.
const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "cracknostu-adblock-"));
try {
  fs.writeFileSync(path.join(cacheDir, "ghostery-ublock-engine.bin"), engine.serialize());
  const cached = createAdblock({ session, shield, cacheDir, Blocker: ElectronBlocker, fetchImpl: async () => { throw new Error("unexpected fetch"); }, warn: () => {} });
  const loaded = await cached.start();
  assert.ok(loaded instanceof ElectronBlocker);
  assert.equal((await request("https://ghostery-test.invalid/ad.js", 22)).cancel, true);
  cached.setEnabled(false);
} finally { fs.rmSync(cacheDir, { recursive: true, force: true }); }

// Real full preset fetches uBlock lists and resources and emits cosmetics/scriptlets.
const fullCacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "cracknostu-full-"));
try {
  // Old ads-and-tracking cache cannot masquerade as the full preset.
  fs.writeFileSync(path.join(fullCacheDir, "ghostery-engine.bin"), engine.serialize());
  const fetched = [];
  const resources = JSON.stringify({ redirects: [], scriptlets: [{ name: "cn-test.js", aliases: [], body: "function cnTest(){window.__cnGhosteryTest=1;}", dependencies: [] }] });
  const list = "youtube.com###player-ads\nyoutube.com##+js(cn-test)\nexample.com###example-ad\nexample.com##+js(cn-test)\n";
  const full = createAdblock({ session, shield, cacheDir: fullCacheDir, Blocker: ElectronBlocker,
    fetchImpl: async (url) => { fetched.push(url); return { ok: true, text: async () => url.endsWith("resources.json") ? resources : list }; }, warn: () => {} });
  const fullEngine = await full.start();
  assert.ok(fullEngine instanceof ElectronBlocker);
  assert.equal(full.isFullEnabled(), true);
  assert.ok(UBLOCK_LISTS.every((url) => fetched.includes(url)), "all six official lists requested");
  assert.ok(fetched.some((url) => url.includes("ublock-origin/quick-fixes.txt")));
  assert.ok(fetched.some((url) => url.includes("annoyances-cookies.txt")));
  assert.ok(fetched.some((url) => url.endsWith("ublock-origin/resources.json")));
  const cosmetics = fullEngine.getCosmeticsFilters({ url: wc.getURL(), hostname: "www.youtube.com", domain: "youtube.com", getBaseRules: true, getInjectionRules: true, getRulesFromHostname: true });
  assert.match(cosmetics.styles, /player-ads/);
  assert.ok(cosmetics.scripts.some((script) => script.includes("__cnGhosteryTest")));
  const injected = { css: [], scripts: [] };
  const sender = { getURL: wc.getURL, insertCSS: (css) => injected.css.push(css), executeJavaScript: (script) => injected.scripts.push(script) };
  const cosmeticHandler = handlers.get("@ghostery/adblocker/inject-cosmetic-filters");
  await cosmeticHandler({ sender }, wc.getURL());
  assert.equal(injected.css.length, 0, "YouTube never receives unbounded Ghostery cosmetic rules");
  assert.equal(injected.scripts.length, 0, "YouTube never receives unbounded Ghostery scriptlets");
  const otherSender = { ...sender, getURL: () => "https://example.com/" };
  await cosmeticHandler({ sender: otherSender }, "https://example.com/");
  assert.ok(injected.css.some((css) => css.includes("example-ad")), "other sites retain Ghostery cosmetics");
  assert.ok(injected.scripts.some((script) => script.includes("__cnGhosteryTest")), "other sites retain scriptlets");
  shield.setPaused(wc, true);
  const before = injected.scripts.length;
  await cosmeticHandler({ sender }, wc.getURL());
  assert.equal(injected.scripts.length, before);
  shield.setPaused(wc, false);
  await full.setEnabled(false);
  assert.equal(full.isFullEnabled(), false);
  let unexpectedFetch = 0;
  const restored = createAdblock({ session, shield, cacheDir: fullCacheDir, Blocker: ElectronBlocker,
    fetchImpl: async () => { unexpectedFetch++; throw new Error("cache should avoid network"); }, warn: () => {} });
  const restoredEngine = await restored.start();
  assert.equal(unexpectedFetch, 0, "full preset starts from its persisted cache");
  const cachedCosmetics = restoredEngine.getCosmeticsFilters({ url: wc.getURL(), hostname: "www.youtube.com", domain: "youtube.com", getBaseRules: true, getInjectionRules: true, getRulesFromHostname: true });
  assert.match(cachedCosmetics.styles, /player-ads/);
  assert.ok(cachedCosmetics.scripts.some((script) => script.includes("__cnGhosteryTest")), "cached scriptlets survive restart");
  await restored.setEnabled(false);
} finally { fs.rmSync(fullCacheDir, { recursive: true, force: true }); }

console.log("✓ Ghostery: real engine, counter, pause, race, offline fallback and YouTube injection regression");

// Main-world fallback only acts on player responses, the enforcement dialog and confirmed ads.
{
  const js = fs.readFileSync(path.join(root, "electron/pages/youtube_adguard.js"), "utf8");
  const html = '<!doctype html><html><body><div id="movie_player" class="html5-video-player"><video></video><button class="ytp-ad-skip-button">Skip</button></div><tp-yt-paper-dialog id="legitimate"><p>Sign in</p></tp-yt-paper-dialog></body></html>';
  const dom = new JSDOM(html, { url: yt, runScripts: "outside-only" });
  const w = dom.window, doc = w.document, player = doc.querySelector("#movie_player"), video = player.querySelector("video");
  let isPaused = false, plays = 0, clicks = 0;
  w.__cnShield = { isPaused: () => isPaused, setPaused: (value) => { isPaused = value; } };
  player.playVideo = () => { plays++; };
  player.querySelector("button").addEventListener("click", () => clicks++);
  Object.defineProperty(video, "duration", { get: () => 30 });
  w.eval(js);
  const data = w.JSON.parse('{"streamingData":{"formats":[{"url":"https://example.com/video"}]},"videoDetails":{"title":"Content"},"adPlacements":[1],"playerAds":[2],"adSlots":[3]}');
  assert.equal(data.adPlacements.length, 0); assert.equal(data.playerAds.length, 0); assert.equal(data.adSlots.length, 0);
  assert.equal(data.streamingData.formats[0].url, "https://example.com/video"); assert.equal(data.videoDetails.title, "Content");
  assert.equal(w.JSON.parse('{"adSlots":[1],"other":true}').adSlots.length, 1, "unrelated JSON unchanged");
  w.ytInitialPlayerResponse = { videoDetails: { title: "A" }, adPlacements: [1] };
  assert.equal(w.ytInitialPlayerResponse.adPlacements.length, 0); assert.equal(w.ytInitialPlayerResponse.videoDetails.title, "A");
  const reviverResult = w.JSON.parse('{"a":1}', (key, value) => key === "a" ? 3 : value);
  assert.equal(reviverResult.a, 3);
  const alert = doc.createElement("tp-yt-paper-dialog"); alert.innerHTML = "<ytd-enforcement-message-view-model></ytd-enforcement-message-view-model>"; doc.body.append(alert);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(alert.isConnected, false); assert.ok(doc.querySelector("#legitimate")); assert.equal(plays, 1);
  const textWarning = doc.createElement("tp-yt-paper-dialog"); textWarning.textContent = "Ad blockers violate YouTube's Terms of Service"; doc.body.append(textWarning);
  await new Promise((r) => setTimeout(r, 20)); assert.equal(textWarning.isConnected, false); assert.equal(plays, 2);
  assert.equal(video.currentTime, 0); assert.equal(clicks, 0);
  player.classList.add("ad-showing");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(video.currentTime, 30); assert.equal(video.muted, true); assert.equal(video.playbackRate, 16); assert.ok(clicks > 0);
  player.classList.remove("ad-showing");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(video.muted, false); assert.equal(video.playbackRate, 1);
  w.__cnShield.setPaused(true);
  const untouched = w.JSON.parse('{"streamingData":{"formats":[1]},"adSlots":[2]}'); assert.equal(untouched.adSlots.length, 1);
  video.currentTime = 2; const oldClicks = clicks; player.classList.add("ad-showing");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(video.currentTime, 2); assert.equal(clicks, oldClicks); assert.equal(video.muted, false);
  dom.window.close();
  const other = new JSDOM("", { url: "https://youtube.com.evil.test/", runScripts: "outside-only" });
  other.window.eval(js); assert.equal(other.window.__cnYoutubeGuard, undefined); other.window.close();
}

// Stale and legacy serialized engines remain available when refresh fails offline.
for (const name of ["ghostery-ublock-engine.bin", "ghostery-full-engine.bin"]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cracknostu-offline-cache-"));
  try {
    const file = path.join(dir, name); fs.writeFileSync(file, engine.serialize());
    const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000); fs.utimesSync(file, old, old);
    const cached = createAdblock({ session, shield, cacheDir: dir, Blocker: OfflineEngine, warn: () => {} });
    const fallback = await cached.start(); assert.ok(fallback instanceof ElectronBlocker);
    assert.equal(cached.isFullEnabled(), true); assert.equal((await request("https://ghostery-test.invalid/ad.js", 204)).cancel, true);
    await cached.setEnabled(false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// Broad upstream cosmetic rules must never suppress YouTube content cards or player.
{
  const { createScripts } = require('../electron/lib/scripts.cjs');
  const local = createScripts({ dir: path.join(root, 'src-tauri/scripts') });
  const dom = new JSDOM('<!doctype html><ytd-rich-grid-renderer data-ad-slot="x"><ytd-rich-item-renderer data-ad-unit="x"><div id="movie_player"></div></ytd-rich-item-renderer></ytd-rich-grid-renderer><ytd-ad-slot-renderer></ytd-ad-slot-renderer><div id="player-ads"></div>', { url: yt, runScripts: 'outside-only' });
  dom.window.eval(local.shieldGuard(true)); dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  const css = dom.window.document.querySelector('#cn-cosmetic-layer').textContent;
  const selector = css.slice(0, css.indexOf('{'));
  for (const query of ['ytd-rich-grid-renderer', 'ytd-rich-item-renderer', '#movie_player']) assert.equal(dom.window.document.querySelector(query).matches(selector), false, query);
  for (const query of ['ytd-ad-slot-renderer', '#player-ads']) assert.equal(dom.window.document.querySelector(query).matches(selector), true, query);
  const guard = dom.window.__cnShield;
  guard.setPaused(true); const before = JSON.parse(guard.snapshot()).total;
  const ad = dom.window.document.createElement('ytd-ad-slot-renderer'); dom.window.document.body.append(ad);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(JSON.parse(guard.snapshot()).total, before);
  assert.equal(dom.window.document.querySelector('#cn-cosmetic-layer').disabled, true);
  guard.setPaused(false); guard.setGlobalEnabled(false);
  assert.equal(guard.isPaused(), true); assert.equal(dom.window.document.querySelector('#cn-cosmetic-layer').disabled, true);
  dom.window.close();
}
