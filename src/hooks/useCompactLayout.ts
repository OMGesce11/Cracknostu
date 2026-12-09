/**
 * Kompakt (telefon) yerleşim algılama.
 *
 * Masaüstü düzeni telefon ekranında sıkıştığı için arayüz iki eşiğe göre
 * daraltılır:
 *
 *  • **Kabuk** — Tauri/Android ya da `?mobile=1` (bkz. `lib/platform`).
 *  • **Genişlik** — 768 px altındaki pencereler (`< 768px`).
 *
 * İkisinden biri doğruysa tek sütunlu mobil düzen kullanılır: sol kenar
 * çubuğu ve sekme şeridi gizlenir, üstte yalnız kompakt adres çubuğu kalır,
 * alta mobil gezinti çubuğu gelir.
 */
import { useEffect, useState } from "react";
import { isMobileShell } from "../lib/platform";

/** Mobil düzenin üst sınırı (Tailwind `md` = 48rem = 768px). */
export const COMPACT_MAX_WIDTH = 768;

function readViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth > 0 && window.innerWidth < COMPACT_MAX_WIDTH;
}

export function useCompactLayout(): boolean {
  const [narrow, setNarrow] = useState<boolean>(readViewport);
  const [shell, setShell] = useState<boolean>(isMobileShell);

  useEffect(() => {
    // `isMobileShell` modül yüklenirken sabittir; yine de durum olarak tutulur.
    setShell(isMobileShell);
    if (typeof window === "undefined") return;

    const query =
      typeof window.matchMedia === "function"
        ? window.matchMedia(`(max-width: ${COMPACT_MAX_WIDTH - 1}px)`)
        : null;
    const update = () => setNarrow(query ? query.matches : readViewport());

    update();
    if (query) {
      query.addEventListener?.("change", update);
      return () => query.removeEventListener?.("change", update);
    }
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return shell || narrow;
}
