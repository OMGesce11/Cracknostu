import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AI_DEFAULT,
  AI_GAP,
  AI_HEADER,
  AI_MAX,
  AI_MIN,
  clampAiWidth,
  clampPaneRect,
  computePaneRects,
  layoutWithAi,
  splitKind,
  SPLIT_GAP,
} from "./split.ts";

const size = { width: 1000, height: 600 };

test("tek panel tüm alanı kaplar", () => {
  const rects = computePaneRects(1, "vertical", 0.5, 0.5, size);
  assert.equal(rects.length, 1);
  assert.deepEqual(rects[0], { x: 0, y: 0, width: 1000, height: 600 });
});

test("dikey bölme: paneller boşluk bırakır ve alanı tamamlar", () => {
  const [left, right] = computePaneRects(2, "vertical", 0.5, 0.5, size);
  assert.equal(left.width + SPLIT_GAP + right.width, 1000);
  assert.equal(left.x, 0);
  assert.equal(right.x, left.width + SPLIT_GAP);
  assert.equal(left.height, 600);
  assert.equal(right.height, 600);
});

test("yatay bölme: üst/alt", () => {
  const [top, bottom] = computePaneRects(2, "horizontal", 0.4, 0.5, size);
  assert.equal(top.height + SPLIT_GAP + bottom.height, 600);
  assert.equal(bottom.y, top.height + SPLIT_GAP);
  assert.equal(top.width, 1000);
});

test("oran sınırlanır (0.2 – 0.8)", () => {
  const narrow = computePaneRects(2, "vertical", 0.02, 0.5, size)[0];
  const wide = computePaneRects(2, "vertical", 0.98, 0.5, size)[0];
  assert.ok(narrow.width >= 190, `çok dar: ${narrow.width}`);
  assert.ok(wide.width <= 810, `çok geniş: ${wide.width}`);
});

test("ızgara: dört hücre, çakışma yok", () => {
  const rects = computePaneRects(4, "vertical", 0.5, 0.5, size);
  assert.equal(rects.length, 4);
  const [a, b, c, d] = rects;
  assert.equal(b.x, a.width + SPLIT_GAP);
  assert.equal(c.y, a.height + SPLIT_GAP);
  assert.equal(d.x, b.x);
  assert.equal(d.y, c.y);
  assert.equal(a.width + SPLIT_GAP + b.width, 1000);
  assert.equal(a.height + SPLIT_GAP + c.height, 600);
});

test("üç panel ızgaranın ilk üç hücresini kullanır", () => {
  const rects = computePaneRects(3, "vertical", 0.6, 0.5, size);
  assert.equal(rects.length, 3);

  const full = computePaneRects(4, "vertical", 0.6, 0.5, size);
  assert.deepEqual(rects, full.slice(0, 3));
});

test("bölme türü panel sayısına göre belirlenir", () => {
  assert.equal(splitKind(1, "vertical"), "single");
  assert.equal(splitKind(2, "vertical"), "vertical");
  assert.equal(splitKind(2, "horizontal"), "horizontal");
  assert.equal(splitKind(3, "vertical"), "grid");
  assert.equal(splitKind(4, "horizontal"), "grid");
});

test("yan panel kapalıyken ana içerik tüm alanı kullanır", () => {
  const layout = layoutWithAi(size, null);
  assert.equal(layout.panel, null);
  assert.deepEqual(layout.main, { width: 1000, height: 600 });
});

test("yan panel açıkken ana içerik panel + boşluk kadar daralır", () => {
  const layout = layoutWithAi(size, AI_DEFAULT);
  assert.ok(layout.panel);
  assert.equal(layout.panel!.width, AI_DEFAULT);
  assert.equal(layout.panel!.x, 1000 - AI_DEFAULT);
  assert.equal(layout.panel!.y, AI_HEADER);
  assert.equal(layout.panel!.height, 600 - AI_HEADER);
  assert.equal(layout.main.width, 1000 - AI_DEFAULT - AI_GAP);
  // İki alan çakışmıyor: ana içeriğin sağ kenarı panelin sol kenarını geçmiyor.
  assert.ok(layout.main.width <= layout.panel!.x - AI_GAP);
});

test("yan panel genişliği sınırlanır", () => {
  assert.equal(clampAiWidth(10, 1000), AI_MIN);
  assert.equal(clampAiWidth(99999, 1600), AI_MAX);
  const narrow = clampAiWidth(AI_DEFAULT, 640);
  assert.ok(narrow >= AI_MIN && narrow <= 640 - AI_GAP - 320, `beklenmeyen genişlik: ${narrow}`);
});

test("dar pencerede panel tamamen kaybolmaz, ana içerik sıfıra inmez", () => {
  const layout = layoutWithAi({ width: 520, height: 400 }, AI_DEFAULT);
  assert.ok(layout.panel!.width >= AI_MIN);
  assert.ok(layout.main.width >= 0);
});

/* ------------------------------------------------------------------ *
 * Alt webview güvenli alan kırpması
 * ------------------------------------------------------------------ */

const CONTENT = { x: 12, y: 96, width: 1176, height: 664 };

test("kırpma: panel araç çubuğunun üzerine çıkamaz", () => {
  // Arayüz eski/yanlış bir y gönderdiğinde (ör. 0) bile panel çubuğun altında başlar.
  const placed = clampPaneRect({ x: 12, y: 0, width: 600, height: 400 }, CONTENT);
  assert.ok(placed);
  assert.equal(placed.y, CONTENT.y);
});

test("kırpma: panel içerik alanının dışına taşamaz", () => {
  const placed = clampPaneRect({ x: 12, y: 96, width: 5000, height: 5000 }, CONTENT);
  assert.ok(placed);
  assert.equal(placed.x, CONTENT.x);
  assert.equal(placed.width, CONTENT.width);
  assert.equal(placed.y + placed.height, CONTENT.y + CONTENT.height);
});

test("kırpma: negatif konum sıfıra çekilir", () => {
  const placed = clampPaneRect({ x: -50, y: -80, width: 300, height: 200 }, CONTENT);
  assert.ok(placed);
  assert.deepEqual(placed, { x: 12, y: 96, width: 300, height: 200 });
});

test("kırpma: sığmayan panel gizlenir", () => {
  assert.equal(clampPaneRect({ x: 12, y: 0, width: 600, height: 40 }, { ...CONTENT, y: 700, height: 1 }), null);
  assert.equal(clampPaneRect({ x: 12, y: 96, width: 1, height: 400 }, CONTENT), null);
});

test("kırpma: geçerli panel aynen korunur", () => {
  const pane = { x: 20, y: 120, width: 800, height: 500 };
  assert.deepEqual(clampPaneRect(pane, CONTENT), pane);
});

test("2/3/5/6/7 panel: yapay üst sınır yok, her panel sığar", () => {
  for (const count of [2, 3, 4, 5, 6, 7, 9]) {
    const rects = computePaneRects(count, "vertical", 0.5, 0.5, size);
    assert.equal(rects.length, count, `${count} panel`);
    for (const rect of rects) {
      assert.ok(rect.width > 0 && rect.height > 0, `${count}: ${JSON.stringify(rect)}`);
      assert.ok(rect.x >= 0 && rect.y >= 0, `${count}: negatif konum`);
      assert.ok(rect.x + rect.width <= size.width + 1, `${count}: sağa taşma`);
      assert.ok(rect.y + rect.height <= size.height + 1, `${count}: alta taşma`);
    }
    const keys = new Set(rects.map((rect) => `${rect.x}:${rect.y}`));
    assert.equal(keys.size, count, `${count}: paneller üst üste binmemeli`);
  }
});

test("5+ panel son satırı boşluk bırakmadan genişliği kullanır", () => {
  const rects = computePaneRects(5, "vertical", 0.5, 0.5, size);
  const last = rects[rects.length - 1];
  assert.equal(last.x + last.width, size.width);
  assert.equal(last.y + last.height, size.height);
});

test("bölme türü: 3+ her zaman ızgara", () => {
  assert.equal(splitKind(5, "vertical"), "grid");
  assert.equal(splitKind(6, "horizontal"), "grid");
});
