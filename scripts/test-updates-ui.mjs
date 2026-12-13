/** Gerçek React DOM etkileşimleri; Tauri dinle/indir/temizle köprü sözleşmesi. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: "https://cracknostu.test/", pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require("react");
const { createRoot } = require("react-dom/client");
const { act } = React;
const bundle = await build({
  stdin: { contents: `
    export * from "./src/components/UpdateNotification";
    export * from "./src/lib/updateClient";
    export * from "./src/lib/overlay";
    export * from "./src/lib/updateBridge";
    export * from "./src/hooks/useUpdates";
  `, resolveDir: root, sourcefile: "updates-ui-test.tsx", loader: "tsx" },
  bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic",
  external: ["react", "react-dom", "react-dom/client", "react/jsx-runtime"], logLevel: "silent",
});
const moduleFile = path.join(root, "node_modules", ".cache-updates-ui.cjs");
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const lib = require(moduleFile);
const checks = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
const name = "Cracknostu-1.1.0-universal.apk";
const result = { platform: "android", arch: "aarch64", primary: true, manifest: null,
  release: { id: 1, tag_name: "latest", published_at: "2026-12-10T00:00:00Z", draft: false, prerelease: false,
    assets: [{ id: 10, name, size: 100, state: "uploaded", updated_at: "2026-12-10T00:00:00Z",
      browser_download_url: `https://github.com/OMGesce11/Cracknostu/releases/download/latest/${name}` }] } };
let releaseDownload;
let progress;
let downloadCalls = 0;
let openCalls = 0;
const client = lib.createUpdateClient({ enabled: true,
  installed: { version: "1.0.0", buildId: "old", builtAt: "2026-12-01T00:00:00Z" },
  storage: dom.window.localStorage,
  transport: { check: async () => result,
    download: async (_id, receive) => { downloadCalls++; progress = receive; return new Promise((resolve) => { releaseDownload = resolve; }); },
    open: async () => { openCalls++; return openCalls === 1 ? "permission-required" : "installer"; } },
});
const container = document.getElementById("root");
const reactRoot = createRoot(container);
const $ = (selector) => container.querySelector(selector);
const click = async (selector) => { const element = $(selector); assert.ok(element, selector); await act(async () => element.click()); };
function View() {
  const state = React.useSyncExternalStore(client.subscribe, client.getSnapshot);
  const api = { ...client, state, enabled: true };
  return React.createElement(React.Fragment, null,
    React.createElement(lib.UpdateNotification, { api, visible: state.noticeOpen }),
    React.createElement(lib.UpdateSettings, { api }));
}
try {
  await act(async () => reactRoot.render(React.createElement(View)));
  check("açılışta bildirim kapalıdır", !$("[data-update-notification]"));
  check("Hakkında'da elle denetleme düğmesi bulunur", $("[data-update-check]")?.textContent.includes("Güncellemeleri Denetle"));
  await click("[data-update-check]");
  check("başlık ve SVG simgesi gösterilir", $("#update-notification-title")?.textContent.trim() === "Yeni Güncelleme Var!" && $("#update-notification-title svg"));
  check("istenen açıklama birebir korunur", $("[data-update-notification]")?.textContent.includes("Cracknostu'nun yeni sürümü yayınlandı. Şimdi indirmek ister misiniz?"));
  check("üç onay/erteleme/atlama seçeneği vardır", ["[data-update-download]", "[data-update-later]", "[data-update-skip]"].every($));
  check("native sayfa üstünde tıklanabilen katman kaydedilir", lib.openOverlays().includes("update-notification"));
  check("bildirim mobil genişliği ve güvenli alanı gözetir", $("[data-update-notification]").className.includes("calc(100vw-24px)") && $("[data-update-notification]").className.includes("safe-area-inset-top"));
  check("bildirim odak çalmaz, adı erişilebilirdir", $("[data-update-notification]").getAttribute("role") === "region" && document.activeElement?.id !== "update-notification-title");
  await click("[data-update-later]");
  check("Daha Sonra görünümü ve native katmanı kapatır", !$("[data-update-notification]") && !lib.overlayState().open);
  check("erteleme indirme başlatmaz", downloadCalls === 0);
  await click("[data-update-check]"); await click("[data-update-skip]");
  check("atlama kalıcı paket kimliğini kaydeder", JSON.parse(dom.window.localStorage.getItem("cracknostu.updates.skipped.v1")).length === 1);
  await click("[data-update-check]");
  check("elle kontrol atlanan paketi tekrar gösterir", Boolean($("[data-update-notification]")));
  await act(async () => dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" })));
  check("Escape bildirimi kapatır", !$("[data-update-notification]"));
  await click("[data-update-check]"); await click("[data-update-notification] [data-update-download]");
  check("onaydan sonra tek indirme başlar", downloadCalls === 1 && client.getSnapshot().status === "downloading");
  check("yinelenen indirme engellenir", $("[data-update-download]").disabled === true && $("[data-update-check]").disabled === true);
  check("indirme sırasında sürüm atlanamaz", !$("[data-update-skip]"));
  await act(async () => progress({ assetId: 10, received: 50, total: 100, phase: "downloading" }));
  check("canlı ilerleme yüzde 50 gösterir", $("[data-update-progress]").value === 50);
  await act(async () => progress({ assetId: 10, received: 100, total: 100, phase: "verifying" }));
  check("doğrulama tamamlanmadan yüzde 100 gösterilmez", $("[data-update-progress]").value === 99);
  check("SHA-256 doğrulaması kullanıcıya görünür", $("[data-update-message]").textContent.includes("doğrulanıyor"));
  await act(async () => releaseDownload({ path: "/data/cache/updates/package/" + name, name, size: 100, sha256: "a".repeat(64) }));
  check("başarılı doğrulama ilerlemeyi tamamlar", $("[data-update-progress]").value === 100);
  check("APK sistem izni gerektiğinde doğru yönerge gösterilir", $("[data-update-message]").textContent.includes("izin verin"));
  check("doğrulanmış dosya yolu ve tekrar açma düğmesi vardır", $("[data-update-path]").textContent.includes(name) && Boolean($("[data-update-open]")));
  await click("[data-update-open]");
  check("izin sonrası ikinci tık Android yükleyicisini açar", openCalls === 2 && $("[data-update-message]").textContent.includes("sistem ekranında onaylayın"));
  await act(async () => reactRoot.unmount());
  check("bileşen kapanınca native katman kaydı silinir", !lib.overlayState().open);

  // Gerçek @tauri-apps/api kullanılır; yalnız native IPC yüzeyi taklit edilir.
  const calls = [];
  let eventCallback;
  let failDownload = false;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => calls.push("unregister") };
  window.__TAURI_INTERNALS__ = {
    transformCallback: (callback) => { eventCallback = callback; return 1; },
    invoke: async (command, args) => {
      calls.push(command);
      if (command === "plugin:event|listen") { assert.equal(args.event, "update-progress"); return 1; }
      if (command === "update_check") { assert.deepEqual(args, { force: true }); return result; }
      if (command === "update_download") {
        assert.deepEqual(args, { assetId: 10 });
        eventCallback({ payload: { assetId: 10, received: 20, total: 100, phase: "downloading" } });
        if (failDownload) throw new Error("failed hash");
        return { name };
      }
      if (command === "update_open") { assert.deepEqual(args, {}); return "installer"; }
    },
  };
  await lib.updateTransport.check(true);
  const received = [];
  await lib.updateTransport.download(10, (event) => received.push(event));
  check("köprü ilerlemeyi indirmeden ÖNCE dinler", calls.indexOf("plugin:event|listen") < calls.indexOf("update_download"));
  check("köprü ilerleme yükünü iletir", received.length === 1 && received[0].received === 20);
  check("köprü başarılı indirme sonrası dinleyiciyi temizler", calls.at(-1) === "plugin:event|unlisten");
  failDownload = true; await assert.rejects(lib.updateTransport.download(10, () => {}));
  check("köprü başarısız indirme sonrası da temizlenir", calls.filter((command) => command === "plugin:event|unlisten").length === 2);
  check("köprü dosya yolu değil native doğrulanmış dosyayı açtırır", await lib.updateTransport.open() === "installer");

  // Hook'un önizleme kapısı modül yüklenirken false hesaplanmıştır.
  const previewContainer = document.createElement("div"); document.body.append(previewContainer);
  const previewRoot = createRoot(previewContainer);
  function Preview() { const api = lib.useUpdates(); return React.createElement(lib.UpdateSettings, { api }); }
  await act(async () => previewRoot.render(React.createElement(React.StrictMode, null, React.createElement(Preview))));
  const before = calls.length;
  check("web önizlemesinde native kontrol düğmesi kapalıdır", previewContainer.querySelector("[data-update-check]").disabled);
  await act(async () => previewRoot.unmount());
  check("önizleme native istek göndermez", calls.length === before);
  for (const name of checks) console.log(`✓ ${name}`);
  console.log(`\n${checks.length}/${checks.length} güncelleme arayüzü kontrolü geçti`);
} finally {
  fs.rmSync(moduleFile, { force: true }); dom.window.close();
}
