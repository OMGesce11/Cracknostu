/**
 * Görünüm Stüdyosu — **gerçek** render testi.
 *
 * `AppearanceStudio` bileşeni `react-dom/server` ile HTML'e çevrilir ve
 * kullanıcının istediği 50+ kişiselleştirme seçeneğinin arayüzde gerçekten
 * bulunduğu doğrulanır:
 *
 *  - 20 hazır tema paketi (Orta Gökyüzü…Altın Kum) düğme olarak,
 *  - 10 ayrı renk seçici (`input[type="color"]`),
 *  - yazı tipi, boyut 12–18 px, kalınlık, harf aralığı, satır yüksekliği,
 *    adres çubuğu hizası,
 *  - köşe yuvarlaklığı 0–24 px, kenar çubuğu genişliği, sekme/adres
 *    yüksekliği, buzlu cam, saydamlık, animasyon hızı,
 *  - “53 seçenek” sayacı ve “Varsayılana sıfırla”.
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

const bundle = await build({
  entryPoints: [path.join(root, "src", "components", "AppearanceStudio.tsx")],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"],
  logLevel: "silent",
});

const code = bundle.outputFiles[0].text;
const moduleFile = path.join(root, "node_modules", ".cache-cracknostu-appearance.cjs");
fs.mkdirSync(path.dirname(moduleFile), { recursive: true });
fs.writeFileSync(moduleFile, code);
const { AppearanceStudio } = require(moduleFile);
const appearanceModule = await import(
  `data:text/javascript;base64,${Buffer.from(
    // constants.ts → JS: sadece ihtiyaç duyduğumuz sayılar
    `export const THEME_PACKS = ${JSON.stringify(
      [...code.matchAll(/label:"([^"]+)"/g)].map((m) => m[1]),
    )};`,
  ).toString("base64")}`
);

const noop = () => {};
const DEFAULT = {
  themeId: "sky",
  fontFamily: "inter",
  fontSize: 15,
  fontWeight: 450,
  letterSpacing: 0,
  lineHeight: 1.45,
  addressAlign: "left",
  radius: 16,
  sidebarWidth: 214,
  tabHeight: 32,
  addressBarHeight: 38,
  blur: 10,
  surfaceOpacity: 0.86,
  animationSpeed: 1,
  borderWidth: 1,
  shadowStrength: 0.45,
  headingScale: 1,
  homeMaxWidth: 560,
  iconSize: 16,
  iconStroke: 1.5,
  focusRing: 2,
  scrollbarWidth: 8,
  density: "comfortable",
  textTransform: "none",
  colorWindow: "#9ec5ec",
  colorContent: "#dceaf8",
  colorActiveTab: "#eaf3fc",
  colorInactiveTab: "#cfe2f3",
  colorAddressBar: "#e6f1fb",
  colorText: "#0f2942",
  colorTextMuted: "#4a6b8a",
  colorAccent: "#3f7fbf",
  colorBorder: "#b6d2ee",
  colorScrollbar: "#a8c6e4",
};

const markup = renderToStaticMarkup(
  React.createElement(AppearanceStudio, {
    appearance: DEFAULT,
    onChange: noop,
    onReset: noop,
  }),
);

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
/** Segment grupları: role="group" + aria-label. */
const getGroups = (markup.match(/role="group"/g) || []).length;
if (process.env.DUMP) fs.writeFileSync(process.env.DUMP, markup);

/* 1) Genel */
check("stüdyo kökü işaretli", markup.includes("data-appearance-studio"));
check("seçenek sayacında 53 yazıyor", markup.includes("53 seçenek"), markup.match(/\d+ seçenek/)?.[0] ?? "yok");
check("Varsayılana sıfırla düğmesi var", markup.includes("Varsayılana sıfırla"));

/* 2) Tema paketleri */
const packs = count(/data-theme-pack="/g);
check("20 tema paketi düğmesi var", packs === 20, String(packs));
for (const label of [
  "Orta Gökyüzü",
  "Okyanus Derinliği",
  "Gece Yarısı",
  "Orman Yeşili",
  "Gün Batımı",
  "Lavanta",
  "Retro Terminal",
  "Minimal Gri",
  "Altın Kum",
]) {
  check(`tema paketi arayüzde: ${label}`, markup.includes(label));
}
check("varsayılan paket seçili", /data-theme-pack="sky"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-theme-pack="sky"/.test(markup));

/* 3) Renkler */
const colorInputs = count(/type="color"/g);
check("10 renk seçici var", colorInputs === 10, String(colorInputs));
for (const label of ["Pencere", "İçerik", "Aktif sekme", "Pasif sekme", "Adres çubuğu", "Metin", "İkincil metin", "Vurgu", "Kenarlık", "Kaydırma"]) {
  check(`renk alanı var: ${label}`, markup.includes(`${label} rengi`));
}

/* 4) Tipografi */
for (const font of ["Inter", "JetBrains Mono", "Silkscreen", "Georgia", "Grotesk", "System UI"]) {
  check(`yazı tipi seçeneği: ${font}`, markup.includes(font), "");
}
check("yazı boyutu 12–18 aralığında", JSON.stringify(rangeOf("Yazı boyutu")) === "[12,18]", String(rangeOf("Yazı boyutu")));
check("kalınlık kaydırıcısı var", Boolean(rangeOf("Yazı kalınlığı")), "Yazı kalınlığı");
check("harf aralığı kaydırıcısı var", markup.includes('aria-label="Harf aralığı"'));
check("satır yüksekliği kaydırıcısı var", markup.includes('aria-label="Satır yüksekliği"'));
check("adres çubuğu hizası sol/orta", markup.includes("Adres hizası") && markup.includes("Sol") && markup.includes("Orta"));

/* 5) Şekil / boyut / efekt */
check("köşe yuvarlaklığı 0–24", JSON.stringify(rangeOf("Köşe yuvarlaklığı")) === "[0,24]", String(rangeOf("Köşe yuvarlaklığı")));
check("kenar çubuğu genişliği 180–320", JSON.stringify(rangeOf("Kenar çubuğu")) === "[180,320]", String(rangeOf("Kenar çubuğu")));
check("sekme yüksekliği kaydırıcısı var", markup.includes('aria-label="Sekme yüksekliği"'));
check("adres çubuğu yüksekliği 32–48", JSON.stringify(rangeOf("Adres çubuğu")) === "[32,48]", String(rangeOf("Adres çubuğu")));
check("buzlu cam bulanıklığı kaydırıcısı var", markup.includes('aria-label="Buzlu cam"'));
check("arka plan saydamlığı kaydırıcısı var", markup.includes('aria-label="Saydamlık"'));
check("animasyon hızı kaydırıcısı var", markup.includes('aria-label="Animasyon hızı"'));

/* 6) Toplam kontrol sayısı */
const sliders = sliderTags.length;
const segmented = getGroups;
const total = packs + colorInputs + sliders + segmented;
check("arayüzde 50'den fazla etkileşimli ayar var", total >= 50, `paket ${packs} + renk ${colorInputs} + kaydırıcı ${sliders} + segment ${segmented} = ${total}`);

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
