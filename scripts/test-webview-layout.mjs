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
      export { clampPaneRect, computePaneRects, layoutWithAi } from "./src/lib/split.ts";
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
const overlaySource = read("src/lib/overlay.ts");

check("içerik alanı senkron ölçülür (readContentRect)", hook.includes("export function readContentRect"));
check("kanca scroll/ResizeObserver ile konumu izler", hook.includes('addEventListener("scroll"') && hook.includes("ResizeObserver"));
check(
  "Rust'a ölçüm olduğu gibi gider (ek pay yok)",
  app.includes("readContentRect(contentRef.current)") &&
    !app.includes("bottomInset") &&
    !app.includes("bottomGapOf"),
  "App.tsx",
);
check("her panel güvenli alana kırpılır", app.includes("clampPaneRect(") && splitSource.includes("export function clampPaneRect"));
check("Rust'a yalnızca üst sınır gönderilir", app.includes("topInset") && !app.includes("bottomInset"), "App.tsx");
check(
  "menü/popover açıkken sayfa aşağı kaydırılmaz",
  !app.includes("overlayInset") && !app.includes("menuInset") && !app.includes("insetPaneRects"),
  "App.tsx",
);
check(
  "menü açıkken webview yalnızca gizlenir",
  app.includes("visible: !overlay.open") && app.includes("webviewVisible={!overlay.open"),
  "App.tsx",
);
check(
  "açık katman ölçümü/kaydırması tamamen kaldırıldı",
  !overlaySource.includes("OVERLAY_DEFAULT_SHIFT") &&
    !overlaySource.includes("setOverlayBottom") &&
    !overlaySource.includes("useOverlayPanel"),
  "src/lib/overlay.ts",
);
check("kaydırma yardımcısı kaldırıldı", !splitSource.includes("insetPaneRects"));
check("alt boşluk yardımcısı kaldırıldı", !hook.includes("bottomGapOf"));
check(
  "geçerli adreste yer tutucu masaüstünde render edilmez",
  /isTauriRuntime \? null : <WebStage tab={activeTab}/.test(app) &&
    /renderPane=\{\(tab\) =>[\s\S]{0,260}isTauriRuntime \? null :/.test(app),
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

/* ---------------- 4b) Menü açılınca donmuş sayfa görüntüsü ---------------- */

const tabsCjs = read("electron/lib/tabs.cjs");
const bridgeTs = read("src/lib/bridge.ts");

check(
  "menü: senkron isteği ekran görüntüsü bayrağı taşır",
  /snapshot\?: boolean/.test(bridgeTs) && /snapshot: overlay\.open/.test(app),
);
check(
  "menü: ana süreç `capturePage()` ile son kareyi alır",
  tabsCjs.includes("capturePage()") &&
    tabsCjs.includes("toJPEG(quality)") &&
    tabsCjs.includes("|| 72"),
);
check(
  "menü: kare JPEG data URL'e çevrilir",
  /data:image\/jpeg;base64/.test(tabsCjs),
);
check(
  "menü: kare hazır değilse yakalandıktan sonra gizlenir (boş kare yok)",
  tabsCjs.includes("Promise.race([captured, timeout])") &&
    tabsCjs.indexOf("Promise.race([captured, timeout])") < tabsCjs.indexOf("if (!ticket || ticket === syncTicket) hide();"),
);
check(
  "menü: gecikmiş yakalama yeniden görünen sayfayı gizlemez",
  tabsCjs.includes("syncTicket") && tabsCjs.includes("if (ticket && ticket !== syncTicket) return;"),
);
check(
  "menü: hazır kare varsa beklemeden gösterilir",
  tabsCjs.includes("const cached = []") && tabsCjs.includes('emit("tab-snapshot"'),
);
check(
  "menü: sayfa yüklenince kare tazelenir",
  tabsCjs.includes("scheduleSnapshot(label)") && tabsCjs.includes("lastSnapshotAt"),
);
check(
  "menü: görünür olunca pencere katmanı temizlenir",
  /rects: \[\]/.test(tabsCjs),
);
check(
  "menü: arayüz donmuş katmanı çizer",
  app.includes("data-tab-snapshot") &&
    app.includes("snapshotRects.map") &&
    app.includes("onEvent<{ rects?: TabSnapshotRect[] }>"),
);
check(
  "menü: katman tıklamaları yutmaz",
  /snapshotRects\.length > 0/.test(app) && app.includes("pointer-events-none absolute inset-0"),
);

/* ---------------- 5) Rust kaynağı ---------------- */
const browserRs = read("src-tauri/src/browser.rs");
const libRs = read("src-tauri/src/lib.rs");
const scripts = fs.readdirSync(path.join(root, "src-tauri", "scripts"));

check("chrome modülü kaldırıldı", !libRs.includes("mod chrome;"));
check("location modülü kaldırıldı", !libRs.includes("mod location;"));
check("geri/ileri komutu korunur", libRs.includes("history::tab_history"));
check("sayfaya gezinme betiği enjekte edilmez", !scripts.includes("location.js"));
check(
  "chrome/location başlatma betiği yok",
  !browserRs.includes("initialization_script(chrome::script())") &&
    !browserRs.includes("initialization_script(location::SCRIPT)"),
  "browser.rs",
);
check("tab_sync üst sınırı taşır", browserRs.includes("pub top_inset: f64"));
check(
  "eski arayüz için varsayılan üst sınır (serde default)",
  browserRs.includes("#[serde(default)]\n    pub top_inset: f64"),
);
check("alt pay alanı tamamen kaldırıldı", !browserRs.includes("bottom_inset"));
check("panel kırpma fonksiyonu var", browserRs.includes("fn clamp_pane_area("));
check("kırpma tab_sync içinde uygulanır", browserRs.includes("clamp_pane_area(\n            (pane.x, pane.y, pane.width, pane.height)"));
check("y hiçbir zaman top_inset'in üstüne çıkmaz", browserRs.includes("let y = y.max(top);"));
check("panel önce boyutlanır sonra konumlanır", browserRs.indexOf(".set_size(LogicalSize::new(width, height))") < browserRs.indexOf(".set_position(LogicalPosition::new(x, y))"));
check("Rust birim testleri eklendi", browserRs.includes("mod tests") && browserRs.includes("panel_never_starts_above_the_toolbar"));

check("adres çubuğu on_navigation'dan beslenir", browserRs.includes("address_for(target") && browserRs.includes('kind: "navigate"'));
check("reklam/izleme alan adları süzülür", browserRs.includes("googlesyndication.com") && browserRs.includes("doubleclick.net") && browserRs.includes("fn is_ad_host("));
check(
  "adres yalnızca http(s) ve aynı köken için yazılır",
  browserRs.includes('matches!(target.scheme(), "http" | "https")') && browserRs.includes("same_origin"),
);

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
