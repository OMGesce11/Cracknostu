import {
  ArrowLeft,
  ArrowRight,
  Globe,
  HardDriveDownload,
  LoaderCircle,
  Lock,
  RotateCw,
  ShieldCheck,
  ShieldOff,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Tab } from "../hooks/useBrowser";
import type { ShieldSnapshot } from "../lib/shield";
import { hintFor, type SearchEngineId } from "../lib/smartUrl";
import { cn, hostOf, isHttps } from "../lib/utils";
import { isVaultUrl } from "../lib/vault";
import { IconButton } from "./IconButton";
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
  /** Sayfayı çevrimdışı kasaya kaydeder. */
  onSavePage: () => void;
  /** Kayıt sürüyor mu? */
  saving: boolean;
  /** Kaydedilebilir bir sayfa açık mı? */
  canSave: boolean;
  /** Aktif sekmenin kalkan sayaçları. */
  shield: ShieldSnapshot | null;
  shieldBusy: boolean;
  onToggleShield: (enabled: boolean) => void;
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
}: ToolbarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [shieldOpen, setShieldOpen] = useState(false);

  // Adres çubuğu, sekme değiştiğinde veya gezinme olduğunda güncel adresi gösterir.
  useEffect(() => {
    const input = inputRef.current;
    if (input && document.activeElement !== input) {
      input.value = tab.url ?? "";
    }
  }, [tab.url, tab.id]);

  // Popover sekmeye bağlıdır: sekme değişince kapanır.
  useEffect(() => {
    setShieldOpen(false);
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

  const offline = isVaultUrl(tab.url);
  const secure = isHttps(tab.url);
  // Kasa sayfalarında arama ipucu anlamsız; sekme adresi de ipucu üretmez.
  const hint = offline || tab.draft.trim() === (tab.url ?? "") ? "" : hintFor(tab.draft, engine);
  const blocked = shield?.total ?? 0;
  const shieldPaused = shield?.paused ?? false;

  return (
    <div className="relative">
      <div className="flex items-center gap-2 px-3 pb-2.5 pt-0.5">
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
            "group flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-white/80 bg-white/80 px-3.5 backdrop-blur-md",
            "shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] transition-all duration-150",
            "focus-within:border-accent/35 focus-within:bg-white focus-within:ring-4 focus-within:ring-accent/10",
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
              className="shrink-0 text-accent"
              aria-label="Çevrimdışı kasa sayfası"
            />
          ) : tab.url ? (
            secure ? (
              <Lock size={13} className="shrink-0 text-emerald-600" aria-label="Güvenli bağlantı" />
            ) : (
              <Globe size={14} className="shrink-0 text-inkmuted" aria-label="Bağlantı" />
            )
          ) : (
            <Globe size={14} className="shrink-0 text-inkmuted" aria-hidden />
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
            placeholder="Ara veya bir adres yazın"
            className="h-full min-w-0 flex-1 select-text bg-transparent text-[13px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-inkmuted/70"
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
              className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-inkmuted transition hover:bg-ink/8 hover:text-ink"
            >
              <X size={12} strokeWidth={2.6} />
            </button>
          )}

          {hint && (
            <span className="hidden shrink-0 rounded-full bg-accent/8 px-2.5 py-1 text-[10.5px] font-semibold text-accent md:block">
              {hint}
            </span>
          )}

          {/* Çevrimdışı kasaya kaydet */}
          <button
            type="button"
            onClick={onSavePage}
            disabled={!canSave || saving}
            aria-label="Kasaya kaydet"
            title={saving ? "Kasaya kaydediliyor…" : "Kasaya kaydet (çevrimdışı)"}
            className={cn(
              "grid h-7 w-7 shrink-0 place-items-center rounded-full border border-transparent text-inkmuted/90 transition",
              "hover:border-accent/20 hover:bg-accent/8 hover:text-accent active:scale-95",
              (!canSave || saving) && "pointer-events-none opacity-30",
            )}
          >
            {saving ? (
              <LoaderCircle size={13} className="animate-spin text-accent" />
            ) : (
              <HardDriveDownload size={13} strokeWidth={2.2} />
            )}
          </button>
        </form>

        {/* Gizlilik kalkanı + engellenen istek sayacı */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShieldOpen((value) => !value)}
            aria-label="Gizlilik kalkanı"
            aria-expanded={shieldOpen}
            title={
              blocked > 0
                ? `Gizlilik kalkanı — ${blocked} istek engellendi`
                : "Gizlilik kalkanı"
            }
            className={cn(
              "flex h-9 items-center gap-1.5 rounded-xl px-2 transition-all duration-150 active:scale-95",
              shieldOpen
                ? "bg-white text-accent shadow-sm"
                : "text-inkmuted hover:bg-white/75 hover:text-ink",
            )}
          >
            {shieldPaused ? (
              <ShieldOff size={17} strokeWidth={2} className="text-amber-500" />
            ) : (
              <ShieldCheck size={17} strokeWidth={2} />
            )}
            {blocked > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-[1px] text-[10px] font-bold leading-none",
                  shieldPaused ? "bg-amber-500/15 text-amber-600" : "bg-accent/10 text-accent",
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
      </div>

      {/* Yükleme göstergesi */}
      <div className="relative h-[2px] w-full overflow-hidden bg-line/40">
        {tab.loading && (
          <div className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-accent/70 animate-progress" />
        )}
      </div>
    </div>
  );
}
