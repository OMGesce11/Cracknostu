import assert from "node:assert/strict";
import { test } from "node:test";
import {
  backgroundStyles,
  DEFAULT_BACKGROUND,
  DEFAULT_STAGE,
  HOME_STAGE_ITEMS,
  isDefaultStage,
  kindFromFile,
  kindFromUrl,
  moveStageItem,
  normalizeBackground,
  normalizeStage,
  resetStage,
  STAGE_MARGIN,
} from "./homeLayout.ts";
import { createBackgroundStore, createMemoryBackend, BACKGROUND_KEY } from "./mediaStore.ts";

/* ------------------------------ yerleşim ------------------------------ */

test("beş sahne öğesi var", () => {
  assert.deepEqual(
    HOME_STAGE_ITEMS.map((item) => item.id),
    ["logo", "clock", "search", "shortcuts", "console"],
  );
});

test("varsayılan yerleşim ortada ve dikey sıralı", () => {
  for (const item of HOME_STAGE_ITEMS) {
    assert.equal(DEFAULT_STAGE[item.id].x, 50, `${item.label} yatayda ortalı`);
  }
  const ys = HOME_STAGE_ITEMS.map((item) => DEFAULT_STAGE[item.id].y);
  assert.deepEqual([...ys].sort((a, b) => a - b), ys, "öğeler yukarıdan aşağı sıralı");
});

test("öğe taşınır ve sınırlar içinde kalır", () => {
  const moved = moveStageItem(DEFAULT_STAGE, "clock", 88, 12);
  assert.deepEqual(moved.clock, { x: 88, y: 12 });
  assert.deepEqual(moved.logo, DEFAULT_STAGE.logo, "diğer öğeler dokunulmaz");

  // Sınır dışı değerler kenara yapışır.
  const pinned = moveStageItem(DEFAULT_STAGE, "search", -40, 160);
  assert.equal(pinned.search.x, STAGE_MARGIN);
  assert.equal(pinned.search.y, 100 - STAGE_MARGIN);

  // Geçersiz sayı: öğe olduğu yerde kalır.
  const NaNMove = moveStageItem(DEFAULT_STAGE, "logo", Number.NaN, Number.NaN);
  assert.deepEqual(NaNMove.logo, DEFAULT_STAGE.logo);
});

test("bozuk kayıt normalize edilir", () => {
  const layout = normalizeStage({ logo: { x: 12 }, clock: "bozuk", shortcuts: { x: 0, y: 0 } });
  assert.deepEqual(layout.logo, { x: 12, y: DEFAULT_STAGE.logo.y });
  assert.deepEqual(layout.clock, DEFAULT_STAGE.clock);
  assert.deepEqual(layout.shortcuts, { x: STAGE_MARGIN, y: STAGE_MARGIN });
  assert.deepEqual(layout.console, DEFAULT_STAGE.console);
});

test("sıfırla varsayılana döner", () => {
  const custom = moveStageItem(DEFAULT_STAGE, "console", 20, 20);
  assert.equal(isDefaultStage(custom), false);
  const reset = resetStage();
  assert.deepEqual(reset, DEFAULT_STAGE);
  assert.equal(isDefaultStage(reset), true);
});

/* ------------------------------ arka plan ------------------------------ */

test("dosya türü addan ve MIME'dan çıkarılır", () => {
  assert.equal(kindFromFile("klip.mp4"), "video");
  assert.equal(kindFromFile("klip.webm", "video/webm"), "video");
  assert.equal(kindFromFile("animasyon.gif"), "image");
  assert.equal(kindFromFile("foto.avif", "image/avif"), "image");
  assert.equal(kindFromFile("belge.pdf", "application/pdf"), null);
  assert.equal(kindFromFile("video.MP4"), "video", "büyük harf uzantı");
});

test("URL'den tür çıkarılır", () => {
  assert.equal(kindFromUrl("https://ornek.com/klip.mp4?x=1"), "video");
  assert.equal(kindFromUrl("https://ornek.com/animasyon.gif"), "image");
  assert.equal(kindFromUrl("https://ornek.com/foto.jpg#k"), "image");
  assert.equal(kindFromUrl("https://ornek.com/akış"), "image", "uzantısız adres görsel sayılır");
  assert.equal(kindFromUrl("dosya.mp4"), null, "adres değil");
});

test("arka plan kaydı doğrulanır", () => {
  const normalized = normalizeBackground({
    kind: "video",
    source: "url",
    url: "https://ornek.com/a.webm",
    blur: 99,
    dim: -3,
    revision: 2.4,
  });
  assert.equal(normalized.kind, "video");
  assert.equal(normalized.blur, 30, "bulanıklık üst sınırı");
  assert.equal(normalized.dim, 0, "karartma alt sınırı");
  assert.equal(normalized.revision, 2);

  // Tür ile kaynak tutarsızsa kapanır.
  const broken = normalizeBackground({ kind: "video", source: "url", url: "" });
  assert.equal(broken.kind, "none");
  assert.equal(broken.source, "none");

  assert.deepEqual(normalizeBackground(null), DEFAULT_BACKGROUND);
});

test("arka plan stilleri bulanıklık ve karartmayı üretir", () => {
  assert.deepEqual(backgroundStyles({ ...DEFAULT_BACKGROUND, blur: 0, dim: 0.4 }), {
    filter: "none",
    overlay: "rgba(6, 18, 30, 0.4)",
  });
  assert.equal(backgroundStyles({ ...DEFAULT_BACKGROUND, blur: 12 }).filter, "blur(12px)");
});

/* --------------------------- medya deposu --------------------------- */

test("blob kalıcı depoya yazılır, okunur, silinir", async () => {
  const backend = createMemoryBackend();
  const store = createBackgroundStore(backend);
  const blob = new Blob(["video-baytlari"], { type: "video/mp4" });

  assert.equal(await store.load(), null, "başlangıçta boş");

  await store.save(blob);
  const loaded = await store.load();
  assert.ok(loaded, "blob geri geldi");
  assert.equal(await loaded!.text(), "video-baytlari", "içerik bozulmadan saklandı");
  assert.equal(await backend.get(BACKGROUND_KEY), blob, "anahtar sabit");

  await store.clear();
  assert.equal(await store.load(), null);
});

test("boş dosya reddedilir", async () => {
  const store = createBackgroundStore(createMemoryBackend());
  await assert.rejects(() => store.save(new Blob([])), /Dosya boş/);
});
