import { LoaderCircle, Moon, Plus, X, Pin, VolumeX } from "lucide-react";
import { useRef, useState } from "react";
import type { Tab } from "../hooks/useBrowser";
import { useOverlayLayer } from "../lib/overlay";
import { cn } from "../lib/utils";
import { Favicon } from "./Favicon";
import { TabContextMenu, type TabMenuState } from "./TabContextMenu";
import { LOGO_INK } from "../lib/brand";

type TabStripProps = {
  tabs: Tab[];
  activeId: string;
  /** Panel içinde gösterilen sekmeler (bölünmüş görünüm göstergesi). */
  paneIds: string[];
  orientation: "horizontal" | "vertical";
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNewTab: () => void;
  /** Tek sekme yukarı/aşağı sürüklendiğinde yüzen balona çevir. */
  onFloatTab?: (id: string) => void;
  /** Sekme şeridin dışına bırakıldı: hedef pencereye taşınır veya pencere açılır. */
  onDropTab?: (tab: Tab, point: { clientX: number; clientY: number }) => void;
  onNativeMenu?: (tab: Tab, point: { x: number; y: number }) => void;
  onMenuAction?: (action: "split-v" | "split-h" | "grid" | "detach" | "close", id: string) => void;
};

/**
 * Sekme şeridi — yatay (üst/alt) veya dikey (sol/sağ) yerleşir.
 *
 * Sekme hover'ında ortada kart **açılmaz**. Gerçek RAM/ses ölçümü sol alt
 * köşedeki **📊 Sekme Durumu** düğmesinin açtığı panelde toplu gösterilir.
 *
 * **Sürükle-bırak:** sekme 10 px'den fazla sürüklenip şeridin dışına
 * bırakılırsa `onDropTab` çağrılır → başka pencereye eklenir veya yeni
 * bağımsız pencere açılır.
 */
export function TabStrip({
  tabs,
  activeId,
  paneIds,
  orientation,
  onSelect,
  onClose,
  onNewTab,
  onFloatTab,
  onDropTab,
  onMenuAction,
  onNativeMenu,
}: TabStripProps) {
  const vertical = orientation === "vertical";
  const [menu, setMenu] = useState<TabMenuState | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const [ghost, setGhost] = useState<{ tab: Tab; x: number; y: number } | null>(null);
  // Sürükleme hayaleti sayfanın üstünde kalmalı (sayfa gizlenmez).
  useOverlayLayer("tab-drag-ghost", Boolean(ghost));
  const suppressClick = useRef(false);

  /** Sürükleme: imleci izleyen hayalet çip + bırakma noktası. */
  const beginDrag = (tab: Tab, event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (!onDropTab && !onFloatTab)) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;
    // İmleç pencere sınırının dışına çıksa da sürükleme sürer: bırakma noktası
    // ekran koordinatına çevrilebilsin diye işaretçi yakalanır.
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* yakalama desteklenmiyorsa pencere içi sürükleme yine çalışır */
    }

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 10) return;
      moved = true;
      setGhost({ tab, x: moveEvent.clientX, y: moveEvent.clientY });
    };

    const onUp = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setGhost(null);
      if (!moved) return;
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);

      const strip = stripRef.current?.getBoundingClientRect();
      const inside = strip
        ? upEvent.clientX >= strip.left &&
          upEvent.clientX <= strip.right &&
          upEvent.clientY >= strip.top &&
          upEvent.clientY <= strip.bottom
        : false;

      if (!inside && onDropTab) {
        onDropTab(tab, { clientX: upEvent.clientX, clientY: upEvent.clientY });
        return;
      }
      // Aynı şerit içinde dikey sürükleme: yüzen balona çevir.
      if (onFloatTab && Math.abs(upEvent.clientY - startY) >= 40) onFloatTab(tab.id);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
    window.addEventListener("pointercancel", onUp, { once: true });
  };

  return (
    <div
      data-tab-bar
      data-layer="tabs"
      className={cn(
        // Sekme şeridi de her zaman üst katmanda (arka plan altında kalmaz).
        "relative z-40 flex min-h-0",
        vertical ? "h-full w-[178px] flex-col gap-1" : "w-full min-w-0 items-center gap-1",
      )}
    >
      <div
        ref={stripRef}
        role="tablist"
        aria-label="Sekmeler"
        aria-orientation={vertical ? "vertical" : "horizontal"}
        className={cn(
          "no-scrollbar flex min-h-0 min-w-0 gap-1",
          vertical ? "flex-1 flex-col overflow-y-auto" : "items-center overflow-x-auto",
        )}
      >
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          const inPane = paneIds.includes(tab.id);
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              data-tab
              data-active={active ? "true" : "false"}
              data-sleeping={tab.sleeping ? "true" : "false"}
              tabIndex={0}
              onPointerDown={(event) => beginDrag(tab, event)}
              onClick={() => {
                if (suppressClick.current) return;
                onSelect(tab.id);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(tab.id);
                }
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                if (onNativeMenu) { onNativeMenu(tab, { x: event.clientX, y: event.clientY }); return; }
                if (!onMenuAction) return;
                setMenu({ tabId: tab.id, x: event.clientX, y: event.clientY });
              }}
              className={cn(
                "group relative flex h-8 cursor-default items-center gap-2 rounded-lg px-2.5 transition-colors duration-150",
                vertical ? "w-full shrink-0" : "w-[176px] shrink-0",
                active ? "bg-surface text-ink" : "text-inkmuted hover:bg-ink/7",
                ghost?.tab.id === tab.id && "opacity-40",
              )}
            >
              <span className="grid h-4 w-4 shrink-0 place-items-center">
                {tab.loading ? (
                  <LoaderCircle size={13} strokeWidth={1.5} className="animate-spin text-accent" />
                ) : tab.url ? (
                  <Favicon url={tab.url} size={14} />
                ) : (
                  <img
                    src={LOGO_INK}
                    alt=""
                    aria-hidden
                    draggable={false}
                    className="h-[13px] w-[13px] object-contain opacity-80"
                  />
                )}
              </span>

              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-[calc(12px*var(--cn-text))]",
                  active ? "font-medium text-ink" : "font-normal",
                )}
              >
                {tab.title}
              </span>

              {tab.pinned && <Pin size={12} aria-label="Sabitlenmiş sekme" />}
              {tab.muted && <VolumeX size={12} aria-label="Sesi kapatılmış sekme" />}
              {/* Hafif uyku: sayfa bellekten boşaltıldı, başlık/simge/adres durur. */}
              {tab.sleeping && (
                <span
                  aria-label="Uykuda"
                  title="Uykuda — sekmeye dönünce kaldığı yerden açılır"
                  data-tab-sleeping
                  className="grid h-4 w-4 shrink-0 place-items-center text-accent/70"
                >
                  <Moon size={11} strokeWidth={1.6} />
                </span>
              )}

              {inPane && paneIds.length > 1 && (
                <span
                  aria-label="Panelde açık"
                  title="Panelde açık"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent/70"
                />
              )}

              <button
                type="button"
                data-tab-close
                style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
                onPointerDown={(event) => event.stopPropagation()}
                onMouseDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
                aria-label={`${tab.title} sekmesini kapat`}
                title="Sekmeyi kapat"
                className={cn(
                  "relative z-10 grid h-4 w-4 shrink-0 place-items-center rounded text-inkmuted transition",
                  "opacity-0 hover:bg-ink/12 hover:text-ink group-hover:opacity-100",
                  active && "opacity-60",
                )}
              >
                <X size={11} strokeWidth={1.5} />
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onNewTab}
        aria-label="Yeni sekme"
        title="Yeni sekme (Ctrl+T)"
        className={cn(
          "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-inkmuted transition-colors",
          "hover:bg-ink/8 hover:text-ink active:scale-95",
          vertical && "mb-0.5",
        )}
      >
        <Plus size={16} strokeWidth={1.5} />
      </button>

      {/* Sürükleme hayaleti: imleci izler (yalnızca bu pencerede görünür). */}
      {ghost && (
        <div
          className="pointer-events-none fixed z-[80] flex max-w-[220px] items-center gap-1.5 rounded-lg bg-panel/95 px-2.5 py-1.5 text-[calc(11px*var(--cn-text))] font-medium text-ink shadow-lift ring-1 ring-accent/40"
          style={{ left: ghost.x + 12, top: ghost.y + 10 }}
        >
          {ghost.tab.url ? <Favicon url={ghost.tab.url} size={12} /> : null}
          <span className="truncate">{ghost.tab.title}</span>
        </div>
      )}

      {menu && onMenuAction && (
        <TabContextMenu
          state={menu}
          onSplit={(id, mode) => {
            setMenu(null);
            onMenuAction(mode === "vertical" ? "split-v" : "split-h", id);
          }}
          onGrid={(id) => {
            setMenu(null);
            onMenuAction("grid", id);
          }}
          onDetach={(id) => {
            setMenu(null);
            onMenuAction("detach", id);
          }}
          onClose={(id) => {
            setMenu(null);
            onMenuAction("close", id);
          }}
          onDismiss={() => setMenu(null)}
        />
      )}
    </div>
  );
}
