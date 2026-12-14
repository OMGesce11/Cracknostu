import assert from "node:assert/strict";
import { test } from "node:test";
import {
  APPEARANCE_OPTION_COUNT,
  APPEARANCE_OPTIONS,
  APPEARANCE_TAB_COUNTS,
  appearanceVars,
  appearanceExtraCss,
  DEFAULT_APPEARANCE,
  FONT_OPTIONS,
  fontStack,
  normalizeAppearance,
  packColors,
  RANGES,
  THEME_PACKS,
  themePack,
  withPack,
} from "./appearance.ts";

test("100'ün üzerinde kişiselleştirme seçeneği var", () => {
  assert.ok(APPEARANCE_OPTION_COUNT > 100, `sayaç: ${APPEARANCE_OPTION_COUNT}`);
  assert.ok(APPEARANCE_TAB_COUNTS.themes >= 25, `tema sekmesi: ${APPEARANCE_TAB_COUNTS.themes}`);
  assert.ok(APPEARANCE_TAB_COUNTS.type >= 20, `tipografi sekmesi: ${APPEARANCE_TAB_COUNTS.type}`);
  assert.ok(APPEARANCE_TAB_COUNTS.background >= 25, `arka plan sekmesi: ${APPEARANCE_TAB_COUNTS.background}`);
  assert.ok(APPEARANCE_TAB_COUNTS.ui >= 30, `arayüz sekmesi: ${APPEARANCE_TAB_COUNTS.ui}`);
  const total = Object.values(APPEARANCE_TAB_COUNTS).reduce((sum, value) => sum + value, 0);
  assert.equal(total, APPEARANCE_OPTION_COUNT, "sekme toplamı kataloğa eşit");
  assert.equal(APPEARANCE_OPTIONS.length, APPEARANCE_OPTION_COUNT);
  assert.equal(new Set(APPEARANCE_OPTIONS).size, APPEARANCE_OPTIONS.length, "kimlikler tekil");
});

test("25+ hazır tema paketi var ve varsayılan orta gökyüzü", () => {
  assert.ok(THEME_PACKS.length >= 25, `paket: ${THEME_PACKS.length}`);
  assert.equal(THEME_PACKS[0].id, "sky");
  assert.equal(DEFAULT_APPEARANCE.themeId, "sky");
  assert.equal(DEFAULT_APPEARANCE.colorWindow.toLowerCase(), "#9ec5ec");

  const ids = new Set(THEME_PACKS.map((pack) => pack.id));
  assert.equal(ids.size, THEME_PACKS.length, "tema kimlikleri tekil");
  for (const pack of THEME_PACKS) {
    assert.ok(pack.label.trim().length > 0, `${pack.id} etiketi boş`);
    assert.match(pack.window, /^#[0-9a-f]{6}$/i);
  }
});

test("tema paketi 10 rengin tamamını üretir", () => {
  const colors = packColors(themePack("ocean"));
  assert.deepEqual(Object.keys(colors).sort(), [
    "colorAccent",
    "colorActiveTab",
    "colorAddressBar",
    "colorBorder",
    "colorContent",
    "colorInactiveTab",
    "colorScrollbar",
    "colorText",
    "colorTextMuted",
    "colorWindow",
  ]);
  for (const value of Object.values(colors)) {
    assert.match(value, /^#[0-9a-f]{6}$/i, `geçersiz renk: ${value}`);
  }
  assert.notEqual(colors.colorActiveTab, colors.colorContent, "aktif sekme ayrışır");
});

test("tema seçimi renkleri birlikte değiştirir", () => {
  const picked = withPack(DEFAULT_APPEARANCE, "terminal");
  assert.equal(picked.themeId, "terminal");
  const pack = packColors(themePack("terminal"));
  assert.deepEqual(
    {
      window: picked.colorWindow,
      content: picked.colorContent,
      accent: picked.colorAccent,
    },
    { window: pack.colorWindow, content: pack.colorContent, accent: pack.colorAccent },
  );
});

test("yazı tipi seçenekleri yığın üretir", () => {
  assert.equal(FONT_OPTIONS.length, 20, "20 yazı tipi ailesi");
  assert.equal(new Set(FONT_OPTIONS.map((font) => font.value)).size, 20);
  assert.ok(fontStack("mono").includes("JetBrains Mono"));
  assert.ok(fontStack("pixel").toLowerCase().includes("silkscreen"));
  assert.equal(fontStack("bilinmeyen" as never), FONT_OPTIONS[0].stack);
});

test("bozuk kayıtlar güvenli varsayılana döner", () => {
  const normalized = normalizeAppearance({
    themeId: "olmayan-tema",
    colorWindow: "beyaz",
    colorAccent: "#123456",
    fontSize: 99,
    lineHeight: -4,
    fontFamily: "comic-sans",
    addressAlign: "sağa",
    density: "ultra",
  });

  assert.equal(normalized.themeId, "sky");
  assert.equal(normalized.colorWindow, DEFAULT_APPEARANCE.colorWindow);
  assert.equal(normalized.colorAccent, "#123456", "geçerli renk korunur");
  assert.equal(normalized.fontSize, RANGES.fontSize[1], "üst sınıra kırpılır");
  assert.equal(normalized.lineHeight, RANGES.lineHeight[0], "alt sınıra kırpılır");
  assert.equal(normalized.fontFamily, "inter");
  assert.equal(normalized.addressAlign, "left");
  assert.equal(normalized.density, "comfortable");
});

test("CSS değişkenleri 50+ ayarı yansıtır", () => {
  const vars = appearanceVars({
    ...DEFAULT_APPEARANCE,
    radius: 24,
    sidebarWidth: 260,
    tabHeight: 40,
    addressBarHeight: 44,
    blur: 18,
    surfaceOpacity: 0.7,
    animationSpeed: 1.6,
    borderWidth: 2,
    iconStroke: 2,
    fontSize: 16,
    letterSpacing: 0.02,
    lineHeight: 1.6,
    addressAlign: "center",
    homeMaxWidth: 700,
    iconSize: 18,
    focusRing: 3,
    scrollbarWidth: 10,
    textTransform: "uppercase",
  });

  assert.equal(vars["--radius-2xl"], "26px", "yuvarlaklık türetilir");
  assert.equal(vars["--radius-sm"], "12px");
  assert.equal(vars["--cn-sidebar-w"], "260px");
  assert.equal(vars["--cn-tab-h"], "40px");
  assert.equal(vars["--cn-address-h"], "44px");
  assert.equal(vars["--cn-blur"], "18px");
  assert.equal(vars["--cn-anim"], "1.6");
  assert.equal(vars["--cn-border"], "2px");
  assert.equal(vars["--cn-stroke"], "2");
  assert.equal(vars["--cn-tracking"], "0.02em");
  assert.equal(vars["--cn-leading"], "1.6");
  assert.equal(vars["--cn-address-align"], "center");
  assert.equal(vars["--cn-home-max"], "700px");
  assert.equal(vars["--cn-icon"], "18px");
  assert.equal(vars["--cn-ring"], "3px");
  assert.equal(vars["--cn-scrollbar"], "10px");
  assert.equal(vars["--cn-transform"], "uppercase");
  assert.ok(Number(vars["--cn-text"]) > 1, "16px, 13,5px tabana göre büyütür");
  assert.match(vars["--color-surface"], /^rgba\(/, "saydamlık rgba üretir");
});

test("saydamlık azaldıkça yüzey alfa değeri düşer", () => {
  const opaque = appearanceVars({ ...DEFAULT_APPEARANCE, surfaceOpacity: 1 })["--color-surface"];
  const translucent = appearanceVars({ ...DEFAULT_APPEARANCE, surfaceOpacity: 0.5 })["--color-surface"];
  assert.match(opaque, /, 1\)$/);
  assert.match(translucent, /, 0\.5\)$/);
});

test("varsayılan görünümde yuvarlaklık 16px, sekme 32px", () => {
  const vars = appearanceVars(DEFAULT_APPEARANCE);
  assert.equal(vars["--radius-xl"], "16px");
  assert.equal(vars["--radius-2xl"], "18px");
  assert.equal(vars["--cn-tab-h"], "32px");
  assert.equal(vars["--cn-text"], "1", "varsayılan ölçek 1");
});

test("ANI imleç kareleri normalize edilir ve seçili role bağlı kalır", () => {
  const first = "data:image/png;base64,AAAA", second = "data:image/png;base64,AQAB";
  const configured = normalizeAppearance({ cursorRoles: { wait: first }, cursorAnimations: { wait: { frames: [first, second], delays: [17, 20000] } } });
  assert.deepEqual(configured.cursorAnimations.wait, { frames: [first, second], delays: [17, 20000] });
  const restored = normalizeAppearance(JSON.parse(JSON.stringify(configured)));
  assert.deepEqual(restored.cursorAnimations.wait, configured.cursorAnimations.wait);
  assert.deepEqual(normalizeAppearance({ cursorRoles: { wait: second }, cursorAnimations: configured.cursorAnimations }).cursorAnimations, {});
});

test("Tek ANI tüm durumlara uygulanırken animasyon kalıcıdır ve eski roller temiz kalır", () => {
  const first = "data:image/x-icon;base64,AAAA", second = "data:image/x-icon;base64,AQAB";
  const appearance = normalizeAppearance({ cursorFile: first, cursorRoles: {}, cursorAnimations: { default: { frames: [first, second], delays: [50, 100] } } });
  assert.deepEqual(appearance.cursorRoles, {});
  const css = appearanceExtraCss(appearance);
  assert.match(css, /html, body, \*, a, button, input, textarea, select/);
  assert.ok(css.includes(first));
  assert.deepEqual(appearance.cursorAnimations.default, { frames: [first, second], delays: [50, 100] });
  assert.deepEqual(normalizeAppearance(JSON.parse(JSON.stringify(appearance))).cursorAnimations, appearance.cursorAnimations);
  assert.deepEqual(normalizeAppearance({ ...appearance, cursorFile: second }).cursorAnimations, {});
});
