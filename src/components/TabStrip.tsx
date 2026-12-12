import { Cpu, LoaderCircle, Moon, Plus, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Tab } from "../hooks/useBrowser";
import { hideTabCard, showTabCard, type TabMetrics } from "../lib/bridge";
import { useOverlayLayer } from "../lib/overlay";
import { cn, hostOf } from "../lib/utils";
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
  /** Sekme hover kartı için gerçek bellek/ses ölçümü (ana süreç IPC). */
  onTabMetrics?: (label: string) => Promise<TabMetrics | null>;
  onMenuAction?: (action: "split-v" | "split-h" | "grid" | "detach" | "close", id: string) => void;
};

/** Bellek çubuğu ölçeği: 640 MB ve üzeri dolu görünür. */
const MEMORY_SCALE_MB = 640;

const LEVEL_TONE: Record<string, string> = {
  tasarruf: "text-accent/80",
  normal: "text-accent",
  uyarı: "text-amber-600",
  yüksek: "text-rose-600",
};

const LEVEL_BAR: Record<string, string> = {
  tasarruf: "bg-accent/35",
  normal: "bg-accent",
  uyarı: "bg-amber-500",
  yüksek: "bg-rose-500",
};

/** Ölçüm gelmezse kartın sonsuz "ölçülüyor" durumunda kalmaması için boş kayıt. */
function emptyMetrics(tab: Tab): TabMetrics {
  return {
    label: tab.label,
    url: tab.url ?? "",
    title: tab.title,
    pid: null,
    memoryMB: 0,
    audible: false,
    muted: false,
    sleeping: Boolean(tab.sleeping),
    visible: true,
    level: tab.sleeping ? "tasarruf" : "normal",
  };
}

function memoryText(metrics: TabMetrics): string {
  if (metrics.sleeping) return "Uyuyor — bellekten boşaltıldı";
  const mb = Math.round(metrics.memoryMB);
  // Ölçüm geldiyse asla sonsuz "ölçülüyor" metninde kalmayız: gerçek değer
  // yoksa bunu açıkça söyleriz.
  if (mb <= 0) return "Bellek ölçülemedi";
  if (mb >= 400) return `Yüksek bellek kullanımı: ${mb} MB`;
  return `Bellek kullanımı: ${mb} MB`;
}

/**
 * Sekme şeridi — yatay (üst/alt) veya dikey (sol/sağ) yerleşir.
 *
 * İki etkileşim Chrome/Brave ile aynıdır:
 *
 *  • **Hover kartı:** sekmenin üzerinde ~300 ms durunca tam başlık, alan adı,
 *    ses durumu ve o sekmenin **gerçek** RAM tüketimi görünür. Değer ana
 *    süreçten (`app.getAppMetrics` + `getProcessMemoryInfo`) gelir; kart
 *    açıkken 2 sn'de bir tazelenir.
 *  • **Sürükle-bırak:** sekme 10 px'den fazla sürüklenip şeridin dışına
 *    bırakılırsa `onDropTab` çağrılır → başka pencereye eklenir veya yeni
 *    bağımsız pencere açılır.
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
  onTabMetrics,
  onMenuAction,
}: TabStripProps) {
  const vertical = orientation === "vertical";
  const [menu, setMenu] = useState<TabMenuState | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const [card, setCard] = useState<{ tab: Tab; metrics: TabMetrics | null; x: number; y: number } | null>(null);
  const [ghost, setGhost] = useState<{ tab: Tab; x: number; y: number } | null>(null);
  /**
   * Electron kabuğunda kart **ayrı şeffaf BrowserWindow**'da çizilir; DOM
   * kopyası yalnız masaüstü dışı önizleme için tutulur.
   */
  const nativeCard =
    typeof window !== "undefined" &&
    (window as unknown as { cracknostuShell?: { kind?: string } }).cracknostuShell?.kind === "electron";
  // Sürükleme hayaleti sayfanın üstünde kalmalı (sayfa gizlenmez).
  useOverlayLayer("tab-drag-ghost", Boolean(ghost));
  // Kart titremesini önleyen debounce: üzerine gelince 150 ms bekle, ayrılınca
  // 120 ms sonra kapat. Aradaki kısa sıçramalar kartı kapatmaz.
  const HOVER_OPEN_MS = 150;
  const HOVER_CLOSE_MS = 120;
  const hoverTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const suppressClick = useRef(false);

  const cancelHoverTimers = () => {
    if (hoverTimer.current) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const clearHover = () => {
    cancelHoverTimers();
    setCard(null);
  };

  /** 120 ms kapanış gecikmesi: imleç sekme/card sınırında titrese bile kart kalır. */
  const scheduleHoverClose = () => {
    if (hoverTimer.current) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setCard(null);
    }, HOVER_CLOSE_MS);
  };

  // Kart açıkken ölçüm tazelenir: RAM değeri canlı kalır.
  useEffect(() => {
    if (!card || !onTabMetrics) return;
    let alive = true;
    const refresh = () => {
      void onTabMetrics(card.tab.label).then((metrics) => {
        if (alive && metrics) setCard((current) => (current ? { ...current, metrics } : current));
      });
    };
    refresh();
    const id = window.setInterval(refresh, 2000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
    // Yalnız sekme değişince yeniden kurulur; konum tazelemeyi tetiklemez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.tab.label, onTabMetrics]);

  useEffect(() => () => clearHover(), []);

  /**
   * Hover kartını ana süreçteki ayrı pencereye aktarır.
   *
   * Sayfanın `WebContentsView`'i **hiç gizlenmez**; kart kendi penceresinde
   * yerinde güncellenir. Ölçüm sonucu geldiğinde aynı pencere yeniden
   * konumlandırılmadan içeriği tazelenir → titreme/kararma yok.
   */
  useEffect(() => {
    if (!nativeCard) return;
    if (!card) {
      void hideTabCard();
      return;
    }
    const metrics = card.metrics;
    const memoryMB = metrics ? Math.round(metrics.memoryMB) : 0;
    void showTabCard(card.x, card.y, {
      title: card.tab.title || "Yeni sekme",
      host: card.tab.url ? hostOf(card.tab.url) : "Ana sayfa",
      url: card.tab.url || "",
      pid: metrics?.pid ?? null,
      sleeping: Boolean(card.tab.sleeping),
      muted: Boolean(metrics?.muted),
      audible: Boolean(metrics?.audible),
      memoryMB,
      memoryText: metrics ? memoryText(metrics) : "Bellek ölçülüyor…",
      level: metrics?.level || "normal",
      barPercent: Math.min(100, Math.round(((metrics?.memoryMB || 0) / MEMORY_SCALE_MB) * 100)),
    });
  }, [nativeCard, card]);

  useEffect(
    () => () => {
      if (nativeCard) void hideTabCard();
    },
    [nativeCard],
  );

  const openCard = (tab: Tab, element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    const width = 300;
    // Kart ekranın ortasında değil, imlecin üzerindeki sekme düğmesinin
    // **sol alt** köşesinden açılır. Sağ kenara yaklaşırsa sola yaslanır.
    const x = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const y = rect.bottom + 4;
    setCard({ tab, metrics: null, x, y });
    if (onTabMetrics) {
      let settled = false;
      const fallbackTimer = window.setTimeout(() => {
        if (settled) return;
        setCard((current) =>
          current && current.tab.id === tab.id && !current.metrics
            ? { ...current, metrics: emptyMetrics(tab) }
            : current,
        );
      }, 1200);
      void onTabMetrics(tab.label)
        .then((metrics) => {
          settled = true;
          window.clearTimeout(fallbackTimer);
          setCard((current) => (current && current.tab.id === tab.id ? { ...current, metrics: metrics ?? emptyMetrics(tab) } : current));
        })
        .catch(() => {
          settled = true;
          window.clearTimeout(fallbackTimer);
          setCard((current) => (current && current.tab.id === tab.id ? { ...current, metrics: emptyMetrics(tab) } : current));
        });
    }
  };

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
      clearHover();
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
      onPointerLeave={scheduleHoverClose}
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
              onMouseEnter={(event) => {
                if (ghost) return;
                const element = event.currentTarget;
                cancelHoverTimers();
                hoverTimer.current = window.setTimeout(() => {
                  hoverTimer.current = null;
                  openCard(tab, element);
                }, HOVER_OPEN_MS);
              }}
              onMouseLeave={scheduleHoverClose}
              onPointerDownCapture={clearHover}
              onFocus={(event) => {
                cancelHoverTimers();
                openCard(tab, event.currentTarget);
              }}
              onBlur={scheduleHoverClose}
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
                clearHover();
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

              {/* Ses çalıyor: Chrome gibi sekme üzerinde küçük hoparlör rozeti. */}
              {card?.tab.id === tab.id && card.metrics?.audible && (
                <span
                  aria-label="Ses çalıyor"
                  className="grid h-4 w-4 shrink-0 place-items-center text-accent"
                >
                  <Volume2 size={11} strokeWidth={1.7} />
                </span>
              )}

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
                onMouseEnter={clearHover}
                onPointerEnter={clearHover}
                onClick={(event) => {
                  event.stopPropagation();
                  clearHover();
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

      {/* Hover kartı: tam başlık, alan adı, ses ve gerçek RAM. */}
      {card && !nativeCard && (
        <div
          role="tooltip"
          data-tab-card
          className="pointer-events-none fixed z-[70] w-[272px] animate-pop rounded-xl bg-panel/97 p-3 shadow-lift ring-1 ring-ink/12 backdrop-blur-sm"
          style={{ left: card.x, top: card.y }}
        >
          <p className="line-clamp-3 text-[calc(12px*var(--cn-text))] font-semibold leading-snug text-ink">
            {card.tab.title || "Yeni sekme"}
          </p>
          <p className="mt-1 truncate text-[calc(10.5px*var(--cn-text))] text-inkmuted">
            {card.tab.url ? hostOf(card.tab.url) : "Ana sayfa"}
            {card.metrics?.pid ? ` · PID ${card.metrics.pid}` : ""}
            {card.tab.sleeping ? " · Uyuyor" : ""}
          </p>

          {/* Ses durumu her zaman görünür (Chrome/Brave kartı gibi). */}
          <p
            data-tab-card-audio
            className={cn(
              "mt-1.5 flex items-center gap-1.5 text-[calc(10.5px*var(--cn-text))] font-medium",
              card.metrics?.audible ? "text-accent" : "text-inkmuted",
            )}
          >
            {!card.metrics ? (
              <LoaderCircle size={11} strokeWidth={1.7} className="animate-spin" />
            ) : card.metrics.muted ? (
              <VolumeX size={11} strokeWidth={1.7} />
            ) : card.metrics.audible ? (
              <Volume2 size={11} strokeWidth={1.7} />
            ) : (
              <VolumeX size={11} strokeWidth={1.7} />
            )}
            {!card.metrics
              ? "Ses durumu ölçülüyor…"
              : card.metrics.muted
                ? "Bu sekmede ses kapalı"
                : card.metrics.audible
                  ? "Bu sekmede ses çalınıyor"
                  : "Ses yok"}
          </p>

          <div className="mt-2 border-t border-line/60 pt-2">
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  "flex items-center gap-1.5 text-[calc(10px*var(--cn-text))] font-medium",
                  card.metrics ? LEVEL_TONE[card.metrics.level] || "text-inkmuted" : "text-inkmuted",
                )}
              >
                <Cpu size={11} strokeWidth={1.7} />
                {card.metrics ? memoryText(card.metrics) : "Ölçülüyor…"}
              </span>
              {card.metrics ? (
                <span className="shrink-0 text-[calc(9.5px*var(--cn-text))] font-semibold text-inkmuted">
                  {Math.round(card.metrics.memoryMB)} MB
                </span>
              ) : null}
            </div>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-ink/10">
              <span
                className={cn(
                  "block h-full rounded-full transition-[width] duration-300",
                  LEVEL_BAR[card.metrics?.level || "normal"],
                )}
                style={{
                  width: `${Math.min(100, Math.round(((card.metrics?.memoryMB || 0) / MEMORY_SCALE_MB) * 100))}%`,
                }}
              />
            </div>
            {/* Chrome/Brave kartındaki gibi sekmeyi ayırma kısayolu. */}
            <p className="mt-2 text-[calc(9px*var(--cn-text))] text-inkmuted/70">
              Sürükleyip bırakın → yeni pencere · sağ tık → seçenekler
            </p>
          </div>
        </div>
      )}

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
