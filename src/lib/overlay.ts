/**
 * Açılır katman (overlay) kaydı.
 *
 * Tauri'nin yerel alt webview'leri ana arayüzün **üstünde** çizilir; bu yüzden
 * sayfa açıkken açılan bir menü/popover alt webview'in arkasında kalır.
 *
 * Eski çözüm alt webview'i tamamen gizlemekti (`visible: false`); bu, sayfayı
 * bir anda boş mavi bir yer tutucuya çeviriyordu. Yeni çözüm:
 *
 *  - **Açılır menü / popover** açıkken sayfa görünür kalır, yalnızca `tab_sync`
 *    dikdörtgeni menünün alt kenarına kadar aşağı kaydırılır ve yüksekliği aynı
 *    oranda azaltılır (`overlayInset`).
 *  - **Tam ekran modal** (ayarlar) açıkken alt webview gizlenir (`hide: true`).
 *
 * Her bileşen kendi katmanını kimlikle bildirir; katmanın **alt kenarı**
 * (`bottom`, pencere koordinatı) `useOverlayPanel` ile gerçek DOM ölçümünden
 * gelir. Ölçüm yoksa `OVERLAY_DEFAULT_SHIFT` kadar güvenli bir kaydırma uygulanır.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/** Menünün alt kenarı bilinmiyorsa uygulanacak kaydırma (px). */
export const OVERLAY_DEFAULT_SHIFT = 220;
/** Menü ile sayfa arasında bırakılan nefes payı (px). */
export const OVERLAY_EDGE_GAP = 8;
/** Sayfadan her zaman görünür kalması gereken en az yükseklik (px). */
export const OVERLAY_MIN_VISIBLE = 120;

export type OverlayOptions = {
  /** Panelin alt kenarı (pencere/görünüm koordinatı, px). 0 → bilinmiyor. */
  bottom?: number;
  /** true ise alt webview tamamen gizlenir (tam ekran modal). */
  hide?: boolean;
};

/** Arayüze açılan katman durumu. */
export type OverlayState = {
  /** Herhangi bir katman açık mı? */
  open: boolean;
  /** Katmanlardan biri alt webview'in gizlenmesini istiyor mu? */
  hide: boolean;
  /** Açık katmanların en alt kenarı (pencere koordinatı, px). 0 → bilinmiyor. */
  bottom: number;
};

type Layer = { bottom: number; hide: boolean };

const layers = new Map<string, Layer>();
const listeners = new Set<() => void>();

/** `useSyncExternalStore` aynı nesneyi görmelidir: durum yalnızca değişince yenilenir. */
let cache: OverlayState = { open: false, hide: false, bottom: 0 };

function compute(): OverlayState {
  let open = false;
  let hide = false;
  let bottom = 0;

  for (const layer of layers.values()) {
    open = true;
    if (layer.hide) hide = true;
    if (layer.bottom > bottom) bottom = layer.bottom;
  }

  return { open, hide, bottom };
}

function publish(): void {
  const next = compute();
  if (
    next.open === cache.open &&
    next.hide === cache.hide &&
    next.bottom === cache.bottom
  ) {
    return;
  }
  cache = next;
  for (const listener of listeners) listener();
}

/** Bir katmanı aç/kapat. Aynı kimlik tekrar açılırsa seçenekler tazelenir. */
export function setOverlay(id: string, open: boolean, options: OverlayOptions = {}): void {
  if (!open) {
    if (layers.delete(id)) publish();
    return;
  }

  const bottom = Number.isFinite(options.bottom) ? Math.max(0, Math.round(options.bottom ?? 0)) : 0;
  layers.set(id, { bottom, hide: Boolean(options.hide) });
  publish();
}

/** Açık bir katmanın ölçülen alt kenarını günceller (yeniden kayıt yapmaz). */
export function setOverlayBottom(id: string, bottom: number): void {
  const layer = layers.get(id);
  if (!layer) return;

  const next = Number.isFinite(bottom) ? Math.max(0, Math.round(bottom)) : 0;
  if (layer.bottom === next) return;

  layer.bottom = next;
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

/**
 * Alt webview'in üstten ne kadar aşağı kaydırılacağını hesaplar.
 *
 * @param state     Açık katman durumu (`overlayState()` veya hook).
 * @param rectTop   İçerik alanının pencere içindeki üst kenarı (px).
 * @param rectHeight İçerik alanının yüksekliği (px).
 *
 * Menü yoksa ya da modal gizlenmesi isteniyorsa `0` döner. Ölçülen alt kenar
 * yoksa `OVERLAY_DEFAULT_SHIFT` kullanılır. Sayfadan en az
 * `OVERLAY_MIN_VISIBLE` kadar yer kalacak şekilde sınırlanır.
 */
export function overlayInset(state: OverlayState, rectTop: number, rectHeight: number): number {
  if (!state.open || state.hide) return 0;

  const raw =
    state.bottom > 0 ? state.bottom - rectTop + OVERLAY_EDGE_GAP : OVERLAY_DEFAULT_SHIFT;
  const limit = Math.max(0, rectHeight - OVERLAY_MIN_VISIBLE);
  const clamped = Math.max(0, Math.min(Math.round(raw), limit));

  // Ölçülen menü zaten içerik alanının üstündeyse kaydırma gerekmez.
  return clamped;
}

export function subscribeOverlays(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const EMPTY: OverlayState = { open: false, hide: false, bottom: 0 };

/** Katman durumunu React'e bağlar. */
export function useOverlayState(): OverlayState {
  return useSyncExternalStore(subscribeOverlays, overlayState, () => EMPTY);
}

/** Herhangi bir katman açık mı? (gizleme kararı vermeyen eski davranış) */
export function useAnyOverlayOpen(): boolean {
  return useOverlayState().open;
}

/**
 * Bileşen içinden katman bildirir: `open` doğruyken katman açık sayılır,
 * bileşen kapanınca (veya `open` false olunca) kayıt temizlenir.
 */
export function useOverlayLayer(id: string, open: boolean, options: OverlayOptions = {}): void {
  const { bottom, hide } = options;

  useEffect(() => {
    setOverlay(id, open, { bottom, hide });
    return () => setOverlay(id, false);
  }, [id, open, bottom, hide]);
}

/**
 * Panelin kendi DOM ölçümünü katmana yazar.
 *
 * Dönen `ref` panelin kök elemanına verilir; panel açıldığında gerçek alt kenar
 * (`getBoundingClientRect().bottom`) ölçülür, boyutu değişirse (içerik
 * yüklenmesi, listeleme) `ResizeObserver` ile tazelenir. Böylece sayfa tam
 * menünün bittiği yerde başlar; ne menü sayfanın altında kalır ne de gereksiz
 * boşluk oluşur.
 */
export function useOverlayPanel(id: string, open: boolean): (node: HTMLElement | null) => void {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const ref = useCallback((element: HTMLElement | null) => setNode(element), []);

  // Katmanı aç/kapat: kapanınca kayıt silinir.
  useEffect(() => {
    setOverlay(id, open);
    return () => setOverlay(id, false);
  }, [id, open]);

  // Ölçüm: panel yerleştiğinde ve boyutu değiştiğinde alt kenarı güncelle.
  useEffect(() => {
    if (!open || !node) return;

    const measure = () => setOverlayBottom(id, node.getBoundingClientRect().bottom);
    measure();

    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(node);
    window.addEventListener("resize", measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [id, open, node]);

  return ref;
}
