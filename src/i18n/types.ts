/** Çoklu dil altyapısının ortak tipleri. */
export type LanguageCode =
  | "tr" | "en" | "de" | "fr" | "es" | "ru" | "ar" | "ja" | "ko" | "zh"
  | "pt" | "it" | "az" | "hi" | "id" | "pl" | "uk" | "nl" | "sv" | "no"
  | "fi" | "el" | "fa" | "vi" | "th";

export type LanguageDirection = "ltr" | "rtl";

export type LanguageMeta = {
  code: LanguageCode;
  /** Kendi dilindeki ad (dil seçicide gösterilir). */
  native: string;
  /** İngilizce ad (arama için). */
  english: string;
  dir: LanguageDirection;
};

/** Bir dil dosyası eksik anahtar bırakabilir; eksikler İngilizceye düşer. */
export type Messages = Record<string, string>;
