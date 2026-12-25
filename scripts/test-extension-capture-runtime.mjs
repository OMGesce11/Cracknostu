import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Module = require("node:module");
const originalLoad = Module._load;
class FakeBridge { constructor() { this.ctx = {}; this.api = {}; } }
Module._load = function (name, ...args) {
  if (name === "electron-chrome-extensions") return { ElectronChromeExtensions: FakeBridge };
  return originalLoad.call(this, name, ...args);
};
const { createChromeBridge } = require("../electron/lib/chrome-bridge.cjs");
const id = "a".repeat(32), foreign = "b".repeat(32);
const extension = { id, manifest: { permissions: ["tabCapture"] } };
const otherExtension = { id: foreign, manifest: { permissions: ["tabCapture"] } };
let capturedConsumer;
const session = {
  registerPreloadScript() {}, setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, setDisplayMediaRequestHandler() {},
  serviceWorkers: { on() {} },
  extensions: { getExtension: (id) => id === extension.id ? extension : id === otherExtension.id ? otherExtension : null },
};
const target = { id: 10, session, isDestroyed: () => false, getURL: () => "https://example.test/", getMediaSourceId: (consumer) => { capturedConsumer = consumer; return "stream-id"; } };
const offscreen = { id: 20, session, isDestroyed: () => false, getURL: () => `chrome-extension://${id}/offscreen.html` };
const badOffscreen = { id: 21, session, isDestroyed: () => false, getURL: () => `chrome-extension://${foreign}/offscreen.html` };
let currentOffscreen = offscreen;
const entry = { session, win: { isDestroyed: () => false, isFocused: () => true }, tabs: { activeWebContents: () => target, labelOf: (value) => value === target ? "tab-a" : null } };
const handlers = new Map(), ipcMain = { handle: (name, cb) => handlers.set(name, cb) };
createChromeBridge({ session, entries: () => [entry], electron: { ipcMain, webContents: { fromId: (id) => id === 10 ? target : id === 20 ? offscreen : null } },
  trustedUi: () => false, torSnapshot: () => ({ status: "idle" }), torProxy: () => ({}), getOffscreenContents: () => currentOffscreen });
const invoke = handlers.get("cn:extension-capture"); assert.ok(invoke);
const worker = { type: "service-worker", session, serviceWorker: { scope: `chrome-extension://${id}/` } };
assert.equal(await invoke(worker, { targetTabId: 10 }), "stream-id"); assert.equal(capturedConsumer, offscreen);
currentOffscreen = null; await assert.rejects(invoke(worker, {}), /consumerTabId/);
currentOffscreen = badOffscreen; await assert.rejects(invoke(worker, {}), /Geçersiz tüketici/);
currentOffscreen = offscreen;
await assert.rejects(invoke({ ...worker, serviceWorker: { scope: "https://example.test/" } }, {}), /izni yok/);
await assert.rejects(invoke(worker, { targetTabId: 20 }), /sekme bulunamadı/);
target.getURL = () => "vault://secret"; await assert.rejects(invoke(worker, {}), /sekme bulunamadı/);
target.getURL = () => "https://vault.localhost/secret"; await assert.rejects(invoke(worker, {}), /sekme bulunamadı/);
Module._load = originalLoad;
console.log("✓ Sekme yakalama: servis çalışanı ve kendi offscreen belgesi için güvenli akış kimliği");
