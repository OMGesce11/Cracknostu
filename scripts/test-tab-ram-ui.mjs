import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFileSync, rmSync } from "node:fs";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
const dom = new JSDOM('<div id="root"></div>', { url: "https://cracknostu.test", pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url), React = require("react"), { createRoot } = require("react-dom/client");
const output = await build({ entryPoints: ["src/components/TabStatusDialog.tsx"], bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", external: ["react", "react-dom", "react/jsx-runtime"] });
const file = "node_modules/.cache-tab-ram-ui.cjs"; writeFileSync(file, output.outputFiles[0].text);
const { TabStatusDialog } = require(`../${file}`); const root = createRoot(document.getElementById("root"));
const tabs = [{ id: "1", label: "tab-1", title: "One" }, { id: "2", label: "tab-2", title: "Two" }];
let globalLimit, override;
try {
  await React.act(async () => root.render(React.createElement(TabStatusDialog, { tabs, activeId: "1", onMetrics: async () => [], onClose: () => {}, ramLimit: 512, ramSlept: {}, ramOverrides: { "2": 0 }, onRamLimit: (value) => { globalLimit = value; }, onRamOverride: (id, value) => { override = [id, value]; } })));
  const selects = document.querySelectorAll("select"); assert.equal(selects.length, 3);
  assert.equal(selects[0].value, "512"); assert.equal(selects[1].value, "global"); assert.equal(selects[2].value, "0");
  await React.act(async () => { selects[0].value = "256"; selects[0].dispatchEvent(new window.Event("change", { bubbles: true })); });
  assert.equal(globalLimit, 256);
  await React.act(async () => { selects[1].value = "2048"; selects[1].dispatchEvent(new window.Event("change", { bubbles: true })); });
  assert.deepEqual(override, ["1", 2048]);
  await React.act(async () => { selects[2].value = "global"; selects[2].dispatchEvent(new window.Event("change", { bubbles: true })); });
  assert.deepEqual(override, ["2", null]);
  console.log("Sekme RAM seçicileri genel, özel ve kapalı seçeneklerini doğru iletiyor.");
} finally { await React.act(async () => root.unmount()); dom.window.close(); rmSync(file, { force: true }); }
