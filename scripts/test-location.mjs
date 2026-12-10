/**
 * Adres çubuğu testleri — **sıfır enjeksiyon** sözleşmesi.
 *
 * Sayfaya `history.pushState` / `replaceState` sarmalayıcısı, `window.chrome`
 * taklidi ya da başka bir betik **enjekte edilmez**. Adres yalnızca Rust'ın
 * yerleşik gezinme olaylarından (`on_navigation`, `on_page_load`) gelir ve
 * reklam/izleme alan adları süzülür.
 *
 * Kilitlenen maddeler:
 *  1. `location.js` / `chrome.rs` / `location.rs` yok; enjeksiyon yok.
 *  2. Geri/ileri hâlâ webview'in kendi geçmişinde çalışır (`tab_history`).
 *  3. Adres yalnızca geçerli http(s) ve reklam dışı alan adlarında yazılır.
 *  4. Arayüzde 200 ms'lik yoklama (polling) döngüsü yoktur.
 *  5. Menü açıkken sayfa kaydırılmaz; alt webview yalnızca gizlenir.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const exists = (...parts) => fs.existsSync(path.join(root, ...parts));

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const browserRs = read("src-tauri", "src", "browser.rs");
const libRs = read("src-tauri", "src", "lib.rs");
const historyRs = read("src-tauri", "src", "history.rs");
const scripts = fs
  .readdirSync(path.join(root, "src-tauri", "scripts"))
  .filter((name) => name.endsWith(".js"));
const bridgeTs = read("src", "lib", "bridge.ts");
const locationTs = read("src", "lib", "location.ts");
const appTsx = read("src", "App.tsx");
const overlayTs = read("src", "lib", "overlay.ts");
const readme = read("README.md");

/* ---------------------- 1) Sıfır enjeksiyon ---------------------- */

check("location.js silindi", !exists("src-tauri", "scripts", "location.js") && !scripts.includes("location.js"));
check("location.rs silindi", !exists("src-tauri", "src", "location.rs"));
check("chrome.rs silindi", !exists("src-tauri", "src", "chrome.rs"));
check("lib.rs: location modülü yok", !libRs.includes("mod location;"));
check("lib.rs: chrome modülü yok", !libRs.includes("mod chrome;"));
check("browser.rs: gezinme betiği enjekte edilmez", !browserRs.includes("location::SCRIPT"));
check("browser.rs: sahte window.chrome enjekte edilmez", !browserRs.includes("chrome::script()"));
check(
  "browser.rs: pushState/replaceState sarmalayıcısı yok",
  !browserRs.includes("pushState") && !browserRs.includes("replaceState"),
);
check(
  "hiçbir betikte sahte API nesnesi tanımı yok",
  scripts.every((name) => {
    const code = fs.readFileSync(path.join(root, "src-tauri", "scripts", name), "utf8");
    return !/window\.chrome\s*=/.test(code) && !/__cnLocation/.test(code);
  }),
);

/* ------------------- 2) Geri / ileri korunur ------------------- */

check("history.rs: tab_history komutu", /#\[tauri::command\][\s\S]{0,200}pub async fn tab_history/.test(historyRs));
check("history.rs: history.back()", historyRs.includes("history.back()"));
check("history.rs: history.forward()", historyRs.includes("history.forward()"));
check("lib.rs: yalnızca tab_history kayıtlı", libRs.includes("history::tab_history") && !libRs.includes("tab_location"));
check("köprü: tabHistory", bridgeTs.includes('invoke<boolean>("tab_history"'));
check("köprü: readLocation kaldırıldı", !bridgeTs.includes("readLocation") && !bridgeTs.includes("tab_location"));
check("köprü: PageLocationSnapshot tipi kaldırıldı", !bridgeTs.includes("PageLocationSnapshot"));
check(
  "App: geri/ileri isteği hâlâ tüketiliyor",
  appTsx.includes("consumeHistoryRequest") && appTsx.includes("addHistoryRequest"),
);

/* ------------------- 3) Adres süzgeci (Rust) ------------------- */

check("rust: address_for yardımcısı", browserRs.includes("fn address_for("));
check("rust: yalnızca http(s)", browserRs.includes('matches!(target.scheme(), "http" | "https")'));
check("rust: reklam alan adı listesi", browserRs.includes("const AD_HOSTS"));
for (const host of ["googlesyndication.com", "doubleclick.net", "sodar"]) {
  check(`rust: ${host} süzülür`, browserRs.includes(`"${host}"`) || browserRs.includes(`"${host}.`));
}
check("rust: aynı köken koruması", browserRs.includes("same_origin") && browserRs.includes("port_or_known_default()"));
check("rust: on_navigation adresi yayınlar", /on_navigation\(move \|target\|[\s\S]{0,2600}kind: "navigate"/.test(browserRs));
check("rust: on_page_load adresi günceller", browserRs.includes("load_address.lock()"));
check(
  "rust: adres durumu Arc<Mutex<…>>",
  browserRs.includes("Arc::new(Mutex::new(Some(url.to_string())))"),
);
check("rust: ölü alt pay alanı yok", !browserRs.includes("bottom_inset"));

/* ------------------- 4) Arayüzde yoklama yok ------------------- */

check("App: tab_location çağrısı yok", !appTsx.includes("tab_location") && !appTsx.includes("readLocation"));
check(
  "App: 200 ms adres yoklaması yok",
  !/setInterval\(\s*\(\)\s*=>\s*void\s+tick\(\),\s*200\s*\)/.test(appTsx) && !appTsx.includes("readLocation"),
);
check("App: normalizeLocation/isFreshSnapshot yok", !appTsx.includes("normalizeLocation") && !appTsx.includes("isFreshSnapshot"));
check("App: adres gezinme olayından gelir", /case "navigate"/.test(appTsx) && appTsx.includes("isTrackableUrl(event.url)"));
check("App: reklam/iframe adresi yazılmaz", appTsx.includes("isSameDocument(tab.url, event.url)"));
check(
  "saf yardımcılar: isTrackableUrl yalnızca http(s)",
  locationTs.includes('value.startsWith("http://")') && locationTs.includes('value.startsWith("https://")'),
);
check("saf yardımcılar: eşik/geçmiş isteği korunur", locationTs.includes("HISTORY_REQUEST_TTL"));

/* ------------------- 5) Menü: gizle, kaydırma yok ------------------- */

check("overlay: kaydırma hesabı yok", !overlayTs.includes("overlayInset") && !overlayTs.includes("OVERLAY_DEFAULT_SHIFT"));
check("overlay: panel ölçümü yok", !overlayTs.includes("setOverlayBottom") && !overlayTs.includes("useOverlayPanel"));
check("App: menü açıkken sayfa canlı kalır (gizlenmez)", appTsx.includes("visible: !shellScreen && !turbo.recovery") && appTsx.includes("overlay: overlay.open"));
check("App: menü kapanınca düzen yeniden uygulanır", appTsx.includes("webviewVisible={!shellScreen"));
check("App: yerleşim payı eklenmez", !appTsx.includes("menuInset") && !appTsx.includes("bottomInset"));

/* ------------------------- Belge ------------------------- */

check("README: sıfır enjeksiyon notu", /enjeksiyon/i.test(readme));
check("README: adresin yerleşik gezinme olaylarından geldiği belgelenir", /yerleşik gezinme olayları/.test(readme));

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) {
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
}
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);

if (failed.length > 0) {
  console.error(`\n${failed.length} kontrol başarısız:`);
  for (const [, name, extra] of failed) console.error(` - ${name}${extra ? ` (${extra})` : ""}`);
  process.exit(1);
}
