/**
 * Temiz okuma akışı.
 *
 * 1. Sekmenin ana metni sayfadan çıkarılır (`reader_extract`).
 * 2. Gömülü alt küme fontlar yüklenir.
 * 3. PDF arayüzde üretilir (`buildReaderPdf`).
 * 4. Baytlar base64 olarak Rust'a gönderilip İndirilenler klasörüne yazılır.
 *
 * pdf-lib yalnızca PDF istendiğinde yüklenir; ilk açılış bu yüzden hızlı kalır.
 */
import { pdfSave, readerExtract, type ReaderArticle } from "./bridge";
import type { ReaderFonts } from "./pdf";

let fontCache: ReaderFonts | null = null;

/** Fontlar `public/fonts` altından gelir (uygulama içinde ve önizlemede aynı). */
function fontUrl(name: string): string {
  const base = import.meta.env.BASE_URL || "/";
  return `${base.replace(/\/$/, "")}/fonts/${name}`;
}

export async function loadReaderFonts(): Promise<ReaderFonts> {
  if (fontCache) return fontCache;

  const [regular, bold] = await Promise.all(
    ["reader-regular.ttf", "reader-bold.ttf"].map(async (name) => {
      const response = await fetch(fontUrl(name));
      if (!response.ok) throw new Error(`Okuma fontu yüklenemedi (${name})`);
      return new Uint8Array(await response.arrayBuffer());
    }),
  );

  fontCache = { regular, bold };
  return fontCache;
}

/** Büyük dizilerde yığın taşmasını önleyen parçalı base64 kodlaması. */
export function toBase64(bytes: Uint8Array): string {
  const chunk = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export type SavedArticle = {
  path: string;
  title: string;
  chars: number;
  pages: number;
};

/**
 * Etkin sekmenin temiz okuma PDF'ini üretir ve diske yazar.
 *
 * @throws Hata mesajı doğrudan kullanıcıya gösterilebilir (Türkçe).
 */
export async function saveCleanPdf(label: string): Promise<SavedArticle> {
  const article: ReaderArticle = await readerExtract(label);

  const blocks = article.blocks ?? [];
  if (blocks.length === 0) {
    throw new Error("Bu sayfada okunacak bir metin bulunamadı");
  }

  const fonts = await loadReaderFonts();
  const { buildReaderPdf, readerFilename } = await import("./pdf");

  const bytes = await buildReaderPdf(article, fonts);
  const path = await pdfSave(readerFilename(article), toBase64(bytes));

  return {
    path,
    title: article.title || article.site,
    chars: article.chars ?? 0,
    pages: 1,
  };
}

/** Yolun sadece dosya adı (bildirimlerde kullanılır). */
export function fileNameOf(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}
