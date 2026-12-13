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
const { createNetworkShield } = require("../electron/lib/shield.cjs");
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
const engine = ElectronBlocker.parse("||ghostery-test.invalid^\n");
let complete;
class Engine {
  static fromPrebuiltAdsAndTracking(fetch, cache) {
    assert.equal(typeof fetch, "function");
    assert.match(cache.path, /ghostery-engine\.bin$/);
    return new Promise((resolve) => { complete = () => resolve(engine); });
  }
}
const adblock = createAdblock({ session, shield, cacheDir: root, Blocker: Engine, fetchImpl: async () => {}, warn: () => {} });
const starting = adblock.start();
adblock.setEnabled(false); // turning it off during list load must stay off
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
assert.notEqual((await request("https://www.youtube.com/youtubei/v1/player", 3)).cancel, true);
shield.setPaused(wc, true);
assert.equal((await request("https://ghostery-test.invalid/ad.js", 4)).cancel, false);
shield.setPaused(wc, false);
adblock.setEnabled(false);
assert.equal(engine.isBlockingEnabled(session), false);
assert.equal(headerListener, null);
assert.equal((await request("https://ghostery-test.invalid/ad.js", 5)).cancel, false);
adblock.setEnabled(true);
assert.equal((await request("https://ghostery-test.invalid/ad.js", 6)).cancel, true);
assert.equal(shield.snapshot(wc).total, 3);

// The bundled patch no longer exists in either desktop shell.
assert.equal(fs.existsSync(path.join(root, "src-tauri/scripts/youtube_ads.js")), false);
for (const file of ["electron/lib/scripts.cjs", "src-tauri/src/browser.rs"]) {
  assert.equal(fs.readFileSync(path.join(root, file), "utf8").includes("youtube_ads.js"), false);
}
assert.match(fs.readFileSync(path.join(root, "electron/lib/scripts.cjs"), "utf8"), /youtube_download\.js/);

// Failure to fetch the lists uses the real engine and the packaged rules offline.
adblock.setEnabled(false);
class OfflineEngine extends ElectronBlocker {
  static async fromPrebuiltAdsAndTracking() { throw new Error("offline"); }
}
const offline = createAdblock({ session, shield, cacheDir: root, Blocker: OfflineEngine, fetchImpl: async () => {}, warn: () => {} });
const fallback = await offline.start();
assert.ok(fallback instanceof ElectronBlocker);
assert.equal((await request("https://ad.doubleclick.net/ad.js", 7)).cancel, true);
offline.setEnabled(false);

// A serialized prebuilt cache is usable without network on a later launch.
const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "cracknostu-adblock-"));
try {
  fs.writeFileSync(path.join(cacheDir, "ghostery-engine.bin"), engine.serialize());
  const cached = createAdblock({ session, shield, cacheDir, Blocker: ElectronBlocker, fetchImpl: async () => { throw new Error("unexpected fetch"); }, warn: () => {} });
  const loaded = await cached.start();
  assert.ok(loaded instanceof ElectronBlocker);
  assert.equal((await request("https://ghostery-test.invalid/ad.js", 22)).cancel, true);
  cached.setEnabled(false);
} finally { fs.rmSync(cacheDir, { recursive: true, force: true }); }
console.log("✓ Ghostery: real engine, counter, pause, race, offline fallback and YouTube injection regression");
