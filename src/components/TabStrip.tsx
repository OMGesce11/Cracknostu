import { ArrowDownLeft, LoaderCircle, Moon, PictureInPicture2, Plus, X } from "lucide-react";
import { useState } from "react";
import type { Tab } from "../hooks/useBrowser";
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
  /** Sekme çubuğunu bağımsız yüzen pencereye ayır. */
  onDetachBar?: () => void;
  /** Ayrık pencere modunda mı? */
  detachedMode?: boolean;
  /** Ayrık sekme çubuğunu ana pencereye geri yerleştir. */
  onAttachBar?: () => void;
  onMenuAction?: (action: "split-v" | "split-h" | "grid" | "detach" | "close", id: string) => void;
};

/** Sekme şeridi — yatay (üst/alt) veya dikey (sol/sağ) yerleşir. */
export function TabStrip({
  tabs,
  activeId,
  paneIds,
  orientation,
  onSelect,
  onClose,
  onNewTab,
  onFloatTab,
  onDetachBar,
  detachedMode = false,
  onAttachBar,
  onMenuAction,
}: TabStripProps) {
  const vertical = orientation === "vertical";
  const [menu, setMenu] = useState<TabMenuState | null>(null);

  // Sağ tık menüsü açıkken alt webview'ler gizlenir (menü sayfanın altında kalmasın).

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
              title={tab.title}
              onPointerDown={(event) => {
                if (!onFloatTab || event.button !== 0) return;
                const startY = event.clientY;
                const onUp = (upEvent: PointerEvent) => {
                  window.removeEventListener("pointerup", onUp);
                  if (Math.abs(upEvent.clientY - startY) >= 40) {
                    onFloatTab(tab.id);
                  }
                };
                window.addEventListener("pointerup", onUp, { once: true });
              }}
              onClick={() => onSelect(tab.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(tab.id);
                }
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                if (!onMenuAction) return;
                setMenu({ tabId: tab.id, x: event.clientX, y: event.clientY });
              }}
              className={cn(
                "group relative flex h-8 cursor-default items-center gap-2 rounded-lg px-2.5 transition-colors duration-150",
                vertical ? "w-full shrink-0" : "w-[176px] shrink-0",
                active ? "bg-surface text-ink" : "text-inkmuted hover:bg-ink/7",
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
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
                aria-label={`${tab.title} sekmesini kapat`}
                title="Sekmeyi kapat"
                className={cn(
                  "grid h-4 w-4 shrink-0 place-items-center rounded text-inkmuted transition",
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

      {detachedMode && onAttachBar ? (
        <button
          type="button"
          data-tabbar-attach
          onClick={onAttachBar}
          title="Sekme çubuğunu ana pencereye geri yerleştir"
          aria-label="Sekme çubuğunu geri yerleştir"
          className="ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-md bg-accent/15 text-accent transition-colors hover:bg-accent/25"
        >
          <ArrowDownLeft size={13} strokeWidth={1.7} />
        </button>
      ) : onDetachBar ? (
        <button
          type="button"
          data-tabbar-detach
          onClick={onDetachBar}
          title="Sekme çubuğunu ayır"
          aria-label="Sekme çubuğunu ayır"
          className="ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
        >
          <PictureInPicture2 size={13} strokeWidth={1.6} />
        </button>
      ) : null}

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
