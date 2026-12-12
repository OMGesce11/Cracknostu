/**
 * Chrome uzantı köprüsü — kaynak + sözleşme testi.
 *
 * Gerçek bir Chromium süreci bu ortamda başlatılamadığı için burada
 * doğrulananlar **bağlanma sözleşmesidir**:
 *
 *  • Motor `electron-chrome-extensions` gerçek `persist:cracknostu` oturumuna
 *    bağlanır (veri taşınmaz, kaybolmaz).
 *  • `chrome.tabs.create` / `window.open` **gerçek WebContentsView** açar.
 *  • Sekme seçimi/kapanması motora bildirilir.
 *  • İzinler ve ekran/sekme yakalama yalnız kurulu uzantı kökenine açılır;
 *    sıradan web sayfası `tabCapture` çağıramaz.
 *  • Desteklenmeyen Chrome API'leri için sahte tam destek vaat edilmez.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const platform = require("../electron/lib/chrome-platform.cjs");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const bridge = read("electron/lib/chrome-bridge.cjs");
const preload = read("electron/extension-capture-preload.cjs");
const main = read("electron/main.cjs");
const tabs = read("electron/lib/tabs.cjs");
const app = read("src/App.tsx");
const builder = read("electron-builder.yml");

/* ---------------- 1) Motor + oturum ---------------- */

check(
  "köprü: gerçek motor kullanılır",
  bridge.includes('require("electron-chrome-extensions")') && bridge.includes("new ElectronChromeExtensions("),
);
check(
  "köprü: mevcut ortak oturuma bağlanır (persist:cracknostu)",
  main.includes("persist:cracknostu") && /createChromeBridge\(\{\s*session: mainSession/.test(main),
);
check(
  "köprü: veri taşıma/yeni bölüm yok",
  !main.includes("partition: \"persist:cracknostu-v2\"") && !bridge.includes("defaultSession"),
);
check(
  "köprü: sekme oluşturma gerçek görünüm açar",
  bridge.includes("createTab:") && main.includes("createNativeTab(entry") && tabs.includes("new WebContentsView("),
);
check(
  "köprü: seçim/kapatma motora bildirilir",
  bridge.includes("selectTab,") && bridge.includes("removeTab,") && main.includes("chromeBridge?.bridge.selectTab") && main.includes("chromeBridge?.bridge.removeTab"),
);
check(
  "köprü: pencere oluşturma desteklenir",
  bridge.includes("createWindow:") && main.includes("chromeBridge = createChromeBridge"),
);
check(
  "köprü: uzantı yüklenmeden önce kurulur",
  main.indexOf("chromeBridge = createChromeBridge") < main.indexOf("crxStore.autoLoad()"),
  "sıra",
);
check(
  "köprü: uzantı sekmesi arayüze bildirilir (pending kuyruk)",
  main.includes("function publishNativeTab") && main.includes("pendingTabs"),
);
check(
  "köprü: uzantı URL'si gezinme filtresinden geçer",
  main.includes("isExtensionUrl: (url) => Boolean(chromeBridge?.extensionFor(url))"),
);

/* ---------------- 2) window.open / popup ---------------- */

check(
  "popup: setWindowOpenHandler gerçek sekmeye yönlendirir",
  tabs.includes("setWindowOpenHandler") && main.includes('contents.setWindowOpenHandler((details) => openInTab(contents, details))'),
);
check(
  "popup: kullanıcı hareketi olmayan reklam popup'ı engellenir",
  main.includes("networkShield.blockPopup(contents, raw, gesture)"),
);
check(
  "popup: uzantı kökeni kullanıcı hareketi sayılır",
  main.includes("const gesture = details.disposition !== \"other\" || Boolean(extension)"),
);
check(
  "popup: yalnız http(s) ve uzantı adresleri",
  main.includes("!/^https?:\\/\\//i.test(raw) && !(extension && /^chrome-extension:/.test(raw))"),
);

/* ---------------- 3) İzinler ve sekme yakalama ---------------- */

check(
  "izin: istek işleyicisi tanımlı",
  bridge.includes("session.setPermissionRequestHandler") && bridge.includes("session.setPermissionCheckHandler"),
);
check(
  "izin: mikrofon/kamera/ekran kapsamı dar",
  bridge.includes('"audioCapture"') && bridge.includes('"videoCapture"') && bridge.includes('"display-capture"'),
);
check(
  "izin: kasa origin'ine hiçbir izin verilmez",
  bridge.includes("/^(?:vault:|https?:\\/\\/vault\\.localhost)/i.test(origin)) return false"),
);
check(
  "ekran: display-media handler var",
  bridge.includes("setDisplayMediaRequestHandler") && bridge.includes("useSystemPicker: false"),
);
check(
  "ekran: yalnız sekme yakalanır, tüm ekran sessizce paylaşılmaz",
  bridge.includes("activeContents()") && bridge.includes("video: target.mainFrame") && !bridge.includes("desktopCapturer.getSources"),
);
check(
  "sekme sesi: tabCapture.getMediaStreamId köprüsü",
  preload.includes("getMediaStreamId") && bridge.includes("getMediaSourceId"),
);
check(
  "sekme sesi: yalnız kurulu uzantı kökeni çağırabilir",
  bridge.includes("const extension = extensionFor(origin)") && bridge.includes("captureAllowed(extension)"),
);
check(
  "sekme sesi: kasa sekmesi yakalanamaz",
  bridge.includes('/^vault:/.test(target.getURL())'),
);
check(
  "sekme sesi: frame + MV3 worker preload'ları kayıtlı",
  bridge.includes('type: "frame"') && bridge.includes('type: "service-worker"'),
);
check(
  "sekme sesi: worker IPC'si yalnız uzantı worker'ına bağlanır",
  bridge.includes('runningStatus !== "starting"') && bridge.includes('worker.scope.startsWith("chrome-extension://")'),
);
check(
  "eksik API'ler: identity, bookmarks, offscreen, sidePanel köprüde",
  preload.includes("identity") &&
    preload.includes("bookmarks") &&
    preload.includes("offscreen") &&
    preload.includes("sidePanel"),
);
check(
  "sekme sesi: gerçek capture() MediaStream köprüsü",
  preload.includes("capture.capture") &&
    preload.includes("getUserMedia") &&
    preload.includes("chromeMediaSource") &&
    preload.includes("getDisplayMedia"),
);
check(
  "sekme sesi: köprü preload'u paketten önce kaydedilir",
  bridge.indexOf("cn-extension-frame-capture") < bridge.indexOf("new ElectronChromeExtensions"),
);
check(
  "kimlik: OAuth penceresi ve chromiumapp.org doğrulaması",
  main.includes("openExtensionAuthWindow") &&
    main.includes("identityCallback") &&
    main.includes("cn:extension-identity") &&
    platform.identityCallback("a".repeat(32), `https://${"a".repeat(32)}.chromiumapp.org/#access_token=x`)?.token === "x" &&
    platform.identityCallback("b".repeat(32), `https://${"a".repeat(32)}.chromiumapp.org/#access_token=x`) === null,
);
check(
  "yer imleri: mühür koleksiyonu + gerçek ağaç",
  main.includes("handleExtensionBookmarks") &&
    main.includes('seal.list("bookmarks")') &&
    main.includes('seal.put(') &&
    platform.bookmarkTree([])[0].children.length === 2,
);
check(
  "offscreen: gizli ortak oturum belgesi",
  main.includes("handleExtensionOffscreen") &&
    main.includes("offscreenDocuments") &&
    main.includes("normalizeOffscreenUrl") &&
    main.includes("backgroundThrottling: false"),
);
check(
  "action: onClicked ve options yönlendirmesi",
  main.includes("actionListenerRegistered") &&
    main.includes("startWorkerForScope") &&
    main.includes('"action.onClicked"') &&
    main.includes("crxStore.optionsUrl(id)"),
);

/* ---------------- 4) Dürüst sınırlar + paketleme ---------------- */

check(
  "sınır: statik DNR kuralları ayrı motorda, sahte API yok",
  !bridge.includes("onBeforeRequest.addListener") &&
    !/apiHandler[\s\S]{0,160}declarativeNetRequest/.test(bridge) &&
    main.includes("createDnrEngine"),
);
check(
  "sınır: chrome.tabs.query aktifliği gerçek sekmeye dayanır",
  bridge.includes("activeContents") && tabs.includes("request?.active"),
);
check(
  "paket: uzantı motoru ve bağımlılıkları pakete girer",
  builder.includes("node_modules/electron-chrome-extensions/**/*") && builder.includes("node_modules/debug/**/*"),
);
check(
  "paket: preload'lar electron/ altında paketlenir",
  builder.includes("electron/**/*") && fs.existsSync(path.join(root, "electron", "extension-capture-preload.cjs")),
);

/* ---------------- 5) Arayüz olayları ---------------- */

check(
  "arayüz: created olayı yeni sekme açar",
  app.includes('if (event.kind === "created")') && app.includes("newTab(event.url"),
);
check(
  "arayüz: selected/focus olayı gerçek sekmeyi etkinleştirir",
  app.includes('case "selected":') && app.includes("browser.activate(tab.id)"),
);
check(
  "arayüz: closed olayı sekmeyi kapatır",
  app.includes('case "closed":') && app.includes("closeTab(tab.id)"),
);

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);
if (failed.length) {
  console.error(`\n${failed.length} kontrol başarısız`);
  process.exit(1);
}
