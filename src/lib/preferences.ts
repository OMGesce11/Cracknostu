import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_LAYOUT,
  normalizeLayout,
  type LayoutConfig,
} from "./layout";
import { SEARCH_ENGINES, type SearchEngineId } from "./smartUrl";
import {
  DEFAULT_APPEARANCE,
  normalizeAppearance,
  packColors,
  themePack,
  type AppearanceSettings,
} from "./appearance";
import { DEFAULT_THEME, normalizeTheme, type ThemeColors } from "./theme";
import { DEFAULT_DOH, normalizeDoh, type DohConfig } from "./doh";
import { DEFAULT_TURBO, normalizeTurbo, type TurboSettings } from "./turbo";

export type Preferences = {
  engine: SearchEngineId;
  blockTrackers: boolean;
  blockThirdPartyCookies: boolean;
  sendSearchHints: boolean;
  layout: LayoutConfig;
  theme: ThemeColors;
  /** Ayarlar → Görünüm: 50+ kişiselleştirme seçeneği. */
  appearance: AppearanceSettings;
  /** Ayarlar → Gizlilik: şifreli DNS (DoH) seçimi. */
  doh: DohConfig;
  /** Ayarlar → Performans ve Ağ: Turbo + otomatik kurtarma. */
  turbo: TurboSettings;
};

export const DEFAULT_PREFERENCES: Preferences = {
  engine: "google",
  blockTrackers: true,
  blockThirdPartyCookies: true,
  sendSearchHints: false,
  layout: DEFAULT_LAYOUT,
  theme: DEFAULT_THEME,
  appearance: DEFAULT_APPEARANCE,
  doh: DEFAULT_DOH,
  turbo: DEFAULT_TURBO,
};

export const STORAGE_KEY = "cracknostu.preferences.v2";
const LEGACY_KEY = "cracknostu.preferences.v1";

function read(): Preferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<Preferences> & { showShortcuts?: boolean };

    const layout = normalizeLayout(parsed.layout);
    // Eski sürümde kısayollar tek bayraktı.
    if (parsed.showShortcuts === false) layout.home.shortcuts = false;

    const theme = normalizeTheme(parsed.theme);

    // Eski kayıtta `appearance` yoksa renkler seçili temadan devralınır:
    // kullanıcı güncellemeden sonra kendi rengini kaybetmez.
    const appearance = normalizeAppearance(
      parsed.appearance ?? {
        ...packColors(themePack("sky")),
        colorWindow: theme.background,
        colorContent: theme.surface,
        colorAccent: theme.accent,
      },
    );

    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      engine: typeof parsed.engine === "string" && Object.prototype.hasOwnProperty.call(SEARCH_ENGINES, parsed.engine) ? parsed.engine : DEFAULT_PREFERENCES.engine,
      layout,
      theme,
      appearance,
      doh: normalizeDoh(parsed.doh),
      turbo: normalizeTurbo(parsed.turbo),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function usePreferences() {
  const [preferences, setPreferences] = useState<Preferences>(read);
  const first = useRef(true);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      /* sessiz geç: depolama kapalı olabilir */
    }
    first.current = false;
  }, [preferences]);

  const update = useCallback(<K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    setPreferences((current) => ({ ...current, [key]: value }));
  }, []);

  /** Yerleşimin tek bir alanını günceller (tab bar, araç çubuğu, kenar çubuğu). */
  const updateLayout = useCallback((patch: Partial<LayoutConfig>) => {
    setPreferences((current) => ({
      ...current,
      layout: normalizeLayout({ ...current.layout, ...patch }),
    }));
  }, []);

  /** Ana sayfa öğelerinin görünürlüğü/sırası. */
  const updateHome = useCallback((patch: Partial<LayoutConfig["home"]>) => {
    setPreferences((current) => ({
      ...current,
      layout: normalizeLayout({
        ...current.layout,
        home: { ...current.layout.home, ...patch },
      }),
    }));
  }, []);

  const updateTheme = useCallback((patch: Partial<ThemeColors>) => {
    setPreferences((current) => ({
      ...current,
      theme: normalizeTheme({ ...current.theme, ...patch }),
    }));
  }, []);

  const resetTheme = useCallback(() => {
    setPreferences((current) => ({ ...current, theme: DEFAULT_THEME }));
  }, []);

  /** Görünüm stüdyosu: tek alan veya toplu güncelleme (tema paketi). */
  const updateAppearance = useCallback((patch: Partial<AppearanceSettings>) => {
    setPreferences((current) => ({
      ...current,
      appearance: normalizeAppearance({ ...current.appearance, ...patch }),
    }));
  }, []);

  const resetAppearance = useCallback(() => {
    setPreferences((current) => ({ ...current, appearance: DEFAULT_APPEARANCE }));
  }, []);

  /**
   * **Tüm tercihleri** fabrika değerine döndürür.
   *
   * Yalnız `localStorage` kaydı sıfırlanır; sekmeler, kasa ve şifreli
   * kayıtlar etkilenmez (onlar ayrı “Verileri temizle” akışında).
   */
  const resetAll = useCallback(() => {
    setPreferences(DEFAULT_PREFERENCES);
  }, []);

  const updateDoh = useCallback((patch: Partial<DohConfig>) => {
    setPreferences((current) => ({ ...current, doh: normalizeDoh({ ...current.doh, ...patch }) }));
  }, []);

  return {
    preferences,
    update,
    updateLayout,
    updateHome,
    updateTheme,
    resetTheme,
    updateAppearance,
    resetAppearance,
    resetAll,
    updateDoh,
  };
}

export function usePersistentFlag(key: string, initial: boolean) {
  const [value, setValue] = useState<boolean>(() => {
    if (typeof window === "undefined") return initial;
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? initial : raw === "true";
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      /* yoksay */
    }
  }, [key, value]);

  return [value, setValue] as const;
}

/** Kalıcı sayısal tercih (ör. yapay zekâ paneli genişliği). */
export function usePersistentNumber(key: string, initial: number) {
  const [value, setValue] = useState<number>(() => {
    if (typeof window === "undefined") return initial;
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw === null ? Number.NaN : Number(raw);
      return Number.isFinite(parsed) ? parsed : initial;
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      /* yoksay */
    }
  }, [key, value]);

  return [value, setValue] as const;
}

/**
 * Kalıcı JSON tercih (ana sayfa yerleşimi + arka plan ayarları gibi karmaşık
 * kayıtlar). `normalize` bozuk/eski kayıtları güvenli varsayılana tamamlar.
 *
 * `options.accepts` **donma korumasıdır**: kayıt okunurken ham metin bu
 * filtreden geçer. `false` dönerse kayıt `JSON.parse` edilmeden silinir
 * (`localStorage`'a gömülmüş megabaytlık medya yüzünden açılışta donmayı
 * önler). Filtre nedeni kendi içinde kaydeder (bkz. `backgroundMedia`).
 */
export function usePersistentJson<T>(
  key: string,
  initial: T,
  normalize: (input: unknown) => T,
  options: { accepts?: (raw: string) => boolean } = {},
) {
  const accepts = options.accepts;

  const [value, setValue] = useState<T>(() => {
    if (typeof window === "undefined") return initial;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return initial;
      // Donma koruması: şişmiş/gömülü kayıt ayrıştırılmadan atılır.
      if (accepts && !accepts(raw)) {
        window.localStorage.removeItem(key);
        return initial;
      }
      return normalize(JSON.parse(raw));
    } catch {
      // Okunamayan kayıt da silinir: her açılışta aynı hata tekrarlanmasın.
      try {
        window.localStorage.removeItem(key);
      } catch {
        /* yoksay */
      }
      return initial;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* yoksay (kota dolu ya da gizli mod) */
    }
  }, [key, value]);

  return [value, setValue] as const;
}
