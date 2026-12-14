import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { LanguageCode, LanguageDirection, LanguageMeta, Messages } from "./types";

import tr from "./locales/tr";
import en from "./locales/en";
import de from "./locales/de";
import fr from "./locales/fr";
import es from "./locales/es";
import ru from "./locales/ru";
import ar from "./locales/ar";
import ja from "./locales/ja";
import ko from "./locales/ko";
import zh from "./locales/zh";
import pt from "./locales/pt";
import it from "./locales/it";
import az from "./locales/az";
import hi from "./locales/hi";
import id from "./locales/id";
import pl from "./locales/pl";
import uk from "./locales/uk";
import nl from "./locales/nl";
import sv from "./locales/sv";
import no from "./locales/no";
import fi from "./locales/fi";
import el from "./locales/el";
import fa from "./locales/fa";
import vi from "./locales/vi";
import th from "./locales/th";

/**
 * 25 dünya dili. Sıra ürün şartnamesindeki sıradır.
 *
 * Yeni dil eklemek için:
 *   1. `locales/<kod>.ts` dosyasını ekle,
 *   2. burada `LOCALES`e bir satır ekle.
 * Eksik anahtarlar İngilizceye, o da yoksa Türkçeye düşer.
 */
export const LANGUAGES: readonly LanguageMeta[] = [
  { code: "tr", native: "Türkçe", english: "Turkish", dir: "ltr" },
  { code: "en", native: "English", english: "English", dir: "ltr" },
  { code: "de", native: "Deutsch", english: "German", dir: "ltr" },
  { code: "fr", native: "Français", english: "French", dir: "ltr" },
  { code: "es", native: "Español", english: "Spanish", dir: "ltr" },
  { code: "ru", native: "Русский", english: "Russian", dir: "ltr" },
  { code: "ar", native: "العربية", english: "Arabic", dir: "rtl" },
  { code: "ja", native: "日本語", english: "Japanese", dir: "ltr" },
  { code: "ko", native: "한국어", english: "Korean", dir: "ltr" },
  { code: "zh", native: "简体中文", english: "Chinese (Simplified)", dir: "ltr" },
  { code: "pt", native: "Português", english: "Portuguese", dir: "ltr" },
  { code: "it", native: "Italiano", english: "Italian", dir: "ltr" },
  { code: "az", native: "Azərbaycanca", english: "Azerbaijani", dir: "ltr" },
  { code: "hi", native: "हिन्दी", english: "Hindi", dir: "ltr" },
  { code: "id", native: "Bahasa Indonesia", english: "Indonesian", dir: "ltr" },
  { code: "pl", native: "Polski", english: "Polish", dir: "ltr" },
  { code: "uk", native: "Українська", english: "Ukrainian", dir: "ltr" },
  { code: "nl", native: "Nederlands", english: "Dutch", dir: "ltr" },
  { code: "sv", native: "Svenska", english: "Swedish", dir: "ltr" },
  { code: "no", native: "Norsk", english: "Norwegian", dir: "ltr" },
  { code: "fi", native: "Suomi", english: "Finnish", dir: "ltr" },
  { code: "el", native: "Ελληνικά", english: "Greek", dir: "ltr" },
  { code: "fa", native: "فارسی", english: "Persian", dir: "rtl" },
  { code: "vi", native: "Tiếng Việt", english: "Vietnamese", dir: "ltr" },
  { code: "th", native: "ไทย", english: "Thai", dir: "ltr" },
] as const;

const RAW: Record<LanguageCode, Messages> = {
  tr, en, de, fr, es, ru, ar, ja, ko, zh, pt, it, az, hi, id, pl, uk, nl, sv, no, fi, el, fa, vi, th,
};

/** Derlenmiş sözlükler: her dil İngilizce taban + kendi çevirileri. */
export const DICTIONARIES: Record<LanguageCode, Messages> = Object.fromEntries(
  (Object.entries(RAW) as [LanguageCode, Messages][]).map(([code, messages]) => [
    code,
    code === "en" ? messages : { ...en, ...messages },
  ]),
) as Record<LanguageCode, Messages>;

export const LANGUAGE_CODES = LANGUAGES.map((item) => item.code) as LanguageCode[];
export const LANGUAGE_STORAGE_KEY = "cracknostu.language.v1";
export const DEFAULT_LANGUAGE: LanguageCode = "tr";
export const FALLBACK_LANGUAGE: LanguageCode = "en";

const CODE_SET = new Set<string>(LANGUAGE_CODES);
const RTL = new Set<LanguageCode>(LANGUAGES.filter((item) => item.dir === "rtl").map((item) => item.code));

export function isRtlLanguage(code: LanguageCode): boolean {
  return RTL.has(code);
}

/** `tr-TR`, `zh-Hans-CN`, `pt_BR` gibi etiketleri 25 dil koduna indirger. */
export function normalizeLanguage(tag: string | null | undefined): LanguageCode | null {
  const raw = String(tag || "").trim().toLowerCase().replace(/_/g, "-");
  if (!raw) return null;
  if (raw === "nb" || raw === "nn" || raw.startsWith("nb-") || raw.startsWith("nn-")) return "no";
  if (raw === "in" || raw.startsWith("in-")) return "id";
  if (raw === "iw" || raw.startsWith("iw-")) return null;
  if (raw.startsWith("zh")) return "zh";
  if (raw.startsWith("pt")) return "pt";
  const base = raw.split("-")[0];
  return CODE_SET.has(base) ? (base as LanguageCode) : null;
}

export function languageMeta(code: LanguageCode): LanguageMeta {
  return LANGUAGES.find((item) => item.code === code) ?? LANGUAGES[0];
}

/**
 * Cihaz/tarayıcı dilini algılar.
 *
 * Sıra: kayıtlı tercih → `navigator.languages` → `navigator.language`.
 * Hiçbiri listede yoksa İngilizce; Türkiye bölgesi için Türkçe.
 * Sunucu tarafında (SSR/test) kaynak dil Türkçe kalır.
 */
export function detectLanguage(
  navigatorLike: Pick<Navigator, "language" | "languages"> | null | undefined =
    typeof navigator === "undefined" ? null : navigator,
  storage: Pick<Storage, "getItem"> | null | undefined =
    typeof window === "undefined" ? null : window.localStorage,
): LanguageCode {
  try {
    const saved = normalizeLanguage(storage?.getItem(LANGUAGE_STORAGE_KEY));
    if (saved) return saved;
  } catch {
    /* depolama kapalı: algılamaya devam */
  }
  if (!navigatorLike) return DEFAULT_LANGUAGE;
  const candidates = [
    ...(Array.isArray(navigatorLike.languages) ? navigatorLike.languages : []),
    navigatorLike.language,
  ];
  for (const candidate of candidates) {
    const normalized = normalizeLanguage(candidate);
    if (normalized) return normalized;
  }
  if (String(navigatorLike.language || "").toUpperCase().endsWith("-TR")) return "tr";
  return FALLBACK_LANGUAGE;
}

export function translate(
  language: LanguageCode,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const selected = DICTIONARIES[language] ?? en;
  const template = selected[key] ?? en[key] ?? tr[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    vars[name] === undefined ? match : String(vars[name]),
  );
}

export type I18nValue = {
  language: LanguageCode;
  meta: LanguageMeta;
  dir: LanguageDirection;
  languages: readonly LanguageMeta[];
  setLanguage: (code: LanguageCode) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
};

const defaultValue: I18nValue = {
  language: DEFAULT_LANGUAGE,
  meta: languageMeta(DEFAULT_LANGUAGE),
  dir: "ltr",
  languages: LANGUAGES,
  setLanguage: () => {},
  t: (key, vars) => translate(DEFAULT_LANGUAGE, key, vars),
};

const I18nContext = createContext<I18nValue>(defaultValue);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() =>
    typeof window === "undefined" ? DEFAULT_LANGUAGE : detectLanguage(),
  );
  const meta = languageMeta(language);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = meta.dir;
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      /* depolama kapalı olabilir */
    }
  }, [language, meta.dir]);

  useEffect(() => {
    const syncLanguage = (event: StorageEvent) => {
      if (event.key !== LANGUAGE_STORAGE_KEY) return;
      const code = normalizeLanguage(event.newValue);
      if (code) setLanguageState(code);
    };
    window.addEventListener("storage", syncLanguage);
    return () => window.removeEventListener("storage", syncLanguage);
  }, []);

  const setLanguage = useCallback((code: LanguageCode) => {
    if (CODE_SET.has(code)) setLanguageState(code);
  }, []);

  const value = useMemo<I18nValue>(
    () => ({
      language,
      meta,
      dir: meta.dir,
      languages: LANGUAGES,
      setLanguage,
      t: (key, vars) => translate(language, key, vars),
    }),
    [language, meta, setLanguage],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Bileşenler sağlayıcı olmadan da (SSR/test) Türkçe kaynak dille çalışır. */
export function useI18n(): I18nValue {
  return useContext(I18nContext);
}

export type { LanguageCode, LanguageMeta, Messages };
