/**
 * Görünüm Stüdyosu — **gerçek** render testi (100+ seçenek).
 *
 * `AppearanceStudio` bileşeni `react-dom/server` ile HTML'e çevrilir ve dört
 * sekmeye yayılan kişiselleştirmenin arayüzde gerçekten bulunduğu doğrulanır:
 *
 *  - **Hazır Temalar** (25+): 26 paket + 10 renk seçici,
 *  - **Tipografi ve Yazı Düzeni** (20+): 20 font ailesi + aralık/kalınlık/gölge,
 *  - **Arka Plan ve Doku** (25+): 12 hazır degrade, 6 desen, 6 doku, video,
 *    karartma/parlaklık/doygunluk,
 *  - **Arayüz, İmleç ve Animasyon** (30+): sekme konumu (4), 12 sayfa geçişi,
 *    35+ kategorili imleç, dosya yükleme, ücretsiz imleç galerisi, özel CSS.
 *
 * Ayrıca katalog (`APPEARANCE_CATALOGUE`) ile arayüzün aynı sayıyı söylediği,
 * `normalizeAppearance`'ın yeni alanları kırptığı ve uygulanan CSS'in
 * (`appearanceVars`, `appearanceExtraCss`) gerçekten üretildiği kontrol edilir.
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const cacheDir = path.join(root, "node_modules", ".cache-cracknostu");
fs.mkdirSync(cacheDir, { recursive: true });

async function bundleModule(entry, name) {
  const output = await build({
    entryPoints: [path.join(root, entry)],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    loader: { ".png": "dataurl" },
    external: ["react", "react-dom", "react/jsx-runtime"],
    logLevel: "silent",
  });
  const file = path.join(cacheDir, `${name}.cjs`);
  fs.writeFileSync(file, output.outputFiles[0].text);
  return require(file);
}

const appearanceLib = await bundleModule("src/lib/appearance.ts", "appearance-lib");
const { AppearanceStudio } = await bundleModule("src/components/AppearanceStudio.tsx", "appearance");
const { CursorStorePanel } = await bundleModule("src/components/CursorStorePanel.tsx", "cursor-store-panel");

const {
  APPEARANCE_CATALOGUE,
  APPEARANCE_OPTION_COUNT,
  APPEARANCE_OPTIONS,
  APPEARANCE_TABS,
  APPEARANCE_TAB_COUNTS,
  BACKGROUND_GRADIENTS,
  CURSOR_CATEGORIES,
  CURSOR_OPTIONS,
  DEFAULT_APPEARANCE,
  FONT_OPTIONS,
  PAGE_TRANSITIONS,
  PATTERN_OPTIONS,
  TEXTURE_OPTIONS,
  THEME_PACKS,
  appearanceExtraCss,
  appearanceVars,
  backgroundLayer,
  cursorCss,
  normalizeAppearance,
} = appearanceLib;

const noop = () => {};
const markup = renderToStaticMarkup(
  React.createElement(AppearanceStudio, {
    appearance: DEFAULT_APPEARANCE,
    onChange: noop,
    onReset: noop,
  }),
);

const storeMarkup = renderToStaticMarkup(React.createElement(CursorStorePanel, { onApply: noop, onApplySingle: noop, onApplyGallery: noop }));
const count = (pattern) => (markup.match(pattern) || []).length;

/** Kaydırıcıları erişilebilir adlarına göre çözer (öznitelik sırasından bağımsız). */
const sliderTags = markup.match(/<input[^>]*type="range"[^>]*>/g) || [];
const sliderByLabel = {};
for (const tag of sliderTags) {
  const label = (tag.match(/aria-label="([^"]+)"/) || [])[1];
  if (label) sliderByLabel[label] = tag;
}
const rangeOf = (label) => {
  const tag = sliderByLabel[label];
  if (!tag) return null;
  const min = parseFloat((tag.match(/min="([^"]+)"/) || [])[1]);
  const max = parseFloat((tag.match(/max="([^"]+)"/) || [])[1]);
  return [min, max];
};
const groups = (markup.match(/role="group"/g) || []).length;
if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, markup);

/* 1) Genel ---------------------------------------------------------- */
check("stüdyo kökü işaretli", markup.includes("data-appearance-studio"));
check("sayaç 100'ün üzerinde", APPEARANCE_OPTION_COUNT > 100, String(APPEARANCE_OPTION_COUNT));
check(
  `sayaç arayüzde ${APPEARANCE_OPTION_COUNT} yazıyor`,
  markup.includes(`${APPEARANCE_OPTION_COUNT} seçenek`),
  markup.match(/\d+ seçenek/)?.[0] ?? "yok",
);
check("Varsayılana sıfırla düğmesi var", markup.includes("Varsayılana sıfırla"));

/* 2) Dört kategori sekmesi ------------------------------------------ */
check("4 sekme var", APPEARANCE_TABS.length === 4, String(APPEARANCE_TABS.length));
check("sekme çubuğu role=tablist", markup.includes('role="tablist"'));
check("4 sekme düğmesi", count(/data-appearance-tab="/g) === 4, String(count(/data-appearance-tab="/g)));
check("4 sekme paneli", count(/data-appearance-panel="/g) === 4, String(count(/data-appearance-panel="/g)));
for (const label of [
  "Hazır Temalar",
  "Tipografi ve Yazı Düzeni",
  "Arka Plan ve Doku",
  "Arayüz, İmleç ve Animasyon",
]) {
  check(`sekme başlığı: ${label}`, markup.includes(label));
}
check("ilk sekme seçili", /role="tab"[^>]*aria-selected="true"|aria-selected="true"[^>]*role="tab"/.test(markup));

/* 3) Sekme başına seçenek sayıları ---------------------------------- */
const tabMinimums = { themes: 25, type: 20, background: 25, ui: 30 };
for (const [tab, minimum] of Object.entries(tabMinimums)) {
  const value = APPEARANCE_TAB_COUNTS[tab];
  check(`${tab} sekmesi ${minimum}+ seçenek`, value >= minimum, String(value));
  check(`${tab} sayacı arayüzde`, markup.includes(`data-tab-count="${tab}"`));
}
const sum = Object.values(APPEARANCE_TAB_COUNTS).reduce((total, value) => total + value, 0);
check("sekme toplamı kataloğa eşit", sum === APPEARANCE_OPTION_COUNT, `${sum} = ${APPEARANCE_OPTION_COUNT}`);
check(
  "katalog kimlikleri benzersiz",
  new Set(APPEARANCE_OPTIONS).size === APPEARANCE_OPTIONS.length,
  `${new Set(APPEARANCE_OPTIONS).size}/${APPEARANCE_OPTIONS.length}`,
);

/* 4) Hazır temalar -------------------------------------------------- */
const packs = count(/data-theme-pack="/g);
check("25+ tema paketi", packs >= 25, String(packs));
for (const label of [
  "Orta Gökyüzü",
  "Okyanus Derinliği",
  "Gece Yarısı",
  "Orman Yeşili",
  "Gün Batımı",
  "Lavanta",
  "Siberpunk",
  "Pastel",
  "Minimalist Beyaz",
  "Kahve",
]) {
  check(`tema paketi arayüzde: ${label}`, markup.includes(label));
}
check("26 paket tanımlı", THEME_PACKS.length === 26, String(THEME_PACKS.length));
check(
  "varsayılan paket seçili",
  /data-theme-pack="sky"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-theme-pack="sky"/.test(markup),
);
const colorInputs = count(/type="color"/g);
check("12 renk seçici (10 renk + parla/desen)", colorInputs === 12, String(colorInputs));
for (const label of ["Pencere", "İçerik", "Aktif sekme", "Pasif sekme", "Adres çubuğu", "Metin", "İkincil metin", "Vurgu", "Kenarlık", "Kaydırma"]) {
  check(`renk alanı var: ${label}`, markup.includes(`${label} rengi`));
}

/* 5) Tipografi ------------------------------------------------------ */
check("20 font ailesi", FONT_OPTIONS.length === 20, String(FONT_OPTIONS.length));
for (const font of ["Inter", "JetBrains Mono", "Silkscreen", "Georgia", "Grotesk", "System UI", "Palatino", "Consolas"]) {
  check(`yazı tipi seçeneği: ${font}`, markup.includes(font));
}
check("yazı boyutu 12–18", JSON.stringify(rangeOf("Yazı boyutu")) === "[12,18]", String(rangeOf("Yazı boyutu")));
check("kalınlık kaydırıcısı", Boolean(rangeOf("Yazı kalınlığı")));
check("harf aralığı kaydırıcısı", Boolean(rangeOf("Harf aralığı")));
check("satır yüksekliği kaydırıcısı", Boolean(rangeOf("Satır yüksekliği")));
check("başlık ölçeği kaydırıcısı", Boolean(rangeOf("Başlık ölçeği")));
check("adres hizası sol/orta", markup.includes("Adres hizası") && markup.includes("Sol") && markup.includes("Orta"));
check("metin gölgesi seçenekleri", markup.includes("Metin gölgesi") && markup.includes("Parlama"));
check("parlama şiddeti kaydırıcısı", Boolean(rangeOf("Parlama şiddeti")));

/* 6) Arka plan ve doku ---------------------------------------------- */
check("12 hazır degrade", BACKGROUND_GRADIENTS.length === 12, String(BACKGROUND_GRADIENTS.length));
check("degrade düğmeleri", count(/data-bg-gradient="/g) === 12, String(count(/data-bg-gradient="/g)));
check("6 desen", PATTERN_OPTIONS.length === 6);
check("6 doku", TEXTURE_OPTIONS.length === 6);
check("desen grubu", markup.includes('aria-label="Arka plan deseni"'));
check("doku grubu", markup.includes('aria-label="Arka plan dokusu"'));
check("arka plan türü (video)", markup.includes('aria-label="Arka plan türü"') && markup.includes("Video"));
check("video adresi alanı", markup.includes('aria-label="Arka plan videosu adresi"'));
check("video yerleşimi", markup.includes('aria-label="Arka plan video yerleşimi"'));
check("degrade açısı 0–360", JSON.stringify(rangeOf("Degrade açısı")) === "[0,360]", String(rangeOf("Degrade açısı")));
check("desen ölçeği kaydırıcısı", Boolean(rangeOf("Desen ölçeği")));
check("desen saydamlığı kaydırıcısı", Boolean(rangeOf("Desen saydamlığı")));
check("doku saydamlığı kaydırıcısı", Boolean(rangeOf("Doku saydamlığı")));
check("karartma kaydırıcısı", Boolean(rangeOf("Karartma")));
check("arka plan bulanıklığı 0–20", JSON.stringify(rangeOf("Arka plan bulanıklığı")) === "[0,20]");
check("parlaklık 60–130", JSON.stringify(rangeOf("Parlaklık")) === "[60,130]");
check("doygunluk 0–160", JSON.stringify(rangeOf("Doygunluk")) === "[0,160]");

/* 7) Arayüz, imleç, animasyon --------------------------------------- */
check("sekme konumu grubu", markup.includes('aria-label="Sekme şeridi konumu"'));
for (const position of ["Üst", "Alt", "Sol", "Sağ"]) {
  check(`sekme konumu: ${position}`, markup.includes(`>${position}<`));
}
check("12 sayfa geçişi", PAGE_TRANSITIONS.length === 12, String(PAGE_TRANSITIONS.length));
check("geçiş düğmeleri", count(/data-page-transition="/g) === 12, String(count(/data-page-transition="/g)));
check("geçiş süresi kaydırıcısı", JSON.stringify(rangeOf("Geçiş süresi")) === "[0.15,1.2]", String(rangeOf("Geçiş süresi")));
check("35+ imleç", CURSOR_OPTIONS.length >= 35, String(CURSOR_OPTIONS.length));
check("imleç kategorileri", CURSOR_CATEGORIES.length >= 9, String(CURSOR_CATEGORIES.length));
check("imleç galerisi mağazaya taşındı", (storeMarkup.match(/data-cursor-id=/g) || []).length === CURSOR_OPTIONS.length && markup.includes("İmleç Mağazasını Aç"));
check("imleç kimlikleri benzersiz", new Set(CURSOR_OPTIONS.map((item) => item.id)).size === CURSOR_OPTIONS.length);
check(
  "imleç görselleri geçerli",
  CURSOR_OPTIONS.every((item) => !item.preview || item.preview.startsWith("data:image/svg+xml")),
);
check("imleç kategori grubu", storeMarkup.includes('aria-label="İmleç kategorileri"'));
check("imleç dosyası yükleme", markup.includes('aria-label="İmleç dosyası yükle"'));
check("ücretsiz imleç galerisi", markup.includes("Ücretsiz İmleç Keşfet"));
check("Sweezy imleç galerisi", markup.includes("aria-label=\"Sweezy imleç galerisi\""));
check("imleç boyu 10–40", JSON.stringify(rangeOf("İmleç boyu")) === "[10,40]");
check("özel imleç alanı", markup.includes('aria-label="Özel imleç adresi"'));
check("özel CSS alanı", markup.includes('aria-label="Özel CSS"'));
check("köşe yuvarlaklığı 0–24", JSON.stringify(rangeOf("Köşe yuvarlaklığı")) === "[0,24]");
check("kenar çubuğu 180–320", JSON.stringify(rangeOf("Kenar çubuğu")) === "[180,320]");
check("adres çubuğu yüksekliği 32–48", JSON.stringify(rangeOf("Adres çubuğu")) === "[32,48]");
check("saydamlık kaydırıcısı", Boolean(rangeOf("Saydamlık")));
check("yoğunluk grubu", markup.includes('aria-label="Yerleşim yoğunluğu"'));

/* 8) Uygulanan CSS -------------------------------------------------- */
const vars = appearanceVars(DEFAULT_APPEARANCE);
check("CSS değişkeni: sekme konumu", vars["--cn-tabpos"] === "top", String(vars["--cn-tabpos"]));
check("CSS değişkeni: geçiş", vars["--cn-transition"] === "0.32s", String(vars["--cn-transition"]));
check("CSS değişkeni: doku", "--cn-bg-texture-opacity" in vars);
// Yeni tipografi köprüsü: iki kök değişken ve !important uygulama kuralı.
check("CSS değişkeni: --font-ui", String(vars["--font-ui"] || "").includes("Inter"), String(vars["--font-ui"]));
check(
  "CSS değişkeni: --font-content aynı aile",
  String(vars["--font-content"] || "") === String(vars["--font-ui"] || ""),
  String(vars["--font-content"]),
);
const cssText = fs.readFileSync(path.join(root, "src", "index.css"), "utf8");
check(
  "index.css: --font-ui/--font-content !important",
  /font-family: var\(--font-ui\) !important/.test(cssText) &&
    /font-family: var\(--font-content\) !important/.test(cssText),
);
const mainTsx = fs.readFileSync(path.join(root, "src", "main.tsx"), "utf8");
for (const family of ["jetbrains-mono", "silkscreen", "space-grotesk", "comic-neue"]) {
  check(`paket font: ${family}`, mainTsx.includes(`@fontsource/${family}/`));
}
for (const stack of FONT_OPTIONS) {
  check(`yığın dolu: ${stack.label}`, Boolean(stack.stack && stack.stack.length > 3));
}
check("CSS değişkeni: imleç", "--cn-cursor-size" in vars);
const extra = appearanceExtraCss({ ...DEFAULT_APPEARANCE, customCss: ".deneme { color: red }" });
check("ek CSS: imleç kuralı", extra.includes("cursor:"));
check("ek CSS: geçiş ana kareleri", extra.includes("@keyframes cn-fade-in"));
check(
  "ek CSS: 11 geçiş ana karesi",
  (extra.match(/@keyframes/g) || []).length === 11,
  String((extra.match(/@keyframes/g) || []).length),
);
check("ek CSS: kullanıcı CSS'i eklenir", extra.includes(".deneme { color: red }"));
check("video katmanı zemini koyu", backgroundLayer({ ...DEFAULT_APPEARANCE, backgroundKind: "video" }).image === "none");
check(
  "degrade katmanı açıyı kullanır",
  backgroundLayer({ ...DEFAULT_APPEARANCE, backgroundAngle: 45 }).image.includes("45deg"),
);
check(
  "desen katmanı rengi kullanır",
  backgroundLayer({ ...DEFAULT_APPEARANCE, backgroundKind: "pattern", backgroundPattern: "dots" }).image.includes("radial-gradient"),
);

/* 9) Normalizasyon -------------------------------------------------- */
const normalized = normalizeAppearance({
  backgroundKind: "hile",
  backgroundAngle: 999,
  pageTransition: "patlama",
  tabPosition: "orta",
  cursorStyle: "lazer",
  customCss: "x".repeat(20000),
  backgroundPatternScale: -5,
  backgroundVideo: 42,
});
check("bozuk arka plan türü varsayılana döner", normalized.backgroundKind === DEFAULT_APPEARANCE.backgroundKind);
check("açı 0–360'a kırpılır", normalized.backgroundAngle === 360, String(normalized.backgroundAngle));
check("bilinmeyen geçiş reddedilir", normalized.pageTransition === DEFAULT_APPEARANCE.pageTransition);
check("bilinmeyen sekme konumu reddedilir", normalized.tabPosition === "top");
check("bilinmeyen imleç reddedilir", normalized.cursorStyle === "default");
const pngCursor = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
const uploaded = normalizeAppearance({ cursorFile: pngCursor, cursorName: "pati.png" });
check("yüklenen imleç korunur", uploaded.cursorFile === pngCursor);
check("yüklenen imleç adı korunur", uploaded.cursorName === "pati.png");
check("cursorCss yüklenen dosyayı kullanır", cursorCss(uploaded).includes(pngCursor));
check(
  "geçersiz imleç dosyası reddedilir",
  normalizeAppearance({ cursorFile: "javascript:alert(1)" }).cursorFile === "",
);
const sizedCursor = cursorCss({ ...DEFAULT_APPEARANCE, cursorStyle: "pixel", cursorSize: 40 });
check("imleç boyu SVG'ye uygulanır", decodeURIComponent(sizedCursor).includes("width='40'"), sizedCursor.slice(0, 60));
check("özel CSS 8000 karaktere kırpılır", normalized.customCss.length === 8000, String(normalized.customCss.length));
check("desen ölçeği 8'e çekilir", normalized.backgroundPatternScale === 8, String(normalized.backgroundPatternScale));
check("sayısal olmayan video adresi varsayılan", normalized.backgroundVideo === "");

/* 10) Etkileşimli kontrol toplamı ----------------------------------- */
const toggles = count(/aria-pressed=/g);
const textFields = count(/type="text"/g) + count(/<textarea/g);
const total = toggles + colorInputs + sliderTags.length + textFields;
check(
  "arayüzde 100'den fazla etkileşimli ayar",
  total > 100,
  `seçenek düğmesi ${toggles} + renk ${colorInputs} + kaydırıcı ${sliderTags.length} + metin ${textFields} = ${total}`,
);
check("en az 30 kaydırıcı", sliderTags.length >= 30, String(sliderTags.length));
check("en az 90 seçenek düğmesi", toggles >= 90, String(toggles));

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
