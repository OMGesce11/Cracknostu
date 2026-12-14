import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
const require = createRequire(import.meta.url), dom = new JSDOM('<div id="root"></div>', { url: "https://cracknostu.test", pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.HTMLElement = dom.window.HTMLElement; globalThis.HTMLVideoElement = dom.window.HTMLVideoElement; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let commands = [];
window.cracknostuShell = { kind: "electron" };
window.__TAURI_INTERNALS__ = { invoke: async (name, args) => { commands.push([name,args]); if (name === "media_controls_list") return [{ id: "web", title: "Synth", source: "example.test", playing: true, pip: false, capabilities: { play: false, pause: false, back: false, forward: false, pip: false } }]; throw Error("Unexpected command"); } };
const React = require("react"), { act } = React, { createRoot } = require("react-dom/client");
const bundle = await build({ entryPoints: ["src/components/MediaControlsPopover.tsx"], bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", external: ["react", "react-dom", "react/jsx-runtime"], logLevel: "silent" });
const file = path.resolve("node_modules/.cache-media-audible-ui-test.cjs"); fs.writeFileSync(file, bundle.outputFiles[0].text);
const { MediaControlsPopover } = require(file); const root = createRoot(document.getElementById("root"));
try {
  await act(async () => root.render(React.createElement(MediaControlsPopover, { openUp: false })));
  await act(async () => document.querySelector('button[aria-label="Medya Kontrol"]').click());
  assert.match(document.querySelector('[role="dialog"]').textContent, /Synth/);
  assert.match(document.querySelector('[role="dialog"]').textContent, /kontrol desteği bildirmiyor/);
  for (const label of ["10 saniye geri", "Duraklat", "10 saniye ileri", "Resim içinde resim"]) assert.equal(document.querySelector(`button[aria-label="${label}"]`).disabled, true);
  assert.equal(commands.filter(([name]) => name === "media_controls_action").length, 0);
  console.log("✓ Ses üreten sekme: desteklenmeyen medya düğmeleri güvenle devre dışı");
} finally { await act(async () => root.unmount()); dom.window.close(); }
