/** Ghostery integration and YouTube playback regression tests; no network required. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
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
const { createAdblock } = require("../electron/lib/adblock.cjs");
const { createNetworkShield, isYoutubePlaybackRequest } = require("../electron/lib/shield.cjs");
const yt = "https://www.youtube.com/watch?v=one";
assert.equal(isYoutubePlaybackRequest("https://youtubei.googleapis.com/youtubei/v1/player?key=1", yt), true);
assert.equal(isYoutubePlaybackRequest("https://rr1.googlevideo.com/videoplayback?source=youtube", yt), true);
assert.equal(isYoutubePlaybackRequest("https://rr1.googlevideo.com/videoplayback?source=yt_ads", yt), false);
assert.equal(isYoutubePlaybackRequest("https://rr1.googlevideo.com/videoplayback?oad=1", yt), false);
assert.equal(isYoutubePlaybackRequest("https://evilgooglevideo.com/videoplayback", yt), false);
assert.equal(isYoutubePlaybackRequest("https://youtube.com.evil.test/youtubei/v1/player", yt), false);
assert.equal(isYoutubePlaybackRequest("https://youtube.com/youtubei/v1/player/ad_break", yt), false);
assert.equal(isYoutubePlaybackRequest("https://youtube.com/youtubei/v1/player", "https://example.com/"), false);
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
  "||googlevideo.com^",
  "||youtube.com/youtubei/v1/player^",
  "||youtube.com^$csp=media-src 'none'",
].join("\n"));
let complete;
class Engine {
  static fromPrebuiltFull(fetch, cache) {
    assert.equal(typeof fetch, "function");
    assert.match(cache.path, /ghostery-full-engine\.bin$/);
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
assert.equal((await request("https://rr1.googlevideo.com/videoplayback?source=yt_ads", 32)).cancel, true);
assert.equal((await request("https://www.youtube.com/youtubei/v1/player/ad_break", 33)).cancel, true);
const otherPage = { id: 21, getURL: () => "https://example.com/" };
const nonYoutube = await new Promise((resolve) => listener({ id: 35, url: "https://rr1.googlevideo.com/videoplayback?source=youtube", resourceType: "media", webContents: otherPage, webContentsId: 21, referrer: otherPage.getURL() }, resolve));
assert.equal(nonYoutube.cancel, true, "YouTube bypass must not apply to other sites");
const explicitExtension = createNetworkShield({ extensionRules: () => ({ cancel: true }) });
const extensionResponse = await new Promise((resolve) => explicitExtension.handler({ id: 36, url: "https://www.youtube.com/youtubei/v1/player", resourceType: "xhr", webContents: wc, webContentsId: wc.id, referrer: wc.getURL() }, resolve));
assert.equal(extensionResponse.cancel, true, "user extension rules remain authoritative");
const headers = await new Promise((resolve) => headerListener({ id: 34, url: wc.getURL(), resourceType: "mainFrame", webContents: wc, webContentsId: wc.id, referrer: wc.getURL(), responseHeaders: { "Content-Security-Policy": ["default-src 'self'"] } }, resolve));
assert.deepEqual(headers, {}); // no filter-injected CSP; origin headers remain unchanged
shield.setPaused(wc, true);
assert.equal((await request("https://ghostery-test.invalid/ad.js", 4)).cancel, false);
shield.setPaused(wc, false);
adblock.setEnabled(false);
assert.equal(engine.isBlockingEnabled(session), false);
assert.equal(headerListener, null);
assert.equal((await request("https://ghostery-test.invalid/ad.js", 5)).cancel, false);
adblock.setEnabled(true);
assert.equal((await request("https://ghostery-test.invalid/ad.js", 6)).cancel, true);
assert.equal(shield.snapshot(wc).total, 5);


// Enabling waits for in-flight list loading; a later off still wins the race.
const raceSession = {
  webRequest: { onBeforeRequest() {}, onHeadersReceived() {} },
  registerPreloadScript: () => 1, unregisterPreloadScript() {},
};
const raceShield = createNetworkShield();
const raceEngine = ElectronBlocker.parse("||race.invalid^");
let release;
class RaceEngine {
  static fromPrebuiltFull() { return new Promise((resolve) => { release = () => resolve(raceEngine); }); }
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

// Failure to fetch the lists uses the real engine and the packaged rules offline.
adblock.setEnabled(false);
class OfflineEngine extends ElectronBlocker {
  static async fromPrebuiltFull() { throw new Error("offline"); }
}
const offline = createAdblock({ session, shield, cacheDir: root, Blocker: OfflineEngine, fetchImpl: async () => {}, warn: () => {} });
const fallback = await offline.start();
assert.ok(fallback instanceof ElectronBlocker);
assert.equal((await request("https://ad.doubleclick.net/ad.js", 7)).cancel, true);
offline.setEnabled(false);

// A serialized prebuilt cache is usable without network on a later launch.
const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "cracknostu-adblock-"));
try {
  fs.writeFileSync(path.join(cacheDir, "ghostery-full-engine.bin"), engine.serialize());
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
  const list = "youtube.com###player-ads\nyoutube.com##+js(cn-test)\n";
  const full = createAdblock({ session, shield, cacheDir: fullCacheDir, Blocker: ElectronBlocker,
    fetchImpl: async (url) => { fetched.push(url); return { ok: true, text: async () => url.endsWith("resources.json") ? resources : list }; }, warn: () => {} });
  const fullEngine = await full.start();
  assert.ok(fullEngine instanceof ElectronBlocker);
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
  assert.ok(injected.css.some((css) => css.includes("player-ads")));
  assert.ok(injected.scripts.some((script) => script.includes("__cnGhosteryTest")));
  shield.setPaused(wc, true);
  const before = injected.scripts.length;
  await cosmeticHandler({ sender }, wc.getURL());
  assert.equal(injected.scripts.length, before);
  shield.setPaused(wc, false);
  full.setEnabled(false);
} finally { fs.rmSync(fullCacheDir, { recursive: true, force: true }); }

console.log("✓ Ghostery: real engine, counter, pause, race, offline fallback and YouTube injection regression");
