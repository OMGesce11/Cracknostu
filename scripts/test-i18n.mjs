/**
 * 25 dilli i18n sözleşmesi.
 *
 * - Uygulama sözlükleri: anahtar eşitliği, dil algılama, yer tutucu, RTL.
 * - Site: gerçek `site/i18n.js` jsdom'da çalıştırılır; dil değişimi DOM'a
 *   yansır, `localStorage` kalıcıdır ve seçicide 25 dil aranabilir.
 *
 *   node scripts/test-i18n.mjs
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const cache = join(root, "node_modules", ".cache", "cracknostu-i18n");
const bundlePath = join(cache, "i18n-bundle.mjs");

await mkdir(cache, { recursive: true });
await build({
  entryPoints: [join(root, "src/i18n/index.tsx")],
  outfile: bundlePath,
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  logLevel: "silent",
});
const i18n = await import(pathToFileURL(bundlePath).href);
const require = createRequire(import.meta.url);

/* Uygulama tarafı: gerçek React ağacında dil seçici + sağlayıcı. */
const harnessSource = join(cache, "harness.tsx");
await writeFile(harnessSource, `
import React from "react";
import { I18nProvider, useI18n } from "../../../src/i18n";
import { LanguagePicker } from "../../../src/components/LanguagePicker";

function Probe() {
  const { language, t } = useI18n();
  return <span data-probe>{language}:{t("app.back")}</span>;
}

export function Harness() {
  return (
    <I18nProvider>
      <LanguagePicker />
      <Probe />
    </I18nProvider>
  );
}
`);
const harnessBundle = join(cache, "harness-bundle.cjs");
await build({
  entryPoints: [harnessSource],
  outfile: harnessBundle,
  bundle: true,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react-dom/client", "react/jsx-runtime"],
  logLevel: "silent",
});

const EXPECTED = [
  "tr", "en", "de", "fr", "es", "ru", "ar", "ja", "ko", "zh",
  "pt", "it", "az", "hi", "id", "pl", "uk", "nl", "sv", "no",
  "fi", "el", "fa", "vi", "th",
];

test("25 dil kaydı ve yön bilgisi tam", () => {
  assert.deepEqual(i18n.LANGUAGES.map((item) => item.code), EXPECTED);
  assert.equal(i18n.LANGUAGES.length, 25);
  assert.equal(i18n.isRtlLanguage("ar"), true);
  assert.equal(i18n.isRtlLanguage("fa"), true);
  assert.equal(i18n.isRtlLanguage("tr"), false);
});

test("her sözlük Türkçe kaynakla aynı anahtar kümesine sahip", () => {
  const base = Object.keys(i18n.DICTIONARIES.tr).sort();
  assert.ok(base.length >= 140, `Türkçe sözlük çok küçük: ${base.length}`);
  for (const code of EXPECTED) {
    assert.deepEqual(Object.keys(i18n.DICTIONARIES[code]).sort(), base, `${code} anahtar kümesi farklı`);
  }
});

test("her dilde vitrin başlığı gerçekten çevrilmiş", () => {
  const tr = i18n.translate("tr", "site.hero.title");
  for (const code of EXPECTED) {
    const value = i18n.translate(code, "site.hero.title");
    assert.ok(value && value !== "site.hero.title", `${code} anahtarı boş`);
    if (code !== "tr") assert.notEqual(value, tr, `${code} Türkçe metne düşüyor`);
  }
});

test("gezinme ve dil başlıkları her dilde sözlükten gelir", () => {
  const keys = ["app.homePage", "app.newTab", "app.offlineVault", "app.tabStatus", "settings.languageTitle", "tabStatus.ramGlobal"];
  assert.deepEqual(keys.slice(0, 5).map((key) => i18n.translate("tr", key)), ["Ana Sayfa", "Yeni sekme", "Çevrimdışı Kasa", "Sekme Durumu", "Dil"]);
  for (const code of EXPECTED) for (const key of keys) {
    assert.notEqual(i18n.translate(code, key), key, `${code}: ${key}`);
    const source = readFileSync(join(root, "src/i18n/locales", `${code}.ts`), "utf8");
    const declaration = source.indexOf(`"${key}"`);
    assert.ok(declaration > source.indexOf("...en"), `${code}: ${key} eksik veya İngilizce tarafından eziliyor`);
  }
});

test("yer tutucular korunur ve doldurulur", () => {
  const rendered = i18n.translate("tr", "toolbar.blockedRequests", { count: 7 });
  assert.match(rendered, /7/);
  assert.doesNotMatch(rendered, /\{count\}/);
  assert.equal(i18n.translate("tr", "olmayan.anahtar"), "olmayan.anahtar");
});

test("dil algılama: kayıt → tarayıcı → bölge → İngilizce", () => {
  const storage = (value) => ({ getItem: (key) => (key === i18n.LANGUAGE_STORAGE_KEY ? value : null) });
  assert.equal(i18n.detectLanguage({ language: "en-US", languages: ["en-US"] }, storage("fr")), "fr");
  assert.equal(i18n.detectLanguage({ language: "tr-TR", languages: ["tr-TR"] }, null), "tr");
  assert.equal(i18n.detectLanguage({ language: "de-AT", languages: ["de-AT", "en"] }, null), "de");
  assert.equal(i18n.detectLanguage({ language: "nb-NO", languages: ["nb-NO"] }, null), "no");
  assert.equal(i18n.detectLanguage({ language: "zh-Hans-CN", languages: [] }, null), "zh");
  assert.equal(i18n.detectLanguage({ language: "pt-BR", languages: [] }, null), "pt");
  assert.equal(i18n.detectLanguage({ language: "xx-YY", languages: [] }, null), "en");
  assert.equal(i18n.normalizeLanguage("tr_TR"), "tr");
  assert.equal(i18n.normalizeLanguage("unknown"), null);
});

const siteHtml = readFileSync(join(root, "site/index.html"), "utf8");
const siteI18n = readFileSync(join(root, "site/i18n.js"), "utf8");
const cleanHtml = siteHtml
  .replace(/<link[^>]*>/g, "")
  .replace(/<script[\s\S]*?<\/script>/g, "");

function bootSite() {
  const dom = new JSDOM(cleanHtml, {
    url: "https://cracknostu.example/",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  dom.window.eval(siteI18n);
  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded"));
  return dom;
}

test("site: i18n yüklenir, seçici 25 dili listeler", () => {
  const dom = bootSite();
  const { document } = dom.window;
  assert.ok(dom.window.CracknostuI18n, "CracknostuI18n köprüsü yok");
  assert.equal(dom.window.CracknostuI18n.languages.length, 25);
  assert.ok(document.querySelector("[data-lang-picker]"), "üst çubukta seçici yok");
  assert.equal(document.querySelectorAll("[data-lang-code]").length, 25);
  dom.window.close();
});

test("site: dil değişimi DOM metnini, lang/dir ve localStorage'ı güncelle", () => {
  const dom = bootSite();
  const { document, localStorage } = dom.window;
  const api = dom.window.CracknostuI18n;

  api.setLanguage("de");
  assert.equal(document.documentElement.lang, "de");
  assert.equal(localStorage.getItem("cracknostu.site.language.v1"), "de");
  assert.equal(document.querySelector("#hero-title").textContent.trim(), "Cracknostu — Du solltest privat sein.");
  assert.equal(document.querySelector('[data-i18n="site.nav.features"]').textContent.trim(), "Funktionen");

  api.setLanguage("ar");
  assert.equal(document.documentElement.dir, "rtl");
  assert.match(document.querySelector("#hero-title").textContent, /Cracknostu/);
  assert.equal(document.querySelector('[data-i18n="site.nav.features"]').textContent.trim(), "الميزات");

  api.setLanguage("tr");
  assert.equal(document.documentElement.dir, "ltr");
  assert.equal(document.querySelector("#hero-title").textContent.trim(), "Cracknostu — Gizli olmalısın.");
  dom.window.close();
});

test("site: seçim sonraki açılışta kalıcı, arama listeyi daraltır", () => {
  const dom = new JSDOM(cleanHtml, {
    url: "https://cracknostu.example/",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  dom.window.localStorage.setItem("cracknostu.site.language.v1", "ja");
  dom.window.eval(siteI18n);
  dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded"));
  assert.equal(dom.window.document.documentElement.lang, "ja");
  assert.equal(dom.window.document.querySelector("#hero-title").textContent.trim(), "Cracknostu — プライベートであれ。");

  const input = dom.window.document.querySelector("[data-lang-search]");
  input.value = "deutsch";
  input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  const visible = [...dom.window.document.querySelectorAll("[data-lang-code]")];
  assert.equal(visible.length, 1);
  assert.equal(visible[0].getAttribute("data-lang-code"), "de");
  dom.window.close();
});

test("site: tüm 25 dilde vitrin başlığı Türkçeden farklı", () => {
  const dom = bootSite();
  const api = dom.window.CracknostuI18n;
  api.setLanguage("tr");
  const tr = api.t("site.hero.title");
  for (const code of EXPECTED) {
    api.setLanguage(code);
    const value = api.t("site.hero.title");
    assert.ok(value, `${code} boş`);
    if (code !== "tr") assert.notEqual(value, tr, `${code} Türkçeye düşüyor`);
  }
  dom.window.close();
});

test("uygulama: seçici tıklanınca arayüz anında değişir ve kalıcı olur", async () => {
  const dom = new JSDOM("<!doctype html><html><body><div id=\"root\"></div></body></html>", {
    url: "https://cracknostu.test/",
    pretendToBeVisual: true,
  });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Node = dom.window.Node;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  const React = require("react");
  const { createRoot } = require("react-dom/client");
  const { Harness } = require(harnessBundle);
  const root = createRoot(document.getElementById("root"));
  await React.act(async () => {
    root.render(React.createElement(Harness));
  });

  const probe = () => document.querySelector("[data-probe]")?.textContent;
  assert.match(probe(), /^(tr|en):/);

  const toggle = document.querySelector("[data-language-picker] > button");
  await React.act(async () => {
    toggle.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
  const panel = document.querySelector("[data-language-panel]");
  assert.equal(panel.style.position, "fixed");
  assert.ok(parseFloat(panel.style.left) >= 16);
  assert.ok(parseFloat(panel.style.left) + parseFloat(panel.style.width) <= window.innerWidth - 16);
  const option = document.querySelector('[data-language-option="de"]');
  assert.ok(option, "Almanca seçeneği yok");
  await React.act(async () => {
    option.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });

  assert.equal(probe(), "de:Zurück");
  assert.equal(document.documentElement.lang, "de");
  assert.equal(dom.window.localStorage.getItem("cracknostu.language.v1"), "de");
  await React.act(async () => window.dispatchEvent(new window.StorageEvent("storage", { key: i18n.LANGUAGE_STORAGE_KEY, newValue: "tr" })));
  assert.equal(probe(), "tr:Geri");
  toggle.getBoundingClientRect = () => ({ left: window.innerWidth - 20, top: 10, bottom: 30, right: window.innerWidth, width: 20, height: 20 });
  // Root geometry controls alignment; simulate a narrow right edge as well.
  toggle.parentElement.getBoundingClientRect = toggle.getBoundingClientRect;
  await React.act(async () => toggle.click());
  const rightPanel = document.querySelector("[data-language-panel]");
  assert.ok(parseFloat(rightPanel.style.left) >= 16);
  assert.ok(parseFloat(rightPanel.style.left) + parseFloat(rightPanel.style.width) <= window.innerWidth - 16);
  await React.act(async () => root.unmount());
  dom.window.close();
});

test("önbellek: site v17 ve i18n.js bağlı", () => {
  assert.match(siteHtml, /href="style\.css\?v=17"/);
  assert.match(siteHtml, /src="i18n\.js\?v=17"/);
  for (const file of ["scenes.js", "app.js", "showcase.js", "cobrowse.js"]) {
    assert.ok(siteHtml.includes(`${file}?v=17`), `${file} v17 değil`);
  }
  assert.doesNotMatch(siteHtml, /\?v=14/);
});

after(async () => {
  await rm(cache, { recursive: true, force: true });
});
