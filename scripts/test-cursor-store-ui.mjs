import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
const require = createRequire(import.meta.url);
const AdmZip = require("adm-zip");
const { unpackCursorZip } = require("../electron/lib/cursor-archive.cjs");
const dom = new JSDOM('<div id="root"></div>', { url: "https://cracknostu.test", pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.HTMLElement = dom.window.HTMLElement; globalThis.DOMParser = dom.window.DOMParser; globalThis.XMLSerializer = dom.window.XMLSerializer; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.cracknostuShell = { kind: "electron" };
let issueUrl = "";
const originalFetch = globalThis.fetch;
let catalogUrl = ""; let remotePackage = null;
globalThis.fetch = async (url) => { catalogUrl = String(url); return new Response(JSON.stringify([{ id: "community-1", name: "Uzak Paket", author: "Test", category: "Topluluk", preview: "https://example.com/p.png", downloadUrl: "https://example.com/pack.zip" }]), { status: 200 }); };
window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
  if (command === "cursor_download_package") return remotePackage || { name: "cursor.png", base64: png.toString("base64") };
  if (command === "cursor_unpack_zip") return unpackCursorZip(args.base64);
  if (command === "cursor_store") { issueUrl = args.url; return args.url; }
  throw new Error(`Beklenmeyen komut: ${command}`);
} };
const React = require("react"), { act } = React, { createRoot } = require("react-dom/client");
const bundle = await build({ entryPoints: ["src/components/CursorStorePanel.tsx"], bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", loader: { ".png": "dataurl" }, external: ["react", "react-dom", "react/jsx-runtime"], logLevel: "silent" });
const cache = path.resolve("node_modules/.cache-cursor-ui-test.cjs"); fs.writeFileSync(cache, bundle.outputFiles[0].text);
const { CursorStorePanel } = require(cache); let applied = null, animated = null, single = null, singleCount = 0, roleCount = 0;
const root = createRoot(document.getElementById("root"));
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/XioAAAAASUVORK5CYII=", "base64");
const cur = Buffer.alloc(22 + png.length); cur.writeUInt16LE(2, 2); cur.writeUInt16LE(1, 4); cur[6] = 1; cur[7] = 1; cur.writeUInt32LE(png.length, 14); cur.writeUInt32LE(22, 18); png.copy(cur, 22);
const chunk = (name, data) => { const out = Buffer.alloc(8 + data.length + (data.length & 1)); out.write(name, 0, "ascii"); out.writeUInt32LE(data.length, 4); data.copy(out, 8); return out; };
const header = Buffer.alloc(36); header.writeUInt32LE(36, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(6, 28);
const chunks = Buffer.concat([chunk("anih", header), chunk("LIST", Buffer.concat([Buffer.from("fram"), chunk("icon", cur), chunk("icon", cur)]))]);
const ani = Buffer.alloc(12 + chunks.length); ani.write("RIFF"); ani.writeUInt32LE(ani.length - 8, 4); ani.write("ACON", 8); chunks.copy(ani, 12);
const gif = Buffer.from("R0lGODlhAQABAAAAACwAAAAAAQABAAACAkQBADs=", "base64");
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><path d="M1 1L8 8"/></svg>');
function zip(entries) { const archive = new AdmZip(); for (const [name, data] of entries) archive.addFile(name, data); return archive.toBuffer(); }
function file(name, bytes) { return { name, size: bytes.length, arrayBuffer: async () => bytes }; }
async function upload(name, bytes) {
  const input = document.querySelector('input[aria-label="İmleç paketi yükle"]');
  Object.defineProperty(input, "files", { configurable: true, value: [file(name, bytes)] });
  await act(async () => input.dispatchEvent(new window.Event("change", { bubbles: true })));
}
function selectors() { return [...document.querySelectorAll('select[aria-label$="Bu ne yapacak?"]')]; }
try {
  await act(async () => root.render(React.createElement(CursorStorePanel, {
    onApply: (roles, animations) => { roleCount++; applied = roles; animated = animations; },
    onApplySingle: (cursor, name) => { singleCount++; single = { ...cursor, name }; },
  })));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  assert.equal(catalogUrl, "https://raw.githubusercontent.com/OMGesce11/Cracknostu-Cursors/main/cursors/store.json");
  const remote = [...document.querySelectorAll("article")].find((item) => item.textContent.includes("Uzak Paket")); assert.ok(remote);
  await act(async () => remote.querySelector("button").click()); assert.equal(singleCount, 1); assert.equal(single.name, "cursor.png"); assert.match(remote.querySelector("button").textContent, /İndir ve Uygula/);
  remotePackage = { name: "pack.zip", base64: zip([["arrow.cur", cur], ["wait.ani", ani]]).toString("base64") };
  await act(async () => remote.querySelector("button").click());
  assert.equal(roleCount, 1); assert.equal(Object.keys(applied).length, 5); assert.equal(animated.wait.frames.length, 2); assert.equal(selectors().length, 0);
  await act(async () => [...document.querySelectorAll("button")].find((item) => item.textContent === "Mağazaya İmleç Yükle").click());
  const dialog = document.querySelector('[role="dialog"][aria-label="Topluluk İmleç Gönderimi"]'); assert.ok(dialog);
  const setInput = async (label, value) => { const input = [...dialog.querySelectorAll('label')].find((item) => item.textContent.startsWith(label)).querySelector('input');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    await act(async () => input.dispatchEvent(new window.Event('input', { bubbles: true })));
  };
  await setInput('Paket Adı', 'Deneme'); await setInput('Yazar Adı', 'Test');
  await setInput('Önizleme', 'https://example.com/preview.png'); await setInput('İndirme', 'https://example.com/package.zip');
  await act(async () => dialog.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  const issue = new URL(issueUrl); assert.equal(issue.hostname, 'github.com'); assert.equal(issue.pathname, '/OMGesce11/Cracknostu-Cursors/issues/new');
  const payload = issue.searchParams.get('body'); assert.match(payload, /"name": "Deneme"/); assert.match(payload, /"preview": "https:\/\/example.com\/preview.png"/); assert.match(payload, /\[\s*\{/); assert.match(payload, /"downloadUrl": "https:\/\/example.com\/package.zip"/);
  await act(async () => [...dialog.querySelectorAll('button')].find((item) => item.textContent === 'Vazgeç').click());
  const articles = [...document.querySelectorAll("article")];
  assert.ok(articles.length >= 40);
  assert.equal(articles.filter((item) => item.textContent.includes("Oyun & Pixel-Art")).length, 9);
  const neon = [...document.querySelectorAll("button")].find((button) => button.textContent === "Neon & Siberpunk");
  await act(async () => neon.click());
  assert.equal(document.querySelectorAll("article").length, 9);
  const all = [...document.querySelectorAll("button")].find((button) => button.textContent === "Tümü");
  await act(async () => all.click());
  await act(async () => [...document.querySelectorAll("article")].find((item) => item.textContent.includes("Piksel Şövalye")).querySelector("button").click());
  assert.equal(Object.keys(applied).length, 5);
  const initialRoles = roleCount;
  for (const [name, bytes] of [["dot.png", png], ["line.svg", svg], ["arrow.cur", cur], ["wait.ani", ani], ["move.gif", gif], ["one.zip", zip([["folder/arrow.cur", cur], ["readme.txt", Buffer.from("info")]])]]) {
    const before = singleCount; await upload(name, bytes);
    assert.equal(singleCount, before + 1, `${name} otomatik uygulanmalı`);
    assert.equal(roleCount, initialRoles, `${name} için rol seçilmemeli`);
    assert.equal(selectors().length, 0, `${name} için rol seçici görünmemeli`);
    assert.match(document.querySelector('[role="status"]').textContent, /tüm imleç durumlarına uygulandı/);
  }
  await upload("wait.ani", ani);
  assert.equal(single.frames.length, 2); assert.deepEqual(single.delays, [100, 100]);
  // Accepted 600 KB files must still be applied once, not silently truncated across roles.
  const largePng = Buffer.alloc(600_000); png.copy(largePng); await upload("large.png", largePng);
  assert.equal(single.frames[0].length > 800_000, true); assert.equal(selectors().length, 0);
  let previousSingle = singleCount;
  await upload("two.zip", zip([["arrow.cur", cur], ["wait.ani", ani]]));
  assert.equal(singleCount, previousSingle); assert.equal(selectors().length, 2);
  const pointer = document.querySelector('select[aria-label="arrow.cur Bu ne yapacak?"]'); pointer.value = "pointer";
  await act(async () => pointer.dispatchEvent(new window.Event("change", { bubbles: true })));
  const wait = document.querySelector('select[aria-label="wait.ani Bu ne yapacak?"]'); wait.value = "wait";
  await act(async () => wait.dispatchEvent(new window.Event("change", { bubbles: true })));
  await act(async () => [...document.querySelectorAll("button")].find((button) => button.textContent.includes("Rolleri kaydet")).click());
  assert.deepEqual(Object.keys(applied).sort(), ["pointer", "wait"]); assert.equal(animated.wait.frames.length, 2); assert.equal(applied.wait, animated.wait.frames[0]);
  await upload("dot.png", png);
  assert.equal(singleCount, previousSingle + 1); assert.equal(selectors().length, 0);
  previousSingle = singleCount;
  // A ZIP containing two cursor files still requires role selection if one is corrupt.
  await upload("bad-member.zip", zip([["good.png", png], ["bad.png", Buffer.from("invalid")]]));
  assert.equal(singleCount, previousSingle); assert.equal(selectors().length, 1); assert.match(document.querySelector('[role="status"]').textContent, /1 dosya bozuk/);
  await upload("broken.png", Buffer.from("invalid"));
  assert.equal(singleCount, previousSingle); assert.equal(selectors().length, 0); assert.match(document.querySelector('[role="status"]').textContent, /okunabilen bir imleç bulunamadı/);
  console.log("✓ Tek imleç otomatik uygulanır; yalnız çoklu ZIP rol seçtirir, ANI ve hatalar korunur");
} finally { await act(async () => root.unmount()); globalThis.fetch = originalFetch; dom.window.close(); }
