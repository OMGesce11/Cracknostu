import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveTheme, DEFAULT_THEME, isDark, mix, normalizeTheme } from "./theme.ts";

test("varsayılan palet istenen hex değerleriyle başlar", () => {
  assert.equal(DEFAULT_THEME.background.toUpperCase(), "#9EC5EC");
  assert.equal(DEFAULT_THEME.surface.toUpperCase(), "#DDF0FF");
  assert.equal(DEFAULT_THEME.accent.toUpperCase(), "#1F5EA8");
});

test("türetilen tonlar seçilen renklerle tutarlı", () => {
  const vars = deriveTheme(DEFAULT_THEME);
  assert.equal(vars.canvas.toUpperCase(), "#9EC5EC");
  assert.equal(vars.surface.toUpperCase(), "#DDF0FF");
  assert.ok(vars.content.toUpperCase() !== "#FFFFFF", "içerik zemini beyaz olamaz");
  assert.equal(vars.ink.toUpperCase(), "#0F2942", "açık zeminde metin lacivert olmalı");
});

test("koyu temada metin aydınlanır", () => {
  const vars = deriveTheme({ background: "#24344A", surface: "#33475F", accent: "#7FB2E8" });
  assert.equal(isDark(vars.canvas), true);
  assert.ok(vars.ink.toLowerCase() !== "#0f2942");
});

test("mix iki rengi doğru karıştırır", () => {
  assert.equal(mix("#000000", "#FFFFFF", 0.5).toUpperCase(), "#808080");
  assert.equal(mix("#FF0000", "#00FF00", 0).toUpperCase(), "#FF0000");
  assert.equal(mix("#FF0000", "#00FF00", 1).toUpperCase(), "#00FF00");
});

test("geçersiz tema kaydı varsayılana döner", () => {
  const theme = normalizeTheme({ background: "mavi", surface: 42, accent: "#12ab34" });
  assert.equal(theme.background.toUpperCase(), "#9EC5EC");
  assert.equal(theme.surface.toUpperCase(), "#DDF0FF");
  assert.equal(theme.accent.toUpperCase(), "#12AB34");
});

test("hiçbir türetilen ton saf beyaz üretmez", () => {
  for (const preset of ["#9EC5EC", "#8FC4C4", "#24344A", "#E4CBA6", "#C3B8E8"]) {
    const vars = deriveTheme({ background: preset, surface: preset, accent: preset });
    for (const value of Object.values(vars)) {
      assert.notEqual(value.toUpperCase(), "#FFFFFF");
    }
  }
});
