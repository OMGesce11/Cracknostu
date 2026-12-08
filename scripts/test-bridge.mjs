/**
 * Chrome Web Store ↔ GreasyFork köprüsü testleri.
 *
 * Kapsam:
 *  - Chrome kimliği (UA) sabitleri: platforma göre dört kimlik, sürüm, iz yok,
 *    alt webview'in bu kimlikle oluşturulması,
 *  - adres çözümleme: CWS yeni/eski alan adı, bilinen eklenti kimlikleri,
 *    GreasyFork/OpenUserJS sayfaları, mağaza ana sayfasının reddi,
 *  - `pickBestHit`: doğru betiği seçer, alakasız sonucu **kur maz**,
 *  - popüler kartların eksiksizliği ve kimlik tutarlılığı,
 *  - arayüz kablolaması (yapboz vurgusu, panel düğmesi, kartlar).
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const require = createRequire(import.meta.url);

// Saf TS modülü tek dosyaya paketlenir (göreli import'lar uzantısız olduğu için
// Node'un tip-strip çözümleyicisi yerine esbuild kullanıyoruz).
const bundle = await build({
  entryPoints: [path.join(root, "src", "lib", "extensionBridge.ts")],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  logLevel: "silent",
});

const moduleFile = path.join(root, "node_modules", ".cache-bridge.cjs");
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const {
  bridgeActionLabel,
  bridgeDetail,
  bridgeKey,
  bridgeStrip,
  BRIDGE_STRIP_TITLE,
  bridgeTarget,
  chromeExtensionId,
  chromeStoreInput,
  chromeStoreTarget,
  humanizeSlug,
  KNOWN_EXTENSIONS,
  pickBestHit,
  POPULAR_CARDS,
} = require(moduleFile);

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* ------------------------- Chrome kimliği (UA) ------------------------- */

const uaRs = read("src-tauri", "src", "ua.rs");
const browserRs = read("src-tauri", "src", "browser.rs");
const libRs = read("src-tauri", "src", "lib.rs");
const extensionsRs = read("src-tauri", "src", "extensions.rs");

check("ua: Linux platform parçası", uaRs.includes('"X11; Linux x86_64"'));
check("ua: Windows platform parçası", uaRs.includes('"Windows NT 10.0; Win64; x64"'));
check("ua: macOS platform parçası", uaRs.includes('"Macintosh; Intel Mac OS X 10_15_7"'));
check("ua: Android platform parçası", uaRs.includes('"Linux; Android 14; Pixel 8"'));
check(
  "ua: kimlik Chrome/Mozilla biçiminde kurulur",
  /Mozilla\/5\.0 \(\{platform\}\) \{engine\} Chrome\/\{major\}\.0\.0\.0\{mobile\} \{suffix\}/.test(uaRs),
);
check(
  "ua: biçim argümanları açık (örtük yakalama yok)",
  /platform = platform\(\)/.test(uaRs) &&
    /engine = ENGINE/.test(uaRs) &&
    /major = CHROME_MAJOR/.test(uaRs) &&
    /mobile = mobile/.test(uaRs) &&
    /suffix = CHROME_SUFFIX/.test(uaRs),
);
check("ua: mobil işareti platforma bağlı", /fn is_mobile\(\) -> bool/.test(uaRs));
check("ua: Chrome ana sürümü tek sabitte", /CHROME_MAJOR: &str = "131"/.test(uaRs));
check("ua: uygulama izi taşımaz", /looks_like_chrome/.test(uaRs) && uaRs.includes('"Tauri"'));
check("ua: `chrome_user_agent()` dışa açık", /pub fn chrome_user_agent\(\) -> String/.test(uaRs));
check("ua: modül kayıtlı", /\nmod ua;/.test(libRs));
check(
  "ua: doğal kimlik + yalnız google için geçersiz kılma",
  /\.user_agent\(&agent\)/.test(browserRs) && /ua::user_agent_override\(url\.as_str\(\)\)/.test(browserRs),
);
check("ua: mağaza istekleri de tarayıcı kimliğiyle", extensionsRs.includes("&crate::ua::chrome_user_agent()"));
check("ua: eski `Cracknostu` kimliği kalmadı", !extensionsRs.includes("compatible; Cracknostu/1.0"));

/* ----------------------------- adres çözümleme ------------------------- */

check("slug: tireler boşluğa döner", humanizeSlug("ublock-origin") === "Ublock origin");
check("slug: uzantı temizlenir", humanizeSlug("dark-reader.user.js") === "Dark reader");
check("slug: boş slug boş döner", humanizeSlug("") === "");

const ublockUrl = "https://chromewebstore.google.com/detail/ublock-origin/cjpalhdlnbpafiamejdnhcphjbkeiagm?hl=tr";
check("cws: kimlik 32 karakter", chromeExtensionId(ublockUrl) === "cjpalhdlnbpafiamejdnhcphjbkeiagm");
check("cws: kimlik olmayan adreste null", chromeExtensionId("https://chromewebstore.google.com/") === null);

const ublock = chromeStoreTarget(ublockUrl);
check("cws: bilinen eklenti adı çözülür", ublock?.name === "uBlock Origin");
check("cws: arama sorgusu eşlenir", ublock?.query === "uBlock");
check("cws: tür chromestore", ublock?.kind === "chromestore");
check("cws: etiket okunur", Boolean(ublock?.label.includes("Chrome Web Store")));

const legacy = chromeStoreTarget(
  "https://chrome.google.com/webstore/detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh",
);
check("cws: eski alan adı da çalışır", legacy?.name === "Dark Reader");

const unknown = chromeStoreTarget(
  "https://chromewebstore.google.com/detail/super-zoom-plus/abcdefghijklmnopabcdefghijklmnop",
);
check("cws: bilinmeyen eklentide slug ad olur", unknown?.name === "Super zoom plus");
check("cws: bilinmeyen eklentide sorgu slug", unknown?.query === "Super zoom plus");

check(
  "cws: mağaza ana sayfası kurulum hedefi değil",
  chromeStoreTarget("https://chromewebstore.google.com/") === null,
);
check(
  "cws: koleksiyon sayfası hedef değil",
  chromeStoreTarget("https://chromewebstore.google.com/collection/extensions-for-privacy") === null,
);
check(
  "cws: arama sayfası hedef değil",
  chromeStoreTarget("https://chromewebstore.google.com/search/adblock") === null,
);
check("cws: başka site hedef değil", chromeStoreTarget("https://ornek.com/detail/x") === null);

/* ------------------------------ sayfa hedefi --------------------------- */

const greasy = bridgeTarget("https://greasyfork.org/tr/scripts/1234-ublock-origin");
check("köprü: GreasyFork sayfası doğrudan kurulum", greasy?.kind === "userscript");
check(
  "köprü: GreasyFork kurulum adresi .user.js",
  greasy?.kind === "userscript" && greasy.installUrl.endsWith("/scripts/1234.user.js"),
);
check("köprü: GreasyFork etiketi", greasy?.kind === "userscript" && greasy.label.startsWith("GreasyFork"));

const openuser = bridgeTarget("https://openuserjs.org/scripts/ali/Deneme");
check(
  "köprü: OpenUserJS kurulum adresi",
  openuser?.kind === "userscript" && openuser.installUrl === "https://openuserjs.org/install/ali/Deneme.user.js",
);

check("köprü: CWS sayfası arama hedefi", bridgeTarget(ublockUrl)?.kind === "chromestore");
check("köprü: sıradan site hedef değil", bridgeTarget("https://ornek.com/haber/1") === null);
check("köprü: boş adres hedef değil", bridgeTarget("") === null);

check("yapıştırma: CWS adresi tanınır", chromeStoreInput(ublockUrl)?.name === "uBlock Origin");
check("yapıştırma: GreasyFork adresi CWS sayılmaz", chromeStoreInput("https://greasyfork.org/scripts/1") === null);
check("yapıştırma: düz metin CWS sayılmaz", chromeStoreInput("uBlock") === null);

/* ------------------------------- eşleştirme ---------------------------- */

const hits = [
  { id: "1", name: "Adblock Plus benzeri engelleyici", installs: 120_000, description: "reklam engeller" },
  { id: "2", name: "uBlock Origin Lite kurulumu", installs: 40_000, description: "uBlock tabanlı" },
  { id: "3", name: "Kedi videoları", installs: 900_000, description: "komik" },
];

const best = pickBestHit(hits, { name: "uBlock Origin", query: "uBlock" });
check("eşleştirme: doğru betiği seçer", best?.id === "2", best?.name);
check(
  "eşleştirme: popüler ama alakasız sonucu seçmez",
  pickBestHit([{ id: "x", name: "Kedi videoları", installs: 5_000_000, description: "komik" }], {
    name: "SponsorBlock",
    query: "SponsorBlock",
  }) === null,
);
check("eşleştirme: sonuç yoksa null", pickBestHit([], { name: "uBlock", query: "uBlock" }) === null);

const sponsorHits = [
  { id: "a", name: "SponsorBlock — YouTube", installs: 300_000, description: "sponsor atla" },
  { id: "b", name: "Sponsor engelleyici", installs: 2_000, description: "sponsor" },
];
check(
  "eşleştirme: en yakın ad kazanır",
  pickBestHit(sponsorHits, { name: "SponsorBlock", query: "SponsorBlock" })?.id === "a",
);
check(
  "eşleştirme: kurulum sayısı eşitlik bozar",
  pickBestHit(
    [
      { id: "az", name: "SponsorBlock klonu", installs: 10, description: "" },
      { id: "cok", name: "SponsorBlock resmi", installs: 900_000, description: "" },
    ],
    { name: "SponsorBlock", query: "SponsorBlock" },
  )?.id === "cok",
);

check("düğme: Chrome eklentisi metni", bridgeActionLabel(ublock) === "Bu Sayfadaki Eklentiyi Cracknostu'ya Kur");
check(
  "düğme: userscript metni",
  greasy !== null && bridgeActionLabel(greasy) === "Bu Sayfadaki Betiği Cracknostu'ya Kur",
);
check("açıklama: arama sorgusu yazılır", bridgeDetail(ublock).includes("uBlock"));

/* ---------------------------- popüler kartlar -------------------------- */

const required = [
  "uBlock",
  "Dark Reader",
  "SponsorBlock",
  "Return YouTube Dislike",
  "Çeviri",
  "Video Hızlandırıcı",
  "Karanlık Kaydırma Çubuğu",
];
const cardNames = POPULAR_CARDS.map((card) => card.name);
check("kartlar: 8 popüler eklenti", POPULAR_CARDS.length === 8, String(POPULAR_CARDS.length));
for (const name of required) {
  check(
    `kartlar: “${name}” var`,
    cardNames.some((cardName) => cardName.toLowerCase().includes(name.toLowerCase())),
  );
}
check(
  "kartlar: kimlikler tekil",
  new Set(POPULAR_CARDS.map((card) => card.id)).size === POPULAR_CARDS.length,
);
check(
  "kartlar: her kartta arama sorgusu",
  POPULAR_CARDS.every((card) => card.query.trim().length > 0),
);
check(
  "kartlar: her kartta raf etiketi",
  POPULAR_CARDS.every((card) => ["Gizlilik", "Görünüm", "Video", "Araçlar"].includes(card.tag)),
);
check(
  "kartlar: Chrome kimlikleri geçerli",
  POPULAR_CARDS.every((card) => !card.chromeId || /^[a-p]{32}$/.test(card.chromeId)),
);
check(
  "kartlar: bilinen eşleme ile tutarlı",
  POPULAR_CARDS.every(
    (card) =>
      !card.chromeId ||
      KNOWN_EXTENSIONS.some((known) => known.id === card.chromeId && known.query === card.query),
  ),
);
check(
  "kartlar: 6 doğrulanmış Chrome kimliği eşlenir",
  POPULAR_CARDS.filter((card) => card.chromeId).length === 6,
  String(POPULAR_CARDS.filter((card) => card.chromeId).length),
);
check(
  "kimlikler: bilinen eklenti listesi tekil",
  KNOWN_EXTENSIONS.length === 6 && new Set(KNOWN_EXTENSIONS.map((item) => item.id)).size === 6,
);

/* ------------------------------ kablolama ------------------------------ */

const panelSrc = read("src", "components", "ExtensionsPanel.tsx");
const toolbarSrc = read("src", "components", "Toolbar.tsx");
const appSrc = read("src", "App.tsx");

check("panel: sayfa eklentisi bandı", panelSrc.includes("data-extension-bridge"));
check("panel: kur düğmesi işaretli", panelSrc.includes("data-bridge-install"));
check("panel: popüler kartlar bölümü", panelSrc.includes("data-popular-cards"));
check("panel: kartlar tıklanabilir", panelSrc.includes("data-popular-card"));
check("panel: yapıştırılan CWS adresi çözülür", panelSrc.includes("chromeStoreInput(text)"));
check("panel: en iyi sonuç seçimi", panelSrc.includes("pickBestHit(hits, chromeTarget)"));

check(
  "araç çubuğu: yapboz köprü vurgusu",
  toolbarSrc.includes("data-extension-bridge-available") && toolbarSrc.includes("extensionBridge"),
);
check("uygulama: köprü hedefi hesaplanır", appSrc.includes("bridgeTarget(activeUrl ?? \"\")"));
check("uygulama: sayfadan kurma işleyicisi", appSrc.includes("handleInstallExtensionFromPage"));
check("uygulama: hızlı kurulum işleyicisi", appSrc.includes("handleQuickInstallExtension"));

/* -------------------- sayfa üstü “Eklenti Köprüsü” şeridi ---------------- */

const storePage = chromeStoreTarget(
  "https://chromewebstore.google.com/detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh",
);
const strip = storePage ? bridgeStrip(storePage) : null;

check("şerit: başlık sabiti", BRIDGE_STRIP_TITLE === "Cracknostu Eklenti Köprüsü", BRIDGE_STRIP_TITLE);
check("şerit: mağaza eklentisi için metin üretilir", Boolean(strip), strip?.detail ?? "yok");
check(
  "şerit: tek tıkla kurulum vurgusu",
  Boolean(strip && strip.detail.includes("tek tıkla") && strip.action === "Açık kaynak sürümünü kur"),
  strip ? `${strip.detail} / ${strip.action}` : "",
);
check("şerit: bilinen ad kullanılır", strip?.name === "Dark Reader", strip?.name ?? "");
check(
  "şerit: kimlik hedefe bağlı ve tekil",
  Boolean(storePage && bridgeKey(storePage) === `store:${storePage.id}` && bridgeKey(storePage) !== bridgeKey(null)),
  storePage ? bridgeKey(storePage) : "",
);

const scriptPage = bridgeTarget("https://greasyfork.org/en/scripts/4511-ornek");
const scriptStrip = scriptPage ? bridgeStrip(scriptPage) : null;
check(
  "şerit: betik sayfasında doğrudan kurulum",
  Boolean(scriptStrip && scriptStrip.action === "Betiği kur" && scriptStrip.key.startsWith("script:")),
  scriptStrip?.action ?? "",
);

// Şerit bileşeni + App kablolaması
const stripComponent = read("src", "components", "ExtensionBridgeStrip.tsx");
const appSource = read("src", "App.tsx");
check("şerit bileşeni var", stripComponent.includes("data-bridge-strip"));
check("şerit ince ve kapatılabilir", stripComponent.includes("onDismiss") && stripComponent.includes("aria-label=\"Eklenti köprüsü şeridini kapat\""));
check("şerit kurulum düğmesi taşır", stripComponent.includes("data-bridge-install"));
check("şerit App'e bağlı", appSource.includes("<ExtensionBridgeStrip") && appSource.includes("handleInstallFromBridge"));
check(
  "şerit yalnızca hedef varken ve kapatılmadıysa görünür",
  appSource.includes("!bridgeDismissed.includes(bridgeKey(extensionBridge))"),
);

/* -------------------------------- özet --------------------------------- */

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
