import { usePopoverClamp } from "../hooks/usePopoverClamp";
import {
  AppWindow,
  Copy,
  RotateCw,
  Bookmark,
  Clock3,
  Download,
  EyeOff,
  FileDown,
  KeyRound,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Power,
  Printer,
  Search,
  SlidersHorizontal,
  Trash2,
  Plus as PlusIcon,
  PanelLeft,
} from "lucide-react";
import { cn } from "../lib/utils";
import { zoomLabel } from "../lib/records";
import { useI18n } from "../i18n";

export type SidebarMode = "on" | "auto" | "off";

type MainMenuProps = {
  onClose: () => void;
  /** Menü panelinin ölçümü (webview kaydırması için). */
  privateWindow: boolean;
  /** Brave tarzı izole Tor özel penceresi. */
  torWindow?: boolean;
  onNewTab: () => void;
  onNewWindow: () => void;
  onNewPrivateWindow: () => void;
  onNewTorWindow?: () => void;
  /** Mobil kabukta yenileme/adres kopyalama menüden yapılır. */
  mobile?: boolean;
  /**
   * Alt sayfa (bottom sheet) içinde gösterim: konumlandırma ve genişlik
   * sayfaya bırakılır, menü tam genişlik olur.
   */
  sheet?: boolean;
  openUp?: boolean;
  onReload?: () => void;
  onCopyAddress?: () => void;
  /** PDF motoru Çalışıyor mu? */
  printing?: boolean;
  sidebarMode: SidebarMode;
  onSidebarMode: (mode: SidebarMode) => void;
  onBookmarks: () => void;
  onHistory: () => void;
  onDownloads: () => void;
  onPasswords: () => void;
  onClearData: () => void;
  zoom: number;
  onZoom: (direction: 1 | -1 | 0) => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  onFind: () => void;
  onPrint: () => void;
  onSavePage: () => void;
  canSave: boolean;
  saving: boolean;
  onSettings: () => void;
  onQuit: () => void;
};

/**
 * Sağ üstteki `⋯` menüsü — eksiksiz ana menü.
 *
 * Açık mavi cam teması: `bg-panel` yüzey, `#0F2942` metin, 1,5 px çizgi
 * ikonlar ve sağda klavye kısayolu ipuçları. Menü açıkken sayfa **aşağı
 * kaydırılmaz**: alt webview yalnızca gizlenir, menü kapanınca geri gelir.
 */
export function MainMenu({
  onClose,
  privateWindow,
  torWindow = false,
  onNewTab,
  onNewWindow,
  onNewPrivateWindow,
  onNewTorWindow,
  sidebarMode,
  onSidebarMode,
  onBookmarks,
  onHistory,
  onDownloads,
  onPasswords,
  onClearData,
  zoom,
  onZoom,
  fullscreen,
  onFullscreen,
  onFind,
  onPrint,
  onSavePage,
  canSave,
  saving,
  onSettings,
  onQuit,
  mobile = false,
  sheet = false,
  openUp = false,
  onReload,
  onCopyAddress,
  printing = false,
}: MainMenuProps) {
  const popoverRef = usePopoverClamp(openUp, !sheet);
  const { t } = useI18n();
  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <div
      role="menu"
      aria-label={t("app.menu")}
      data-main-menu
      ref={popoverRef}
      className={cn(
        "z-40 rounded-2xl bg-panel p-1.5 shadow-lift ring-1 ring-ink/10 animate-pop",
        sheet
          ? // Alt sayfada: kendi çerçevesi yok, tam genişlik, kaydırılabilir.
            "static w-full bg-transparent shadow-none ring-0"
          : cn("absolute right-0 w-[min(302px,calc(100vw-16px))] max-h-[min(80vh,720px)] overflow-y-auto", openUp ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]"),
      )}
    >
      {privateWindow && (
        <div className="mb-1 flex items-center gap-2 rounded-lg bg-accent/12 px-2.5 py-1.5">
          <EyeOff size={13} strokeWidth={1.5} className="text-accent" />
          <span className="text-[calc(11px*var(--cn-text))] font-medium text-accent">
            {torWindow
              ? t("app.torNote")
              : t("app.privateNote")}
          </span>
        </div>
      )}

      {mobile && (
        <>
          <MenuRow icon={RotateCw} label={t("app.reload")} onClick={run(() => onReload?.())} />
          <MenuRow icon={Copy} label={t("app.copyAddress")} onClick={run(() => onCopyAddress?.())} />
          <Divider />
        </>
      )}

      <MenuRow icon={PlusIcon} label={t("app.newTab")} hint="Ctrl+T" onClick={run(onNewTab)} />
      <MenuRow icon={AppWindow} label={t("app.newWindow")} hint="Ctrl+N" onClick={run(onNewWindow)} />
      <MenuRow
        icon={EyeOff}
        label={t("app.privateWindow")}
        hint="Ctrl+Shift+N"
        onClick={run(onNewPrivateWindow)}
      />
      <MenuRow
        icon={EyeOff}
        label={t("app.torWindow")}
        hint="Alt+Shift+N"
        onClick={run(() => onNewTorWindow?.())}
      />

      <Divider />

      {!mobile && (
      <div className="px-2.5 pb-1 pt-1.5">
        <div className="mb-1 flex items-center gap-2">
          <PanelLeft size={13} strokeWidth={1.5} className="text-inkmuted" />
          <span className="text-[calc(10.5px*var(--cn-text))] font-semibold uppercase tracking-[0.1em] text-inkmuted">
            {t("app.sidebar")}
          </span>
        </div>
        <div role="group" aria-label={t("app.sidebar")} className="grid grid-cols-3 gap-1 rounded-lg bg-ink/5 p-0.5">
          {(
            [
              { id: "on" as const, label: t("app.sidebarOn") },
              { id: "auto" as const, label: t("app.sidebarAuto") },
              { id: "off" as const, label: t("app.sidebarOff") },
            ]
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              role="menuitemradio"
              aria-checked={sidebarMode === option.id}
              onClick={() => onSidebarMode(option.id)}
              className={cn(
                "rounded-md px-1 py-1 text-[calc(10.5px*var(--cn-text))] font-medium transition-colors",
                sidebarMode === option.id
                  ? "bg-surface text-ink shadow-[0_1px_2px_rgba(11,32,51,0.10)]"
                  : "text-inkmuted hover:text-ink",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      )}

      <Divider />

      <MenuRow icon={Bookmark} label={t("app.bookmarks")} onClick={run(onBookmarks)} />
      <MenuRow icon={Clock3} label={t("app.history")} hint="Ctrl+H" onClick={run(onHistory)} />
      <MenuRow icon={Download} label={t("app.downloads")} hint="Ctrl+J" onClick={run(onDownloads)} />
      <MenuRow icon={KeyRound} label={t("app.passwords")} onClick={run(onPasswords)} />
      <MenuRow icon={Trash2} label={t("app.clearData")} hint="Ctrl+Shift+Del" onClick={run(onClearData)} />

      <Divider />

      <div className="flex items-center gap-1 rounded-lg px-2 py-1">
        <span className="mr-1 flex items-center gap-2 text-[calc(12px*var(--cn-text))] font-medium text-ink">
          <Search size={13} strokeWidth={1.5} className="text-inkmuted" />
          {t("app.zoom")}
        </span>
        <div className="ml-auto flex items-center gap-0.5 rounded-lg bg-ink/5 p-0.5">
          <StepButton label={t("menu.zoomIn")} onClick={() => onZoom(-1)}>
            <Minus size={12} strokeWidth={1.5} />
          </StepButton>
          <button
            type="button"
            onClick={() => onZoom(0)}
            title={t("menu.zoomReset")}
            aria-label={t("menu.zoomReset")}
            className="min-w-[46px] rounded-md px-1 py-1 text-[calc(10.5px*var(--cn-text))] font-semibold tabular-nums text-ink transition-colors hover:bg-surface"
          >
            {zoomLabel(zoom)}
          </button>
          <StepButton label={t("menu.zoomOut")} onClick={() => onZoom(1)}>
            <Plus size={12} strokeWidth={1.5} />
          </StepButton>
        </div>
        <button
          type="button"
          onClick={onFullscreen}
          aria-pressed={fullscreen}
          title={fullscreen ? `${t("app.exitFullscreen")} (F11)` : `${t("app.fullscreen")} (F11)`}
          aria-label={fullscreen ? t("app.exitFullscreen") : t("app.fullscreen")}
          className={cn(
            "ml-1 grid h-7 w-7 place-items-center rounded-lg transition-colors",
            fullscreen ? "bg-accent/15 text-accent" : "text-inkmuted hover:bg-ink/8 hover:text-ink",
          )}
        >
          {fullscreen ? (
            <Minimize size={14} strokeWidth={1.5} />
          ) : (
            <Maximize size={14} strokeWidth={1.5} />
          )}
        </button>
      </div>

      <Divider />

      <MenuRow icon={Search} label={t("app.find")} hint="Ctrl+F" onClick={run(onFind)} />
      <MenuRow
        icon={Printer}
        label={printing ? t("app.printPreparing") : t("app.print")}
        hint="Ctrl+P"
        disabled={!canSave || saving}
        onClick={run(onPrint)}
      />
      <MenuRow
        icon={FileDown}
        label={saving ? t("app.saving") : t("menu.vaultSave")}
        disabled={!canSave || saving}
        onClick={run(onSavePage)}
      />

      <Divider />

      <MenuRow icon={SlidersHorizontal} label={t("common.settings")} onClick={run(onSettings)} />
      <MenuRow icon={Power} label={t("app.quit")} danger onClick={run(onQuit)} />
    </div>
  );
}

function MenuRow({
  icon: Icon,
  label,
  hint,
  onClick,
  disabled = false,
  danger = false,
}: {
  icon: typeof Bookmark;
  label: string;
  hint?: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors",
        disabled
          ? "pointer-events-none opacity-40"
          : danger
            ? "text-ink hover:bg-[#f3dfe0] hover:text-[#7a1d24]"
            : "text-ink hover:bg-accent/12",
      )}
    >
      <Icon size={14} strokeWidth={1.5} className={cn("shrink-0", danger ? "text-inkmuted" : "text-inkmuted")} />
      <span className="min-w-0 flex-1 truncate text-[calc(12px*var(--cn-text))] font-medium">{label}</span>
      {hint && (
        <kbd className="shrink-0 rounded-md bg-ink/6 px-1.5 py-0.5 font-sans text-[calc(9.5px*var(--cn-text))] font-medium text-inkmuted">
          {hint}
        </kbd>
      )}
    </button>
  );
}

function StepButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid h-6 w-6 place-items-center rounded-md text-inkmuted transition-colors hover:bg-surface hover:text-ink active:scale-95"
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div className="my-1 h-px bg-ink/10" />;
}
