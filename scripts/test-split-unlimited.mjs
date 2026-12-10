/**
 * Sınırsız gerçek bölme — reducer davranışı (esbuild ile paketlenir).
 *
 * 2, 3, 5, 6 ve 8 sekmelik seçimlerde panel sayısı korunur; "tüm sekmeleri
 * böl" 4 ile sınırlanmaz. Geçersiz/yinelenen kimlikler ayıklanır.
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const bundle = await build({
  stdin: {
    contents: `export { browserReducer } from "./src/hooks/useBrowser.ts";`,
    resolveDir: root,
    loader: "ts",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  logLevel: "silent",
  external: ["react"],
});
const file = path.join(root, "node_modules", ".cache-cracknostu-split.cjs");
fs.writeFileSync(file, bundle.outputFiles[0].text);
const { browserReducer } = require(file);

function stateWith(count) {
  const tabs = Array.from({ length: count }, (_, index) => ({
    id: `t${index + 1}`,
    label: `tab-${index + 1}`,
    title: `Sekme ${index + 1}`,
    url: `https://example.com/${index + 1}`,
    draft: "",
    history: [`https://example.com/${index + 1}`],
    index: 0,
    loading: false,
    sleeping: false,
  }));
  return { tabs, activeId: tabs[0].id, panes: [], orientation: "vertical", ratio: 0.5, rowRatio: 0.5 };
}

for (const count of [2, 3, 5, 6, 8]) {
  const state = stateWith(8);
  const ids = state.tabs.slice(0, count).map((tab) => tab.id);
  const next = browserReducer(state, { type: "split-selected", ids });
  check(`bölme: ${count} panel`, next.panes.length === count && ids.every((id, index) => next.panes[index] === id), `${next.panes.length}`);
}

{
  const state = stateWith(9);
  const all = state.tabs.map((tab) => tab.id);
  const next = browserReducer(state, { type: "split-selected", ids: all });
  check("bölme: tüm sekmeler (9) — yapay 4 sınırı yok", next.panes.length === 9, `${next.panes.length}`);
}

{
  const state = stateWith(4);
  const [a, b] = state.tabs;
  const next = browserReducer(state, { type: "split-selected", ids: [a.id, a.id, b.id, "yok"] });
  check("bölme: yinelenen/geçersiz kimlik ayıklanır", next.panes.length === 2 && next.panes[0] === a.id && next.panes[1] === b.id);
  check("bölme: tek seçim başlatmaz", browserReducer(state, { type: "split-selected", ids: [a.id] }).panes.length === 0);
}

{
  // Split düğmeleri arayüzde gerçekten var mı?
  const toolbar = fs.readFileSync(path.join(root, "src", "components", "Toolbar.tsx"), "utf8");
  check("arayüz: 2'li/4'lü ızgara düğmeleri", toolbar.includes('label="Sağa böl"') && toolbar.includes('label="4\'lü ızgara"'));
  check("arayüz: açık olan tüm sekmeleri böl", toolbar.includes('label="Açık Olan Tüm Sekmeleri Böl"'));
  check("arayüz: seçilen sekmeleri böl", toolbar.includes('label="Seçilen Sekmeleri Böl…"'));
  const picker = fs.readFileSync(path.join(root, "src", "components", "SplitPickerModal.tsx"), "utf8");
  check("seçici: 2'den fazla seçim ve sınırsız liste", picker.includes("toggle") && !/slice\\(0,\\s*4\\)/.test(picker));
}

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);
if (failed.length) process.exit(1);
