import { ArrowLeft, ArrowRight, Lock, RotateCw, Globe, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Tab } from "../hooks/useBrowser";
import { hintFor, type SearchEngineId } from "../lib/smartUrl";
import { cn, isHttps } from "../lib/utils";
import { IconButton } from "./IconButton";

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
}: ToolbarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Adres çubuğu, sekme değiştiğinde veya gezinme olduğunda güncel adresi gösterir.
  useEffect(() => {
    const input = inputRef.current;
    if (input && document.activeElement !== input) {
      input.value = tab.url ?? "";
    }
  }, [tab.url, tab.id]);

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

  const secure = isHttps(tab.url);
  const hint = hintFor(tab.draft, engine);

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
            "group flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-line/80 bg-white/85 px-3.5",
            "shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] transition-all duration-150",
            "focus-within:border-accent/45 focus-within:bg-white focus-within:ring-4 focus-within:ring-accent/10",
          )}
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit(tab.draft);
            inputRef.current?.blur();
          }}
        >
          {tab.url ? (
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

          <span className="hidden shrink-0 rounded-full bg-accent/8 px-2.5 py-1 text-[10.5px] font-semibold text-accent sm:block">
            {hint}
          </span>
        </form>

        <IconButton icon={ShieldCheck} label="Gizlilik" onClick={onOpenPrivacy} />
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
