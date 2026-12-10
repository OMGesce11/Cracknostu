import { useCallback, useRef, type ReactNode } from "react";
import type { Tab } from "../hooks/useBrowser";
import { SPLIT_GAP, type PaneRect } from "../lib/split";
import { cn } from "../lib/utils";

type SplitStageProps = {
  tabs: Tab[];
  activeId: string;
  rects: PaneRect[];
  orientation: "vertical" | "horizontal";
  size: { width: number; height: number };
  onFocus: (tabId: string) => void;
  onRatio: (value: number) => void;
  onRowRatio: (value: number) => void;
  renderPane: (tab: Tab, index: number) => ReactNode;
};

/**
 * Bölünmüş ekran sahnesi.
 *
 * Paneller `computePaneRects` ile hesaplanan mutlak konumlara yerleşir; aradaki
 * boşlukta sürüklenebilir ayırıcılar bulunur. Aynı dikdörtgenler Tauri alt
 * webview'lerini konumlandırmak için de kullanılır.
 */
export function SplitStage({
  tabs,
  activeId,
  rects,
  orientation,
  size,
  onFocus,
  onRatio,
  onRowRatio,
  renderPane,
}: SplitStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const grid = rects.length >= 3;

  const startDrag = useCallback(
    (axis: "x" | "y") => (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const element = containerRef.current;
      if (!element) return;
      const box = element.getBoundingClientRect();
      const target = event.currentTarget;
      target.setPointerCapture(event.pointerId);

      const move = (moveEvent: PointerEvent) => {
        if (axis === "x") {
          const ratio = (moveEvent.clientX - box.left) / Math.max(1, box.width);
          onRatio(ratio);
        } else {
          const ratio = (moveEvent.clientY - box.top) / Math.max(1, box.height);
          onRowRatio(ratio);
        }
      };
      const end = () => {
        target.releasePointerCapture?.(event.pointerId);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
    },
    [onRatio, onRowRatio],
  );

  const showVerticalDivider = rects.length === 4 || (rects.length === 2 && orientation === "vertical");
  const showHorizontalDivider = rects.length === 4 || (rects.length === 2 && orientation === "horizontal");

  // Ayırıcı, ilk panelin bittiği yerde (boşluğun içinde) durur.
  const dividerX = rects[0]?.width ?? 0;
  const dividerY = rects[0]?.height ?? 0;

  return (
    <div
      ref={containerRef}
      data-split={rects.length > 1 ? (grid ? "grid" : orientation) : "single"}
      className="relative h-full w-full overflow-hidden"
    >
      {tabs.map((tab, index) => {
        const rect = rects[index];
        if (!rect) return null;
        const focused = tab.id === activeId && rects.length > 1;
        return (
          <div
            key={tab.id}
            data-native-pane
            data-pane={index}
            data-tab={tab.id}
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
            }}
            onPointerDown={() => onFocus(tab.id)}
            className={cn(
              "absolute overflow-hidden rounded-xl bg-content ring-1 transition-shadow",
              focused ? "ring-accent/35" : "ring-ink/10",
            )}
          >
            {renderPane(tab, index)}
          </div>
        );
      })}

      {rects.length > 1 && showVerticalDivider && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Dikey bölmeyi sürükle"
          onPointerDown={startDrag("x")}
          style={{ left: dividerX, top: 0, height: size.height, width: SPLIT_GAP }}
          className="group absolute z-10 cursor-col-resize touch-none hover:bg-accent/20"
        />
      )}

      {rects.length > 1 && showHorizontalDivider && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Yatay bölmeyi sürükle"
          onPointerDown={startDrag("y")}
          style={{ top: dividerY, left: 0, width: size.width, height: SPLIT_GAP }}
          className="group absolute z-10 cursor-row-resize touch-none hover:bg-accent/20"
        />
      )}

      {rects.length > 1 && rects.length <= 4 && (
        <div
          aria-hidden
          style={{
            left: dividerX + SPLIT_GAP / 2,
            top: grid || orientation === "horizontal" ? dividerY + SPLIT_GAP / 2 : size.height / 2,
          }}
          className={cn(
            "pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink/25",
            grid ? "h-4 w-4" : orientation === "vertical" ? "h-12 w-[4px]" : "h-[4px] w-12",
          )}
        />
      )}
    </div>
  );
}
