import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAnyOverlayOpen,
  openOverlays,
  overlayState,
  setOverlay,
  subscribeOverlays,
} from "./overlay.ts";

/**
 * Katman kaydı **yalnızca görünürlük** kararı verir.
 *
 * Eski davranış (menü yüksekliği kadar sayfayı aşağı kaydırma) tamamen
 * kaldırıldı: sayfa hiçbir zaman kaydırılmaz, yüksekliği kısaltılmaz. Açık bir
 * katman varsa alt webview gizlenir, kapandığı an geri gelir.
 */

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

test("kapanmamış bir katman kalmadığında durum temizlenir", () => {
  setOverlay("a", true);
  setOverlay("b", true);
  setOverlay("a", false);
  setOverlay("b", false);
  assert.deepEqual(overlayState(), { open: false });
  assert.deepEqual(openOverlays(), []);
});

test("olmayan katmanı kapatmak durumu bozmaz", () => {
  setOverlay("yok", false);
  assert.equal(isAnyOverlayOpen(), false);
});

test("abonelere yalnızca gerçek değişimde haber verilir", () => {
  let calls = 0;
  const off = subscribeOverlays(() => {
    calls += 1;
  });

  setOverlay("menu", true);
  setOverlay("menu", true); // özdeş kayıt: bildirim yok
  setOverlay("menu", false);
  off();

  assert.equal(calls, 2);
});

test("kaydırma/ölçüm yardımcıları kaldırıldı", async () => {
  const overlay = await import("./overlay.ts");
  const keys = Object.keys(overlay);
  for (const removed of ["overlayInset", "setOverlayBottom", "useOverlayPanel"]) {
    assert.equal(keys.includes(removed), false, `kaldırılmalıydı: ${removed}`);
  }
  for (const removed of ["OVERLAY_DEFAULT_SHIFT", "OVERLAY_EDGE_GAP", "OVERLAY_MIN_VISIBLE"]) {
    assert.equal(keys.includes(removed), false, `kaldırılmalıydı: ${removed}`);
  }
});
