import { useEffect, useState, type RefObject } from "react";

export type ContentRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const EMPTY: ContentRect = { x: 0, y: 0, width: 0, height: 0 };

/**
 * İçerik alanının pencere iç koordinatlarını (CSS px = mantıksal px) ölçer.
 * Tauri alt webview'leri bu dikdörtgene yerleştirilir.
 */
export function useContentRect(ref: RefObject<HTMLElement | null>): ContentRect {
  const [rect, setRect] = useState<ContentRect>(EMPTY);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const measure = () => {
      const box = element.getBoundingClientRect();
      const next: ContentRect = {
        x: Math.max(0, Math.round(box.left)),
        y: Math.max(0, Math.round(box.top)),
        width: Math.max(0, Math.round(box.width)),
        height: Math.max(0, Math.round(box.height)),
      };
      setRect((previous) =>
        previous.x === next.x &&
        previous.y === next.y &&
        previous.width === next.width &&
        previous.height === next.height
          ? previous
          : next,
      );
    };

    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref]);

  return rect;
}
