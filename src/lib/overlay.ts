/**
 * Menü/popover/modal kaydı. Electron saydam UI WebContentsView'ini canlı
 * sayfaların üstüne taşır; ekran görüntüsü, gizleme veya yerleşim kayması yok.
 * Her katman kapanınca kaydı otomatik silinir.
 */
import { useEffect, useSyncExternalStore } from "react";

/** Arayüze açılan katman durumu. */
export type OverlayState = {
  /** Herhangi bir katman açık mı? */
  open: boolean;
};

type Layer = { id: string };

const layers = new Map<string, Layer>();
const listeners = new Set<() => void>();

/** `useSyncExternalStore` aynı nesneyi görmelidir: durum yalnızca değişince yenilenir. */
let cache: OverlayState = { open: false };

function publish(): void {
  const next: OverlayState = { open: layers.size > 0 };
  if (next.open === cache.open) return;
  cache = next;
  for (const listener of listeners) listener();
}

/** Bir katmanı aç/kapat. */
export function setOverlay(id: string, open: boolean): void {
  if (!open) {
    if (layers.delete(id)) publish();
    return;
  }

  if (layers.has(id)) return;
  layers.set(id, { id });
  publish();
}

/** Şu anda herhangi bir katman açık mı? */
export function isAnyOverlayOpen(): boolean {
  return cache.open;
}

/** Açık katmanların kimlikleri (test ve hata ayıklama için). */
export function openOverlays(): string[] {
  return [...layers.keys()];
}

/** Anlık katman durumu (React dışından okumak için). */
export function overlayState(): OverlayState {
  return cache;
}

export function subscribeOverlays(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Katman durumunu React'e bağlar. */
export function useOverlayState(): OverlayState {
  return useSyncExternalStore(subscribeOverlays, overlayState, () => EMPTY);
}

/**
 * Bileşen içinden katman bildirir: `open` doğruyken katman açık sayılır,
 * bileşen kapanınca (veya `open` false olunca) kayıt temizlenir.
 */
export function useOverlayLayer(id: string, open: boolean): void {
  useEffect(() => {
    setOverlay(id, open);
    return () => setOverlay(id, false);
  }, [id, open]);
}

const EMPTY: OverlayState = { open: false };
