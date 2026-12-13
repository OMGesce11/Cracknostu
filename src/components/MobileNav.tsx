/**
 * Mobil alt gezinti çubuğu.
 *
 * Telefonda masaüstü sekme şeridi ve sol kenar çubuğu gizlenir; modern mobil
 * tarayıcılardaki (Safari / Brave) gibi **tek satırlık** bir çubuk kalır:
 * Geri (←), İleri (→), Ana Sayfa (⌂), Sekmeler ([n]) ve Menü (•••).
 *
 * Sekmeler ve menü, ekranın altından açılan **sayfa (bottom sheet)**
 * biçiminde gelir; böylece üst alan yalnız adres çubuğuna kalır.
 *
 * Dokunma hedefleri en az 44 px, ikonlar 1.5 px çizgi — masaüstü diliyle aynı.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, House, MoreHorizontal, Plus, SquareStack, X } from "lucide-react";
import { cn, hostOf } from "../lib/utils";
import { Favicon } from "./Favicon";
import { useI18n } from "../i18n";

export type MobileTab = { id: string; title: string; url: string };

type MobileNavProps = {
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onHome: () => void;
  tabs: MobileTab[];
  activeId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
  /** Menü sayfasının içeriği; `close` ile kapanır. */
  renderMenu: (close: () => void) => ReactNode;
};

type Sheet = "none" | "tabs" | "menu";

export function MobileNav({
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onHome,
  tabs,
  activeId,
  onSelectTab,
  onCloseTab,
  onNewTab,
  renderMenu,
}: MobileNavProps) {
  const { t } = useI18n();
  const [sheet, setSheet] = useState<Sheet>("none");
  const close = useCallback(() => setSheet("none"), []);

  // Sayfa açıkken `Esc` ile kapanır (masaüstü önizlemesinde de çalışır).
  useEffect(() => {
    if (sheet === "none") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, close]);

  const item = "grid h-11 min-w-11 flex-1 place-items-center rounded-xl transition active:scale-95";
  const idle = "text-inkmuted hover:bg-ink/8 hover:text-ink active:bg-ink/10";
  const off = "pointer-events-none opacity-30";

  return (
    <>
      <nav
        data-mobile-nav
        aria-label={t("app.navigation")}
        className="relative z-40 flex h-14 shrink-0 items-center gap-1 rounded-2xl bg-surface/95 px-1.5 shadow-soft ring-1 ring-ink/10"
      >
        <button
          type="button"
          data-mobile-nav="back"
          aria-label={t("app.back")}
          title={t("app.back")}
          onClick={onBack}
          disabled={!canGoBack}
          className={cn(item, idle, !canGoBack && off)}
        >
          <ArrowLeft size={21} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-mobile-nav="forward"
          aria-label={t("app.forward")}
          title={t("app.forward")}
          onClick={onForward}
          disabled={!canGoForward}
          className={cn(item, idle, !canGoForward && off)}
        >
          <ArrowRight size={21} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-mobile-nav="home"
          aria-label={t("app.home")}
          title={t("app.home")}
          onClick={onHome}
          className={cn(item, idle)}
        >
          <House size={20} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          data-mobile-nav="tabs"
          aria-label={`${t("app.tabs")} (${tabs.length})`}
          aria-expanded={sheet === "tabs"}
          title={t("app.tabs")}
          onClick={() => setSheet((value) => (value === "tabs" ? "none" : "tabs"))}
          className={cn(item, sheet === "tabs" ? "bg-accent/12 text-accent" : idle)}
        >
          <span className="relative grid place-items-center">
            <SquareStack size={20} strokeWidth={1.5} />
            <span
              data-mobile-nav-tab-count
              className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-accent px-1 text-[9.5px] font-semibold leading-[1.3] text-surface tabular-nums"
            >
              {tabs.length}
            </span>
          </span>
        </button>
        <button
          type="button"
          data-mobile-nav="menu"
          aria-label={t("app.menuButton")}
          aria-expanded={sheet === "menu"}
          title={t("app.menuButton")}
          onClick={() => setSheet((value) => (value === "menu" ? "none" : "menu"))}
          className={cn(item, sheet === "menu" ? "bg-accent/12 text-accent" : idle)}
        >
          <MoreHorizontal size={22} strokeWidth={1.5} />
        </button>
      </nav>

      {sheet !== "none" && (
        <div
          data-mobile-sheet={sheet}
          className="fixed inset-0 z-[70] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={sheet === "tabs" ? t("app.tabs") : t("app.menuButton")}
        >
          <button
            type="button"
            aria-label={t("common.close")}
            tabIndex={-1}
            onClick={close}
            className="absolute inset-0 bg-navy/25 backdrop-blur-[1px]"
          />
          <div
            className="relative max-h-[78vh] overflow-y-auto rounded-t-3xl bg-panel px-2 pb-[max(env(safe-area-inset-bottom),18px)] pt-2 shadow-lift ring-1 ring-ink/10 animate-pop"
          >
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-ink/15" aria-hidden />
            {sheet === "tabs" ? (
              <div data-mobile-tab-list>
                <div className="flex items-center gap-2 px-1 pb-1.5">
                  <span className="text-[calc(12px*var(--cn-text))] font-semibold text-ink">{t("app.tabs")}</span>
                  <span className="rounded-full bg-ink/8 px-1.5 text-[calc(9.5px*var(--cn-text))] font-semibold text-inkmuted tabular-nums">
                    {tabs.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSheet("none")}
                    aria-label={t("common.close")}
                    className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
                  >
                    <X size={15} strokeWidth={1.5} />
                  </button>
                </div>
                <ul className="flex flex-col gap-1">
                  {tabs.map((tab) => (
                    <li key={tab.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        data-mobile-tab={tab.id}
                        data-active={tab.id === activeId ? "true" : "false"}
                        onClick={() => {
                          onSelectTab(tab.id);
                          setSheet("none");
                        }}
                        className={cn(
                          "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5 text-left transition",
                          tab.id === activeId ? "bg-accent/12 text-accent" : "bg-surface/70 text-ink hover:bg-accent/10",
                        )}
                      >
                        <Favicon domain={hostOf(tab.url)} size={17} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[calc(11.5px*var(--cn-text))] font-medium">
                            {tab.title || tab.url || t("app.newTab")}
                          </span>
                          <span className="block truncate text-[calc(9.5px*var(--cn-text))] text-inkmuted/70">
                            {hostOf(tab.url) || t("app.newTab")}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={t("app.closeTab")}
                        data-mobile-tab-close={tab.id}
                        onClick={() => onCloseTab(tab.id)}
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
                      >
                        <X size={14} strokeWidth={1.5} />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  data-mobile-tab-new
                  onClick={() => {
                    onNewTab();
                    setSheet("none");
                  }}
                  className="mt-1.5 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-accent/12 px-2 text-[calc(11.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/18 active:scale-[0.99]"
                >
                  <Plus size={15} strokeWidth={1.5} />
                  {t("app.newTab")}
                </button>
              </div>
            ) : (
              <div data-mobile-menu>{renderMenu(close)}</div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
