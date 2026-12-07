import assert from "node:assert/strict";
import { test } from "node:test";
import { isAnyOverlayOpen, openOverlays, setOverlay, subscribeOverlays } from "./overlay.ts";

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
