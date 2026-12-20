import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { translateProxy, createExtensionProxy } = require("../electron/lib/extension-proxy.cjs");
const source = fs.readFileSync("electron/extension-capture-preload.cjs", "utf8");
for (const isolated of [true, false]) {
  for (const type of ["renderer", "service-worker"]) {
    const invoked = [], sent = [];
    const context = { process: { type, contextIsolated: isolated }, location: { protocol: "chrome-extension:", hostname: "a".repeat(32) }, console, URL, Promise, setTimeout, clearTimeout,
      ipc: { invoke: (...args) => { invoked.push(args); return Promise.resolve(); }, send: (...args) => sent.push(args) } };
    context.require = () => ({ ipcRenderer: context.ipc, contextBridge: {
      exposeInMainWorld: (name, value) => { assert.equal(isolated, true); context[name] = value; },
      executeInMainWorld: ({ func }) => { assert.equal(isolated, true); func(); },
    } });
    vm.createContext(context); vm.runInContext(source, context);
    assert.ok(context.__cnExtensionPlatform); assert.equal(typeof context.chrome.proxy.settings.set, "function");
    await context.chrome.proxy.settings.set({ value: { mode: "direct" } });
    assert.equal(invoked.at(-1)[0], "cn:extension-proxy");
  }
}
// ResizeObserver messages reflect initial and subsequent popup content growth.
{
  let observerCallback; const sent = [];
  const root = { scrollWidth: 400, scrollHeight: 460 }, body = { scrollWidth: 390, scrollHeight: 450 };
  const context = { process: { type: "renderer", contextIsolated: false }, location: { protocol: "chrome-extension:", hostname: "a".repeat(32) }, console, URL, Promise,
    document: { readyState: "complete", documentElement: root, body },
    ResizeObserver: class { constructor(callback) { observerCallback = callback; } observe() {} },
    requestAnimationFrame: (callback) => callback(),
    require: () => ({ contextBridge: {}, ipcRenderer: { send: (...args) => sent.push(args), invoke: async () => {} } }) };
  vm.createContext(context); vm.runInContext("globalThis.top = globalThis", context); vm.runInContext(source, context);
  assert.equal(sent[0][0], "cn:extension-popup-size"); assert.equal(sent[0][1].h, 460);
  body.scrollHeight = 630; observerCallback(); assert.equal(sent.at(-1)[1].h, 630);
}
assert.deepEqual(translateProxy({ mode: "fixed_servers", rules: { singleProxy: { scheme: "socks5", host: "proxy.example", port: 1080 } } }), { mode: "fixed_servers", proxyRules: "socks5://proxy.example:1080" });
assert.throws(() => translateProxy({ mode: "fixed_servers", rules: { singleProxy: { host: "a;direct://", port: 80 } } }));
assert.throws(() => translateProxy({ mode: "pac_script" }));
let tor = { status: "idle", active: false }, applied = [];
const session = { async setProxy(value) { applied.push(value); } };
const ext = { id: "a".repeat(32), manifest: { permissions: ["proxy"] } };
const controller = createExtensionProxy({ session, extensionFor: (url) => url === `chrome-extension://${ext.id}/popup.html` ? ext : null, torSnapshot: () => tor, torProxy: (port) => ({ mode: "fixed_servers", proxyRules: `socks5://127.0.0.1:${port}` }) });
const event = { sender: { session }, senderFrame: { url: `chrome-extension://${ext.id}/popup.html` } };
await assert.rejects(controller.handle({ sender: { session }, senderFrame: { url: "https://example.com/" } }, "set", { value: { mode: "direct" } }));
await controller.handle(event, "set", { value: { mode: "fixed_servers", rules: { singleProxy: { host: "proxy.example", port: 8080 } } } });
assert.equal(applied.at(-1).proxyRules, "http://proxy.example:8080");
assert.equal((await controller.handle(event, "get", {})).levelOfControl, "controlled_by_this_extension");
tor = { status: "active", active: true, port: 9050 };
await assert.rejects(controller.handle(event, "clear", {}), /Tor/);
tor = { status: "idle", active: false }; await controller.handle(event, "clear", {});
assert.equal(applied.at(-1).mode, "direct");

// Exercise the workflow's embedded Python with an isolated event and catalog.
const workflow = fs.readFileSync(".github/workflows/auto-add-cursor.yml", "utf8");
assert.ok(require("yaml").parse(workflow).jobs.add);
const block = workflow.match(/python3 - <<'PY'\n([\s\S]*?)\n          PY/); assert.ok(block);
const python = block[1].split("\n").map((line) => line.slice(10)).join("\n");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cn-cursor-test-"));
try {
  fs.mkdirSync(path.join(dir, "cursors")); fs.writeFileSync(path.join(dir, "cursors/store.json"), "[]");
  const item = { id: "test", name: "Test", author: "A", category: "Other", preview: "https://example.com/a.png", downloadUrl: "https://example.com/a.zip" };
  const eventPath = path.join(dir, "event.json");
  const run = (value) => {
    fs.writeFileSync(eventPath, JSON.stringify({ issue: { body: '```json\n' + JSON.stringify([value]) + '\n```' } }));
    return spawnSync("python3", ["-c", python], { cwd: dir, env: { ...process.env, EVENT_FILE: eventPath }, encoding: "utf8" });
  };
  assert.equal(run(item).status, 0); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "cursors/store.json"))).length, 1);
  assert.notEqual(run(item).status, 0);
  assert.notEqual(run({ ...item, id: "evil", downloadUrl: "https://127.0.0.1/private" }).status, 0);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "cursors/store.json"))).length, 1);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
console.log("✓ Uzantı preload/izinli proxy ve imleç workflow doğrulaması");
