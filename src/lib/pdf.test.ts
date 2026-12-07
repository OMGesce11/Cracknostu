/**
 * Temiz okuma PDF'i için mantık testleri.
 *
 * Türkçe karakterlerin gömülü fontta gerçekten bulunduğunu, PDF'in geçerli
 * olduğunu ve dosya adının güvenli üretildiğini doğrular.
 *
 * Çalıştırma: npm run test:pdf
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import fontkit from "@pdf-lib/fontkit";
import { PDFDocument } from "pdf-lib";

import type { ReaderArticle } from "./bridge.ts";
import { buildReaderPdf, readerFilename, sanitizeForFont } from "./pdf.ts";

const FONT_DIR = new URL("../../public/fonts/", import.meta.url);

const REGULAR = new Uint8Array(await readFile(new URL("reader-regular.ttf", FONT_DIR)));
const BOLD = new Uint8Array(await readFile(new URL("reader-bold.ttf", FONT_DIR)));

const ARTICLE: ReaderArticle = {
  ok: true,
  title: "Isparta’da göl kıyısında sakin bir sabah · Deneme",
  site: "ornek-haber.com",
  byline: "Ayşe Yıldırım",
  url: "https://ornek-haber.com/gol-kiyisi",
  lang: "tr",
  blocks: [
    { kind: "h1", text: "Göl kıyısında sakin bir sabah" },
    { kind: "p", text: "Sabahın ilk ışığı gölün yüzeyine düştüğünde, çay bahçesinin çınar gölgeleri hâlâ serindi. Çay ocağının önünde kısa bir kuyruk vardı; kimse acele etmiyordu." },
    { kind: "h2", text: "Şehrin ritmi" },
    { kind: "p", text: "Öğrenciler otobüs durağında toplanmış, güvercinler taş avluda dolaşıyordu. “Burada zaman başka akıyor,” dedi yaşlı bir balıkçı, oltasını düzeltirken." },
    { kind: "quote", text: "Gölün sesi, şehrin gürültüsünü unutturuyor." },
    { kind: "li", text: "Sabah 07.00 — çay ocağı açılıyor" },
    { kind: "li", text: "Öğlen 12.30 — iskele turu" },
    { kind: "code", text: "gol.derinlik = 12 // metre" },
    { kind: "caption", text: "Fotoğraf: göl kıyısı, aralık 2026" },
    { kind: "p", text: "Akşamüstü rüzgâr döndüğünde iskele sallanmaya başladı, ama kimse yerinden kımıldamadı." },
  ],
  chars: 640,
  readingMinutes: 2,
};

test("gömülü font Türkçe karakterleri içerir", () => {
  const font = fontkit.create(REGULAR);
  const required = ["ç", "Ç", "ğ", "Ğ", "ı", "İ", "ö", "Ö", "ş", "Ş", "ü", "Ü", "â", "î", "“", "”", "—", "…"];

  for (const character of required) {
    const code = character.codePointAt(0) ?? 0;
    assert.equal(font.hasGlyphForCodePoint(code), true, `eksik glif: ${character}`);
  }

  const bold = fontkit.create(BOLD);
  for (const character of ["ç", "ğ", "İ", "ş"]) {
    const code = character.codePointAt(0) ?? 0;
    assert.equal(bold.hasGlyphForCodePoint(code), true, `kalın fontta eksik glif: ${character}`);
  }
});

test("sanitizeForFont desteklenmeyen karakterleri temizler", () => {
  assert.equal(sanitizeForFont("Şişli’de 🚀 güzel “bir” gün…"), 'Şişli\'de  güzel "bir" gün...');
  assert.equal(sanitizeForFont("日本語 metin"), " metin");
  assert.equal(sanitizeForFont("a\tb"), "a b");
  assert.equal(sanitizeForFont(null as unknown as string), "");
});

test("PDF üretilir ve geçerli bir belge olur", async () => {
  const bytes = await buildReaderPdf(ARTICLE, { regular: REGULAR, bold: BOLD }, {
    createdAt: new Date(Date.UTC(2026, 11, 7, 9, 0, 0)),
  });

  assert.ok(bytes.length > 6_000, `PDF çok küçük: ${bytes.length} bayt`);
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString("latin1"), "%PDF-");

  const parsed = await PDFDocument.load(bytes);
  assert.ok(parsed.getPageCount() >= 1, "en az bir sayfa olmalı");
  // Başlık, fontla uyumlu biçime indirgenerek yazılır (’ → ').
  assert.equal(parsed.getTitle(), "Isparta'da göl kıyısında sakin bir sabah · Deneme");
  assert.equal(parsed.getCreator(), "Cracknostu");

  const page = parsed.getPage(0);
  const { width, height } = page.getSize();
  assert.equal(Math.round(width), 595);
  assert.equal(Math.round(height), 842);
});

test("uzun içerik birden çok sayfaya bölünür ve sayfa numarası basılır", async () => {
  const longArticle: ReaderArticle = {
    ...ARTICLE,
    blocks: Array.from({ length: 60 }, (_, index) => ({
      kind: "p",
      text: `${index + 1}. paragraf. Göl kıyısında geçen uzun bir günün notları, çay bardakları ve iskele sohbetleri burada birikiyor; ışık değiştikçe suyun rengi de değişiyor.`,
    })),
  };

  const bytes = await buildReaderPdf(longArticle, { regular: REGULAR, bold: BOLD });
  const parsed = await PDFDocument.load(bytes);
  assert.ok(parsed.getPageCount() >= 3, `beklenen ≥3 sayfa, gelen ${parsed.getPageCount()}`);
});

test("boş içerik yine de geçerli bir PDF üretir", async () => {
  const empty: ReaderArticle = { ...ARTICLE, title: "", blocks: [], chars: 0 };
  const bytes = await buildReaderPdf(empty, { regular: REGULAR, bold: BOLD });
  const parsed = await PDFDocument.load(bytes);
  assert.equal(parsed.getPageCount(), 1);
  assert.equal(parsed.getTitle(), "Adsız okuma");
});

test("dosya adı güvenli ve tarihli üretilir", () => {
  const name = readerFilename({ title: "Göl/ Kıyısı: “sabah”", site: "ornek.com" }, new Date(2026, 11, 7));
  assert.equal(name.includes("/"), false);
  assert.equal(name.includes(":"), false);
  assert.equal(name.endsWith(".pdf"), true);
  assert.ok(name.includes("2026-12-07"), name);

  const fallback = readerFilename({ title: "   ", site: "" }, new Date(2026, 0, 2));
  assert.equal(fallback, "okuma (temiz okuma 2026-01-02).pdf");
});
