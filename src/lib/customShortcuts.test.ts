import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_CUSTOM_SHORTCUTS,
  MAX_LABEL_LENGTH,
  addCustomShortcut,
  combinedShortcuts,
  makeShortcutId,
  normalizeCustomShortcuts,
  normalizeShortcutUrl,
  removeCustomShortcut,
  shortcutDomain,
  updateCustomShortcut,
  type CustomShortcut,
} from "./customShortcuts.ts";
import { SHORTCUTS } from "../data/shortcuts.ts";

test("adres: şema yoksa https:// eklenir", () => {
  assert.equal(normalizeShortcutUrl("example.com"), "https://example.com/");
  assert.equal(normalizeShortcutUrl("www.example.com/yol"), "https://www.example.com/yol");
  assert.equal(normalizeShortcutUrl("http://example.com"), "http://example.com/");
});

test("adres: geçersiz ve tehlikeli girdiler reddedilir", () => {
  assert.equal(normalizeShortcutUrl(""), null);
  assert.equal(normalizeShortcutUrl("   "), null);
  assert.equal(normalizeShortcutUrl("javascript:alert(1)"), null);
  assert.equal(normalizeShortcutUrl("file:///etc/passwd"), null);
  assert.equal(normalizeShortcutUrl("sadecekelime"), null);
  assert.equal(normalizeShortcutUrl("https://"), null);
  assert.equal(normalizeShortcutUrl("https://localhost:1420/"), "https://localhost:1420/");
});

test("alan adı: www kırpılır", () => {
  assert.equal(shortcutDomain("https://www.youtube.com/feed"), "youtube.com");
  assert.equal(shortcutDomain("https://github.com"), "github.com");
  assert.equal(shortcutDomain("bozuk"), "");
});

test("ekleme: etiket boşsa alan adı kullanılır", () => {
  const first = addCustomShortcut([], "", "ornek.com", "cs-1");
  assert.equal(first.ok, true);
  assert.equal(first.list.length, 1);
  assert.equal(first.list[0].label, "ornek.com");
  assert.equal(first.list[0].domain, "ornek.com");
  assert.equal(first.list[0].id, "cs-1");
});

test("ekleme: etiket 24 karaktere kırpılır", () => {
  const result = addCustomShortcut([], "x".repeat(60), "ornek.com");
  assert.equal(result.ok, true);
  assert.equal(result.list[0].label.length, MAX_LABEL_LENGTH);
});

test("ekleme: aynı adres ikinci kez eklenmez", () => {
  const first = addCustomShortcut([], "Örnek", "https://ornek.com/");
  const second = addCustomShortcut(first.list, "Örnek 2", "ornek.com");
  assert.equal(second.ok, false);
  assert.match(second.error ?? "", /zaten/);
  assert.equal(second.list.length, 1);
});

test("ekleme: geçersiz adres hata döndürür", () => {
  const result = addCustomShortcut([], "Kötü", "javascript:alert(1)");
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /Geçerli/);
});

test("ekleme: 24 kayıt sınırı", () => {
  let list: CustomShortcut[] = [];
  for (let index = 0; index < MAX_CUSTOM_SHORTCUTS; index += 1) {
    const step = addCustomShortcut(list, `Site ${index}`, `https://site${index}.example`);
    assert.equal(step.ok, true);
    list = step.list;
  }
  const overflow = addCustomShortcut(list, "Fazla", "https://fazla.example");
  assert.equal(overflow.ok, false);
  assert.match(overflow.error ?? "", /En çok/);
  assert.equal(list.length, MAX_CUSTOM_SHORTCUTS);
});

test("düzenleme: etiket ve adres güncellenir", () => {
  const { list } = addCustomShortcut([], "Eski", "https://eski.example", "cs-a");
  const renamed = updateCustomShortcut(list, "cs-a", { label: "Yeni" });
  assert.equal(renamed.ok, true);
  assert.equal(renamed.list[0].label, "Yeni");

  const moved = updateCustomShortcut(renamed.list, "cs-a", { url: "https://yeni.example" });
  assert.equal(moved.ok, true);
  assert.equal(moved.list[0].url, "https://yeni.example/");
  assert.equal(moved.list[0].domain, "yeni.example");
});

test("düzenleme: ada çakışma ve geçersiz adres reddedilir", () => {
  const one = addCustomShortcut([], "A", "https://a.example", "cs-a");
  const both = addCustomShortcut(one.list, "B", "https://b.example", "cs-b");
  const conflict = updateCustomShortcut(both.list, "cs-b", { url: "a.example" });
  assert.equal(conflict.ok, false);
  assert.match(conflict.error ?? "", /zaten/);

  const invalid = updateCustomShortcut(both.list, "cs-b", { url: "ftp://x" });
  assert.equal(invalid.ok, false);

  const missing = updateCustomShortcut(both.list, "yok", { label: "C" });
  assert.equal(missing.ok, false);
});

test("silme: yalnızca hedef kayıt çıkar", () => {
  const one = addCustomShortcut([], "A", "https://a.example", "cs-a");
  const both = addCustomShortcut(one.list, "B", "https://b.example", "cs-b");
  const rest = removeCustomShortcut(both.list, "cs-a");
  assert.equal(rest.length, 1);
  assert.equal(rest[0].id, "cs-b");
});

test("kayıt onarımı: bozuk, tekrarlı ve sınırsız girdiler", () => {
  const repaired = normalizeCustomShortcuts([
    { id: "a", label: "Bir", url: "https://one.example" },
    { id: "a", label: "Tekrar", url: "one.example" },
    { label: "", url: "javascript:alert(1)" },
    "metin",
    null,
    { url: "iki.example" },
  ]);
  assert.equal(repaired.length, 2);
  assert.equal(repaired[0].url, "https://one.example/");
  assert.equal(repaired[1].url, "https://iki.example/");
  assert.equal(repaired[1].label, "iki.example");
  assert.equal(normalizeCustomShortcuts("bozuk").length, 0);
});

test("birleştirme: hazır + özel, tekrarlar gizlenir", () => {
  const { list } = addCustomShortcut([], "Blog", "https://blog.example", "cs-blog");
  const combined = combinedShortcuts(SHORTCUTS, list);
  assert.equal(combined.length, SHORTCUTS.length + 1);
  assert.equal(combined[0].label, "YouTube");
  assert.equal(combined[combined.length - 1].custom, true);

  // Hazır kısayolla aynı adres eklenirse listede **tekrar gösterilmez**.
  const duplicate = addCustomShortcut([], "YouTube kopya", SHORTCUTS[0].url, "cs-dup");
  assert.equal(duplicate.ok, true);
  assert.equal(combinedShortcuts(SHORTCUTS, duplicate.list).length, SHORTCUTS.length);
});

test("kimlik: her çağrıda benzersiz", () => {
  const ids = new Set(Array.from({ length: 200 }, () => makeShortcutId()));
  assert.ok(ids.size > 190);
});
