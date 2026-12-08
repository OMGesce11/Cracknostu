import assert from "node:assert/strict";
import { test } from "node:test";
import { overlayInset, overlayState, setOverlay } from "./overlay.ts";
import {
  AI_DEFAULT,
  AI_GAP,
  AI_HEADER,
  AI_MAX,
  AI_MIN,
  clampAiWidth,
  clampPaneRect,
  computePaneRects,
  insetPaneRects,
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

test("menü kaydırması panelin üstünü kırpar, alt kenarı korur", () => {
  const rects = computePaneRects(1, "vertical", 0.5, 0.5, { width: 1000, height: 600 });
  const [pane] = insetPaneRects(rects, 200);

  assert.equal(pane.y, 200);
  assert.equal(pane.height, 400);
  assert.equal(pane.y + pane.height, 600, "alt kenar değişmez");
  assert.equal(pane.width, 1000);
});

test("kaydırma sıfır veya geçersizse dikdörtgenler aynen döner", () => {
  const rects = computePaneRects(2, "vertical", 0.5, 0.5, size);
  assert.deepEqual(insetPaneRects(rects, 0), rects);
  assert.deepEqual(insetPaneRects(rects, -40), rects);
  assert.deepEqual(insetPaneRects(rects, Number.NaN), rects);
});

test("yatay bölmede yalnızca üst panel kırpılır", () => {
  const [top, bottom] = insetPaneRects(computePaneRects(2, "horizontal", 0.5, 0.5, size), 120);
  assert.equal(top.y, 120);
  assert.equal(top.height, 296 - 120);
  assert.equal(top.y + top.height, 296, "üst panelin alt kenarı değişmez");
  assert.equal(bottom.y, 304, "alt panelin yeri değişmez");
  assert.equal(bottom.height, 296);
});

test("ızgara: üst satır iki paneli de kırpılır, alt satır dokunulmaz", () => {
  const rects = insetPaneRects(computePaneRects(4, "vertical", 0.5, 0.5, size), 80);
  assert.equal(rects[0].y, 80);
  assert.equal(rects[1].y, 80);
  assert.equal(rects[0].height, 296 - 80);
  assert.equal(rects[2].y, 304);
  assert.equal(rects[2].height, 296);
});

test("şerit panelin tamamını yutarsa en küçük görünür yükseklik bırakılır", () => {
  const [pane] = insetPaneRects(computePaneRects(1, "vertical", 0.5, 0.5, { width: 400, height: 200 }), 260, 40);
  assert.equal(pane.y, 260);
  assert.equal(pane.height, 40);
});

test("menü açıkken sayfa gizlenmez, paneller menünün altına kayar", () => {
  const rect = { y: 60, height: 640 };
  const stage = { width: 1000, height: rect.height };

  // Menü kapalı: tam yükseklik.
  const closedInset = overlayInset(overlayState(), rect.y, rect.height);
  const [closed] = insetPaneRects(
    computePaneRects(1, "vertical", 0.5, 0.5, stage),
    closedInset,
  );
  assert.equal(closedInset, 0);
  assert.deepEqual(closed, { x: 0, y: 0, width: 1000, height: 640 });

  // Menü açık (alt kenar 420): panel 368'den başlar, alt kenar sabit kalır.
  setOverlay("extensions-store", true, { bottom: 420 });
  const openInset = overlayInset(overlayState(), rect.y, rect.height);
  const [open] = insetPaneRects(computePaneRects(1, "vertical", 0.5, 0.5, stage), openInset);
  assert.equal(openInset, 368);
  assert.equal(open.y, 368);
  assert.equal(open.y + open.height, 640, "alt kenar değişmez");
  assert.equal(open.width, 1000, "genişlik korunur");

  // Menü kapanınca eski tam yüksekliğe döner.
  setOverlay("extensions-store", false);
  const backInset = overlayInset(overlayState(), rect.y, rect.height);
  const [back] = insetPaneRects(computePaneRects(1, "vertical", 0.5, 0.5, stage), backInset);
  assert.equal(backInset, 0);
  assert.deepEqual(back, closed);
});

test("ayarlar modalı açıkken kaydırma yok (webview gizlenir)", () => {
  setOverlay("preferences", true, { hide: true });
  assert.equal(overlayInset(overlayState(), 60, 640), 0);
  setOverlay("preferences", false);
});

test("yan panel (Duck.ai) de menü kadar kırpılır", () => {
  const panel = { x: 600, y: 36, width: 394, height: 604 };
  const [clipped] = insetPaneRects([panel], 200);
  assert.equal(clipped.y, 200);
  assert.equal(clipped.y + clipped.height, 640);
  assert.equal(clipped.x, 600);

  // Menü yan panel başlığının altında kalıyorsa panel dokunulmaz.
  const [untouched] = insetPaneRects([panel], 20);
  assert.deepEqual(untouched, panel);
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
