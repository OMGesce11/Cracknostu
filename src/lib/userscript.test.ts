import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hostMatchesExtension,
  parseUserscript,
  patternToHost,
  scriptNameFromFile,
  scriptNameFromUrl,
} from "./userscript.ts";

const SAMPLE = `// ==UserScript==
// @name         YouTube Sponsor Yok
// @namespace    https://example.com
// @version      1.2
// @description  Sponsor bölümlerini atlar
// @match        *://*.youtube.com/*
// @match        https://youtu.be/*
// @run-at       document-start
// ==/UserScript==

console.log("merhaba");
`;

test("@match kalıpları alan adına indirgenir", () => {
  assert.equal(patternToHost("*://*.youtube.com/*"), "youtube.com");
  assert.equal(patternToHost("https://youtu.be/*"), "youtu.be");
  assert.equal(patternToHost("https://example.com:8443/yol?x=1"), "example.com");
  assert.equal(patternToHost("*"), "*");
  assert.equal(patternToHost("<all_urls>"), "*");
  assert.equal(patternToHost("*://*/*"), "*");
  assert.equal(patternToHost("*foo*"), null);
  assert.equal(patternToHost(""), null);
});

test("başlık bloğu okunur", () => {
  const meta = parseUserscript(SAMPLE, "yedek-ad");
  assert.equal(meta.name, "YouTube Sponsor Yok");
  assert.equal(meta.description, "Sponsor bölümlerini atlar");
  assert.equal(meta.runAt, "document-start");
  assert.deepEqual(meta.matches.sort(), ["youtu.be", "youtube.com"]);
});

test("başlık yoksa yedek ad ve joker eşleşme kullanılır", () => {
  const meta = parseUserscript("alert(1);", "benim-betik");
  assert.equal(meta.name, "benim-betik");
  assert.deepEqual(meta.matches, ["*"]);
});

test("@include de eşleşme sayılır", () => {
  const code = `// ==UserScript==
// @name  Test
// @include https://haber.example.org/*
// ==/UserScript==`;
  const meta = parseUserscript(code, "x");
  assert.deepEqual(meta.matches, ["haber.example.org"]);
});

test("alan adı eşleşmesi Rust kuralıyla aynı", () => {
  assert.equal(hostMatchesExtension(["*"], "ornek.com"), true);
  assert.equal(hostMatchesExtension(["youtube.com"], "m.youtube.com"), true);
  assert.equal(hostMatchesExtension(["youtube.com"], "youtube.com"), true);
  assert.equal(hostMatchesExtension(["youtube.com"], "notyoutube.com"), false);
  assert.equal(hostMatchesExtension(["*.ornek.com"], "api.ornek.com"), true);
  assert.equal(hostMatchesExtension([], "ornek.com"), false);
  assert.equal(hostMatchesExtension(["*"], ""), true);
});

test("ad üretimi URL ve dosya adından çalışır", () => {
  assert.equal(scriptNameFromUrl("https://ornek.com/betikler/temizle.user.js"), "temizle");
  assert.equal(scriptNameFromUrl("https://ornek.com/"), "ornek.com");
  assert.equal(scriptNameFromUrl("gecersiz"), "Userscript");
  assert.equal(scriptNameFromFile("reklam-yok.user.js"), "reklam-yok");
  assert.equal(scriptNameFromFile("kod.js"), "kod");
});
