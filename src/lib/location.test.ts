import assert from "node:assert/strict";
import { test } from "node:test";

import {
  addHistoryRequest,
  consumeHistoryRequest,
  hasHistoryRequest,
  HISTORY_REQUEST_TTL,
  isFreshSnapshot,
  isSameDocument,
  isTrackableUrl,
  locationAction,
  normalizeLocation,
  resolvePopIndex,
  shouldReplaceDraft,
} from "./location.ts";

test("normalizeLocation: tam yük ayrıştırılır", () => {
  const parsed = normalizeLocation({
    href: "https://www.youtube.com/watch?v=abc",
    mode: "push",
    seq: 4,
    index: 2,
    length: 3,
    doc: "abc12345",
  });
  assert.deepEqual(parsed, {
    href: "https://www.youtube.com/watch?v=abc",
    mode: "push",
    seq: 4,
    index: 2,
    length: 3,
    doc: "abc12345",
  });
});

test("normalizeLocation: bilinmeyen mod 'load'a düşer", () => {
  assert.equal(normalizeLocation({ href: "https://example.com/", mode: "zıpla" })?.mode, "load");
  assert.equal(normalizeLocation({ href: "https://example.com/", mode: "POP" })?.mode, "pop");
});

test("normalizeLocation: bozuk yükler yok sayılır", () => {
  for (const raw of [
    null,
    undefined,
    {},
    { href: "" },
    { href: "   " },
    { href: 42 },
    { href: "about:blank" },
    { href: "chrome-error://chromewebdata/" },
    { href: "vault://localhost/1/index.html" },
    { href: "javascript:alert(1)" },
  ]) {
    assert.equal(normalizeLocation(raw as never), null, `null beklenirdi: ${JSON.stringify(raw)}`);
  }
});

test("normalizeLocation: eksik sayılar güvenli varsayılana düşer", () => {
  const parsed = normalizeLocation({ href: "https://example.com/x" });
  assert.equal(parsed?.seq, 0);
  assert.equal(parsed?.index, -1);
  assert.equal(parsed?.length, -1);
  assert.equal(parsed?.doc, "");
});

test("isFreshSnapshot: aynı belgede sayaç ilerlemeli, yeni belgede her zaman taze", () => {
  assert.equal(isFreshSnapshot(undefined, { doc: "a", seq: 1 }), true);
  assert.equal(isFreshSnapshot({ doc: "a", seq: 3 }, { doc: "a", seq: 3 }), false);
  assert.equal(isFreshSnapshot({ doc: "a", seq: 3 }, { doc: "a", seq: 4 }), true);
  assert.equal(isFreshSnapshot({ doc: "a", seq: 9 }, { doc: "b", seq: 1 }), true);
});

test("isTrackableUrl: yalnızca http(s)", () => {
  assert.equal(isTrackableUrl("https://a.test/"), true);
  assert.equal(isTrackableUrl("http://a.test/"), true);
  assert.equal(isTrackableUrl("about:blank"), false);
  assert.equal(isTrackableUrl(""), false);
  assert.equal(isTrackableUrl(null), false);
  assert.equal(isTrackableUrl("file:///tmp/x.html"), false);
});

test("locationAction: replace/sync ayrımı", () => {
  assert.equal(locationAction("push"), "page-url");
  assert.equal(locationAction("load"), "page-url");
  assert.equal(locationAction("replace"), "replace-url");
  assert.equal(locationAction("pop"), "sync-url");
});

test("resolvePopIndex: geri ve ileri komşuyu bulur", () => {
  const history = ["https://a/", "https://b/", "https://c/"];
  assert.equal(resolvePopIndex(history, 2, "https://b/"), 1);
  assert.equal(resolvePopIndex(history, 1, "https://c/"), 2);
  assert.equal(resolvePopIndex(history, 2, "https://c/"), 2);
});

test("resolvePopIndex: aynı adres birden çok kez geçse de en yakını seçer", () => {
  const history = ["https://a/", "https://b/", "https://a/"];
  assert.equal(resolvePopIndex(history, 2, "https://b/"), 1);
  assert.equal(resolvePopIndex(history, 1, "https://a/"), 0);
  assert.equal(resolvePopIndex(history, 0, "https://b/"), 1);
});

test("resolvePopIndex: bilinmeyen adres -1 döner (yeni girdi)", () => {
  assert.equal(resolvePopIndex(["https://a/"], 0, "https://yeni/"), -1);
  assert.equal(resolvePopIndex([], -1, "https://a/"), -1);
});

test("shouldReplaceDraft: kullanıcı yazarken taslak korunur", () => {
  assert.equal(shouldReplaceDraft("", "https://a/"), true);
  assert.equal(shouldReplaceDraft("https://a/", "https://a/"), true);
  assert.equal(shouldReplaceDraft("https://a/partial", "https://a/"), false);
  assert.equal(shouldReplaceDraft("yazıyorum", null), true);
});

test("isSameDocument: sondaki eğik çizgi farkı aynı belgedir", () => {
  assert.equal(isSameDocument("https://a/x", "https://a/x"), true);
  assert.equal(isSameDocument("https://a/x/", "https://a/x"), true);
  assert.equal(isSameDocument("https://a/x", "https://a/y"), false);
  assert.equal(isSameDocument(null, "https://a/x"), false);
});

test("geçmiş isteği: hızlı çift geri iki adım sayar", () => {
  const first = addHistoryRequest(undefined, 1_000);
  assert.deepEqual(first, { at: 1_000, steps: 1 });
  const second = addHistoryRequest(first, 1_200);
  assert.equal(second.steps, 2);

  const afterFirst = consumeHistoryRequest(second, 1_300);
  assert.equal(afterFirst?.steps, 1);
  assert.equal(consumeHistoryRequest(afterFirst, 1_400), undefined);
});

test("geçmiş isteği: süresi dolan istek yok sayılır", () => {
  const request = addHistoryRequest(undefined, 1_000);
  assert.equal(hasHistoryRequest(request, 1_000 + HISTORY_REQUEST_TTL), false);
  assert.equal(consumeHistoryRequest(request, 1_000 + HISTORY_REQUEST_TTL + 1), undefined);
  assert.equal(addHistoryRequest(request, 1_000 + HISTORY_REQUEST_TTL + 1).steps, 1);
});
