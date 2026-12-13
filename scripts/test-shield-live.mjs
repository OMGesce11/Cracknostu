import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import Module from "node:module";

const require = createRequire(import.meta.url);
const { createNetworkShield } = require("../electron/lib/shield.cjs");
const events = [];
const callbacks = {};
const contents = { id: 44, getURL: () => "https://example.com/", on: (event, fn) => { callbacks[event] = fn; }, once: (event, fn) => { callbacks[event] = fn; } };
const shield = createNetworkShield({ onChange: (id) => events.push(id) });
shield.observe(contents);
const details = { id: 23, url: "https://ad.doubleclick.net/ad.js", resourceType: "script", webContents: contents, webContentsId: contents.id };
const run = () => new Promise((resolve) => shield.handler(details, resolve));
assert.equal((await run()).cancel, true);
assert.equal(shield.snapshot(contents).total, 1);
assert.deepEqual(events, [44]);
await run();
assert.equal(shield.snapshot(contents).total, 1, "duplicate request ID is counted only once");
assert.deepEqual(events, [44]);
callbacks["did-start-navigation"]({}, "https://example.com/", false, true);
assert.equal(shield.snapshot(contents).total, 0);
assert.deepEqual(events, [44, 44], "navigation resets and notifies the badge");

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: "https://cracknostu.test/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react");
const { act } = React;
const { createRoot } = require("react-dom/client");
const mocks = {
  bridge: `export const isTauriRuntime = true;
    export const onEvent = (name, handler) => { globalThis.__shieldLive.name = name; globalThis.__shieldLive.event = handler; return () => { globalThis.__shieldLive.event = null; }; };
    export const reloadTabWebview = async () => {};`,
  shield: `export const fetchShieldSnapshot = async () => ({ total: globalThis.__shieldLive.count });
    export const toggleShield = async () => null;`,
};
const bundle = await build({
  stdin: { contents: `import React from "react"; import { useShieldStats } from "./src/hooks/useShieldStats";
    export function View() { const { snapshot } = useShieldStats("tab-a", true, 60000); return <span>{snapshot?.total ?? "loading"}</span>; }`,
    resolveDir: process.cwd(), sourcefile: "shield-live.tsx", loader: "tsx" },
  bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"], logLevel: "silent",
  plugins: [{ name: "bridge-mock", setup(b) {
    b.onResolve({ filter: /^\.\.\/lib\/(bridge|shield)$/ }, ({ path }) => ({ path: path.split("/").at(-1), namespace: "mock" }));
    b.onLoad({ filter: /.*/, namespace: "mock" }, ({ path }) => ({ contents: mocks[path], loader: "js" }));
  } }],
});
const mod = new Module("shield-live-test");
mod.filename = process.cwd() + "/shield-live-test.cjs";
mod.paths = Module._nodeModulePaths(process.cwd());
mod._compile(bundle.outputFiles[0].text, mod.filename);
globalThis.__shieldLive = { count: 1 };
const root = createRoot(document.getElementById("root"));
try {
  await act(async () => root.render(React.createElement(mod.exports.View)));
  assert.equal(document.querySelector("span").textContent, "1");
  assert.equal(globalThis.__shieldLive.name, "shield-changed");
  globalThis.__shieldLive.count = 5;
  await act(async () => globalThis.__shieldLive.event({ label: "other-tab" }));
  assert.equal(document.querySelector("span").textContent, "1", "other tab events do not overwrite this badge");
  await act(async () => globalThis.__shieldLive.event({ label: "tab-a" }));
  assert.equal(document.querySelector("span").textContent, "5", "badge refreshes from the event without waiting for polling");
  console.log("✓ Canlı kalkan: istek sayacı, gezinme sıfırlaması ve hedef sekme olayı");
} finally {
  await act(async () => root.unmount());
  delete globalThis.__shieldLive;
  dom.window.close();
}
