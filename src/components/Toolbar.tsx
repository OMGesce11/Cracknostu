import {
  ArrowLeft,
  ArrowRight,
  Columns2,
  Globe,
  HardDriveDownload,
  LayoutGrid,
  LayoutTemplate,
  LoaderCircle,
  Lock,
  RotateCw,
  Rows2,
  ShieldCheck,
  ShieldOff,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Orientation, Tab } from "../hooks/useBrowser";
import type { LayoutConfig } from "../lib/layout";
import type { ShieldSnapshot } from "../lib/shield";
import { hintFor, type SearchEngineId } from "../lib/smartUrl";
import { cn, hostOf, isHttps } from "../lib/utils";
import { isVaultUrl } from "../lib/vault";
import { IconButton } from "./IconButton";
import { LayoutPopover } from "./LayoutPopover";
import { ShieldPopover } from "./ShieldPopover";

type ToolbarProps = {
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
  onSplit: (mode: Orientation | "grid") => void;
  onUnsplit: () => void;
};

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
}: ToolbarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [shieldOpen, setShieldOpen] = useState(false);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const splitRef = useRef<HTMLDivElement>(null);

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
  }, [tab.id]);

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
  const hint = offline || tab.draft.trim() === (tab.url ?? "") ? "" : hintFor(tab.draft, engine);
  const blocked = shield?.total ?? 0;
  const shieldPaused = shield?.paused ?? false;

  return (
    <div className="relative">
      <div className="flex items-center gap-1 px-2.5 py-2">
        <div className="flex items-center gap-0.5">
          <IconButton icon={ArrowLeft} label="Geri" onClick={onBack} disabled={!canGoBack} />
          <IconButton icon={ArrowRight} label="İleri" onClick={onForward} disabled={!canGoForward} />
          <IconButton
            icon={RotateCw}
            label="Yenile (Ctrl+R)"
            onClick={onReload}
            disabled={!tab.url}
            className={cn(tab.loading && "text-accent")}
          />
        </div>

        <form
          className={cn(
            "group flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-surface/70 px-3.5",
            "transition-colors duration-150 focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent/25",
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
              aria-label="Çevrimdışı kasa sayfası"
            />
          ) : tab.url ? (
            secure ? (
              <Lock size={12} strokeWidth={1.5} className="shrink-0 text-inkmuted" aria-label="Güvenli bağlantı" />
            ) : (
              <Globe size={13} strokeWidth={1.5} className="shrink-0 text-inkmuted" aria-label="Bağlantı" />
            )
          ) : (
            <Globe size={13} strokeWidth={1.5} className="shrink-0 text-inkmuted" aria-hidden />
          )}

          <input
            ref={inputRef}
            defaultValue={tab.url ?? ""}
            onChange={(event) => onDraftChange(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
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
            aria-label="Adres çubuğu"
            placeholder="Ara veya bir adres yaz"
            className="h-full min-w-0 flex-1 select-text bg-transparent text-[12.5px] font-normal text-ink outline-none placeholder:text-inkmuted/70"
          />

          {tab.draft && (
            <button
              type="button"
              aria-label="Adresi temizle"
              title="Temizle"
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
            <span className="hidden shrink-0 text-[10.5px] font-medium text-inkmuted/60 md:block">
              {hint}
            </span>
          )}

          <button
            type="button"
            onClick={onSavePage}
            disabled={!canSave || saving}
            aria-label="Kasaya kaydet"
            title={saving ? "Kasaya kaydediliyor…" : "Kasaya kaydet (çevrimdışı)"}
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
        </form>

        {/* Bölünmüş ekran */}
        <div className="relative" ref={splitRef}>
          <button
            type="button"
            onClick={() => setSplitOpen((value) => !value)}
            aria-label="Ekranı böl"
            aria-expanded={splitOpen}
            title="Ekranı böl"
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
              aria-label="Bölme seçenekleri"
              className="absolute right-0 top-[calc(100%+6px)] z-40 w-[186px] rounded-xl bg-panel p-1 shadow-lift ring-1 ring-ink/10 animate-pop"
            >
              <SplitItem
                icon={Columns2}
                label="Sağa böl"
                onClick={() => {
                  setSplitOpen(false);
                  onSplit("vertical");
                }}
              />
              <SplitItem
                icon={Rows2}
                label="Aşağı böl"
                onClick={() => {
                  setSplitOpen(false);
                  onSplit("horizontal");
                }}
              />
              <SplitItem
                icon={LayoutGrid}
                label="4'lü ızgara"
                onClick={() => {
                  setSplitOpen(false);
                  onSplit("grid");
                }}
              />
              {splitActive && (
                <>
                  <div className="my-1 h-px bg-ink/10" />
                  <SplitItem
                    icon={X}
                    label="Bölmeyi kaldır"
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

        {/* Gizlilik kalkanı */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShieldOpen((value) => !value)}
            aria-label="Gizlilik kalkanı"
            aria-expanded={shieldOpen}
            title={blocked > 0 ? `Gizlilik kalkanı — ${blocked} istek engellendi` : "Gizlilik kalkanı"}
            className={cn(
              "flex h-9 items-center gap-1 rounded-lg px-1.5 transition-colors active:scale-95",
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
                className={cn(
                  "text-[10px] font-semibold leading-none tabular-nums",
                  shieldPaused ? "text-amber-700" : "text-accent",
                )}
              >
                {blocked > 999 ? "999+" : blocked}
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

        {/* Düzen */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setLayoutOpen((value) => !value)}
            aria-label="Düzen"
            aria-expanded={layoutOpen}
            title="Düzeni ayarla"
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
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium text-ink transition-colors hover:bg-accent/12"
    >
      <Icon size={14} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
      {label}
    </button>
  );
}
