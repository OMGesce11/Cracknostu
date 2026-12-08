/**
 * Yerleşim testi — **araç çubuğu asla örtülmez** kuralı ve Eklenti Köprüsü.
 *
 * Üç katman doğrulanır:
 *
 *  1. **Geometri (davranış):** `clampPaneRect` davranışı gerçek sonuçlarla
 *     sınanır (esbuild ile paketlenir, Node içinde çalıştırılır).
 *  2. **Arayüz (kaynak):** `App.tsx` / `useContentRect` konumu **her zaman taze**
 *     ölçüyor ve `topInset`/`bottomInset` gönderiyor mu?
 *  3. **Rust (kaynak):** `tab_sync` gelen `y` değerini `top_inset` ile kırpıyor
 *     mu, `window.chrome` betiği ilk başlatma betiği olarak enjekte ediliyor mu?
 *
 * Not: Rust tarafı bu ortamda derlenemez (cargo yok); bu yüzden Rust kontrolü
 * kaynak düzeyindedir ve davranış `split.test.ts` + `browser.rs` birim
 * testleriyle eşleşecek şekilde yazılmıştır.
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* ---------------- 1) Paketle: saf geometri modülleri ---------------- */
const bundle = await build({
  stdin: {
    contents: `
      export { clampPaneRect, computePaneRects, insetPaneRects, layoutWithAi } from "./src/lib/split.ts";
      export { bridgeStrip, bridgeKey, bridgeTarget } from "./src/lib/extensionBridge.ts";
    `,
    resolveDir: root,
    loader: "ts",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  logLevel: "silent",
});

const moduleFile = path.join(root, "node_modules", ".cache-cracknostu-layout.cjs");
fs.mkdirSync(path.dirname(moduleFile), { recursive: true });
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const {
  clampPaneRect,
  computePaneRects,
  insetPaneRects,
  layoutWithAi,
  bridgeStrip,
  bridgeKey,
  bridgeTarget,
} = require(moduleFile);

/* ---------------- 2) Geometri: araç çubuğu garantisi ---------------- */
const CONTENT = { x: 12, y: 96, width: 1176, height: 664 };

const pane = clampPaneRect({ x: 12, y: 96, width: 1176, height: 664 }, CONTENT);
check("panel araç çubuğunun altında başlar", pane && pane.y >= CONTENT.y, JSON.stringify(pane));

const stale = clampPaneRect({ x: 12, y: 0, width: 1176, height: 664 }, CONTENT);
check(
  "eski/yanlış y (0) araç çubuğunun altına çekilir",
  stale && stale.y === CONTENT.y && stale.height === CONTENT.height,
  JSON.stringify(stale),
);

const split = computePaneRects(2, "vertical", 0.5, 0.5, { width: CONTENT.width, height: CONTENT.height });
const second = clampPaneRect(
  { x: CONTENT.x + split[1].x, y: CONTENT.y + split[1].y, width: split[1].width, height: split[1].height },
  CONTENT,
);
check("bölünmüş ikinci panel de çubuğun altında", second && second.y >= CONTENT.y, JSON.stringify(second));

// Menü açıkken içerik üstten kırpılır: y hâlâ güvenli alanın altında kalır.
const insetPanes = insetPaneRects(computePaneRects(1, "vertical", 0.5, 0.5, CONTENT), 64);
const insetPane = clampPaneRect(
  { x: CONTENT.x + insetPanes[0].x, y: CONTENT.y + insetPanes[0].y, width: insetPanes[0].width, height: insetPanes[0].height },
  CONTENT,
);
check(
  "menü açıkken panel menünün altından başlar",
  insetPane && insetPane.y >= CONTENT.y + 64 && insetPane.y + insetPane.height <= CONTENT.y + CONTENT.height,
  JSON.stringify(insetPane),
);

const ai = layoutWithAi({ width: CONTENT.width, height: CONTENT.height }, 380);
const aiPane = clampPaneRect(
  { x: CONTENT.x + ai.panel.x, y: CONTENT.y + ai.panel.y, width: ai.panel.width, height: ai.panel.height },
  CONTENT,
);
check(
  "yapay zekâ paneli de güvenli alanın içinde",
  aiPane && aiPane.y >= CONTENT.y && aiPane.x + aiPane.width <= CONTENT.x + CONTENT.width,
  JSON.stringify(aiPane),
);

check(
  "hiçbir panel çubuğun üstüne çıkamaz (rastgele 500 deneme)",
  Array.from({ length: 500 }).every((_, index) => {
    const jitter = (index * 37) % 400 - 200;
    const placed = clampPaneRect(
      { x: CONTENT.x + (index % 50), y: CONTENT.y + jitter, width: 200 + (index % 900), height: 100 + (index % 700) },
      CONTENT,
    );
    return placed === null || placed.y >= CONTENT.y;
  }),
);

/* ---------------- 3) Eklenti Köprüsü metinleri ---------------- */
const store = bridgeTarget("https://chromewebstore.google.com/detail/ublock-origin/cjpalhdlnbpafiamejdnhcphjbkeiagm");
check("mağaza adresi tanınır", store && store.kind === "chromestore", store?.label ?? "yok");

const stripForStore = store ? bridgeStrip(store) : null;
check(
  "şerit başlığı Türkçe ve doğru",
  stripForStore && stripForStore.title === "Cracknostu Eklenti Köprüsü",
  stripForStore?.title ?? "",
);
check(
  "şerit tek tıkla kurulumu anlatır",
  Boolean(
    stripForStore &&
      stripForStore.detail.includes("açık kaynak sürümünü tek tıkla kur") &&
      stripForStore.action.includes("Açık kaynak"),
  ),
  stripForStore ? `${stripForStore.detail} | ${stripForStore.action}` : "",
);
check("şerit bilinen eklenti adını kullanır", stripForStore && stripForStore.name === "uBlock Origin", stripForStore?.name ?? "");
check(
  "şerit kimliği hedefe göre sabit",
  store ? bridgeKey(store) === bridgeKey(store) && bridgeKey(store).startsWith("store:") : false,
  store ? bridgeKey(store) : "",
);

const script = bridgeTarget("https://greasyfork.org/en/scripts/1234-ornek-kullanici-betigi");
check("userscript sayfası tanınır", script && script.kind === "userscript", script?.label ?? "yok");
check(
  "betik şeridi doğrudan kurulumu anlatır",
  script ? bridgeStrip(script).action.includes("Betiği kur") : false,
  script ? bridgeStrip(script).action : "",
);
check(
  "mağaza ana sayfasında şerit çıkmaz",
  bridgeTarget("https://chromewebstore.google.com/") === null,
);

/* ---------------- 4) Arayüz kaynağı ---------------- */
const app = read("src/App.tsx");
const hook = read("src/hooks/useContentRect.ts");
const splitSource = read("src/lib/split.ts");

check("içerik alanı senkron ölçülür (readContentRect)", hook.includes("export function readContentRect"));
check("kanca scroll/ResizeObserver ile konumu izler", hook.includes('addEventListener("scroll"') && hook.includes("ResizeObserver"));
check("alt boşluk yardımcısı var", hook.includes("bottomGapOf"));
check(
  "tab_sync konumu her çağrıda tazeler",
  app.includes("readContentRect(contentRef.current)"),
  "App.tsx",
);
check("her panel güvenli alana kırpılır", app.includes("clampPaneRect(") && splitSource.includes("export function clampPaneRect"));
check(
  "Rust'a üst/alt güvenli pay gönderilir",
  app.includes("topInset") && app.includes("bottomInset"),
  "App.tsx",
);
check(
  "eski 90 ms gecikmeli yerleşim kaldırıldı",
  !app.includes("}, 90);"),
  "App.tsx",
);
check(
  "yerleşim hemen + 140 ms sonra düzeltilir",
  app.includes("run();") && app.includes("window.setTimeout(run, 140)"),
  "App.tsx",
);
check(
  "kapatılan köprü şeridi hedef bazlı hatırlanır",
  app.includes("bridgeDismissed") && app.includes("bridgeKey(extensionBridge)"),
  "App.tsx",
);
check("köprü kurulumu Tauri yoksa uyarır", app.includes("Eklenti kurulumu yalnızca masaüstü uygulamasında çalışır"));
check("Adaptör: eklenti köprüsü şeridi sayfa akışında", app.includes("<ExtensionBridgeStrip"));

/* ---------------- 5) Rust kaynağı ---------------- */
const browserRs = read("src-tauri/src/browser.rs");
const chromeRs = read("src-tauri/src/chrome.rs");
const libRs = read("src-tauri/src/lib.rs");

check("chrome modülü kayıtlı", libRs.includes("mod chrome;"));
check(
  "window.chrome betiği ilk başlatma betiği",
  browserRs.indexOf(".initialization_script(chrome::script())") <
    browserRs.indexOf(".initialization_script(shield::guard_script())"),
  "browser.rs",
);
check("tab_sync üst payı taşır", browserRs.includes("pub top_inset: f64") && browserRs.includes("pub bottom_inset: f64"));
check(
  "eski arayüz için varsayılan pay (serde default)",
  browserRs.includes("#[serde(default)]\n    pub top_inset: f64"),
);
check("panel kırpma fonksiyonu var", browserRs.includes("fn clamp_pane_area("));
check("kırpma tab_sync içinde uygulanır", browserRs.includes("clamp_pane_area(\n            (pane.x, pane.y, pane.width, pane.height)"));
check("y hiçbir zaman top_inset'in üstüne çıkmaz", browserRs.includes("let y = y.max(top);"));
check("panel önce boyutlanır sonra konumlanır", browserRs.indexOf(".set_size(LogicalSize::new(width, height))") < browserRs.indexOf(".set_position(LogicalPosition::new(x, y))"));
check("Rust birim testleri eklendi", browserRs.includes("mod tests") && browserRs.includes("panel_never_starts_above_the_toolbar"));

check("chrome betiği var olan nesneyi ezmez", chromeRs.includes("if (!has(w.chrome))"));
check(
  "chrome alt nesneleri tamamlanır",
  ["runtime", "webstore", "app"].every((key) => chromeRs.includes(`ensure("${key}"`)),
);
// Yalnızca enjekte edilen betik gövdesi taranır (Rust birim testleri hariç).
const chromeScript = chromeRs.slice(chromeRs.indexOf("pub const SCRIPT"), chromeRs.indexOf('"#;'));
check(
  "chrome betiği ağ çağrısı yapmaz",
  chromeScript.length > 200 && !/fetch\(|XMLHttpRequest|sendBeacon|WebSocket\(/.test(chromeScript),
  `${chromeScript.length} bayt`,
);
check("chrome betiği try/catch ile korunur", chromeRs.includes("try {") && chromeRs.includes("} catch (_)"));

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);

if (failed.length > 0) {
  console.error(`\n${failed.length} kontrol başarısız:`);
  for (const [, name, extra] of failed) console.error(` - ${name}${extra ? ` (${extra})` : ""}`);
  process.exit(1);
}
