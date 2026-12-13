import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { JSDOM } from "jsdom";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: "https://cracknostu.test/", pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react");
const { act } = React;
const { createRoot } = require("react-dom/client");
const bundle = await build({
  entryPoints: ["src/components/MediaPlayerPage.tsx"], bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"], logLevel: "silent",
});
const file = path.resolve("node_modules/.cache-media-player-test.cjs");
fs.writeFileSync(file, bundle.outputFiles[0].text);
const { MediaPlayerPage } = require(file);
const container = document.getElementById("root");
const root = createRoot(container);
const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;
const created = [], revoked = [];
URL.createObjectURL = (input) => { created.push(input); return `blob:test-${created.length}`; };
URL.revokeObjectURL = (url) => revoked.push(url);
let pauses = 0, loads = 0;
dom.window.HTMLMediaElement.prototype.pause = function () { pauses++; };
dom.window.HTMLMediaElement.prototype.load = function () { loads++; };
try {
  await act(async () => root.render(React.createElement(MediaPlayerPage)));
  const input = container.querySelector('input[type="file"]');
  const file1 = new dom.window.File(["test"], "video.mp4", { type: "video/mp4" });
  Object.defineProperty(input, "files", { configurable: true, value: [file1] });
  await act(async () => input.dispatchEvent(new dom.window.Event("change", { bubbles: true })));
  const video = container.querySelector("video");
  assert.ok(video);
  assert.equal(video.getAttribute("src"), "blob:test-1");
  assert.equal(created[0], file1);
  await act(async () => [...container.querySelectorAll('[role="tab"]')].find((node) => node.textContent === "Dönüştür").click());
  assert.equal(video.getAttribute("src"), null);
  assert.deepEqual(revoked, ["blob:test-1"]);
  assert.equal(pauses, 1);
  assert.ok(loads >= 2);
  assert.match(container.textContent, /yalnızca|Şu anda/);
  console.log("✓ Medya oynatıcı: yerel blob kaynağı ve panel değişiminde durdurma/serbest bırakma");
} finally {
  await act(async () => root.unmount());
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
  dom.window.close();
}
