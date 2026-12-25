import assert from "node:assert/strict";
import { test } from "node:test";

import {
  SLEEP_AFTER_MS,
  SLEEP_MAX_MS,
  SLEEP_MIN_MS,
  SLEEP_SWEEP_MS,
  backgroundFor,
  isSleepableUrl,
  normalizeSleepAfter,
  shouldHibernate,
  sleepAfterLabel,
  exceedsTabRamLimit,
  prioritizeRamMetrics,
  effectiveTabRamLimit,
  normalizeTabRamLimit,
} from "./memory.ts";

const base = {
  url: "https://www.youtube.com/watch?v=abc",
  loading: false,
  sleeping: false,
  active: false,
  visible: false,
  backgroundFor: SLEEP_AFTER_MS,
};

test("eşikler: varsayılan 5 dakika, tarama 30 saniye", () => {
  assert.equal(SLEEP_AFTER_MS, 300_000);
  assert.equal(SLEEP_SWEEP_MS, 30_000);
  assert.equal(SLEEP_MIN_MS, 60_000);
  assert.equal(SLEEP_MAX_MS, 1_800_000);
});

test("uyutulabilir adres: yalnızca http(s)", () => {
  assert.equal(isSleepableUrl("https://a.test/"), true);
  assert.equal(isSleepableUrl("http://a.test/"), true);
  assert.equal(isSleepableUrl("vault://localhost/1/index.html"), false);
  assert.equal(isSleepableUrl("about:blank"), false);
  assert.equal(isSleepableUrl(null), false);
  assert.equal(isSleepableUrl(""), false);
});

test("uyku kararı: eşiği aşan arka plan sekmesi uyutulur", () => {
  assert.equal(shouldHibernate(base), true);
  assert.equal(shouldHibernate({ ...base, backgroundFor: SLEEP_AFTER_MS - 1 }), false);
});

test("uyku kararı: etkin ya da görünür sekme asla uyutulmaz", () => {
  assert.equal(shouldHibernate({ ...base, active: true }), false);
  assert.equal(shouldHibernate({ ...base, visible: true }), false);
});

test("uyku kararı: yüklenen, uyuyan ve ana sayfa sekmeleri atlanır", () => {
  assert.equal(shouldHibernate({ ...base, loading: true }), false);
  assert.equal(shouldHibernate({ ...base, sleeping: true }), false);
  assert.equal(shouldHibernate({ ...base, url: null }), false);
  assert.equal(shouldHibernate({ ...base, url: "vault://localhost/1/index.html" }), false);
});

test("uyku kararı: özel eşik kullanılabilir", () => {
  const context = { ...base, backgroundFor: 90_000 };
  assert.equal(shouldHibernate(context, 60_000), true);
  assert.equal(shouldHibernate(context, 600_000), false);
});

test("eşik normalleştirme: 1 dk – 30 dk aralığına çekilir", () => {
  assert.equal(normalizeSleepAfter(undefined), SLEEP_AFTER_MS);
  assert.equal(normalizeSleepAfter("bozuk"), SLEEP_AFTER_MS);
  assert.equal(normalizeSleepAfter(10_000), SLEEP_MIN_MS);
  assert.equal(normalizeSleepAfter(99_999_999), SLEEP_MAX_MS);
  assert.equal(normalizeSleepAfter(600_000), 600_000);
  // Ondalık değerler en yakın milisaniyeye yuvarlanır.
  assert.equal(normalizeSleepAfter(600_000.4), 600_000);
  assert.equal(normalizeSleepAfter(600_000.7), 600_001);
});

test("etiket: dakika olarak okunur", () => {
  assert.equal(sleepAfterLabel(300_000), "5 dakika");
  assert.equal(sleepAfterLabel(600_000), "10 dakika");
  assert.equal(sleepAfterLabel(1), "1 dakika");
});

test("arka plan süresi: bilinmeyen kayıt 0 sayılır", () => {
  assert.equal(backgroundFor(undefined, 1_000_000), 0);
  assert.equal(backgroundFor(Number.NaN, 1_000_000), 0);
  assert.equal(backgroundFor(1_000, 1_000 + 299_000), 299_000);
  // Saat geri alınırsa negatif süre üretilmez.
  assert.equal(backgroundFor(5_000, 1_000), 0);
});

test("uyutulabilir adres: tek bir siteye özel değil, tüm alan adları", () => {
  for (const url of [
    "https://www.youtube.com/shorts/abc",
    "https://tr.wikipedia.org/wiki/Tarayıcı",
    "https://news.ycombinator.com/item?id=1",
    "https://haberler.com/gundem/1",
    "http://192.168.1.10:8080/panel",
    "https://vimeo.com/12345",
  ]) {
    assert.equal(isSleepableUrl(url), true, url);
    assert.equal(
      shouldHibernate({ ...base, url, backgroundFor: SLEEP_AFTER_MS }),
      true,
      url,
    );
  }
});


test("RAM sınırı: geçerli seçenekler ve görünür/etkin/medya koruması", () => {
  const metric = { memoryMB: 513, audible: false, sleeping: false, visible: false };
  assert.equal(normalizeTabRamLimit("512"), 512);
  assert.equal(normalizeTabRamLimit(300), 0);
  assert.equal(exceedsTabRamLimit(512, base, metric), true);
  assert.equal(exceedsTabRamLimit(0, base, metric), false);
  assert.equal(exceedsTabRamLimit(512, base, { ...metric, memoryMB: 512 }), false);
  assert.equal(exceedsTabRamLimit(512, { ...base, visible: true }, metric), false);
  assert.equal(exceedsTabRamLimit(512, { ...base, active: true }, metric), false);
  assert.equal(exceedsTabRamLimit(512, { ...base, loading: true }, metric), false);
  assert.equal(exceedsTabRamLimit(512, base, { ...metric, visible: true }), false);
  assert.equal(exceedsTabRamLimit(512, base, { ...metric, audible: true }), false);
  assert.equal(exceedsTabRamLimit(512, base, { ...metric, memoryMB: NaN }), false);
});


test("sekme sınırı genel sınırı geçersiz kılar; sıfır özel olarak kapatır", () => {
  assert.equal(effectiveTabRamLimit(512, {}, "a"), 512);
  assert.equal(effectiveTabRamLimit(512, { a: 256 }, "a"), 256);
  assert.equal(effectiveTabRamLimit(512, { a: 0 }, "a"), 0);
  assert.equal(effectiveTabRamLimit(0, { a: 1024 }, "a"), 1024);
  assert.equal(effectiveTabRamLimit(512, { a: 999 }, "a"), 0);
});


test("ortak süreçte önce en eski arka plan sekmesi değerlendirilir", () => {
  const ordered = prioritizeRamMetrics([{label: "new", pid: 7}, {label: "active", pid: 7}, {label: "old", pid: 7}], {old: 100, new: 200});
  assert.deepEqual(ordered.map((item) => item.label), ["old", "new", "active"]);
  assert.equal(exceedsTabRamLimit(256, base, {memoryMB: 700, audible: false, sleeping: false, visible: false}), true);
});
