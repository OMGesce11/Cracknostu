/**
 * Dinamik siteler + pencere başlığı düzeltmelerinin **sözleşme testi**.
 *
 * Üç regresyonu kilitler:
 *
 *  1. **Turbo ağ güvenliği** — YouTube'un içerik/medya API'leri
 *     (`youtubei.googleapis.com`, `googlevideo.com`, `ytimg.com`, `ggpht.com`,
 *     `gstatic.com`) hiçbir koşulda engellenmemeli; yanıt boyutu nedeniyle
 *     istek **reddedilmemeli** (eski davranış iskelette takılmaya yol
 *     açıyordu); JavaScript önbelleğe alınmamalı.
 *  2. **Kurtarma ekranı yanlış alarmı** — içerik üretmiş (iskelet hâlinde
 *     çalışan) bir sayfaya 10 sn sonra kurtarma ekranı basılmamalı; hem sayfa
 *     betiğinde hem Rust gözcüsünde içerik denetimi olmalı.
 *  3. **Şifreli DNS (DoH)** — varsayılan “Sistem Varsayılanı (Kapalı)”;
 *     WebKit ağ yığınına bayrak eklenmemeli.
 *  4. **Üst orta tarih çakışması** — tarih yüzen saatin parçası değil, araç
 *     çubuğunun içinde sağa hizalı bir etiket.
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
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

/* ------------------------------------------------------------------ */
/* 1 · Turbo: dinamik siteleri kırmayan ağ katmanı                     */
/* ------------------------------------------------------------------ */

const turboJs = read("src-tauri", "scripts", "turbo.js");
const recoveryJs = read("src-tauri", "scripts", "recovery.js");
const shieldGuard = read("src-tauri", "scripts", "shield_guard.js");

check("turbo: korunan alan adı listesi", /var PROTECTED_HOSTS = \[/.test(turboJs));
for (const host of [
  "youtube.com",
  "youtube-nocookie.com",
  "youtu.be",
  "ytimg.com",
  "ggpht.com",
  "googlevideo.com",
  "googleapis.com",
  "gstatic.com",
  "googleusercontent.com",
]) {
  check(`turbo: asla engellenmez — ${host}`, turboJs.includes(`"${host}"`));
}
check(
  "turbo: engel kararı korunan listeyi önce denetler",
  /function shouldBlock\(value\) \{[\s\S]{0,600}protectedHost\(raw\)\) return false;/.test(turboJs),
);
check(
  "turbo: yol desenleri yalnızca üçüncü taraf isteklerde",
  /if \(sameSite\(raw\)\) return false;/.test(turboJs),
);
check(
  "turbo: yanıt boyutu nedeniyle istek reddedilmez",
  !/content-length[\s\S]{0,160}Promise\.reject/.test(turboJs),
  "eski `length > MAX_BYTES → reject` davranışı kaldırılmalı",
);
check("turbo: güvenli fetch sarmalayıcı", /function safeFetch\(input, init\)/.test(turboJs));
check("turbo: önbellek hatası ağa düşer", /\.catch\(function \(\) \{\s*return null;\s*\}\)/.test(turboJs));
const cacheLine = turboJs.match(/var CACHEABLE_RE = .*;/);
check("turbo: önbellek deseni var", Boolean(cacheLine));
check(
  "turbo: JavaScript önbelleğe alınmaz",
  Boolean(cacheLine) && !/\bjs\b|\bmjs\b/.test(cacheLine[0]),
  cacheLine ? cacheLine[0] : "yok",
);
check("turbo: MIME düzeltmesi", /function mimeOf\(url, declared\)/.test(turboJs));
check("turbo: ikili güvenli önbellek okuması", /response\.arrayBuffer\(\)/.test(turboJs));
check("turbo: DOM temizliği korumalı", /function cleanDom\(\) \{[\s\S]{0,400}try \{/.test(turboJs));
check(
  "turbo: gövde try/catch ile korunur",
  /\/\* Turbo bir aksaklıkta kendini kapatır/.test(turboJs),
);

/* ------------------------------------------------------------------ */
/* 2 · Kurtarma: yanlış alarm yok                                      */
/* ------------------------------------------------------------------ */

check("kurtarma: içerik denetimi", /function hasContent\(\)/.test(recoveryJs));
check(
  "kurtarma: içerik varsa zaman aşımı ekranı açılmaz",
  /var loadTimer = window\.setTimeout\(function \(\) \{[\s\S]{0,260}if \(hasContent\(\)\) return;/.test(
    recoveryJs,
  ),
);
check(
  "kurtarma: 5xx yalnızca kısa hata sayfalarında",
  /if \(!isTitle && body\.trim\(\)\.length > 900\) return "";/.test(recoveryJs),
);
check(
  "kurtarma: algılama hataları yutulur",
  /\/\* algılama başarısız: sayfaya dokunulmaz \*\//.test(recoveryJs),
);
check("kurtarma: gövde try/catch", /kurtarma ekranı hatası sayfayı engellemez/.test(recoveryJs));

const turboRs = read("src-tauri", "src", "turbo.rs");
check("Rust gözcü: sayfa canlı mı denetimi", /fn page_alive\(/.test(turboRs));
check(
  "Rust gözcü: kurtarmadan önce içerik denetimi",
  /if page_alive\(&app, &label\)\.await \{\s*return;/.test(turboRs),
);
check(
  "Rust gözcü: canlılık ölçümü asenkron (block_on yok)",
  /async fn page_alive\(app: &AppHandle, label: &str\) -> bool/.test(turboRs) &&
    !/block_on\(/.test(turboRs),
);
check(
  "Rust gözcü: hazır belge kurtarma gerektirmez",
  /ready == "complete" \|\| length >= 160/.test(turboRs),
);

/* ------------------------------------------------------------------ */
/* 3 · Kalkan: korunan liste hem Rust hem sayfa tarafında              */
/* ------------------------------------------------------------------ */

const shieldRs = read("src-tauri", "src", "shield.rs");
check("Kalkan: PROTECTED_HOSTS", /pub const PROTECTED_HOSTS: &\[&str\] = &\[/.test(shieldRs));
check("Kalkan: korunan denetimi engel listesinden önce", /if host\.is_empty\(\) \|\| is_protected\(&host\)/.test(shieldRs));
check("Kalkan: betiğe korunan liste gömülür", /\.replace\("__CN_PROTECTED__", &protected\)/.test(shieldRs));
check("Kalkan betiği: yer tutucu", shieldGuard.includes("__CN_PROTECTED__"));
check("Kalkan betiği: isProtected", /function isProtected\(host\)/.test(shieldGuard));
check(
  "Kalkan betiği: korunan host engellenmez",
  /if \(isProtected\(host\)\) return false;/.test(shieldGuard),
);

/* Ağ yığınına bayrak/ortam değişkeni eklenmemeli */
const rustSources = fs
  .readdirSync(path.join(root, "src-tauri", "src"))
  .filter((name) => name.endsWith(".rs"))
  .map((name) => read("src-tauri", "src", name))
  .join("\n");

check("Rust: WebKit ortam bayrağı yok", !/WEBKIT_[A-Z_]+\s*,\s*"/.test(rustSources));
check("Rust: DNS bayrağı zorlanmıyor", !/--dns|dns-over-https|force_doh/i.test(rustSources));

/* ------------------------------------------------------------------ */
/* 4 · DoH: varsayılan kapalı                                          */
/* ------------------------------------------------------------------ */

const dohEntry = path.join(root, "node_modules", ".cache-doh-entry.ts");
fs.writeFileSync(
  dohEntry,
  [
    'export { DEFAULT_DOH, DOH_PRESETS, dohEndpoint, dohLabel, normalizeDoh } from "../src/lib/doh";',
  ].join("\n"),
);

const dohBundle = await build({
  entryPoints: [dohEntry],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  logLevel: "silent",
});

const dohFile = path.join(root, "node_modules", ".cache-doh.cjs");
fs.writeFileSync(dohFile, dohBundle.outputFiles[0].text);
const doh = require(dohFile);

check("DoH: varsayılan kimlik sistem", doh.DEFAULT_DOH.id === "system");
check("DoH: varsayılan uç nokta yok (kapalı)", doh.dohEndpoint(doh.DEFAULT_DOH) === "");
check(
  "DoH: etiket 'Sistem Varsayılanı (Kapalı)'",
  doh.dohLabel(doh.DEFAULT_DOH) === "Sistem Varsayılanı (Kapalı)",
);
check(
  "DoH: bozuk kayıt sisteme döner",
  doh.normalizeDoh({ id: "bilinmeyen" }).id === "system",
);
check(
  "DoH: ön ayarlar listesinde kapatma seçeneği var",
  doh.DOH_PRESETS[0].id === "system" && doh.DOH_PRESETS[0].label.includes("Kapalı"),
);

const securePanel = read("src", "components", "SecurePanel.tsx");
check("DoH paneli: bayrak eklenmediği yazılı", /hiçbir bayrak\/ortam değişkeni eklenmez/.test(securePanel));

/* ------------------------------------------------------------------ */
/* 5 · Tarih: araç çubuğunda, yüzen saatte değil                       */
/* ------------------------------------------------------------------ */

const clock = read("src", "components", "Clock.tsx");
const toolbar = read("src", "components", "Toolbar.tsx");
const toolbarDate = read("src", "components", "ToolbarDate.tsx");

check("Saat: tarih satırı kaldırıldı", !clock.includes("dateFormatter"));
check("Saat: yalnızca saat/saniye", /twoDigits\(now\.getHours\(\)\)/.test(clock));
check("Araç çubuğu: tarih etiketi kullanılır", /<ToolbarDate/.test(toolbar));
check("Araç çubuğu: tarih bileşeni içe aktarılır", /from "\.\/ToolbarDate"/.test(toolbar));
check("Tarih: veri işareti", toolbarDate.includes("data-toolbar-date"));
check("Tarih: dar pencerede gizli", /lg:inline-flex/.test(toolbarDate));
check("Tarih: dakikada bir tazelenir", /60_000/.test(toolbarDate));

const dateEntry = path.join(root, "node_modules", ".cache-toolbar-date.tsx");
fs.writeFileSync(
  dateEntry,
  'export { ToolbarDate } from "../src/components/ToolbarDate";',
);

const dateBundle = await build({
  entryPoints: [dateEntry],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"],
  logLevel: "silent",
});

const dateFile = path.join(root, "node_modules", ".cache-toolbar-date.cjs");
fs.writeFileSync(dateFile, dateBundle.outputFiles[0].text);
const { ToolbarDate } = require(dateFile);

const today = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  weekday: "long",
}).format(new Date());

const markup = renderToStaticMarkup(React.createElement(ToolbarDate));
check("Tarih: bugünün tarihi çizilir", markup.includes(today), `${today} ↔ ${markup}`);
check("Tarih: erişilebilir başlık", markup.includes(`title="${today}"`));
check(
  "Tarih: araç çubuğunda sağa hizalı (mr-1)",
  /<ToolbarDate className="mr-1" \/>/.test(toolbar),
);

/* ------------------------------------------------------------------ */
/* Rapor                                                               */
/* ------------------------------------------------------------------ */

let failed = 0;
for (const [ok, name, extra] of results) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${name}${extra && !ok ? ` — ${extra}` : ""}`);
}
console.log(`\n${results.length - failed}/${results.length} kontrol geçti`);
if (failed > 0) {
  console.error(`${failed} kontrol başarısız`);
  process.exit(1);
}
