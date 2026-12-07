import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_LAYOUT,
  normalizeLayout,
  type LayoutConfig,
} from "./layout";
import type { SearchEngineId } from "./smartUrl";
import { DEFAULT_THEME, normalizeTheme, type ThemeColors } from "./theme";

export type Preferences = {
  engine: SearchEngineId;
  blockTrackers: boolean;
  blockThirdPartyCookies: boolean;
  sendSearchHints: boolean;
  layout: LayoutConfig;
  theme: ThemeColors;
};

export const DEFAULT_PREFERENCES: Preferences = {
  engine: "google",
  blockTrackers: true,
  blockThirdPartyCookies: true,
  sendSearchHints: false,
  layout: DEFAULT_LAYOUT,
  theme: DEFAULT_THEME,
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

    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      layout,
      theme: normalizeTheme(parsed.theme),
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

  return { preferences, update, updateLayout, updateHome, updateTheme, resetTheme };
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
