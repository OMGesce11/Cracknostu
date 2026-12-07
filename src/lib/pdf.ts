/**
 * Temiz okuma PDF'i.
 *
 * Menüler, reklamlar ve yan sütunlar çıkarıldıktan sonra kalan ana metni sade,
 * tek sütunlu bir A4 sayfasına dizer. Gömülü alt küme fontlar sayesinde Türkçe
 * karakterler (ç ğ ı İ ö ş ü) doğru basılır.
 *
 * Modül bilinçli olarak DOM'a dokunmaz: aynı kod hem uygulamada hem de
 * `npm run test:pdf` altında düğümde çalışır.
 */
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import type { ReaderArticle, ReaderBlock } from "./bridge";

/** Tema renkleri (arayüzle aynı palet). */
const COLOR = {
  ink: rgb(0.059, 0.161, 0.259), // #0F2942
  muted: rgb(0.361, 0.467, 0.576), // #5C7793
  rule: rgb(0.788, 0.871, 0.949), // #C9DEF2
  accent: rgb(0.122, 0.369, 0.659), // #1F5EA8
  surface: rgb(0.933, 0.965, 0.996), // #EEF6FE
};

const PAGE_WIDTH = 595.28; // A4
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 64;
const MARGIN_TOP = 76;
const MARGIN_BOTTOM = 74;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

/**
 * Font alt kümesinde bulunan aralıklar. Dışındaki karakterler boş kutu olarak
 * basılmasın diye önce eşlenir, sonra atılır.
 */
const FALLBACK: Record<string, string> = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201c": '"',
  "\u201d": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u2026": "...",
  "\u00a0": " ",
  "\u200b": "",
  "\u00ad": "",
};

function isSupported(code: number): boolean {
  if (code >= 0x20 && code <= 0x7e) return true;
  if (code >= 0xa0 && code <= 0x17f) return true;
  return "“”‘’«»–—…·•°€£₺©®™→←↔✓×½⅓".includes(String.fromCharCode(code));
}

/** Desteklenmeyen karakterleri temizler (emoji, CJK, özel işaretler). */
export function sanitizeForFont(text: string): string {
  let output = "";
  for (const character of String(text ?? "")) {
    const code = character.codePointAt(0) ?? 0;
    if (FALLBACK[character] !== undefined) {
      output += FALLBACK[character];
      continue;
    }
    if (code === 0x09) {
      output += " ";
      continue;
    }
    if (isSupported(code)) output += character;
  }
  return output;
}

export type ReaderFonts = {
  regular: Uint8Array;
  bold: Uint8Array;
};

type FlowItem = {
  lines: string[];
  font: PDFFont;
  size: number;
  leading: number;
  spaceBefore: number;
  spaceAfter: number;
  indent: number;
  color: typeof COLOR.ink;
  /** `bullet` doluysa satır başına işaret basılır. */
  bullet?: string;
  /** Kod/blok arka planı. */
  background?: boolean;
  /** Alıntı çizgisi. */
  quoteRule?: boolean;
};

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = "";

  const pushWord = (word: string) => {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      return;
    }

    if (current) {
      lines.push(current);
      current = "";
    }

    // Tek kelime satırdan uzunsa karakter bazında kır.
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
      return;
    }

    let chunk = "";
    for (const character of word) {
      const next = chunk + character;
      if (font.widthOfTextAtSize(next, size) > maxWidth && chunk) {
        lines.push(chunk);
        chunk = character;
      } else {
        chunk = next;
      }
    }
    current = chunk;
  };

  for (const word of words) pushWord(word);
  if (current) lines.push(current);

  return lines;
}

/** Başlık karşılaştırması için sadeleştirilmiş anahtar. */
function normalizeKey(value: string): string {
  return String(value ?? "")
    .toLocaleLowerCase("tr")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Blokları dizgi öğelerine çevirir (sayfa kırımı sonra yapılır). */
function toFlow(
  blocks: ReaderBlock[],
  regular: PDFFont,
  bold: PDFFont,
  documentTitle: string,
  byline: string,
): FlowItem[] {
  const items: FlowItem[] = [];
  const titleKey = normalizeKey(documentTitle);
  const bylineKey = normalizeKey(byline);
  let headingConsumed = false;
  let previousKind = "";

  for (const block of blocks) {
    const text = sanitizeForFont(block.text).replace(/\s+/g, " ").trim();
    if (!text) continue;

    // Belge başlığı zaten basıldı: aynı metni tekrar eden ilk başlığı atla.
    if (!headingConsumed && (block.kind === "h1" || block.kind === "h2")) {
      const key = normalizeKey(text);
      if (key === titleKey || (key.length > 8 && titleKey.includes(key))) {
        headingConsumed = true;
        continue;
      }
    }

    // Künye zaten antette basılıyor: aynı metni taşıyan kısa paragrafı atla.
    if (block.kind === "p" && text.length < 140 && bylineKey.length >= 6) {
      const key = normalizeKey(text);
      if (key === bylineKey || (key.length >= 8 && bylineKey.includes(key))) continue;
    }

    // Listeden sonra gelen paragraf listeye yapışmasın.
    const afterList = previousKind === "li" && block.kind !== "li";
    previousKind = block.kind;

    switch (block.kind) {
      case "h1": {
        items.push({
          lines: wrapText(text, bold, 17, CONTENT_WIDTH),
          font: bold,
          size: 17,
          leading: 23,
          spaceBefore: 14,
          spaceAfter: 8,
          indent: 0,
          color: COLOR.ink,
        });
        break;
      }
      case "h2": {
        items.push({
          lines: wrapText(text, bold, 13.5, CONTENT_WIDTH),
          font: bold,
          size: 13.5,
          leading: 19,
          spaceBefore: 18,
          spaceAfter: 7,
          indent: 0,
          color: COLOR.ink,
        });
        break;
      }
      case "h3": {
        items.push({
          lines: wrapText(text, bold, 11.6, CONTENT_WIDTH),
          font: bold,
          size: 11.6,
          leading: 17,
          spaceBefore: 13,
          spaceAfter: 5,
          indent: 0,
          color: COLOR.ink,
        });
        break;
      }
      case "li": {
        items.push({
          lines: wrapText(text, regular, 10.6, CONTENT_WIDTH - 18),
          font: regular,
          size: 10.6,
          leading: 16,
          spaceBefore: 3.5,
          spaceAfter: 3.5,
          indent: 18,
          color: COLOR.ink,
          bullet: "•",
        });
        break;
      }
      case "quote": {
        items.push({
          lines: wrapText(text, regular, 10.8, CONTENT_WIDTH - 22),
          font: regular,
          size: 10.8,
          leading: 16.4,
          spaceBefore: 10,
          spaceAfter: 10,
          indent: 22,
          color: COLOR.muted,
          quoteRule: true,
        });
        break;
      }
      case "code": {
        items.push({
          lines: wrapText(text, regular, 9.4, CONTENT_WIDTH - 20),
          font: regular,
          size: 9.4,
          leading: 14,
          spaceBefore: 10,
          spaceAfter: 10,
          indent: 10,
          color: COLOR.ink,
          background: true,
        });
        break;
      }
      case "caption": {
        items.push({
          lines: wrapText(text, regular, 9.2, CONTENT_WIDTH),
          font: regular,
          size: 9.2,
          leading: 13.4,
          spaceBefore: 6,
          spaceAfter: 8,
          indent: 0,
          color: COLOR.muted,
        });
        break;
      }
      default: {
        items.push({
          lines: wrapText(text, regular, 10.8, CONTENT_WIDTH),
          font: regular,
          size: 10.8,
          leading: 16.6,
          spaceBefore: afterList ? 9 : 1.5,
          spaceAfter: 9,
          indent: 0,
          color: COLOR.ink,
        });
      }
    }
  }

  return items;
}

export type ReaderPdfOptions = {
  /** Belge oluşturma tarihi; testlerde sabitlenebilir. */
  createdAt?: Date;
};

/**
 * Temiz okuma PDF'ini üretir.
 *
 * @returns PDF baytları (dosyaya yazılmaya hazır).
 */
export async function buildReaderPdf(
  article: ReaderArticle,
  fonts: ReaderFonts,
  options: ReaderPdfOptions = {},
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  const regular = await doc.embedFont(fonts.regular, { subset: true });
  const bold = await doc.embedFont(fonts.bold, { subset: true });

  const title = sanitizeForFont(article.title || "Adsız okuma").trim() || "Adsız okuma";
  const site = sanitizeForFont(article.site || "");
  const byline = sanitizeForFont(article.byline || "").trim();
  const stamp = options.createdAt ?? new Date();

  doc.setTitle(title);
  doc.setSubject(site || "Temiz okuma");
  doc.setCreator("Cracknostu");
  doc.setProducer("Cracknostu");
  doc.setCreationDate(stamp);
  doc.setModificationDate(stamp);

  let page: PDFPage = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN_TOP;

  const newPage = () => {
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = PAGE_HEIGHT - MARGIN_TOP + 24;
  };

  /* --- Başlık bloğu --- */
  const titleLines = wrapText(title, bold, 21, CONTENT_WIDTH);
  for (const line of titleLines) {
    page.drawText(line, { x: MARGIN_X, y: y - 24, size: 21, font: bold, color: COLOR.ink });
    y -= 27;
  }

  const subParts = [site, byline].filter(Boolean);
  if (subParts.length > 0) {
    const meta = wrapText(subParts.join(" · "), regular, 9.6, CONTENT_WIDTH);
    for (const line of meta.slice(0, 2)) {
      page.drawText(line, { x: MARGIN_X, y: y - 14, size: 9.6, font: regular, color: COLOR.muted });
      y -= 13.5;
    }
  }

  const wordStats = `${article.blocks?.length ? formCount(article.chars) : "0"} karakter · ~${article.readingMinutes || 1} dk okuma`;
  page.drawText(wordStats, {
    x: MARGIN_X,
    y: y - 10,
    size: 8.8,
    font: regular,
    color: COLOR.muted,
  });
  y -= 22;

  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: PAGE_WIDTH - MARGIN_X, y },
    thickness: 0.8,
    color: COLOR.rule,
  });
  y -= 6;

  /* --- Gövde --- */
  const flow = toFlow(article.blocks ?? [], regular, bold, title, byline);

  for (const item of flow) {
    const height = item.lines.length * item.leading + item.spaceBefore + item.spaceAfter;
    if (y - height < MARGIN_BOTTOM) newPage();

    y -= item.spaceBefore;

    if (item.background) {
      page.drawRectangle({
        x: MARGIN_X + item.indent - 8,
        y: y - item.lines.length * item.leading - 6,
        width: CONTENT_WIDTH - item.indent + 16,
        height: item.lines.length * item.leading + 12,
        color: COLOR.surface,
      });
    }

    if (item.quoteRule) {
      page.drawRectangle({
        x: MARGIN_X + item.indent - 10,
        y: y - item.lines.length * item.leading + 3,
        width: 2,
        height: Math.max(10, item.lines.length * item.leading - 6),
        color: COLOR.rule,
      });
    }

    item.lines.forEach((line, index) => {
      const baseline = y - item.size * 0.86 - index * item.leading;
      if (item.bullet && index === 0) {
        page.drawText(item.bullet, {
          x: MARGIN_X + item.indent - 12,
          y: baseline,
          size: item.size,
          font: item.font,
          color: COLOR.accent,
        });
      }
      page.drawText(line, {
        x: MARGIN_X + item.indent,
        y: baseline,
        size: item.size,
        font: item.font,
        color: item.color,
      });
    });

    y -= item.lines.length * item.leading + item.spaceAfter;
  }

  /* --- Üst bilgi / alt bilgi --- */
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((current, index) => {
    if (index > 0) {
      const header = wrapText(title, regular, 8.4, CONTENT_WIDTH - 40)[0] ?? "";
      current.drawText(header, {
        x: MARGIN_X,
        y: PAGE_HEIGHT - 42,
        size: 8.4,
        font: regular,
        color: COLOR.muted,
      });
      current.drawLine({
        start: { x: MARGIN_X, y: PAGE_HEIGHT - 52 },
        end: { x: PAGE_WIDTH - MARGIN_X, y: PAGE_HEIGHT - 52 },
        thickness: 0.6,
        color: COLOR.rule,
      });
    }

    current.drawLine({
      start: { x: MARGIN_X, y: MARGIN_BOTTOM - 22 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: MARGIN_BOTTOM - 22 },
      thickness: 0.6,
      color: COLOR.rule,
    });

    if (site) {
      current.drawText(site, {
        x: MARGIN_X,
        y: MARGIN_BOTTOM - 36,
        size: 8.4,
        font: regular,
        color: COLOR.muted,
      });
    }

    const label = `${index + 1} / ${total}`;
    const width = regular.widthOfTextAtSize(label, 8.4);
    current.drawText(label, {
      x: PAGE_WIDTH - MARGIN_X - width,
      y: MARGIN_BOTTOM - 36,
      size: 8.4,
      font: regular,
      color: COLOR.muted,
    });
  });

  return doc.save();
}

function formCount(value: number): string {
  const number = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return number.toLocaleString("tr-TR").replace(/\u00a0/g, " ");
}

/** İndirilen dosya adı: başlık + tarih. */
export function readerFilename(article: Pick<ReaderArticle, "title" | "site">, now = new Date()): string {
  const rawTitle = (article.title || article.site || "okuma").trim();
  const safe = rawTitle
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 70)
    .trim();

  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;

  return `${safe || "okuma"} (temiz okuma ${day}).pdf`;
}
