import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CHROME_STORE_HOME,
  formatInstalls,
  githubRawUrl,
  greasyforkScriptId,
  greasyforkSearchUrl,
  GREASYFORK_HOME,
  installUrlFromInput,
  isHttpUrl,
  isScriptFileUrl,
  nameFromInstallUrl,
  openUserJsInstallUrl,
  storeSourceLabel,
} from "./store.ts";

test("arama adresi sorguyu kodlar, boş sorgu dizine gider", () => {
  assert.equal(greasyforkSearchUrl("  "), GREASYFORK_HOME);
  assert.equal(greasyforkSearchUrl("dark mode"), `${GREASYFORK_HOME}?q=dark%20mode`);
  assert.equal(greasyforkSearchUrl("reklam & izleyici"), `${GREASYFORK_HOME}?q=reklam%20%26%20izleyici`);
});

test("http kontrolü ve betik dosyası tanıma", () => {
  assert.equal(isHttpUrl("https://greasyfork.org/tr/scripts"), true);
  assert.equal(isHttpUrl("dark mode"), false);
  assert.equal(isHttpUrl("ftp://ornek.com/x.js"), false);

  assert.equal(isScriptFileUrl("https://ornek.com/a.user.js"), true);
  assert.equal(isScriptFileUrl("https://ornek.com/b.js?v=2"), true);
  assert.equal(isScriptFileUrl("https://greasyfork.org/tr/scripts/1234-ad"), false);
});

test("GreasyFork sayfa adresi kurulum adresine çevrilir", () => {
  assert.equal(greasyforkScriptId("https://greasyfork.org/tr/scripts/568942-gartic-io-dark-mode"), "568942");
  assert.equal(greasyforkScriptId("https://www.greasyfork.org/en/scripts/12"), "12");
  assert.equal(greasyforkScriptId("https://greasyfork.org/tr/users/123"), null);

  assert.equal(
    installUrlFromInput("https://greasyfork.org/tr/scripts/568942-gartic-io-dark-mode"),
    "https://greasyfork.org/scripts/568942.user.js",
  );
  // Zaten betik dosyası: olduğu gibi kullanılır.
  assert.equal(
    installUrlFromInput("https://update.greasyfork.org/scripts/1/Ad.user.js"),
    "https://update.greasyfork.org/scripts/1/Ad.user.js",
  );
});

test("OpenUserJS ve GitHub adresleri kurulabilir hâle gelir", () => {
  assert.equal(
    openUserJsInstallUrl("https://openuserjs.org/scripts/ali/GuzeL_Betik"),
    "https://openuserjs.org/install/ali/GuzeL_Betik.user.js",
  );
  assert.equal(
    installUrlFromInput("https://openuserjs.org/scripts/ali/GuzeL_Betik"),
    "https://openuserjs.org/install/ali/GuzeL_Betik.user.js",
  );

  assert.equal(
    githubRawUrl("https://github.com/kullanici/depo/blob/main/scripts/temiz.user.js"),
    "https://raw.githubusercontent.com/kullanici/depo/main/scripts/temiz.user.js",
  );
  assert.equal(
    installUrlFromInput("https://github.com/kullanici/depo/blob/main/scripts/temiz.user.js"),
    "https://raw.githubusercontent.com/kullanici/depo/main/scripts/temiz.user.js",
  );
});

test("düz metin ve alakasız adres kurulum sayılmaz", () => {
  assert.equal(installUrlFromInput("dark mode"), null);
  assert.equal(installUrlFromInput("https://ornek.com/sayfa"), null);
  assert.equal(installUrlFromInput(""), null);
});

test("kurulum adresinden ad tahmini", () => {
  assert.equal(nameFromInstallUrl("https://greasyfork.org/scripts/1234.user.js"), "1234");
  assert.equal(
    nameFromInstallUrl("https://update.greasyfork.org/scripts/9/YouTube_Temiz.user.js"),
    "YouTube Temiz",
  );
});

test("kurulum sayısı kısa yazılır", () => {
  assert.equal(formatInstalls(0), "yeni");
  assert.equal(formatInstalls(37), "37");
  assert.equal(formatInstalls(1234), "1,2 bin");
  assert.equal(formatInstalls(23456), "23 bin");
  assert.equal(formatInstalls(1_500_000), "1,5 Mn");
  assert.equal(formatInstalls(Number.NaN), "yeni");
});

test("mağaza kaynağı etiketi", () => {
  assert.equal(storeSourceLabel("https://greasyfork.org/scripts/1.user.js"), "GreasyFork");
  assert.equal(storeSourceLabel("https://openuserjs.org/install/a/b.user.js"), "OpenUserJS");
  assert.equal(storeSourceLabel("https://raw.githubusercontent.com/a/b/main/x.user.js"), "GitHub");
  assert.equal(storeSourceLabel("https://ornek.com/x.js"), "Açık kaynak");
  assert.equal(CHROME_STORE_HOME.startsWith("https://chromewebstore.google.com"), true);
});
