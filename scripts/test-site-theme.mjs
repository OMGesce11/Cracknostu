/**
 * Tanıtım sitesinin 18. tur gereksinimlerini doğrular:
 *
 *   1. Gece paleti (tam koyu tema) + cam yüzeyler
 *   2. Yukarıdan aşağıya 100 ms'lik süzülme, hover'da -4px kalkma, yıldızlar
 *   3. Hesap paneli kapsamı: yalnızca CRK kimliği (oda/ses yok)
 *   4. Üç piksel sahne + köşe seçici
 *   5. "hesapsız" yok, başlık/açıklama/CTA/footer metinleri birebir
 *   6. Dört gerçek .mp4 oynatıcı
 *
 *   node scripts/test-site-theme.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const site = (name) => join(here, "..", "site", name);

const html = await readFile(site("index.html"), "utf8");
const css = await readFile(site("style.css"), "utf8");
const app = await readFile(site("app.js"), "utf8");
const scenesSource = await readFile(site("scenes.js"), "utf8");
const cobrowse = await readFile(site("cobrowse.js"), "utf8");

/* ---------------------------------------------------------------- 1. tema */

test("tema: gece paleti tokenları birebir", () => {
  const tokens = [
    ["--bg", "#090c12"],
    ["--surface", "#111827"],
    ["--surface-glass", "rgba(17, 24, 39, 0.78)"],
    ["--border", "#1f2d45"],
    ["--text", "#f1f5f9"],
    ["--muted", "#94a3b8"],
    ["--accent", "#60a5fa"],
    ["--gold", "#f59e0b"],
  ];
  for (const [name, value] of tokens) {
    assert.match(css, new RegExp(`${name}: ${value.replace(/[().]/g, "\\$&")};`), `${name} eksik`);
  }
});

test("tipografi: başlık, gövde, kod ve denetimlerde tek yerel Press Start 2P ailesi", async () => {
  assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic|Silkscreen|JetBrains|Space\+Grotesk|family=Inter/);
  assert.doesNotMatch(css, /Silkscreen|JetBrains|Space Grotesk|Plus Jakarta Sans|font-family:.*(?:Inter|sans-serif)/);
  assert.match(css, /--font-pixel: "Press Start 2P", monospace;/);
  for (const name of ["display", "body", "mono"]) {
    assert.ok(css.includes(`--font-${name}: var(--font-pixel);`), `${name} aynı aileye bağlanmalı`);
  }
  const faces = [...css.matchAll(/@font-face\s*\{([\s\S]*?)\}/g)];
  assert.equal(faces.length, 2);
  for (const face of faces) assert.match(face[1], /font-family: "Press Start 2P"/);
  for (const subset of ["latin", "latin-ext"]) {
    const name = `press-start-2p-${subset}-400-normal.woff2`;
    assert.ok(html.includes(`href="assets/fonts/${name}"`));
    assert.ok(css.includes(`url("assets/fonts/${name}")`));
    const bytes = await readFile(site(`assets/fonts/${name}`));
    assert.equal(bytes.subarray(0, 4).toString(), "wOF2", `${name} geçerli WOFF2 olmalı`);
  }
  assert.match(await readFile(site("assets/fonts/PRESS-START-2P-LICENSE.txt"), "utf8"), /SIL OPEN FONT LICENSE/);
  assert.match(css, /button,\s*input,\s*select,\s*textarea \{\s*font: inherit;/);
  assert.equal((html.match(/class="browser-url"/g) || []).length, 13, "01–13 aynı adres sınıfını kullanmalı");
  assert.doesNotMatch(html, /browser-addr/);
});

test("polish: browser cards and CTA use restrained light and layered depth", () => {
  assert.match(css, /\.browser \{[\s\S]*?inset 0 1px 0 rgba\(219, 234, 254, 0\.06\)/);
  assert.match(css, /\.browser::before \{[\s\S]*?linear-gradient\(/);
  assert.match(css, /\.cta-inner \{[\s\S]*?radial-gradient\(115% 145% at 0% 0%/);
  assert.match(css, /\.cb-card::before \{[\s\S]*?rgba\(191, 219, 254, 0\.24\)/);
});

test("responsive: navigation and media grids fit narrow viewports", () => {
  assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.nav-inner \{[\s\S]*?width: calc\(100% - 24px\)/);
  assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.nav-links \{[\s\S]*?gap: clamp\(5px, 1\.8vw, 8px\)/);
  assert.match(css, /@media \(max-width: 780px\) \{[\s\S]*?\.hero-scenes \{[\s\S]*?flex-wrap: wrap/);
  assert.match(css, /@media \(max-width: 480px\) \{[\s\S]*?\.hero \{[\s\S]*?padding-bottom: 87\.36px/);
  assert.match(css, /@media \(max-width: 640px\) \{[\s\S]*?\.dl-grid,[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

test("tema: açık zemin artıkları kalmadı", () => {
  for (const light of ["#cfe6fa", "#eaf5ff", "#eef8ff", "#b6d5f4", "#ddf0ff", "#fff6e4", "#f7c566"]) {
    assert.equal(css.includes(light), false, `açık renk kaldı: ${light}`);
  }
  assert.equal(/background:\s*var\(--sky\)/.test(css), false, "--sky zemin olarak kullanılmamalı");
});

test("tema: kartlar cam yüzey + blur, panel koyu cam", () => {
  assert.match(css, /\.cta-inner \{[\s\S]*?backdrop-filter: blur\(18px\)/);
  assert.match(css, /\.cb-dialog \{[\s\S]*?background: rgba\(17, 24, 39, 0\.94\)/);
  assert.match(css, /\.cb-dialog \{[\s\S]*?border: 1px solid #2a3c58/);
  assert.match(css, /\.nav \{[\s\S]*?background: rgba\(9, 12, 18, 0\.72\)/);
});

test("tema: tarayıcı çerçevesi hover'da mavi kenar + -4px kalkar", () => {
  assert.match(css, /\.browser:hover,[\s\S]*?transform: translateY\(-4px\)/);
  assert.match(css, /\.cb-card:hover \{[\s\S]*?transform: translateY\(-4px\)/);
});

/* ------------------------------------------------------ 2. hareket / yıldız */

test("hareket: süzülme 100 ms adımlarla, en çok 400 ms gecikme", () => {
  assert.match(app, /Math\.min\(i \* 100, 400\)/);
  assert.match(css, /\[data-reveal\] \{[\s\S]*?transform: translateY\(-26px\)/);
  assert.match(css, /\.hero-logo \{[\s\S]*?animation: float 7s/);
});

test("yıldızlar: tam ekran piksel katmanı çizilir", () => {
  assert.match(html, /<canvas class="site-stars" id="site-stars"/);
  assert.match(css, /\.site-stars \{[\s\S]*?position: fixed/);
  assert.match(app, /const stars = \(\(\) => \{/);
  assert.match(app, /particles\.forEach/);
});

/* ------------------------------------------------------- 3. panel kapsamı */

test("panel: yalnızca kimlik — oda, katılımcı, ses yok", () => {
  for (const removal of [
    'id="cb-setup"',
    'id="cb-live"',
    'id="cb-join"',
    'id="cb-voice"',
    'id="cb-leave"',
    'id="cb-people"',
    'id="cb-room"',
    "Odaya katıl",
    "Sesli sohbete katıl",
    "Katılımcılar",
  ]) {
    assert.equal(html.includes(removal), false, `panelde kalmamalı: ${removal}`);
  }
  assert.match(html, /<h2 id="cb-title"[^>]*>Hesap<\/h2>/);
  assert.match(html, />Hesap\s*</, "üst menü düğmesi 'Hesap' olmalı");
  assert.equal(/Ortak Oturum<\/span>/.test(html), false, "eski düğme etiketi kalmamalı");
});

test("panel: uygulamaya özel özellikler bilgi kutusuyla anlatılır", () => {
  const info =
    "Ortak Tarayıcı Odası (Çoklu İmleç) ve Uçtan Uca Şifreli Sesli Konuşma özellikleri";
  const info2 =
    "yalnızca Cracknostu uygulamasının içinde çalışır. Kimliğini oluşturduktan sonra";
  const info3 = "uygulamaya aktararak arkadaşlarınla kullanabilirsin.";
  assert.ok(html.includes(info), "bilgi kutusu metni eksik");
  assert.ok(html.includes(info2), "bilgi kutusu metni eksik");
  assert.ok(html.includes(info3), "bilgi kutusu metni eksik");
  assert.match(html, /class="cb-info"/);
});

test("kimlik: site istemcisinde oda/PeerJS kodu kalmadı", () => {
  for (const gone of [
    "peerjs.min.js",
    "new Peer(",
    "window.Peer",
    "ROOM_CODE_PATTERN",
    "crk-room-",
    "getUserMedia",
    "RTCPeerConnection",
    "sendControl",
  ]) {
    assert.equal(cobrowse.includes(gone), false, `oda kodu kaldı: ${gone}`);
  }
  assert.match(cobrowse, /window\.CracknostuSite = \{/);
  assert.match(cobrowse, /deriveCodeFromJwk/);
  assert.match(cobrowse, /exportRecoveryKey/);
});

test("vitrin: özellik satırları 01–13 bir kez ve doğru sırada görünür", () => {
  const indexes = [...html.matchAll(/<p class="feature-index">(\d{2})/g)].map((match) => match[1]);
  assert.deepEqual(indexes, ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13"]);
  assert.equal(html.includes("Hem uygulamada hem bu sayfada dene"), false);
});

test("cache: yerel stil ve betikler v17 sürümüyle yüklenir", () => {
  assert.match(html, /<link rel="stylesheet" href="style\.css\?v=17"\s*\/>/);
  for (const file of ["i18n.js", "scenes.js", "app.js", "showcase.js", "cobrowse.js"]) {
    assert.ok(html.includes(`<script src="${file}?v=17" defer></script>`), `${file} v17 bağlantısı eksik`);
  }
});

test("ölçek: hero, indirme, 01–10 ve HAZIRSAN ölçüleri yüzde 16 daha kompakt", () => {
  // Tüm eşleşmeleri denetle: eski değerlerin arkasına eklenmiş mobil/geç
  // kurallar, özellikle .dl-primary ve .cta-type için ölçeği geri büyütmesin.
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const values = (selector, property) => rules
    .filter((rule) => rule[1].split(",").some((entry) => entry.trim() === selector))
    .flatMap((rule) => rule[2].split(";").map((entry) => entry.trim()))
    .filter((entry) => entry.startsWith(`${property}:`))
    .map((entry) => entry.slice(property.length + 1).trim());

  for (const [selector, property, expected] of [
    ["#hero-title", "font-size", ["clamp(15.96px, 2.52vw, 28.56px)"]],
    [".hero-inner", "gap", ["13.44px"]],
    [".hero-lead", "font-size", ["clamp(10.92px, 1.26vw, 13.02px)", "11.76px", "8.4px"]],
    [".typewriter", "font-size", ["clamp(7.56px, 1.218vw, 12.6px)", "clamp(7.98px, 2.436vw, 10.92px)"]],
    [".typewriter", "padding", ["13.44px 16.8px 15.12px", "10.92px 11.76px 12.6px"]],
    [".dl-wrap", "gap", ["11.76px"]],
    [".dl-btn", "padding", ["7.56px 9.24px"]],
    [".dl-btn", "padding-inline", ["6.72px"]],
    [".dl-text strong", "font-size", ["10.5px", "8.4px"]],
    [".dl-text small", "font-size", ["8.82px", "6.72px"]],
    [".dl-primary", "font-size", ["11.76px", "clamp(6.72px, 0.924vw, 9.24px)"]],
    [".dl-primary", "padding", ["12.6px 21.84px"]],
    [".feature", "gap", ["clamp(21.84px, 4.2vw, 62.16px)", "16.8px"]],
    [".feature", "padding", ["clamp(25.2px, 4.2vw, 45.36px) 0"]],
    [".feature-copy", "gap", ["11.76px"]],
    [".feature-copy h3", "font-size", ["clamp(11.76px, 1.386vw, 15.12px)", "clamp(10.08px, 2.856vw, 13.44px)"]],
    [".feature-copy p", "font-size", ["9.24px", "8.4px"]],
    [".feature-list li", "font-size", ["8.4px", "7.56px"]],
    [".cta-inner", "padding", ["clamp(28.56px, 4.62vw, 55.44px) clamp(16.8px, 3.36vw, 47.04px)"]],
    [".cta-type", "font-size", ["clamp(7.56px, 1.092vw, 10.92px)"]],
    [".cta-type", "padding", ["11.76px 15.12px"]],
    [".cta-lead", "font-size", ["10.08px", "9.24px"]],
  ]) {
    assert.deepEqual(values(selector, property), expected, `${selector} / ${property}`);
  }
});

test("hero: başlık saf beyaz ve tam gölgeyle vignette üzerinde okunaklı", () => {
  assert.match(css, /#hero-title \{[\s\S]*?background: none;[\s\S]*?color: #ffffff;[\s\S]*?-webkit-text-fill-color: #ffffff;[\s\S]*?text-shadow: 0 3px 0 #090C12, 0 0 20px rgba\(9, 12, 18, 0\.95\)/);
  assert.match(css, /\.hero-veil \{[\s\S]*?radial-gradient\(ellipse at center/);
  assert.match(html, /class="brand-name">Cracknostu<\/span>/);
  assert.match(css, /\.brand-name \{[\s\S]*?font-family: var\(--font-pixel\)/);
});

test("daktilo: kısaltma öncesi dört özgün çift harfi harfine ve doğru sırada korunur", () => {
  const block = app.match(/const SLOGANS = \[([\s\S]*?)\n  \];/)[1];
  const actual = [...block.matchAll(/\{ a: "([^"]+)", b: "([^"]+)" \}/g)].map((m) => [m[1], m[2]]);
  // 4b073ce^:site/app.js — kısaltma öncesi kullanıcı metinleri.
  assert.deepEqual(actual, [
    ["[özgür] olmalısın neden mi", "çünkü [özgürlük] senin hakkın"],
    ["[gizli] olmalısın neden mi", "çünkü [gizlilik] senin hakkın"],
    ["[sınır tanımaz] olmalısın neden mi", "çünkü [hız] senin hakkın"],
    ["[kontrol sahibi] olmalısın neden mi", "çünkü [internet] senin hakkın"],
  ]);
  assert.doesNotMatch(app, /\[kontrol\] sende|gezintin senin|keşfet özgürce/);
  assert.match(css, /\.tw-line \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere/s);
  for (const rule of css.matchAll(/\.(?:tw-line|typewriter) \{([^}]*)\}/g)) {
    assert.doesNotMatch(rule[1], /overflow: hidden|text-overflow: clip|white-space: nowrap/, "özgün yazı kesilemez");
  }
});

test("P2P: dosya adı, ölçülen uçuş, ortak ilerleme saati ve yeşil tamamlanma rozeti", () => {
  assert.match(html, /class="p2p-packet-paste">Ctrl\+V/);
  assert.match(html, /class="p2p-packet-name">GECE-YOLCULUGU\.PNG/);
  assert.match(html, /data-p2p-progressbar[\s\S]*?role="progressbar"/);
  assert.match(html, /data-p2p-status role="status" aria-live="polite"/);
  assert.match(html, /data-p2p-badge hidden><i class="pixel-check"/);
  assert.match(html, />✓ <\/span>İNDİRİLDİ/);
  assert.match(app, /p2p\(frame\)/);
  assert.match(app, /sender\.getBoundingClientRect\(\)/);
  assert.match(app, /receiver\.getBoundingClientRect\(\)/);
  assert.match(app, /Math\.floor\(ratio \* 100\)/);
  assert.match(app, /aria-valuenow/);
  assert.match(css, /\.p2p-download-badge\[hidden\] \{[\s\S]*?display: none/);
  assert.doesNotMatch(css, /animation: (?:p2p-fly|p2p-flight|transfer-progress)/, "CSS ikinci bir aktarım saati çalıştırmamalı");
});

test("ortak oda: iki imleç, tıklama halkaları ve JS ile güncellenen üst ekolayzır", () => {
  assert.match(app, /cobrowse\(frame\)/);
  assert.match(app, /\.room-click-ring/);
  assert.match(app, /ring\.style\.opacity/);
  assert.match(app, /bar\.style\.height/);
  assert.match(css, /\.room-cursor i \{[\s\S]*?clip-path: polygon/);
  assert.equal((html.match(/class="room-click-ring /g) || []).length, 2);
  assert.match(html, /class="room-demo-toolbar">\s*<span class="room-voice">/);
  assert.doesNotMatch(css, /animation: cursor-(?:drift|orbit)|animation: voice-wave/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.room-click-ring/);
});

test("vitrin: reveal yay eğrisi ve kart/düğme spotlight imleci izler", () => {
  assert.match(css, /cubic-bezier\(0\.16, 1, 0\.3, 1\)/);
  assert.match(app, /\.browser, \.dl-btn, \.dl-primary, \.nav-session, \.session-cta, \.cb-btn/);
  assert.match(app, /--spot-x/);
  assert.match(css, /\.spotlight-control::before/);
  assert.match(css, /\.dl-btn:active,[\s\S]*?transform: translateY\(-2px\)/);
});

test("sahneler: mevcut sunset, yağmur ve kar animasyonları korunur; katman tekrarı yok", () => {
  assert.match(scenesSource, /function enhanceSunset/);
  assert.match(scenesSource, /clouds\.forEach/);
  assert.match(scenesSource, /function enhanceRain/);
  assert.match(scenesSource, /puddles\.forEach/);
  assert.match(scenesSource, /function enhanceSnow/);
  assert.match(scenesSource, /steam\.forEach/);
});

test("şifre kasası: cihaz sembolleri, mühürlü blok ve üç kayıt tek kez görünür", () => {
  assert.equal((html.match(/data-demo="cipher"/g) || []).length, 1);
  assert.match(html, /cracknostu:\/\/sifre-kasasi/);
  assert.match(html, /“Gizli notum: 1453”/);
  assert.match(html, /data-cipher-symbols/);
  assert.match(html, /AES-256-GCM/);
  for (const name of ["GitHub Hesabı", "Kişisel Notlar", "Yerel Kimlik Anahtarı"]) {
    assert.equal((html.match(new RegExp(name, "g")) || []).length, 1, `${name} yinelenmemeli`);
  }
  assert.match(html, /Mühürlü/);
  assert.match(html, /class="cipher-lock-shackle"/);
  assert.match(app, /cell\.classList\.toggle\("is-encoded"/);
  assert.equal((html.match(/cipher-badge cipher-badge--open/g) || []).length, 2);
  assert.match(app, /cipher\(frame\)/);
  assert.match(css, /\.cipher-live-panel\[data-cipher-stage="sealed"\]/);
});

/* ------------------------------------------------------------- 4. sahneler */

test("sahneler: üç sahne ve köşe seçici birebir etiketli", () => {
  assert.match(
    html,
    /<script src="scenes\.js\?v=17" defer><\/script>\s*<script src="app\.js\?v=17" defer><\/script>\s*<script src="showcase\.js\?v=17" defer><\/script>\s*<script src="cobrowse\.js\?v=17" defer>/,
  );
  assert.match(html, /id="sunset" class="hero-canvas"/);
  assert.match(css, /\.hero-canvas \{[\s\S]*?image-rendering: pixelated/);
  const labels = ["Gün Batımı", "Yağmurlu Çardak", "Karlı Oda"];
  for (const label of labels) {
    assert.ok(html.includes(label), `etiket eksik: ${label}`);
  }
  for (const id of ["sunset", "rain", "snow"]) {
    assert.match(html, new RegExp(`data-scene="${id}"`), `sahne düğmesi eksik: ${id}`);
  }
  assert.match(html, /class="hero-scenes" role="group"/);
});

test("sahneler: modül üç sahneyi de build/frame ile sunar", async () => {
  const mod = await import(pathToFileURL(site("scenes.js")).href);
  // UMD: "type": "module" altında `module.exports` yok, globalThis kullanılır.
  const api = globalThis.CracknostuScenes || mod.default || mod;
  assert.deepEqual(
    api.list.map((item) => item.id),
    ["sunset", "rain", "snow"],
  );
  for (const id of ["sunset", "rain", "snow"]) {
    const scene = api.create(id);
    assert.equal(typeof scene.build, "function", `${id}.build yok`);
    assert.equal(typeof scene.frame, "function", `${id}.frame yok`);
  }
  assert.match(scenesSource, /function rainPavilion/, "yağmur sahnesi eksik");
  assert.match(scenesSource, /function snowWindow/, "kar sahnesi eksik");
  assert.match(scenesSource, /Uzak martılar/);
  assert.match(scenesSource, /const puddles = \[/);
  assert.match(scenesSource, /const pines = \[/);
  assert.match(scenesSource, /Sıcak kupa, kar tutmuş pencere pervazında/);
  assert.match(scenesSource, /facePulse/);
});

/* ---------------------------------------------------------------- 5. metin */

test("metin: 'hesapsız' hiçbir yerde geçmez", async () => {
  const files = ["index.html", "style.css", "app.js", "scenes.js", "cobrowse.js"];
  for (const file of files) {
    const content = await readFile(site(file), "utf8");
    assert.equal(/hesapsız/i.test(content), false, `${file} içinde 'hesapsız' var`);
  }
});

test("metin: başlık, açıklama, footer birebir", () => {
  assert.ok(html.includes("<title>Cracknostu — Gizli olmalısın.</title>"));
  assert.match(html, /<h1 id="hero-title"[^>]*>Cracknostu — Gizli olmalısın\.<\/h1>/);
  assert.ok(
    html.includes(
      "Bulut takibi yok, merkezi sunucu yok; gizli kalman ve özgürce gezmen için tasarlandı.",
    ),
  );
  assert.ok(
    html.includes("Cracknostu — Gizli, sakin ve sınır tanımayan gezinme deneyimi."),
    "footer metni birebir olmalı",
  );
});

test("CTA: üç özgün cümle harfi harfine ve taşmadan döner", () => {
  const block = app.match(/const CTA_LINES = \[([\s\S]*?)\n  \];/)[1];
  const actual = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(actual, [
    "Senin özgürlüğün çok önemli.",
    "Senin mutlu olman çok değerli.",
    "Sınırlarla uğraşma; sınır istemiyorsan burası senin evin gibi hisset.",
  ]);
  assert.match(css, /\.cta-type \{[^}]*overflow-wrap: anywhere/s);
  assert.match(css, /\.cta-type \{[\s\S]*?font-family: var\(--font-pixel\)/);
  assert.match(html, /<span class="cta-caret">\|<\/span>/);
  assert.match(css, /\.cta-caret \{[\s\S]*?animation: blink 1s steps\(1, end\) infinite/);
});

/* --------------------------------------------------------------- 6. videolar */

test("videolar: dört pencere gerçek mp4 oynatıcı", () => {
  for (const index of [1, 2, 3, 4]) {
    const block = new RegExp(`src="videos/demo${index}\\.mp4"\\s+autoplay\\s+loop\\s+muted\\s+playsinline\\s+preload="metadata"`);
    assert.match(html, block, `demo${index}.mp4 oynatıcısı eksik`);
  }
  assert.match(css, /\.demo-video \{[\s\S]*?object-fit: cover/);
  assert.match(app, /frame\.classList\.add\("has-video"\)/);
});

test("vitrin: P2P, ortak oda ve uzantı önizlemeleri içerik ve durumla dolu", () => {
  for (const token of [
    'data-demo="p2p"',
    "GECE-YOLCULUGU.PNG",
    "WebRTC DataChannel",
    'data-demo="cobrowse"',
    "room-cursor--ahmet",
    "room-cursor--zeynep",
    "DTLS-SRTP · Şifreli ses",
    'data-demo="extensions"',
    "uBlock Origin",
    "Dark Reader",
    "236 ince ayar · canlı önizleme",
  ]) {
    assert.ok(html.includes(token), `önizleme ayrıntısı eksik: ${token}`);
  }
  assert.equal(/class="browser-body" style=/.test(html), false, "vitrinlerde satır içi stil kalmamalı");
  assert.match(css, /\.browser\.spotlight-card:hover::after/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.room-cursor/);
  assert.match(app, /querySelectorAll\("\.browser, \.dl-btn, \.dl-primary, \.nav-session, \.session-cta, \.cb-btn"\)/);
  assert.match(app, /event\.pointerType === "touch"/);
});

test("vitrin: 08–10 satırları yt-dlp, Tor ve RAM kartını canlı gösterir", () => {
  for (const token of [
    'data-demo="ytdlp"',
    "1080p MP4",
    "720p MP4",
    "En İyi Ses MP3",
    'data-demo="tor"',
    "🧅 Tor Ağı Aktif",
    "⬇ Tor İndir",
    "127.0.0.1:9050",
    'data-demo="ramtabs"',
    'data-ram-toggle',
    'data-ram-limit',
    'data-demo="media"',
    'data-demo="cursors"',
    'data-demo="shield"',
  ]) {
    assert.ok(html.includes(token), `yeni vitrin ayrıntısı eksik: ${token}`);
  }
  assert.match(css, /\.demo-ytdl \{[\s\S]*?flex-direction: column/);
  assert.match(css, /\.ytdl-download \{[\s\S]*?animation: ytdl-press/);
  assert.match(css, /\.torx-switch \{[\s\S]*?background: #7c3aed/);
  assert.match(css, /\.ram-panel \{/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.ytdl-download/);
});

test("sahneler: önceki piksel katmanı ile kesintisiz geçiş yapılır", () => {
  assert.match(html, /id="sunset-previous" class="hero-canvas hero-canvas--previous"/);
  assert.match(app, /previousCtx\.drawImage\(canvas, 0, 0\)/);
  assert.match(css, /\.hero-canvas--previous\.is-visible \{[\s\S]*?opacity: 1/);
  assert.match(css, /\.hero-canvas\.is-scene-hidden \{[\s\S]*?opacity: 0/);
  assert.match(css, /\.hero-canvas \{[\s\S]*?transition: opacity 760ms var\(--ease-slide\)/);
});

test("piksel kimliği: tek aile, soluk olmayan ve küçülmeyen ortak liste ikonları", () => {
  assert.match(css, /--font-pixel: "Press Start 2P", monospace/);
  assert.doesNotMatch(css, /Silkscreen|JetBrains|Space Grotesk|Plus Jakarta Sans|font-family:.*Inter/);
  assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic/);
  assert.match(css, /\.feature-list \.ico \{[^}]*flex: none;[^}]*opacity: 1;[^}]*stroke-width: 2;/s);
});

test("hero: güneş önündeki başlık ve açıklamada koyu piksel kontrastı", () => {
  assert.match(css, /#hero-title \{[\s\S]*?text-shadow: 0 3px 0 #090C12, 0 0 20px rgba\(9, 12, 18, 0\.95\)/);
  assert.match(css, /\.hero-lead \{[\s\S]*?text-shadow: 0 2px 0 #090c12, 0 0 12px rgba\(9, 12, 18, 0\.98\)/);
  assert.match(css, /\.hero-inner::before \{[\s\S]*?radial-gradient\(ellipse at center, rgba\(9, 12, 18, 0\.58\)/);
});

test("indirme: platform kartları ortalı, satıra saran flex düzeninde", () => {
  assert.match(css, /\.dl-grid,\s*\.dl-wrap--cta \.dl-grid \{[\s\S]*?display: flex;[\s\S]*?flex-wrap: wrap;[\s\S]*?justify-content: center;[\s\S]*?gap: 10\.08px;[\s\S]*?max-width: 1120px;[\s\S]*?margin: 0 auto/);
  assert.match(css, /\.dl-btn \{\s*flex: 1 1 156px;[\s\S]*?min-width: 0/);
});


test("demolar: gizli sekme/ekran dışı/video sırasında durur; eski kare zamanı birikmez", () => {
  assert.match(app, /const animateDemo =/);
  assert.match(app, /inView && pageActive && !document\.hidden/);
  assert.match(app, /lastTime = window\.performance\.now\(\)/);
  assert.match(app, /window\.cancelAnimationFrame\(raf\)/);
  assert.match(app, /document\.addEventListener\("visibilitychange", sync\)/);
  assert.match(app, /window\.addEventListener\("pageshow", show\)/);
});
