import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: "https://cracknostu.test/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react");
const { act } = React;
const { createRoot } = require("react-dom/client");
Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
const rect = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON() {} });
dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
  if (this.matches("main")) return rect(200, 20, 800, 700);
  if (this.dataset.anchor !== undefined) return rect(210, 650, 250, 680);
  if (this.dataset.popover !== undefined) return rect(-100, 350, 250, 650);
  return rect(0, 0, 0, 0);
};
const bundle = await build({
  stdin: { contents: `
    import { usePopoverClamp } from "./src/hooks/usePopoverClamp";
    export function Test({ openUp }) {
      const ref = usePopoverClamp(openUp);
      return <main><div data-anchor><div ref={ref} data-popover>Panel</div></div></main>;
    }
  `, resolveDir: process.cwd(), sourcefile: "popover-test.tsx", loader: "tsx" },
  bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"], logLevel: "silent",
});
const output = path.resolve("node_modules/.cache-popover-test.cjs");
fs.writeFileSync(output, bundle.outputFiles[0].text);
const { Test } = require(output);
const root = createRoot(document.getElementById("root"));
try {
  await act(async () => root.render(React.createElement(Test, { openUp: true })));
  const panel = document.querySelector("[data-popover]");
  assert.equal(panel.style.maxHeight, "614px");
  assert.equal(panel.style.maxWidth, "584px");
  assert.equal(panel.style.translate, "308px");
  await act(async () => root.render(React.createElement(Test, { openUp: false })));
  assert.equal(panel.style.maxHeight, "4px");
  for (const file of ["ShieldPopover.tsx", "ExtensionsPanel.tsx", "ZapperPopover.tsx", "MainMenu.tsx"]) {
    const source = fs.readFileSync(path.join("src/components", file), "utf8");
    assert.match(source, /bottom-\[calc\(100%\+8px\)\]/, file);
    assert.match(source, /usePopoverClamp/, file);
  }
  console.log("✓ Popover: üst/alt yükseklik ve dar ekran sınırları");
} finally {
  await act(async () => root.unmount());
  dom.window.close();
}
