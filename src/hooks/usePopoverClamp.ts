import { useLayoutEffect, useRef } from "react";

/** Keep a toolbar popover inside both its clipping surface and the viewport. */
export function usePopoverClamp(openUp: boolean, enabled = true) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !enabled) return;
    const update = () => {
      const anchor = node.parentElement;
      if (!anchor) return;
      const surface = node.closest("main")?.getBoundingClientRect();
      const left = Math.max(0, surface?.left ?? 0) + 8;
      const right = Math.min(window.innerWidth, surface?.right ?? window.innerWidth) - 8;
      const top = Math.max(0, surface?.top ?? 0) + 8;
      const bottom = Math.min(window.innerHeight, surface?.bottom ?? window.innerHeight) - 8;
      const origin = anchor.getBoundingClientRect();
      const available = openUp ? origin.top - top - 8 : bottom - origin.bottom - 8;
      node.style.maxHeight = `${Math.max(0, available)}px`;
      node.style.maxWidth = `${Math.max(0, right - left)}px`;
      node.style.translate = "";
      const rect = node.getBoundingClientRect();
      const shift = rect.left < left ? left - rect.left : rect.right > right ? right - rect.right : 0;
      if (shift) node.style.translate = `${shift}px 0`;
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(node.parentElement!);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      observer?.disconnect();
    };
  }, [openUp, enabled]);
  return ref;
}
