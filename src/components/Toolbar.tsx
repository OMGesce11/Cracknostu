import {
  ArrowLeft,
  ArrowRight,
  Columns2,
  Download,
  Globe,
  HardDriveDownload,
  LayoutGrid,
  LayoutTemplate,
  LoaderCircle,
  Lock,
  MoreHorizontal,
  Network,
  Paintbrush,
  Puzzle,
  RotateCw,
  Rows2,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Star,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Orientation, Tab } from "../hooks/useBrowser";
import type { LayoutConfig } from "../lib/layout";
import type { TorStatus, ZapRule } from "../lib/bridge";
import type { ExtensionItem, ScriptHit } from "../lib/extensions";
import { useOverlayLayer } from "../lib/overlay";
import type { ShieldSnapshot } from "../lib/shield";
import { hintFor, type SearchEngineId } from "../lib/smartUrl";
import { internalHints } from "../lib/internal";
import { cn, hostOf, isHttps } from "../lib/utils";
import { useI18n } from "../i18n";
import { isMobileShell } from "../lib/platform";
import { isVaultUrl } from "../lib/vault";
import { IconButton } from "./IconButton";
import { LayoutPopover } from "./LayoutPopover";
import { ToolbarDate } from "./ToolbarDate";
import { ShieldPopover } from "./ShieldPopover";
import { ExtensionsPanel } from "./ExtensionsPanel";
import { PinnedExtensions } from "./PinnedExtensions";
import { Globe2 } from "lucide-react";
import type { BridgeTarget, PopularCard } from "../lib/extensionBridge";
import { ZapperPopover } from "./ZapperPopover";
import { MainMenu, type SidebarMode } from "./MainMenu";

type ToolbarProps = {
  /**
   * Kompakt (telefon) düzen: yalnız **tek satır kompakt adres çubuğu** kalır.
   * Geri/ileri, menü ve diğer düğmeler alt gezinti çubuğundadır.
   */
  compact?: boolean;
  tab: Tab;
  engine: SearchEngineId;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onDraftChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onOpenPrivacy: () => void;
  onSavePage: () => void;
  saving: boolean;
  canSave: boolean;
  shield: ShieldSnapshot | null;
  shieldBusy: boolean;
  onToggleShield: (enabled: boolean) => void;
  /* Yerleşim */
  layout: LayoutConfig;
  onLayout: (patch: Partial<LayoutConfig>) => void;
  onHomeLayout: (patch: Partial<LayoutConfig["home"]>) => void;
  onMergeWindows: () => void;
  /* Bölünmüş ekran */
  splitActive: boolean;
  onSplit: (mode: Orientation | "grid" | "all" | "selected") => void;
  onUnsplit: () => void;
  /* Element zapper */
  zapperSite: string;
  zapperRules: ZapRule[];
  zapperArmed: boolean;
  zapperBusy: boolean;
  zapperPending: string | null;
  onZapperStart: () => void;
  onZapperStop: () => void;
  onZapperForget: (selector: string) => void;
  onZapperClear: () => void;
  /* Canlı sayfa düzenleyici (varsayılan kapalı) */
  editorActive: boolean;
  editorBusy: boolean;
  /** Sayfadaki değişiklik sayısı / son mesaj (düğme ipucunda gösterilir). */
  editorHint: string;
  onToggleEditor: () => void;
  editorDisabled: boolean;
  /* Temiz okuma */
  onSavePdf: () => void;
  savingPdf: boolean;
  /** Mobilde menüden adres kopyalama. */
  onCopyAddress: () => void;
  /* Yer imleri (adres çubuğundaki ☆) */
  bookmarked?: boolean;
  onToggleBookmark?: () => void;
  /* Tor rozeti — pasifken de araç çubuğunda görünür. */
  tor?: TorStatus | null;
  torBusy?: boolean;
  onTorStart?: () => void;
  onTorStop?: () => void;
  onTorDownload?: () => void;
  /* Yapay zekâ yan paneli */
  aiOpen: boolean;
  onToggleAi: () => void;
  /* Ortak oturum (WebRTC) */
  coBrowseOpen: boolean;
  coBrowseCount: number;
  onToggleCoBrowse: () => void;
  /* Ana menü */
  privateWindow: boolean;
  /** Bu pencere izole Tor özel penceresi mi? (mor tema + rozet) */
  torWindow?: boolean;
  onNewTab: () => void;
  onNewWindow: () => void;
  onNewPrivateWindow: () => void;
  onNewTorWindow?: () => void;
  sidebarMode: SidebarMode;
  onSidebarMode: (mode: SidebarMode) => void;
  onBookmarks: () => void;
  onHistory: () => void;
  onDownloads: () => void;
  onPasswords: () => void;
  onClearData: () => void;
  menuZoom: number;
  onMenuZoom: (direction: 1 | -1 | 0) => void;
  menuFullscreen: boolean;
  onMenuFullscreen: () => void;
  onFind: () => void;
  onSettings: () => void;
  onQuit: () => void;
  /* Eklentiler */
  extensions: ExtensionItem[];
  extensionsBusy: boolean;
  onToggleExtension: (id: string, enabled: boolean) => void;
  onAddExtensionFromFile: (file: File) => void;
  onRemoveExtension: (id: string) => void;
  /** Mağaza: yapıştırılan adresi kur (GreasyFork/OpenUserJS/GitHub/.js). */
  onInstallExtensionUrl: (url: string, name: string) => Promise<void>;
  /** Mağaza: GreasyFork'ta ara. */
  onSearchExtensions: (query: string) => Promise<ScriptHit[]>;
  /** Mağaza: arama sonucunu tek tıkla kur. */
  onInstallExtensionHit: (hit: ScriptHit) => Promise<void>;
  /** Mağaza: Chrome Web Store / GreasyFork bağlantısını yeni sekmede aç. */
  onOpenExtensionLink: (url: string) => void;
  /** Açık sayfada kurulabilir eklenti algılandıysa hedefi. */
  extensionBridge?: BridgeTarget | null;
  /** “Bu sayfadaki eklentiyi kur” akışı. */
  onInstallExtensionFromPage?: () => Promise<void>;
  /** Popüler karttan tek tıkla kur. */
  onQuickInstallExtension?: (card: PopularCard) => Promise<void>;
};


/**
 * Araç çubuğundaki **🧅 Tor** düğmesi.
 *
 * Tor pasifken de görünür (kullanıcı isteği): tıklanınca `127.0.0.1:9050` ve
 * `9150` sırayla denenir. Başarılıysa düğme mor **"🧅 Tor Aktif"** rozetine
 * dönüşür. Tor yoksa açılır kartta **⬇ Tor İndir** (torproject.org/download)
 * düğmesi hemen gösterilir.
 */
function TorToolbarButton({
  status,
  busy,
  onStart,
  onStop,
  onDownload,
  onOpenPrivacy,
}: {
  status: TorStatus | null;
  busy: boolean;
  onStart?: () => void;
  onStop?: () => void;
  onDownload?: () => void;
  onOpenPrivacy: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOverlayLayer("tor-toolbar", open);
  const active = Boolean(status?.active);
  const starting = busy || status?.status === "starting";
  const missing = status?.status === "missing";

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);

  const toggle = () => {
    // Aktif rozet yalnız durum kartını açar; kapatma kartın içindedir.
    if (active) {
      setOpen((value) => !value);
      return;
    }
    setOpen(true);
    if (!starting) onStart?.();
  };

  return (
    <div ref={ref} className="relative" data-tor-toolbar>
      <button
        type="button"
        onClick={toggle}
        aria-label={t("toolbar.torInactive")}
        aria-expanded={open}
        aria-pressed={active}
        data-tor-button
        data-tor-active={active ? "true" : "false"}
        title={
          active
            ? `${t("toolbar.torActive")} — SOCKS5 127.0.0.1:${status?.port ?? 9050}`
            : missing
              ? t("home.torMissing")
              : `${t("toolbar.torInactive")} (127.0.0.1:9050/9150)`
        }
        className={cn(
          "flex h-9 items-center gap-1.5 rounded-lg px-2 transition-colors active:scale-95",
          active
            ? "bg-violet-500/15 text-violet-700 ring-1 ring-violet-500/30 hover:bg-violet-500/25"
            : "text-inkmuted hover:bg-ink/8 hover:text-ink",
          open && !active && "bg-ink/8 text-ink",
        )}
      >
        <Network size={15} strokeWidth={1.5} aria-hidden />
        {active && (
          <span className="text-[calc(10.5px*var(--cn-text))] font-semibold leading-none">{t("toolbar.torActive")}</span>
        )}
        {starting && <LoaderCircle size={12} strokeWidth={1.8} className="animate-spin text-violet-600" />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("toolbar.torStatus")}
          data-tor-popover
          className="absolute right-0 top-11 z-[70] w-[272px] rounded-xl bg-panel/98 p-3 shadow-lift ring-1 ring-ink/12 backdrop-blur-sm"
        >
          <p className="flex items-center gap-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">
            <Network size={13} strokeWidth={1.5} aria-hidden />
            {active ? t("toolbar.torActive") : starting ? t("common.loading") : t("toolbar.torInactive")}
          </p>

          <p className="mt-1 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted">
            {active
              ? `Tüm sekmeler SOCKS5 üzerinden gidiyor · 127.0.0.1:${status?.port ?? 9050}`
              : starting
                ? "127.0.0.1:9050 ve 9150 otomatik deneniyor; bulunamazsa Tor arka planda başlatılır."
                : missing
                  ? "Bu bilgisayarda çalışan Tor bulunamadı (9050/9150 kapalı). Tor Browser'ı indirip bir kez açın."
                  : "Tor'u başlatın: sistemdeki servis veya Tor Browser otomatik algılanır."}
          </p>

          {status?.message && (
            <p className="mt-1 text-[calc(9.5px*var(--cn-text))] leading-relaxed text-inkmuted/70">
              {status.message}
            </p>
          )}

          <div className="mt-2.5 flex flex-col gap-1.5">
            {active ? (
              <button
                type="button"
                onClick={() => onStop?.()}
                data-tor-stop
                className="flex h-7 items-center justify-center gap-1.5 rounded-lg bg-rose-500/15 px-2.5 text-[calc(11px*var(--cn-text))] font-semibold text-rose-700 transition hover:bg-rose-500/25"
              >
                {t("toolbar.torStop")}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onStart?.()}
                disabled={starting}
                data-tor-start
                className={cn(
                  "flex h-7 items-center justify-center gap-1.5 rounded-lg bg-accent px-2.5 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:brightness-110",
                  starting && "opacity-70",
                )}
              >
                {starting ? (
                  <LoaderCircle size={12} strokeWidth={1.8} className="animate-spin" />
                ) : (
                  <Network size={13} strokeWidth={1.5} aria-hidden />
                )}
                {t("toolbar.torInactive")}
              </button>
            )}

            {/* Tor yoksa indirme düğmesi **hemen** altta. */}
            {!active && missing && (
              <button
                type="button"
                onClick={() => onDownload?.()}
                data-tor-download
                className="flex h-7 items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-2.5 text-[calc(11px*var(--cn-text))] font-semibold text-white transition hover:bg-violet-700"
              >
                <Download size={12} strokeWidth={1.9} />{t("toolbar.torDownload")}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenPrivacy();
              }}
              className="text-left text-[calc(10px*var(--cn-text))] font-medium text-accent hover:underline"
            >
              Ayarlar → Gizlilik
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function Toolbar({
  tab,
  engine,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onReload,
  onDraftChange,
  onSubmit,
  onOpenPrivacy,
  onSavePage,
  saving,
  canSave,
  shield,
  shieldBusy,
  onToggleShield,
  layout,
  onLayout,
  onHomeLayout,
  onMergeWindows,
  splitActive,
  onSplit,
  onUnsplit,
  zapperSite,
  zapperRules,
  zapperArmed,
  zapperBusy,
  zapperPending,
  onZapperStart,
  onZapperStop,
  onZapperForget,
  onZapperClear,
  editorActive,
  editorBusy,
  editorHint,
  onToggleEditor,
  editorDisabled,
  onSavePdf,
  savingPdf,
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
  menuZoom,
  onMenuZoom,
  menuFullscreen,
  onMenuFullscreen,
  onFind,
  onSettings,
  onQuit,
  onCopyAddress,
  bookmarked = false,
  onToggleBookmark,
  tor = null,
  torBusy = false,
  onTorStart,
  onTorStop,
  onTorDownload,
  aiOpen,
  onToggleAi,
  coBrowseOpen,
  coBrowseCount,
  onToggleCoBrowse,
  extensions,
  extensionsBusy,
  onToggleExtension,
  onAddExtensionFromFile,
  onRemoveExtension,
  onInstallExtensionUrl,
  onSearchExtensions,
  onInstallExtensionHit,
  onOpenExtensionLink,
  extensionBridge = null,
  onInstallExtensionFromPage,
  onQuickInstallExtension,
  compact,
}: ToolbarProps) {
  const { t } = useI18n();
  // Kompakt düzen: telefonda ya da 768 px altı pencerede. Varsayılan olarak
  // kabuk algılaması (`isMobileShell`) kullanılır.
  const mobile = compact ?? isMobileShell;
  const inputRef = useRef<HTMLInputElement>(null);
  const [shieldOpen, setShieldOpen] = useState(false);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [zapperOpen, setZapperOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** Adres çubuğu odakta mı? (dahili sayfa önerileri buna bağlı) */
  const [addressFocused, setAddressFocused] = useState(false);
  const [extensionsOpen, setExtensionsOpen] = useState(false);
  const splitRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const extensionsRef = useRef<HTMLDivElement>(null);

  // "..." menüsü: alt kenarı ölçülür, alt webview gizlenmek yerine menünün
  // altından başlar (her popover kendi katmanını aynı şekilde bildirir).
  useOverlayLayer("toolbar-menu", menuOpen);
  // Ekranı böl menüsü için de aynı ölçüm kullanılır.
  useOverlayLayer("split-menu", splitOpen);

  // Eklenti paneli dışına tıklanınca kapanır.
  useEffect(() => {
    if (!extensionsOpen) return;
    const close = (event: PointerEvent) => {
      if (!extensionsRef.current?.contains(event.target as Node)) setExtensionsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExtensionsOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [extensionsOpen]);

  // Adres çubuğu, sekme değiştiğinde veya gezinme olduğunda güncel adresi gösterir.
  useEffect(() => {
    const input = inputRef.current;
    if (input && document.activeElement !== input) {
      input.value = tab.url ?? "";
    }
  }, [tab.url, tab.id]);

  // Popover'lar sekmeye bağlıdır: sekme değişince kapanır.
  useEffect(() => {
    setShieldOpen(false);
    setSplitOpen(false);
    setZapperOpen(false);
    setMenuOpen(false);
    setExtensionsOpen(false);
  }, [tab.id]);

  // Seçim modu başlayınca menü kapanır; kullanıcı doğrudan sayfaya tıklar.
  useEffect(() => {
    if (zapperArmed) setZapperOpen(false);
  }, [zapperArmed]);

  // Adres çubuğu menüsü dışına tıklanınca ya da Esc ile kapanır.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [menuOpen]);

  useEffect(() => {
    const focus = () => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      input.select();
    };
    window.addEventListener("cracknostu:focus-address", focus);
    return () => window.removeEventListener("cracknostu:focus-address", focus);
  }, []);

  useEffect(() => {
    if (!splitOpen) return;
    const close = (event: PointerEvent) => {
      if (!splitRef.current?.contains(event.target as Node)) setSplitOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [splitOpen]);

  const offline = isVaultUrl(tab.url);
  const secure = isHttps(tab.url);
  /**
   * Dahili adres önerileri: kullanıcı `cracknostu://` veya `chrome://` yazmaya
   * başladığında eşleşen sayfalar (Ctrl+L ile de görünür).
   */
  const internalSuggestions = internalHints(tab.draft, 6);
  const showSuggestions = addressFocused && !offline && internalSuggestions.length > 0;
  const hint = offline || tab.draft.trim() === (tab.url ?? "") ? "" : hintFor(tab.draft, engine);
  const activeExtensionCount = extensions.filter((item) => item.enabled).length;
  const blocked = shield?.total ?? 0;
  const shieldPaused = shield?.paused ?? false;

  return (
    // Üst çubuk **her zaman** en üst katmanda: arka plan katmanı ne olursa olsun
    // adres çubuğu ve düğmeler örtülmez (`z-index: 40`, `position: relative`).
    <div className="relative z-40" data-toolbar data-layer="toolbar">
      <div
        data-compactable
        data-mobile-compact={mobile ? "true" : undefined}
        className={cn(
          "flex items-center gap-1 px-2.5 py-2",
          // Telefon: **tek satır**, yalnız kompakt adres çubuğu (düğmeler altta).
          mobile && "flex-nowrap gap-1 px-2 py-1.5",
        )}
      >
        <div data-toolbar-icons className={cn("flex items-center gap-0.5", mobile && "hidden")}>
          {torWindow && (
            <span
              data-tor-window-badge
              className="mr-1 flex h-7 shrink-0 items-center gap-1 rounded-full bg-violet-600 px-2 text-[calc(10px*var(--cn-text))] font-semibold text-white shadow-sm"
              title={t("app.privateNote")}
            >
              <Network size={13} strokeWidth={1.5} aria-hidden />
              {t("toolbar.newPrivate")}
            </span>
          )}
          <IconButton icon={ArrowLeft} label={t("app.back")} onClick={onBack} disabled={!canGoBack} />
          <IconButton icon={ArrowRight} label={t("app.forward")} onClick={onForward} disabled={!canGoForward} />
          {!mobile && (
            <IconButton
              icon={RotateCw}
              label={`${t("app.reload")} (Ctrl+R)`}
              onClick={() => onReload()}
              disabled={!tab.url}
              className={cn(tab.loading && "text-accent")}
            />
          )}
        </div>

        <form
          data-address-bar
          className={cn(
            "group relative z-40 flex min-w-0 flex-1 items-center gap-2.5 rounded-full px-3.5",
            "transition-colors duration-150 focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent/25",
            // Telefonda tam genişlik, tek satır; sekme/geri-ileri altta.
            mobile && "px-3",
          )}
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(tab.draft);
            inputRef.current?.blur();
          }}
        >
          {offline ? (
            <HardDriveDownload
              size={13}
              strokeWidth={1.5}
              className="shrink-0 text-accent"
              aria-label={t("toolbar.offlineVault")}
            />
          ) : tab.url ? (
            secure ? (
              <Lock size={12} strokeWidth={1.5} className="shrink-0 text-inkmuted" aria-label={t("toolbar.secure")} />
            ) : (
              <Globe size={13} strokeWidth={1.5} className="shrink-0 text-inkmuted" aria-label={t("toolbar.connection")} />
            )
          ) : (
            <Globe size={13} strokeWidth={1.5} className="shrink-0 text-inkmuted" aria-hidden />
          )}

          <input
            ref={inputRef}
            defaultValue={tab.url ?? ""}
            onChange={(event) => onDraftChange(event.target.value)}
            onFocus={(event) => {
              event.currentTarget.select();
              setAddressFocused(true);
            }}
            onBlur={() => window.setTimeout(() => setAddressFocused(false), 120)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.currentTarget.value = tab.url ?? "";
                onDraftChange(tab.url ?? "");
                event.currentTarget.blur();
              }
            }}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            aria-label={t("toolbar.addressBar")}
            placeholder={t("toolbar.addressPlaceholder")}
            className="h-full min-w-0 flex-1 select-text bg-transparent text-[calc(12.5px*var(--cn-text))] font-normal text-ink outline-none placeholder:text-inkmuted/70"
          />

          {tab.draft && (
            <button
              type="button"
              aria-label={t("toolbar.clearAddress")}
              title={t("toolbar.clearAddress")}
              onClick={() => {
                onDraftChange("");
                const input = inputRef.current;
                if (input) {
                  input.value = "";
                  input.focus();
                }
              }}
              className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-inkmuted transition hover:bg-ink/10 hover:text-ink"
            >
              <X size={11} strokeWidth={1.5} />
            </button>
          )}

          {hint && (
            <span className="hidden shrink-0 text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted/60 md:block">
              {hint}
            </span>
          )}

          {onToggleBookmark && (
            <button
              type="button"
              onClick={onToggleBookmark}
              disabled={!tab.url}
              data-bookmark-toggle
              aria-pressed={bookmarked}
              aria-label={bookmarked ? t("toolbar.bookmarkRemove") : t("toolbar.bookmarkAdd")}
              title={bookmarked ? `${t("toolbar.bookmarkRemove")} (Ctrl+D)` : `${t("toolbar.bookmarkAdd")} (Ctrl+D)`}
              className={cn(
                "grid h-6 w-6 shrink-0 place-items-center rounded-full transition",
                bookmarked ? "text-accent" : "text-inkmuted hover:bg-ink/10 hover:text-ink",
                !tab.url && "pointer-events-none opacity-25",
              )}
            >
              <Star size={13} strokeWidth={1.6} fill={bookmarked ? "currentColor" : "none"} />
            </button>
          )}

          {!mobile && (
          <button
            type="button"
            onClick={onSavePage}
            disabled={!canSave || saving}
            aria-label={t("toolbar.saveVault")}
            title={saving ? t("toolbar.saveVaultBusy") : t("toolbar.saveVault")}
            className={cn(
              "grid h-6 w-6 shrink-0 place-items-center rounded-full text-inkmuted transition",
              "hover:bg-ink/10 hover:text-ink active:scale-95",
              (!canSave || saving) && "pointer-events-none opacity-25",
            )}
          >
            {saving ? (
              <LoaderCircle size={13} strokeWidth={1.5} className="animate-spin text-accent" />
            ) : (
              <HardDriveDownload size={13} strokeWidth={1.5} />
            )}
          </button>
          )}
        </form>

        {/* Dahili adres önerileri (cracknostu:// & chrome://) */}
        {showSuggestions && (
          <div
            role="listbox"
            aria-label="Dahili sayfa önerileri"
            data-internal-suggestions
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl bg-panel p-1 shadow-lift ring-1 ring-ink/10 animate-pop"
            onMouseDown={(event) => event.preventDefault()}
          >
            <p className="px-2 pb-1 pt-0.5 text-[calc(9px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted/60">
              Dahili sayfalar
            </p>
            {internalSuggestions.map((page) => (
              <button
                key={page.id}
                type="button"
                role="option"
                aria-selected={false}
                data-internal-suggestion={page.id}
                onClick={() => {
                  setAddressFocused(false);
                  onSubmit(page.url);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-accent/10"
              >
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-accent/12 text-accent">
                  <Globe2 size={12} strokeWidth={1.5} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">
                    {page.title}
                  </span>
                  <span className="block truncate text-[calc(9.5px*var(--cn-text))] text-inkmuted/75">
                    {page.description}
                  </span>
                </span>
                <kbd className="shrink-0 rounded bg-ink/8 px-1.5 py-0.5 font-mono text-[calc(9px*var(--cn-text))] text-inkmuted">
                  {page.url}
                </kbd>
              </button>
            ))}
          </div>
        )}

        {/* Tarih: yüzen saatin üstünden kaldırıldı; araç çubuğunda,
            pencere başlığıyla çakışmayan sağ hizada bir etiket. */}
        {!mobile && <ToolbarDate className="mr-1" />}

        {/* Adres çubuğu menüsü */}
        <div className={cn("relative", mobile && "hidden")} ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((value) => !value)}
            aria-label={t("toolbar.pageMenu")}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            title={t("toolbar.pageMenu")}
            data-page-menu
            className={cn(
              "grid h-9 w-8 place-items-center rounded-lg transition-colors active:scale-95",
              menuOpen ? "bg-accent/12 text-accent" : "text-inkmuted hover:bg-ink/8 hover:text-ink",
            )}
          >
            <MoreHorizontal size={16} strokeWidth={1.5} />
          </button>

          {menuOpen && (
            <MainMenu
              openUp={layout.toolbar === "bottom"}
              onClose={() => setMenuOpen(false)}
              privateWindow={privateWindow}
              onNewTab={onNewTab}
              onNewWindow={onNewWindow}
              onNewPrivateWindow={onNewPrivateWindow}
              onNewTorWindow={onNewTorWindow}
              torWindow={torWindow}
              sidebarMode={sidebarMode}
              onSidebarMode={onSidebarMode}
              onBookmarks={onBookmarks}
              onHistory={onHistory}
              onDownloads={onDownloads}
              onPasswords={onPasswords}
              onClearData={onClearData}
              zoom={menuZoom}
              onZoom={onMenuZoom}
              fullscreen={menuFullscreen}
              onFullscreen={onMenuFullscreen}
              onFind={onFind}
              onPrint={onSavePdf}
              onSavePage={onSavePage}
              canSave={canSave}
              saving={saving}
              onSettings={onSettings}
              onQuit={onQuit}
              mobile={mobile}
              onReload={onReload}
              onCopyAddress={onCopyAddress}
              printing={savingPdf}
            />
          )}
        </div>

        {/* Bölünmüş ekran (mobilde yok) */}
        <div className={cn("relative", mobile && "hidden")} ref={splitRef}>
          <button
            type="button"
            onClick={() => setSplitOpen((value) => !value)}
            aria-label={t("toolbar.split")}
            aria-expanded={splitOpen}
            title={t("toolbar.split")}
            className={cn(
              "grid h-9 w-9 place-items-center rounded-lg transition-colors active:scale-95",
              splitActive || splitOpen
                ? "bg-accent/12 text-accent"
                : "text-inkmuted hover:bg-ink/8 hover:text-ink",
            )}
          >
            <Columns2 size={16} strokeWidth={1.5} />
          </button>

          {splitOpen && (
            <div
              role="menu"
              aria-label={t("toolbar.split")}
              className="absolute right-0 top-[calc(100%+6px)] z-40 w-[260px] rounded-xl bg-panel p-1 shadow-lift ring-1 ring-ink/10 animate-pop"
            >
              <SplitItem
                icon={Columns2}
                label={t("toolbar.splitRight")}
                onClick={() => {
                  setSplitOpen(false);
                  onSplit("vertical");
                }}
              />
              <SplitItem
                icon={Rows2}
                label={t("toolbar.splitDown")}
                onClick={() => {
                  setSplitOpen(false);
                  onSplit("horizontal");
                }}
              />
              <SplitItem
                icon={LayoutGrid}
                label={t("toolbar.splitGrid")}
                onClick={() => {
                  setSplitOpen(false);
                  onSplit("grid");
                }}
              />
              <SplitItem icon={LayoutGrid} label={t("toolbar.splitAll")} onClick={() => {
                setSplitOpen(false); onSplit("all");
              }} />
              <SplitItem icon={Columns2} label={t("toolbar.splitPick")} onClick={() => {
                setSplitOpen(false); onSplit("selected");
              }} />
              {splitActive && (
                <>
                  <div className="my-1 h-px bg-ink/10" />
                  <SplitItem
                    icon={X}
                    label={t("toolbar.splitRemove")}
                    onClick={() => {
                      setSplitOpen(false);
                      onUnsplit();
                    }}
                  />
                </>
              )}
            </div>
          )}
        </div>

        {/* Gizlilik kalkanı (mobilde yok) */}
        <div className={cn("relative", mobile && "hidden")}>
          <button
            type="button"
            onClick={() => setShieldOpen((value) => !value)}
            aria-label={t("toolbar.shield")}
            aria-expanded={shieldOpen}
            title={blocked > 0 ? `${t("toolbar.shield")} — ${t("toolbar.blockedRequests", { count: blocked })}` : t("toolbar.shield")}
            className={cn(
              "relative grid h-9 w-9 place-items-center rounded-lg transition-colors active:scale-95",
              shieldOpen
                ? "bg-accent/12 text-accent"
                : "text-inkmuted hover:bg-ink/8 hover:text-ink",
            )}
          >
            {shieldPaused ? (
              <ShieldOff size={16} strokeWidth={1.5} className="text-amber-600" />
            ) : (
              <ShieldCheck size={16} strokeWidth={1.5} />
            )}
            {blocked > 0 && (
              <span
                data-shield-badge
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute -right-1 -top-1 grid h-[15px] min-w-[15px] place-items-center rounded-full px-1",
                  "text-[9px] font-bold leading-none tabular-nums text-white shadow-sm ring-2 ring-surface",
                  shieldPaused ? "bg-amber-600" : "bg-accent",
                )}
              >
                {blocked > 99 ? "99+" : blocked}
              </span>
            )}
          </button>

          {shieldOpen && (
            <ShieldPopover
              snapshot={shield}
              fallbackSite={hostOf(tab.url)}
              busy={shieldBusy}
              onToggle={onToggleShield}
              onOpenSettings={() => {
                setShieldOpen(false);
                onOpenPrivacy();
              }}
              onClose={() => setShieldOpen(false)}
            />
          )}
        </div>

        {/* Tor ağı (mobilde yok): pasifken de görünür 🧅 düğmesi. */}
        <div className={cn(mobile && "hidden")}>
          <TorToolbarButton
            status={tor}
            busy={torBusy}
            onStart={onTorStart}
            onStop={onTorStop}
            onDownload={onTorDownload}
            onOpenPrivacy={onOpenPrivacy}
          />
        </div>

        {/* Element zapper (mobilde yok) */}
        <div className={cn("relative", mobile && "hidden")}>
          <button
            type="button"
            onClick={() => setZapperOpen((value) => !value)}
            aria-label={t("toolbar.zapper")}
            aria-expanded={zapperOpen}
            title={
              zapperRules.length > 0
                ? `Element zapper — bu sitede ${zapperRules.length} kural`
                : "Element zapper — rahatsız eden kutuyu gizle"
            }
            data-zapper-toggle
            className={cn(
              "flex h-9 items-center gap-1 rounded-lg px-1.5 transition-colors active:scale-95",
              zapperArmed || zapperOpen
                ? "bg-accent/12 text-accent"
                : "text-inkmuted hover:bg-ink/8 hover:text-ink",
            )}
          >
            <Zap size={16} strokeWidth={1.5} className={cn(zapperArmed && "animate-pulse-soft")} />
            {zapperRules.length > 0 && (
              <span className="text-[calc(10px*var(--cn-text))] font-semibold leading-none tabular-nums text-accent">
                {zapperRules.length > 99 ? "99+" : zapperRules.length}
              </span>
            )}
          </button>

          {zapperOpen && (
            <ZapperPopover
              site={zapperSite}
              rules={zapperRules}
              armed={zapperArmed}
              busy={zapperBusy}
              pendingSelector={zapperPending}
              onStart={onZapperStart}
              onStop={onZapperStop}
              onForget={onZapperForget}
              onClear={onZapperClear}
              onClose={() => setZapperOpen(false)}
            />
          )}
        </div>

        {/* Canlı Sayfa Düzenleyici (mobilde yok, varsayılan KAPALI) */}
        <button
          type="button"
          onClick={onToggleEditor}
          disabled={editorDisabled || editorBusy}
          aria-label={editorActive ? t("toolbar.editOff") : t("toolbar.edit")}
          aria-pressed={editorActive}
          data-editor-toggle
          title={
            editorDisabled
              ? "Sayfa düzenlemek için önce bir site aç"
              : editorActive
                ? `Canlı Sayfa Düzenleyici açık${editorHint ? ` · ${editorHint}` : ""}`
                : "Sayfayı düzenle (canlı düzenleme stüdyosu)"
          }
          className={cn(
            "h-9 w-9 place-items-center rounded-lg transition-colors active:scale-95",
            mobile ? "hidden" : "grid",
            editorActive
              ? "bg-accent/12 text-accent"
              : "text-inkmuted hover:bg-ink/8 hover:text-ink",
            (editorDisabled || editorBusy) && "pointer-events-none opacity-35",
          )}
        >
          {editorBusy ? (
            <LoaderCircle size={16} strokeWidth={1.5} className="animate-spin" />
          ) : (
            <Paintbrush size={16} strokeWidth={1.5} />
          )}
        </button>

        {/* Düzen (mobilde yok) */}
        <div className={cn("relative", mobile && "hidden")}>
          <button
            type="button"
            onClick={() => setLayoutOpen((value) => !value)}
            aria-label={t("toolbar.layout")}
            aria-expanded={layoutOpen}
            title={t("toolbar.layout")}
            className={cn(
              "grid h-9 w-9 place-items-center rounded-lg transition-colors active:scale-95",
              layoutOpen ? "bg-accent/12 text-accent" : "text-inkmuted hover:bg-ink/8 hover:text-ink",
            )}
          >
            <LayoutTemplate size={16} strokeWidth={1.5} />
          </button>

          {layoutOpen && (
            <LayoutPopover
              layout={layout}
              onLayout={onLayout}
              onHome={onHomeLayout}
              onMergeWindows={() => {
                setLayoutOpen(false);
                onMergeWindows();
              }}
              onClose={() => setLayoutOpen(false)}
            />
          )}
        </div>

        {/* Sabitlenmiş Chrome uzantıları: yapboz düğmesinin hemen solunda */}
        <div className={cn("flex shrink-0 items-center", mobile && "hidden")}>
          <PinnedExtensions />
        </div>

        {/* Eklentiler (mobilde yok) */}
        <div className={cn("relative", mobile && "hidden")} ref={extensionsRef}>
          <button
            type="button"
            onClick={() => setExtensionsOpen((value) => !value)}
            aria-label={t("toolbar.extensions")}
            aria-expanded={extensionsOpen}
            aria-haspopup="menu"
            title={
              extensionBridge
                ? `Bu sayfada kurulabilir eklenti var: ${extensionBridge.name}`
                : "Eklentiler ve userscript'ler"
            }
            data-extensions-toggle
            data-extension-bridge-available={extensionBridge ? "true" : undefined}
            className={cn(
              "relative grid h-9 w-9 place-items-center rounded-lg transition-colors active:scale-95",
              extensionsOpen
                ? "bg-accent/12 text-accent"
                : extensionBridge
                  ? "bg-accent/10 text-accent ring-1 ring-accent/35 hover:bg-accent/16"
                  : "text-inkmuted hover:bg-ink/8 hover:text-ink",
            )}
          >
            <Puzzle size={16} strokeWidth={1.5} />
            {activeExtensionCount > 0 && (
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" />
            )}
            {extensionBridge && !extensionsOpen && (
              <span className="absolute inset-0 rounded-lg ring-2 ring-accent/25 animate-pulse-soft" />
            )}
          </button>

          {extensionsOpen && (
            <ExtensionsPanel
              extensions={extensions}
              busy={extensionsBusy}
              onToggle={onToggleExtension}
              onAddFromFile={onAddExtensionFromFile}
              onRemove={onRemoveExtension}
              onInstallUrl={onInstallExtensionUrl}
              onSearch={onSearchExtensions}
              onInstallHit={onInstallExtensionHit}
              onOpenLink={onOpenExtensionLink}
              onClose={() => setExtensionsOpen(false)}
              bridge={extensionBridge}
              onInstallFromPage={onInstallExtensionFromPage}
              onQuickInstall={onQuickInstallExtension}
            />
          )}
        </div>

        {/* Ortak oturum: imleç + ses + ekran paylaşımı (mobilde yok) */}
        <div className={cn("relative", mobile && "hidden")}>
          <button
            type="button"
            onClick={onToggleCoBrowse}
            aria-label={t("toolbar.cobrowse")}
            aria-pressed={coBrowseOpen}
            aria-haspopup="dialog"
            title={
              coBrowseCount > 1
                ? `Ortak oturum: ${coBrowseCount} katılımcı`
                : "Ortak Tarayıcı Oturumu (imleç, ses, ekran)"
            }
            data-cobrowse-toggle
            className={cn(
              "relative grid h-9 w-9 place-items-center rounded-lg transition-colors active:scale-95",
              coBrowseOpen
                ? "bg-accent/12 text-accent"
                : coBrowseCount > 1
                  ? "text-[#14503a] hover:bg-[#d7efe1]"
                  : "text-inkmuted hover:bg-ink/8 hover:text-ink",
            )}
          >
            {/* 1.5 px çizgi kalınlığı: minimalist Users simgesi */}
            <Users size={16} strokeWidth={1.5} />
            {coBrowseCount > 1 && (
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#14503a]" />
            )}
          </button>
        </div>

        {/* Yapay zekâ yan paneli (mobilde yok) */}
        <div className={cn("relative", mobile && "hidden")}>
          <button
            type="button"
            onClick={onToggleAi}
            aria-label={t("toolbar.ai")}
            aria-pressed={aiOpen}
            title={aiOpen ? t("toolbar.aiClose") : t("toolbar.ai")}
            data-ai-toggle
            className={cn(
              "grid h-9 w-9 place-items-center rounded-lg transition-colors active:scale-95",
              aiOpen ? "bg-accent/12 text-accent" : "text-inkmuted hover:bg-ink/8 hover:text-ink",
            )}
          >
            <Sparkles size={16} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Yükleme göstergesi */}
      <div className="relative h-px w-full overflow-hidden bg-ink/8">
        {tab.loading && (
          <div className="absolute inset-y-0 left-0 w-1/2 bg-accent/70 animate-progress" />
        )}
      </div>
    </div>
  );
}

function SplitItem({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Columns2;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[calc(12px*var(--cn-text))] font-medium text-ink transition-colors hover:bg-accent/12"
    >
      <Icon size={14} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
      {label}
    </button>
  );
}
