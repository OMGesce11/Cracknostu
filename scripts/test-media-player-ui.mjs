import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { JSDOM } from "jsdom";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: "https://cracknostu.test/", pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react"), { act } = React, { createRoot } = require("react-dom/client");
const bundle = await build({
  stdin: { contents: 'export { MediaPlayerPage } from "./src/components/MediaPlayerPage"; export { PersistentMediaTabs } from "./src/components/PersistentMediaTabs";', resolveDir: process.cwd(), loader: "tsx" },
  bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", loader: { ".png": "dataurl" },
  external: ["react", "react-dom", "react/jsx-runtime", "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"], logLevel: "silent",
});
const cache = path.resolve("node_modules/.cache-media-player-test.cjs"); fs.writeFileSync(cache, bundle.outputFiles[0].text);
const { MediaPlayerPage, PersistentMediaTabs } = require(cache);
const container = document.getElementById("root"), root = createRoot(container);
const originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL;
const created = [], revoked = [];
URL.createObjectURL = (input) => { created.push(input); return `blob:test-${created.length}`; };
URL.revokeObjectURL = (url) => revoked.push(url);
let pauses = 0, loads = 0;
Object.defineProperty(dom.window.HTMLMediaElement.prototype, "paused", { configurable: true, get() { return this.__paused !== false; } });
dom.window.HTMLMediaElement.prototype.play = function () { this.__paused = false; this.dispatchEvent(new dom.window.Event("play")); return Promise.resolve(); };
dom.window.HTMLMediaElement.prototype.pause = function () { this.__paused = true; pauses++; this.dispatchEvent(new dom.window.Event("pause")); };
dom.window.HTMLMediaElement.prototype.load = function () { loads++; };
const file1 = new dom.window.File(["a"], "first.mp3", { type: "audio/mpeg" });
const file2 = new dom.window.File(["b"], "second.mp4", { type: "video/mp4" });
const click = async (selector) => { const el = container.querySelector(selector); assert.ok(el, selector); await act(async () => el.click()); };
async function upload(list) {
  const input = container.querySelector('input[type="file"]');
  assert.equal(input.multiple, true); Object.defineProperty(input, "files", { configurable: true, value: list });
  await act(async () => input.dispatchEvent(new dom.window.Event("change", { bubbles: true })));
}
try {
  await act(async () => root.render(React.createElement(MediaPlayerPage)));
  await upload([file1, file2]);
  let audio = container.querySelector("audio"); assert.ok(audio); assert.equal(audio.hasAttribute("controls"), false);
  assert.equal(audio.src, "blob:test-1"); assert.deepEqual(created, [file1]);
  assert.equal(container.querySelectorAll('[aria-label="Çalma listesi"] li').length, 2);
  Object.defineProperty(audio, "duration", { configurable: true, value: 220 });
  await act(async () => { audio.currentTime = 84; audio.dispatchEvent(new dom.window.Event("durationchange")); audio.dispatchEvent(new dom.window.Event("timeupdate")); });
  assert.match(container.textContent, /01:24/); assert.match(container.textContent, /03:40/);
  await click('button[aria-label="Oynat"]'); assert.equal(audio.paused, false);
  await click('button[aria-label="Sonraki parça"]');
  let video = container.querySelector("video"); assert.ok(video); assert.equal(video.hasAttribute("controls"), false); assert.equal(video.src, "blob:test-2");
  assert.equal(video.paused, false); assert.deepEqual(revoked, ["blob:test-1"]); assert.deepEqual(created, [file1, file2]);
  const speed = container.querySelector('[aria-label="Oynatma hızı"]'); assert.ok(speed); assert.ok(container.querySelector('[aria-label="Tam ekran"]'));
  await act(async () => { speed.value = "1.5"; speed.dispatchEvent(new dom.window.Event("change", { bubbles: true })); });
  assert.equal(video.playbackRate, 1.5);
  await click('button[aria-label="Sessize al"]'); assert.equal(video.muted, true);
  await click('button[aria-label="Sesi aç"]'); assert.equal(video.muted, false);
  await click('button[aria-label="Önceki parça"]'); audio = container.querySelector("audio"); assert.ok(audio); assert.equal(audio.paused, false);
  await click('button[aria-label="Döngü kapalı"]'); await click('button[aria-label="Tüm liste döngüsü"]');
  assert.ok(container.querySelector('button[aria-label="Tek parça döngüsü"]'));
  await click('button[aria-label="Karıştır"]'); assert.equal(container.querySelector('button[aria-label="Karıştır"]').getAttribute("aria-pressed"), "true");
  await act(async () => [...container.querySelectorAll('[role="tab"]')].find((node) => node.textContent === "Dönüştür").click());
  assert.ok(!container.querySelector("audio,video")); assert.equal(revoked.length, 3); assert.ok(pauses >= 3 && loads >= 6);
  const input = container.querySelector('input[type="file"]'); assert.equal(input.hasAttribute("accept"), false);
  assert.equal([...container.querySelectorAll('button')].filter((button) => button.textContent.trim() === 'Dosya seç').length, 1);
  let openCalls = 0; input.click = () => { openCalls++; };
  await click('button[class*="border-dashed"]'); assert.equal(openCalls, 1);
  for (const [name, expected] of [["sample.pdf", ["txt", "html", "zip"]], ["sample.xml", ["json", "csv", "yaml", "zip"]], ["sample.yaml", ["json", "csv", "xml", "zip"]], ["sample.zip", ["extract"]]]) {
    Object.defineProperty(input, "files", { configurable: true, value: [new dom.window.File(["data"], name)] });
    await act(async () => input.dispatchEvent(new dom.window.Event("change", { bubbles: true })));
    const target = container.querySelector('select[aria-label="Hedef biçim"]'); assert.ok(target, name);
    assert.deepEqual([...target.options].map((option) => option.value), expected, name);
  }
  assert.ok([...container.querySelectorAll("button")].some((button) => button.textContent.includes("Dosyaları ZIP olarak paketle")));


  const tabs = [{ id: "a", url: "cracknostu://media" }, { id: "b", url: "https://example.com" }, { id: "c", url: "cracknostu://media" }];
  const view = (activeId, visible = true, list = tabs) => React.createElement(PersistentMediaTabs, { tabs: list, activeId, visible });
  await act(async () => root.render(view("a")));
  await upload([file1]); audio = container.querySelector("audio");
  await click('button[aria-label="Oynat"]'); const lastCreated = created.length, lastRevoked = revoked.length, oldPauses = pauses;
  await act(async () => root.render(view("b", false)));
  assert.equal(container.querySelector("audio"), audio); assert.equal(audio.paused, false);
  assert.equal(revoked.length, lastRevoked); assert.equal(pauses, oldPauses);
  await act(async () => root.render(view("a")));
  assert.equal(container.querySelector("audio"), audio); assert.equal(created.length, lastCreated);
  assert.equal(container.querySelectorAll("[data-persistent-media-tab]").length, 2);
  await act(async () => root.render(view("b", false, [tabs[1], tabs[2]])));
  assert.equal(revoked.length, lastRevoked + 1); assert.equal(container.querySelector("audio"), null);
  console.log("✓ Özel oynatıcı: liste, kontroller, tek akış ve sekmeler arası canlı tutma");
} finally {
  await act(async () => root.unmount()); URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke;
  dom.window.close(); fs.rmSync(cache, { force: true });
}
