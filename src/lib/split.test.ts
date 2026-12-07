import assert from "node:assert/strict";
import { test } from "node:test";
import { computePaneRects, splitKind, SPLIT_GAP } from "./split.ts";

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
