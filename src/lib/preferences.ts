import { useCallback, useEffect, useState } from "react";
import type { SearchEngineId } from "./smartUrl";

export type Preferences = {
  engine: SearchEngineId;
  blockTrackers: boolean;
  blockThirdPartyCookies: boolean;
  sendSearchHints: boolean;
  showShortcuts: boolean;
};

export const DEFAULT_PREFERENCES: Preferences = {
  engine: "google",
  blockTrackers: true,
  blockThirdPartyCookies: true,
  sendSearchHints: false,
  showShortcuts: true,
};

const STORAGE_KEY = "cracknostu.preferences.v1";

function read(): Preferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function usePreferences() {
  const [preferences, setPreferences] = useState<Preferences>(read);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      /* sessiz geç: depolama kapalı olabilir */
    }
  }, [preferences]);

  const update = useCallback(<K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    setPreferences((current) => ({ ...current, [key]: value }));
  }, []);

  return { preferences, update };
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
