/**
 * Açılır katman (overlay) kaydı.
 *
 * Tauri'nin yerel alt webview'leri ana arayüzün **üstünde** çizilir; bu yüzden
 * sayfa açıkken açılan bir menü/popover alt webview'in arkasında kalır.
 * Çözüm: herhangi bir katman açıkken `tab_sync` çağrısı `visible: false` ile
 * yapılır (alt webview'ler gizlenir), katman kapandığı an tekrar gösterilir.
 *
 * Katmanlar kimlikle kaydedilir; aynı kimliğin iki kez açılması sayacı
 * şişirmez. Bileşenler `useOverlayLayer` ile açık/kapalı durumunu bildirir.
 */
import { useEffect, useSyncExternalStore } from "react";

const layers = new Set<string>();
const listeners = new Set<() => void>();
let snapshot = false;

function notify(): void {
  const next = layers.size > 0;
  if (next === snapshot) return;
  snapshot = next;
  for (const listener of listeners) listener();
}

/** Bir katmanı aç/kapat. Aynı kimlik tekrar açılırsa etkisizdir. */
export function setOverlay(id: string, open: boolean): void {
  if (open) layers.add(id);
  else layers.delete(id);
  notify();
}

/** Şu anda herhangi bir katman açık mı? */
export function isAnyOverlayOpen(): boolean {
  return layers.size > 0;
}

/** Açık katmanların kimlikleri (test ve hata ayıklama için). */
export function openOverlays(): string[] {
  return [...layers];
}

export function subscribeOverlays(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Katman durumunu React'e bağlar. */
export function useAnyOverlayOpen(): boolean {
  return useSyncExternalStore(subscribeOverlays, isAnyOverlayOpen, () => false);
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
