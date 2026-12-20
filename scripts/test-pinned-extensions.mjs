import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
const require = createRequire(import.meta.url);
const dom = new JSDOM('<div id="root"></div>', { url: "https://local.test", pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.HTMLElement = dom.window.HTMLElement; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const id = "a".repeat(32); let clicked;
window.cracknostuShell = { kind: "electron" };
window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
  if (command === "crx_list") return [{ id, name: "Ses", enabled: true, pinned: true, hasPopup: true, badgeText: "125%", badgeColor: "#f01010" }];
  if (command === "crx_click") { clicked = args; return { kind: "popup", url: `chrome-extension://${id}/popup.html` }; }
  return null;
}, transformCallback: () => 1, unregisterCallback: () => {} };
const React = require("react"), { act } = React, { createRoot } = require("react-dom/client");
const output = await build({ entryPoints: ["src/components/PinnedExtensions.tsx"], bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", external: ["react", "react-dom", "react/jsx-runtime"], logLevel: "silent" });
const file = path.resolve("node_modules/.cache-pinned-extensions-test.cjs"); fs.writeFileSync(file, output.outputFiles[0].text);
const { PinnedExtensions } = require(file); const root = createRoot(document.getElementById("root"));
try {
  await act(async () => root.render(React.createElement(PinnedExtensions)));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  const badge = document.querySelector("[data-extension-badge]"); assert.ok(badge); assert.equal(badge.textContent, "125%"); assert.equal(badge.style.backgroundColor, "rgb(240, 16, 16)");
  assert.match(document.querySelector("[data-pinned-extensions]").className, /overflow-x-auto/);
  await act(async () => document.querySelector("[data-pinned-extension]").click());
  assert.equal(clicked.id, id); assert.equal(typeof clicked.anchor.x, "number");
  console.log("✓ Sabitlenen uzantı rozeti, taşma alanı ve popup çapası");
} finally { await act(async () => root.unmount()); dom.window.close(); fs.rmSync(file, { force: true }); }
