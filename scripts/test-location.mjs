/**
 * Adres çubuğu / geri-ileri testleri (Chrome davranışı).
 *
 * Kapsam:
 *  - **ana çerçeve kilidi**: enjekte edilen betik `window.top !== window` ise
 *    hiçbir şey yapmaz; reklam/izleme iframe'leri adresi ele geçiremez,
 *  - Rust `on_navigation` artık adres olayı **yayınlamaz** (çerçeve bilgisi
 *    taşımıyordu); adres yalnızca `on_page_load` + ana çerçeve betiğinden gelir,
 *  - anlık SPA güncellemesi: pushState / replaceState / popstate /
 *    yt-navigate-finish yakalanır, arayüz 200 ms'de bir okur,
 *  - gerçek geçmiş: ← / → `history.back()` / `history.forward()` ile gezinir,
 *    adres yeniden yüklenmez,
 *  - saf yardımcılar (`src/lib/location.ts`) doğru karar verir,
 *  - testlerin `npm test` zincirine bağlı olduğu doğrulanır.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const require = createRequire(import.meta.url);

const scriptJs = read("src-tauri", "scripts", "location.js");
const locationRs = read("src-tauri", "src", "location.rs");
const browserRs = read("src-tauri", "src", "browser.rs");
const libRs = read("src-tauri", "src", "lib.rs");
const bridgeTs = read("src", "lib", "bridge.ts");
const hookTs = read("src", "hooks", "useBrowser.ts");
const appTsx = read("src", "App.tsx");
const pkg = JSON.parse(read("package.json"));
const readme = read("README.md");

/* --------------------------- saf yardımcılar --------------------------- */

const bundle = await build({
  entryPoints: [path.join(root, "src", "lib", "location.ts")],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  logLevel: "silent",
});

const moduleFile = path.join(root, "node_modules", ".cache-location.cjs");
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const {
  addHistoryRequest,
  consumeHistoryRequest,
  hasHistoryRequest,
  HISTORY_REQUEST_TTL,
  isFreshSnapshot,
  isSameDocument,
  isTrackableUrl,
  locationAction,
  normalizeLocation,
  resolvePopIndex,
  shouldReplaceDraft,
} = require(moduleFile);

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* --------------------- betik: sözdizimi ve çerçeve kilidi --------------------- */

let scriptValid = true;
try {
  new vm.Script(scriptJs, { filename: "location.js" });
} catch (error) {
  scriptValid = false;
}
check("betik: geçerli JavaScript", scriptValid);
check("betik: boş değil ve IIFE", scriptJs.trim().length > 800 && scriptJs.includes("(function () {"));

const guardAt = scriptJs.indexOf("if (window.top !== window) return;");
const pushAt = scriptJs.indexOf("history.pushState = function");
check("betik: çerçeve kilidi var", guardAt > 0);
check(
  "betik: kilit gezinme sarmalamasından ÖNCE",
  guardAt > 0 && pushAt > 0 && guardAt < pushAt,
  `kilit@${guardAt} < sarmalama@${pushAt}`,
);
check("betik: kilit yorumu belgelenmiş", scriptJs.includes("Ana çerçeve değilse"));
check("betik: iframe'lerde read() bile açılmaz", /if \(window\.top !== window\)[\s\S]{0,400}window\.__cnLocation/.test(scriptJs));
check("betik: konsola yazmaz", !/console\.(log|warn|error|info|debug)/.test(scriptJs));
check("betik: ağ isteği üretmez", !/\bfetch\(|XMLHttpRequest|WebSocket/.test(scriptJs));
check("betik: oynatıcıya dokunmaz", !/HTMLVideoElement|MediaSource/.test(scriptJs));
check("betik: hatalar yutulur", scriptJs.includes("} catch (error) {"));

check("betik: pushState sarmalanır", scriptJs.includes("history.pushState = function"));
check("betik: replaceState sarmalanır", scriptJs.includes("history.replaceState = function"));
check(
  "betik: özgün metotlar korunur",
  scriptJs.includes("nativePush.apply(this, arguments)") &&
    scriptJs.includes("nativeReplace.apply(this, arguments)"),
);
check("betik: geri/ileri yakalanır", scriptJs.includes('"popstate"') && scriptJs.includes('"hashchange"'));
check("betik: YouTube gezinmesi yakalanır", scriptJs.includes('"yt-navigate-finish"'));
check("betik: pushState → yeni girdi (asenkron)", /notify\("push", true\);/.test(scriptJs) && scriptJs.includes("if (asNewEntry) pushEntry(href);"));
check("betik: replaceState → yerinde (asenkron)", /notify\("replace", false\);/.test(scriptJs) && scriptJs.includes("else replaceEntry(href);"));
check(
  "betik: okuma köprüsü",
  scriptJs.includes("read: function ()") &&
    scriptJs.includes("href: current()") &&
    scriptJs.includes("mode: state.mode") &&
    scriptJs.includes("doc: DOC"),
);
check("betik: belge kimliği üretilir", /var DOC = Math\.random\(\)/.test(scriptJs));

/* --------------------------- Rust: ana çerçeve --------------------------- */

check(
  "rust: betik gömülü",
  locationRs.includes('pub const SCRIPT: &str = include_str!("../scripts/location.js")'),
);
check("rust: betik browser.rs'te enjekte edilir", browserRs.includes(".initialization_script(location::SCRIPT)"));
check(
  "rust: enjeksiyon chrome betiğinden hemen sonra",
  /\.initialization_script\(chrome::script\(\)\)[\s\S]{0,400}\.initialization_script\(location::SCRIPT\)/.test(
    browserRs,
  ),
);
check("rust: tab_location komutu", /#\[tauri::command\][\s\S]{0,200}pub async fn tab_location/.test(locationRs));
check("rust: tab_history komutu", /#\[tauri::command\][\s\S]{0,200}pub async fn tab_history/.test(locationRs));
check("rust: etkin webview hedeflenir", locationRs.includes("app.get_webview(&label)"));
check("rust: gerçek geçmiş komutları", locationRs.includes("history.back()") && locationRs.includes("history.forward()"));

const navBlock = browserRs.slice(browserRs.indexOf(".on_navigation("), browserRs.indexOf(".on_page_load("));
check("rust: on_navigation dilimi bulundu", navBlock.length > 200);
check(
  "rust: on_navigation adres olayı YAYINLAMAZ (iframe sızıntısı kapandı)",
  !navBlock.includes('"navigate"'),
  `${navBlock.length} bayt tarandı`,
);
check("rust: on_navigation engelleme kararı verir", navBlock.includes('kind: "blocked"') && navBlock.includes("return false"));
check("rust: kalkan uyarısı korunur", navBlock.includes('kind: "shield"'));
check("rust: iç şemalar engellenmez", navBlock.includes('matches!(scheme, "about" | "data" | "blob")'));

const loadBlock = browserRs.slice(browserRs.indexOf(".on_page_load("), browserRs.indexOf(".on_document_title_changed"));
check("rust: on_page_load dilimi bulundu", loadBlock.length > 200);
check(
  "rust: ana belge yüklemesi adresi bildirir",
  loadBlock.includes('kind: "navigate"') && loadBlock.includes("PageLoadEvent::Started"),
);
check("rust: yükleme durumu korunur", loadBlock.includes('"loading"') && loadBlock.includes('"loaded"'));
check("rust: turbo/kalkan/zapper hattı bozulmadı", loadBlock.includes("turbo::arm") && loadBlock.includes("seal::record_visit"));

check("rust: komutlar kayıtlı", libRs.includes("location::tab_location") && libRs.includes("location::tab_history"));
check("rust: modül bildirilmiş", /^mod location;$/m.test(libRs));

/* ----------------------------- köprü ve arayüz ----------------------------- */

check(
  "köprü: readLocation",
  bridgeTs.includes("export async function readLocation") && bridgeTs.includes('invoke<PageLocationSnapshot | null>("tab_location"'),
);
check(
  "köprü: tabHistory",
  bridgeTs.includes('export async function tabHistory(label: string, direction: "back" | "forward")') &&
    bridgeTs.includes('invoke<boolean>("tab_history"'),
);
check("köprü: anlık görüntü tipi doc taşır", /export type PageLocationSnapshot = \{[\s\S]{0,300}doc: string;/.test(bridgeTs));

check(
  "hook: yerinde güncelleme eylemi",
  hookTs.includes('| { type: "replace-url"; id: string; url: string }') ||
    hookTs.includes('{ type: "replace-url"; id: string; url: string }'),
);
check("hook: popstate eylemi", hookTs.includes('{ type: "sync-url"; id: string; url: string }'));
check("hook: popstate imleci adresten çözer", hookTs.includes("resolvePopIndex(tab.history"));
check("hook: SPA girdisi yükleme göstergesi açmaz", hookTs.includes("{ loading: false, keepDraft: true }"));
check("hook: kullanıcı yazarken taslak korunur", hookTs.includes("shouldReplaceDraft(tab.draft, tab.url)"));
check(
  "hook: yeni eylemler dışa açılır",
  /replaceUrl,\s*\n\s*syncUrl,/.test(hookTs),
);

check(
  "App: adres ana çerçeveden okunur",
  appTsx.includes("normalizeLocation(await readLocation(label))"),
);
check("App: eski belgenin gecikmiş okuması ayıklanır", appTsx.includes("isFreshSnapshot(lastLocation.current[label], snapshot)"));
check("App: belge yüklemeleri polling'den gelmez", appTsx.includes('snapshot.mode === "load"'));
check("App: yeniden yükleme tetiklenmez", appTsx.includes("renderedUrl.current[label] = snapshot.href"));
check("App: 200 ms'lik okuma", /window\.setInterval\(\(\) => void tick\(\), 200\)/.test(appTsx));
check(
  "App: geri/ileri webview geçmişini kullanır",
  appTsx.includes('tabHistory(activeLabel, "back")') && appTsx.includes('tabHistory(activeLabel, "forward")'),
);
check("App: düğmeler yeni eylemlere bağlı", appTsx.includes("onBack={handleBack}") && appTsx.includes("onForward={handleForward}"));
check("App: Alt+← / Alt+→ gerçek geçmişte", /event\.altKey && event\.key === "ArrowLeft"[\s\S]{0,80}handleBack\(\)/.test(appTsx));
check("App: yönlendirme girdiyi çoğaltmaz", appTsx.includes("pendingNav.current[event.label]") && appTsx.includes("replaceUrl(tab.id, event.url)"));
check(
  "App: geri/ileri belge yüklemesi imleci taşır",
  appTsx.includes("hasHistoryRequest(request, now)") && appTsx.includes("syncUrl(tab.id, event.url)"),
);
check(
  "App: hızlı çift geri iki adım sayar",
  appTsx.includes("addHistoryRequest(") && appTsx.includes("consumeHistoryRequest("),
);
check("App: pop isteği tüketir", /consumeHistoryRequest\(request, Date\.now\(\)\)/.test(appTsx));

/* ------------------------------ saf davranış ------------------------------ */

check("normalize: geçerli adres", normalizeLocation({ href: "https://a.test/x", mode: "push" })?.mode === "push");
check("normalize: about:blank yok sayılır", normalizeLocation({ href: "about:blank" }) === null);
check("normalize: boş yük yok sayılır", normalizeLocation({}) === null);
check("izleme: yalnızca http(s)", isTrackableUrl("https://a.test/") && !isTrackableUrl("file:///x"));
check("eylem: replace", locationAction("replace") === "replace-url");
check("eylem: pop", locationAction("pop") === "sync-url");
check("eylem: push", locationAction("push") === "page-url");
check("geri: komşu imleç", resolvePopIndex(["a", "b", "c"], 2, "b") === 1);
check("geri: bilinmeyen adres", resolvePopIndex(["a"], 0, "z") === -1);
check("taze: aynı belge sayacı", !isFreshSnapshot({ doc: "a", seq: 2 }, { doc: "a", seq: 2 }));
check("taze: yeni belge", isFreshSnapshot({ doc: "a", seq: 9 }, { doc: "b", seq: 1 }));
check("taslak: yazarken korunur", !shouldReplaceDraft("https://a/p", "https://a/"));
check("belge: sondaki / aynı", isSameDocument("https://a/x/", "https://a/x"));
check("geçmiş isteği: iki adım", addHistoryRequest(addHistoryRequest(undefined, 0), 500).steps === 2);
check(
  "geçmiş isteği: süre dolunca sıfırlanır",
  addHistoryRequest({ at: 0, steps: 3 }, HISTORY_REQUEST_TTL + 1).steps === 1,
);
check("geçmiş isteği: tüketim adım azaltır", consumeHistoryRequest({ at: 0, steps: 2 }, 10)?.steps === 1);
check("geçmiş isteği: tükendi", consumeHistoryRequest({ at: 0, steps: 1 }, 10) === undefined);
check("geçmiş isteği: süresi dolmuş tüketilmez", !hasHistoryRequest({ at: 0, steps: 1 }, HISTORY_REQUEST_TTL));

/* --------------------------------- test ağı -------------------------------- */

check(
  "npm: location testi test:logic zincirinde",
  pkg.scripts["test:logic"].includes("src/lib/location.test.ts"),
);
check("npm: test:location betiği", pkg.scripts["test:location"] === "node scripts/test-location.mjs");
check("npm: npm test zincirine bağlı", pkg.scripts.test.includes("npm run test:location"));
check("belge: README ADIM 18", readme.includes("ADIM 18"));

/* --------------------------------- özet --------------------------------- */

let passed = 0;
for (const [ok, name, extra] of results) {
  if (ok) {
    passed += 1;
    console.log(`ok ${passed} - ${name}${extra ? `  ·  ${extra}` : ""}`);
  } else {
    console.log(`not ok - ${name}${extra ? `  ·  ${extra}` : ""}`);
  }
}
console.log("─".repeat(58));
console.log(`${passed}/${results.length} kontrol geçti`);
fs.rmSync(moduleFile, { force: true });
process.exit(passed === results.length ? 0 : 1);
