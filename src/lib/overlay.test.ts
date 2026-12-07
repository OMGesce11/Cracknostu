import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAnyOverlayOpen,
  openOverlays,
  overlayInset,
  OVERLAY_DEFAULT_SHIFT,
  OVERLAY_EDGE_GAP,
  OVERLAY_MIN_VISIBLE,
  overlayState,
  setOverlay,
  setOverlayBottom,
  subscribeOverlays,
  type OverlayState,
} from "./overlay.ts";

const state = (patch: Partial<OverlayState>): OverlayState => ({
  open: false,
  hide: false,
  bottom: 0,
  ...patch,
});

test("katman açılınca ve kapanınca durum değişir", () => {
  assert.equal(isAnyOverlayOpen(), false);

  setOverlay("menu", true);
  assert.equal(isAnyOverlayOpen(), true);
  assert.deepEqual(openOverlays(), ["menu"]);

  setOverlay("menu", false);
  assert.equal(isAnyOverlayOpen(), false);
  assert.deepEqual(openOverlays(), []);
});

test("aynı kimlik iki kez açılırsa sayaç şişmez", () => {
  setOverlay("menu", true);
  setOverlay("menu", true);
  setOverlay("shield", true);
  assert.deepEqual(openOverlays().sort(), ["menu", "shield"]);

  setOverlay("menu", false);
  assert.equal(isAnyOverlayOpen(), true, "shield hâlâ açık");

  setOverlay("shield", false);
  assert.equal(isAnyOverlayOpen(), false);
});

test("dinleyiciler yalnızca durum değişince haber verilir", () => {
  let calls = 0;
  const unsubscribe = subscribeOverlays(() => {
    calls += 1;
  });

  setOverlay("a", true);
  assert.equal(calls, 1);

  // Aynı yönde ikinci katman: durum (kapalı → açık) değişmedi, bildirim yok.
  setOverlay("b", true);
  assert.equal(calls, 1);

  setOverlay("a", false);
  assert.equal(calls, 1);

  setOverlay("b", false);
  assert.equal(calls, 2);

  unsubscribe();
  setOverlay("c", true);
  assert.equal(calls, 2);
  setOverlay("c", false);
});

test("menü yokken kaydırma yok", () => {
  assert.equal(overlayInset(state({}), 100, 600), 0);
});

test("ölçülen menü alt kenarı kadar kaydırılır", () => {
  // İçerik 100'de başlıyor, menü 340'ta bitiyor → 240 + nefes payı.
  const inset = overlayInset(state({ open: true, bottom: 340 }), 100, 600);
  assert.equal(inset, 340 - 100 + OVERLAY_EDGE_GAP);
  assert.equal(overlayState().bottom, 0, "ölçüm yokken durum temiz");
});

test("ölçüm yoksa varsayılan kaydırma uygulanır", () => {
  assert.equal(overlayInset(state({ open: true, bottom: 0 }), 100, 600), OVERLAY_DEFAULT_SHIFT);
});

test("tam ekran modal açıkken kaydırma yok (webview gizlenir)", () => {
  assert.equal(overlayInset(state({ open: true, hide: true, bottom: 900 }), 100, 600), 0);
});

test("sayfadan en az OVERLAY_MIN_VISIBLE kadar yer kalır", () => {
  const inset = overlayInset(state({ open: true, bottom: 2000 }), 100, 600);
  assert.equal(inset, 600 - OVERLAY_MIN_VISIBLE);

  // Çok kısa alanda kaydırma sıfıra iner.
  assert.equal(overlayInset(state({ open: true, bottom: 2000 }), 0, 80), 0);
});

test("içerik alanının üstünde kalan menü kaydırma istemez", () => {
  // Menü içerik alanı başlamadan bitiyor (ör. sekme şeridi menüsü).
  assert.equal(overlayInset(state({ open: true, bottom: 40 }), 100, 600), 0);
});

test("birden çok katmanda en alttaki menü kazanır", () => {
  setOverlay("toolbar-menu", true, { bottom: 300 });
  setOverlay("extensions-store", true, { bottom: 620 });

  assert.equal(overlayState().bottom, 620);
  assert.equal(overlayInset(overlayState(), 100, 900), 620 - 100 + OVERLAY_EDGE_GAP);

  setOverlay("extensions-store", false);
  assert.equal(overlayState().bottom, 300);

  setOverlay("toolbar-menu", false);
  assert.equal(overlayState().bottom, 0);
  assert.equal(isAnyOverlayOpen(), false);
});

test("setOverlayBottom yalnızca kayıtlı katmanı günceller", () => {
  setOverlay("panel", true);
  setOverlayBottom("panel", 480);
  assert.equal(overlayState().bottom, 480);

  setOverlayBottom("panel", Number.NaN);
  assert.equal(overlayState().bottom, 0, "geçersiz ölçüm sıfıra düşer");

  setOverlayBottom("olmayan", 300);
  assert.equal(overlayState().bottom, 0, "kayıtsız kimlik yok sayılır");

  setOverlay("panel", false);
  assert.equal(overlayState().bottom, 0);
});

test("gizleme isteyen katman durumu ayrı raporlanır", () => {
  setOverlay("preferences", true, { hide: true });
  assert.equal(overlayState().hide, true);
  assert.equal(isAnyOverlayOpen(), true);

  setOverlay("preferences", false);
  assert.equal(overlayState().hide, false);
});
