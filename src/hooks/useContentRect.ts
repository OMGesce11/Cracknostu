import { useEffect, useState, type RefObject } from "react";

export type ContentRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const EMPTY: ContentRect = { x: 0, y: 0, width: 0, height: 0 };

/**
 * Bir öğenin pencere içi dikdörtgenini **o anda** (senkron) okur.
 *
 * Alt webview yerleşimi için kritik: React state bir kare geç gelebilir; bu
 * yüzden `tab_sync` çağrısından hemen önce ölçüm doğrudan DOM'dan yapılır.
 * Değerler CSS px = mantıksal px'tir.
 */
export function readContentRect(element: HTMLElement | null | undefined): ContentRect | null {
  if (!element) return null;
  const box = element.getBoundingClientRect();
  if (!Number.isFinite(box.left) || !Number.isFinite(box.top)) return null;
  return {
    x: Math.max(0, Math.round(box.left)),
    y: Math.max(0, Math.round(box.top)),
    width: Math.max(0, Math.round(box.width)),
    height: Math.max(0, Math.round(box.height)),
  };
}

/** Öğenin altındaki (pencereye göre) boşluk — alt araç çubuğu için güvenli pay. */
export function bottomGapOf(rect: ContentRect, viewportHeight: number): number {
  const viewport = Number.isFinite(viewportHeight) ? viewportHeight : 0;
  return Math.max(0, Math.round(viewport - (rect.y + rect.height)));
}

const sameRect = (a: ContentRect, b: ContentRect) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/**
 * İçerik alanının pencere iç koordinatlarını (CSS px = mantıksal px) ölçer.
 *
 * Tauri alt webview'leri bu dikdörtgene yerleştirilir. Yalnızca boyut değişimi
 * değil, **konum** değişimi de izlenir: üstteki şeritler (bildirim, zapper,
 * eklenti köprüsü) açılıp kapandığında içerik alanı aşağı kayar ve alt
 * webview'in de aynı anda kayması gerekir.
 */
export function useContentRect(ref: RefObject<HTMLElement | null>): ContentRect {
  const [rect, setRect] = useState<ContentRect>(EMPTY);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const measure = () => {
      const next = readContentRect(element);
      if (!next) return;
      setRect((previous) => (sameRect(previous, next) ? previous : next));
    };

    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // Sekme şeridi/araç çubuğu kendi boyutunu değiştirmeden içeriği kaydırabilir
    // (ör. bir şerit eklenmesi). Bu durumda kutu boyutu değişse de konumu
    // değişmeyen bir ara katman olabilir; bu yüzden kapsayıcı da izlenir.
    if (element.parentElement) observer.observe(element.parentElement);
    if (typeof document !== "undefined" && document.body) observer.observe(document.body);

    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { capture: true, passive: true });
    window.visualViewport?.addEventListener("resize", measure);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, { capture: true });
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [ref]);

  return rect;
}
