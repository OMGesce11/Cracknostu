/**
 * Gizlilik motoru + kayıt paneli testleri.
 *
 * Kapsam:
 *  - `src/lib/records.ts` — yer işareti/geçmiş/şifre/indirme biçimlendirme,
 *    gün gruplaması, arama filtresi, maskeleme, yakınlaştırma adımları,
 *  - `src/lib/doh.ts` — DoH ön ayarları, normalize, özel adres doğrulama,
 *  - `src-tauri/scripts/find.js` — sayfa-içi bul betiğinin sözleşmesi
 *    (`__cnFind`, CSS Custom Highlight, DOM'a yazmama, kendi şeridini atlama),
 *  - Rust tarafı sözleşmesi (kripto parametreleri, komut adları, kilit akışı),
 *  - arayüz kablolaması (ana menü, kitaplık paneli, kısayollar, kilit ekranı).
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import {
  clampZoom,
  dedupeVisits,
  filterRecords,
  formatBytes,
  groupByDay,
  hostOf,
  isValidUrl,
  maskSecret,
  nextZoom,
  parseData,
  relativeTime,
  visitTitle,
  ZOOM_STEPS,
  zoomLabel,
} from "../src/lib/records.ts";
import {
  DEFAULT_DOH,
  DOH_PRESETS,
  dohEndpoint,
  dohLabel,
  normalizeDoh,
  validateCustomDoh,
} from "../src/lib/doh.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* ------------------------------- records ------------------------------- */

check("hostOf: şema ve www atılır", hostOf("https://www.ornek.com/yol?x=1") === "ornek.com");
check("hostOf: geçersiz adres boş döner", hostOf("boşluk değil") === "");
check("isValidUrl: http(s) kabul", isValidUrl("https://ornek.com") && isValidUrl("http://a.b"));
check("isValidUrl: javascript reddedilir", !isValidUrl("javascript:alert(1)"));
check("isValidUrl: çıplak alan adı reddedilir", !isValidUrl("ornek.com"));

const parsed = parseData('{"url":"https://ornek.com","title":"Örnek"}');
check("parseData: JSON çözülür", parsed?.title === "Örnek");
check("parseData: bozuk kayıt null", parseData("{bozuk") === null);

check("visitTitle: başlık varsa başlık", visitTitle({ title: "Başlık", url: "https://a.b" }) === "Başlık");
check("visitTitle: başlık yoksa alan adı", visitTitle({ title: "  ", url: "https://www.ornek.com/x" }) === "ornek.com");

check("relativeTime: 5 dk", relativeTime(new Date(Date.now() - 5 * 60_000).toISOString()) === "5 dk");
check("relativeTime: 3 sa", relativeTime(new Date(Date.now() - 3 * 3_600_000).toISOString()) === "3 sa");
check("relativeTime: bozuk tarih boş", relativeTime("yok") === "");

const now = Date.now();
const visits = [
  { at: new Date(now - 1000).toISOString(), url: "https://a.com/1" },
  { at: new Date(now - 3600_000).toISOString(), url: "https://a.com/2" },
  { at: new Date(now - 3 * 86_400_000).toISOString(), url: "https://b.com/1" },
];
const groups = groupByDay(visits, now);
check("groupByDay: en yeni gün önce", groups[0]?.label === "Bugün");
check("groupByDay: iki gün grubu", groups.length >= 2);
check("groupByDay: boş liste boş grup", groupByDay([], now).length === 0);

const deduped = dedupeVisits([
  { at: "2024-01-01T10:00:00.000Z", url: "https://a.com/x" },
  { at: "2024-01-01T10:05:00.000Z", url: "https://a.com/x" },
  { at: "2024-01-01T11:00:00.000Z", url: "https://a.com/y" },
]);
check("dedupeVisits: aynı adres tekilleşir", deduped.length === 2, `${deduped.length} kayıt`);

const pool = [
  { title: "GitHub", url: "https://github.com" },
  { title: "Arena", url: "https://arena.ai" },
];
check(
  "filterRecords: alan adıyla eşleşir",
  filterRecords(pool, "github", (item) => [item.title, item.url]).length === 1,
);
check("filterRecords: boş sorgu tümünü verir", filterRecords(pool, "  ", (item) => [item.title]).length === 2);

check("maskSecret: uzun parola maskelenir", maskSecret("cokgizlisifre").includes("•"));
check("maskSecret: uzun gizli değer kısalır", maskSecret("a".repeat(40)).length <= 14);
check("formatBytes: KB", formatBytes(2048).includes("2"));
check("formatBytes: 0 → —", formatBytes(0) === "—");
check("formatBytes: MB ondalık virgülle", formatBytes(1_500_000) === "1,4 MB");

check("ZOOM_STEPS: 12 adım", ZOOM_STEPS.length === 12);
check("clampZoom: alt sınır 0.5", clampZoom(0.1) === 0.5);
check("clampZoom: üst sınır 3", clampZoom(9) === 3);
check("nextZoom: 1 → 1.1", nextZoom(1, 1) === 1.1);
check("nextZoom: 1 → 0.9", nextZoom(1, -1) === 0.9);
check("nextZoom: üst uçta sabit", nextZoom(3, 1) === 3);
check("zoomLabel: 1 → %100", zoomLabel(1) === "%100");
check("zoomLabel: 1.25 → %125", zoomLabel(1.25) === "%125");

/* --------------------------------- doh --------------------------------- */

const ids = DOH_PRESETS.map((preset) => preset.id);
check("DOH_PRESETS: sistem + 3 sağlayıcı + özel", ids.length === 5, ids.join(","));
check("DOH_PRESETS: cloudflare dns-query", dohEndpoint({ id: "cloudflare", custom: "" })?.includes("/dns-query"));
check("DOH_PRESETS: google JSON çözümleyici", dohEndpoint({ id: "google", custom: "" })?.endsWith("/resolve"));
check("DEFAULT_DOH: sistem", DEFAULT_DOH.id === "system");
check("normalizeDoh: bozuk kimlik sisteme döner", normalizeDoh({ id: "yok" }).id === "system");
check("normalizeDoh: boş nesne güvenli", normalizeDoh(undefined).custom === "");

check("validateCustomDoh: https zorunlu", !validateCustomDoh("http://dns.ornek.com/dns-query").ok);
check("validateCustomDoh: yol zorunlu", !validateCustomDoh("https://dns.ornek.com").ok);
check("validateCustomDoh: geçerli adres", validateCustomDoh("https://dns.ornek.com/dns-query").ok);
check("validateCustomDoh: boş adres reddedilir", !validateCustomDoh("").ok);
check(
  "dohLabel: özel adres alan adını gösterir",
  dohLabel({ id: "custom", custom: "https://dns.ornek.com/dns-query" }) === "dns.ornek.com",
);
check("dohLabel: sistem (DoH kapalı)", dohLabel(DEFAULT_DOH) === "Sistem Varsayılanı (Kapalı)");

/* -------------------------------- find.js ------------------------------ */

const findSource = read("src-tauri", "scripts", "find.js");
check("find.js: __cnFind köprüsü", /__cnFind/.test(findSource));
check("find.js: start/step/stop", /start\s*[,:]/.test(findSource) && /step\s*[,:(]/.test(findSource) && /stop\s*[,:(]/.test(findSource));
check("find.js: Highlight API kullanır", /::highlight\(/.test(findSource) && /CSS\.highlights\.set/.test(findSource));
check(
  "find.js: içerik DOM'u değiştirilmez",
  !/innerHTML|replaceChild/.test(findSource) &&
    (findSource.match(/appendChild/g) ?? []).length === 1 &&
    /document\.head \|\| document\.documentElement\)\.appendChild/.test(findSource),
);
check("find.js: betik/stil düğümleri atlanır", /SCRIPT/.test(findSource) && /STYLE/.test(findSource));
check("find.js: kendi şeridini atlar", /__cn_find_bar/.test(findSource));
check("find.js: vurgu stili bir kez eklenir", /__cn_find_style/.test(findSource));

const finderRs = read("src-tauri", "src", "finder.rs");
check("finder.rs: betiği gömerek yükler", /include_str!\("\.\.\/scripts\/find\.js"\)/.test(finderRs));

/* ------------------------------ Rust motoru ---------------------------- */

const sealRs = read("src-tauri", "src", "seal.rs");

/**
 * `async fn` gövdesinde tutulan `.lock()` çağrılarını bulur.
 *
 * `std::sync::MutexGuard` `Send` değildir; bir guard `await` üzerinden
 * taşınırsa Tauri komutunun future'ı `Send` olmaz ve derleme kırılır.
 * Bu yüzden async fonksiyonlarda ham `.lock()` **hiç** bulunmamalıdır:
 * kilitler yalnızca senkron yardımcılarda (`is_locked`, `set_unlocked`,
 * `cache_identity`, `with_key`, `drop_key`) alınır.
 */
function asyncLockSites(source) {
  const definition = /^\s*(?:pub\s+)?(async\s+)?fn\s+(\w+)/;
  let current = null;
  const offenders = [];
  source.split("\n").forEach((line, index) => {
    const match = definition.exec(line);
    if (match) current = { name: match[2], isAsync: Boolean(match[1]) };
    if (line.includes(".lock()") && current?.isAsync) {
      offenders.push(`${current.name}:${index + 1}`);
    }
  });
  return offenders;
}
check("seal.rs: AES-256-GCM", /Aes256Gcm/.test(sealRs));
check("seal.rs: 12 bayt nonce", /NONCE_LEN[^=]*=\s*12/.test(sealRs));
check("seal.rs: 32 bayt anahtar", /KEY_LEN[^=]*=\s*32/.test(sealRs));
check("seal.rs: gizli dil alfabesi", sealRs.includes("0123456789abcdefghjkmnpqrstvwxyz"));
check("seal.rs: 64+ karakter kod", /MIN_CODE_LEN[^=]*=\s*64/.test(sealRs));
check("seal.rs: AAD koleksiyonla bağlanır", /aad|AAD/.test(sealRs));
check("seal.rs: ana parola 120 000 tur", /MASTER_ROUNDS[^=]*=\s*120_000/.test(sealRs));
check("seal.rs: anahtarlık hizmeti Cracknostu", sealRs.includes('"Cracknostu"'));
check("seal.rs: 0600 mühür dosyası", /0o?600|0600/.test(sealRs));
check("seal.rs: parmak izi 12 hex", /to_uppercase/.test(sealRs) && /take\(12\)|\[\.\.12\]/.test(sealRs));
check("seal.rs: kilit anahtarı sıfırlar", /zeroize/i.test(sealRs));
check(
  "seal.rs: kilit yazımı yardımcıda (guard await'e taşınmaz)",
  /fn set_unlocked\(value: bool\) -> Result<\(\), String>/.test(sealRs),
);
check("seal.rs: anahtar silme yardımcısı", /fn drop_key\(\)/.test(sealRs));
check("seal.rs: ham `let mut unlocked` guard'ı kalmadı", !/let mut unlocked/.test(sealRs));
check(
  "seal.rs: async fonksiyonlarda .lock() yok (future Send)",
  asyncLockSites(sealRs).length === 0,
  asyncLockSites(sealRs).join(", "),
);

const unlockBody = sealRs.slice(
  sealRs.indexOf("pub async fn seal_master_unlock"),
  sealRs.indexOf("pub async fn seal_master_clear"),
);
check(
  "seal.rs: kilit açma guard'ı await öncesinde bırakılır",
  !unlockBody.includes("UNLOCKED.lock()") && unlockBody.includes("set_unlocked(true)"),
);
const ensureBody = sealRs.slice(
  sealRs.indexOf("fn ensure_identity"),
  sealRs.indexOf("fn read_identity_from_store"),
);
check(
  "seal.rs: ensure_identity guard tutmaz, is_locked() kullanır",
  ensureBody.includes("is_locked()") && !ensureBody.includes("UNLOCKED.lock()"),
);

check("seal.rs: geçmiş & şifre koleksiyonları", ["history", "bookmarks", "passwords", "downloads", "notes"].every((name) => sealRs.includes(`"${name}"`)));

const pageRs = read("src-tauri", "src", "page.rs");
check("page.rs: find/step/stop komutları", /page_find\b/.test(pageRs) && /page_find_step/.test(pageRs) && /page_find_stop/.test(pageRs));
check("page.rs: yakınlaştırma sınırı 0.25–3", /0\.25/.test(pageRs) && /3\.0|MAX_ZOOM\s*[:=]\s*3/.test(pageRs));
check(
  "page.rs: Webview::window() doğrudan kullanılır (Tauri 2'de Option değil)",
  /let window = webview\.window\(\);/.test(pageRs),
);
check(
  "rust: hiçbir dosyada `.window().ok_or_else` yok",
  !["browser", "page", "windows", "lib", "seal", "state", "vault"].some((name) =>
    /\.window\(\)\s*\.ok_or_else/.test(read("src-tauri", "src", `${name}.rs`)),
  ),
);

check("page.rs: tam ekran + çıkış", /window_fullscreen/.test(pageRs) && /app_quit/.test(pageRs));
check("page.rs: tarama verisi temizliği sayaç döner", /browser_data_clear/.test(pageRs));

const libRs = read("src-tauri", "src", "lib.rs");
for (const command of [
  "seal_status",
  "seal_self_test",
  "seal_master_set",
  "seal_master_unlock",
  "seal_master_clear",
  "seal_lock",
  "seal_list",
  "seal_put",
  "seal_delete",
  "seal_clear",
  "doh_probe",
  "page_find",
  "page_find_step",
  "page_find_stop",
  "page_zoom",
  "window_fullscreen",
  "window_new",
  "app_quit",
  "browser_data_clear",
]) {
  check(`lib.rs: ${command} kayıtlı`, libRs.includes(`::${command}`));
}

const browserRs = read("src-tauri", "src", "browser.rs");
check("browser.rs: sayfa betiği başlangıçta yüklenir", /finder::script\(\)/.test(browserRs));
check("browser.rs: gizli pencerede geçmiş yazılmaz", /is_private/.test(browserRs) && /record_visit/.test(browserRs));
check("browser.rs: gizli pencere başlığı", browserRs.includes("Gizli Pencere"));

const stateRs = read("src-tauri", "src", "state.rs");
check("state.rs: gizli pencere kümesi", /private:\s*Mutex<HashSet<String>>/.test(stateRs));
check("state.rs: pencere kapanınca bayrak silinir", /forget_window[\s\S]{0,400}private/.test(stateRs));

const windowsRs = read("src-tauri", "src", "windows.rs");
check("windows.rs: window_new gizli bayrağı", /window_new\(\s*private:\s*Option<bool>/.test(windowsRs));

/* ----------------------------- Arayüz kablosu -------------------------- */

const mainMenu = read("src", "components", "MainMenu.tsx");
const trLocale = read("src", "i18n", "locales", "tr.ts");
check("MainMenu: menü rolü ve kimliği", /data-main-menu/.test(mainMenu) && /role="menu"/.test(mainMenu));
check("MainMenu: üç kenar çubuğu kipi", /"on"/.test(mainMenu) && /"auto"/.test(mainMenu) && /"off"/.test(mainMenu));
check(
  "MainMenu: gizli pencere rozeti",
  /t\("app\.privateNote"\)/.test(mainMenu) && trLocale.includes("Gizli pencere"),
);
check("MainMenu: yakınlaştırma satırı", /zoomLabel/.test(mainMenu));

const library = read("src", "components", "LibraryPanel.tsx");
check("LibraryPanel: dört sekme", ["bookmarks", "history", "downloads", "passwords"].every((id) => library.includes(`id: "${id}"`)));
check("LibraryPanel: şifreli kayıt API'si", /sealList/.test(library) && /sealPut/.test(library) && /sealClear/.test(library));
check("LibraryPanel: şifreler maskelenir", /maskSecret/.test(library));

check(
  "LibraryPanel: kapalıyken sayfa gizlenmez",
  /useOverlayLayer\("library-panel", Boolean\(tab\)/.test(library),
);
check(
  "FindBar: açıkken sayfa gizlenir (kaydırma yok)",
  /useOverlayLayer\("find-bar", true\)/.test(read("src", "components", "FindBar.tsx")),
);

const toolbar = read("src", "components", "Toolbar.tsx");
check("Toolbar: satır içi menü kaldırıldı", !/Temiz PDF/.test(toolbar) && !/w-\[232px\]/.test(toolbar));
check("Toolbar: MainMenu kullanır", /<MainMenu/.test(toolbar));

const app = read("src", "App.tsx");
check("App: ana menüye tüm eylemler bağlı", /onBookmarks=/.test(app) && /onPasswords=/.test(app) && /onClearData=/.test(app));
check("App: kitaplık paneli render edilir", /<LibraryPanel/.test(app));
// Kısayollar artık tek tablodan yürür (`src/lib/shortcuts.ts`): App yalnızca
// eylemi uygular. Aşağıdaki kontroller **tablo + bağlama** ikilisini doğrular.
const shortcutsTable = read("src", "lib", "shortcuts.ts");
check(
  "App: bul şeridi Ctrl+F",
  /"find"/.test(shortcutsTable) && /case "find"/.test(app) && /<FindBar/.test(app),
);
check(
  "App: yakınlaştırma kısayolları",
  /zoom-in/.test(shortcutsTable) &&
    /zoom-out/.test(shortcutsTable) &&
    /zoom-reset/.test(shortcutsTable) &&
    /zoomBy\(/.test(app),
);
check("App: F11 tam ekran", /F11/.test(shortcutsTable) && /toggleFullscreen/.test(app));
check(
  "App: Ctrl+T / Ctrl+N / Ctrl+Shift+N",
  /new-tab/.test(shortcutsTable) &&
    /new-window/.test(read("src", "lib", "shortcuts.ts")) &&
    /private-window/.test(read("src", "lib", "shortcuts.ts")) &&
    /handleNewWindow/.test(app),
);
check("App: kilit ekranı mühürle bağlanır", /<LockScreen/.test(app) && /sealMasterUnlock/.test(app));
check("App: tarama verisi diyaloğu", /<ClearDataDialog/.test(app));
check("App: otomatik gizleme kipi", /sidebarMode === "auto"/.test(app));

const prefs = read("src", "lib", "preferences.ts");
check("preferences: DoH kaydı", prefs.includes("doh: DohConfig") && prefs.includes("updateDoh"));

const secure = read("src", "components", "SecurePanel.tsx");
check("SecurePanel: motor sınaması", /Motoru sına/.test(secure));
check("SecurePanel: ana parola tanımla/kaldır", /Parola tanımla/.test(secure) && /Kaldır/.test(secure));
check("SecurePanel: DoH sondası", /Bağlantıyı sına/.test(secure));

const sealTs = read("src", "lib", "seal.ts");
check("seal.ts: masaüstü dışında uyarır", /isTauriRuntime/.test(sealTs) && /warn\(/.test(sealTs));

/* ------------------------------- özet ---------------------------------- */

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
process.exit(passed === results.length ? 0 : 1);
