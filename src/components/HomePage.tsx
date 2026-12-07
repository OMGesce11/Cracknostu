import { ArrowRight, CornerDownLeft, Search, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { SHORTCUTS } from "../data/shortcuts";
import { hintFor, SEARCH_ENGINES, type SearchEngineId } from "../lib/smartUrl";
import { cn } from "../lib/utils";
import { Clock } from "./Clock";

type HomePageProps = {
  engine: SearchEngineId;
  showShortcuts: boolean;
  onNavigate: (value: string) => void;
};

export function HomePage({ engine, showShortcuts, onNavigate }: HomePageProps) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const hint = hintFor(value, engine);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => window.clearTimeout(timer);
  }, []);

  const shortcuts = useMemo(() => (showShortcuts ? SHORTCUTS : []), [showShortcuts]);

  return (
    <div className="scroll-quiet h-full overflow-y-auto overflow-x-hidden">
      <div className="mx-auto flex w-full max-w-3xl flex-col px-8 pb-9 pt-7">
        {/* Logo + marka */}
        <div className="flex flex-col items-center animate-rise">
          <div className="relative">
            <span className="absolute -inset-5 rounded-[38px] bg-accent/12 blur-2xl" aria-hidden />
            <span className="absolute -inset-px rounded-[30px] bg-gradient-to-br from-white/25 to-transparent" aria-hidden />
            <div className="relative overflow-hidden rounded-[28px] bg-navy p-1 ring-1 ring-white/15 shadow-[0_30px_60px_-32px_rgba(11,27,51,0.9)]">
              <img
                src="/logo.png"
                alt="Cracknostu korsan logosu"
                draggable={false}
                className="h-[88px] w-[164px] rounded-[22px] object-cover"
              />
            </div>
            <span className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full border border-line/70 bg-panel shadow-sm">
              <Sparkles size={13} className="text-accent" />
            </span>
          </div>

          <h1 className="mt-5 text-[32px] font-semibold leading-none tracking-[-0.035em] text-ink">
            Cracknostu
          </h1>
          <p className="mt-2 text-[12.5px] font-medium text-inkmuted">
            Sakin, hızlı ve hesapsız bir tarayıcı.
          </p>
        </div>

        {/* Saat */}
        <div className="mt-6 animate-rise" style={{ animationDelay: "60ms" }}>
          <Clock />
        </div>

        {/* Akıllı arama / adres çubuğu */}
        <form
          className="mt-6 w-full animate-rise"
          style={{ animationDelay: "110ms" }}
          onSubmit={(event) => {
            event.preventDefault();
            if (!value.trim()) return;
            onNavigate(value);
          }}
        >
          <div
            className={cn(
              "group flex h-[58px] items-center gap-3 rounded-2xl border border-line/80 bg-white/95 px-4",
              "shadow-[0_20px_44px_-30px_rgba(15,23,42,0.55)] transition-all duration-150",
              "focus-within:border-accent/45 focus-within:ring-4 focus-within:ring-accent/10",
            )}
          >
            <Search size={17} className="shrink-0 text-inkmuted" />
            <input
              ref={inputRef}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="Ara veya bir adres yazın"
              aria-label="Ara veya adres yaz"
              spellCheck={false}
              autoComplete="off"
              className="h-full min-w-0 flex-1 select-text bg-transparent text-[14px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-inkmuted/70"
            />
            <span className="hidden shrink-0 items-center gap-1.5 rounded-lg bg-accent/8 px-2 py-1 text-[10.5px] font-semibold text-accent sm:flex">
              {hint}
            </span>
            <button
              type="submit"
              disabled={!value.trim()}
              aria-label="Git"
              className={cn(
                "grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-all duration-150",
                value.trim()
                  ? "bg-accent text-white shadow-glow hover:brightness-105 active:scale-95"
                  : "bg-line/60 text-inkmuted/70",
              )}
            >
              <ArrowRight size={16} strokeWidth={2.2} />
            </button>
          </div>

          <p className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-inkmuted/80">
            <CornerDownLeft size={11} />
            <span>
              Adresler doğrudan açılır, diğer sorgular{" "}
              <span className="font-semibold text-inkmuted">
                {SEARCH_ENGINES[engine].label}
              </span>{" "}
              ile aranır.
            </span>
          </p>
        </form>

        {/* Kısayollar */}
        {shortcuts.length > 0 && (
          <div className="mt-7 w-full animate-rise" style={{ animationDelay: "160ms" }}>
            <div className="mb-2.5 flex items-center justify-between px-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-inkmuted/75">
                Kısayollar
              </p>
              <span className="text-[10.5px] font-medium text-inkmuted/60">
                {shortcuts.length} site
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {shortcuts.map((shortcut) => {
                const Icon = shortcut.icon;
                return (
                  <button
                    key={shortcut.id}
                    type="button"
                    onClick={() => onNavigate(shortcut.url)}
                    className={cn(
                      "group flex flex-col items-center gap-2.5 rounded-2xl border border-transparent bg-white/55 px-2 py-3.5",
                      "transition-all duration-200 hover:-translate-y-0.5 hover:border-line/80 hover:bg-white hover:shadow-soft",
                      "active:translate-y-0 active:scale-[0.98]",
                    )}
                  >
                    <span
                      className="grid h-11 w-11 place-items-center rounded-xl text-white shadow-[0_12px_22px_-14px_rgba(15,23,42,0.7)] transition-transform duration-200 group-hover:scale-105"
                      style={{ background: shortcut.tint }}
                    >
                      <Icon size={19} strokeWidth={2} />
                    </span>
                    <span className="text-[11.5px] font-medium text-ink/85">{shortcut.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Klavye ipuçları */}
        <div
          className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[10.5px] text-inkmuted/70 animate-rise"
          style={{ animationDelay: "210ms" }}
        >
          <Kbd keys="Ctrl T" label="yeni sekme" />
          <Kbd keys="Ctrl L" label="adres çubuğu" />
          <Kbd keys="Ctrl W" label="sekmeyi kapat" />
          <Kbd keys="Alt ←" label="geri" />
        </div>
      </div>
    </div>
  );
}

function Kbd({ keys, label }: { keys: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <kbd className="rounded-md border border-line/80 bg-white/70 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-inkmuted shadow-[0_1px_0_rgba(15,23,42,0.06)]">
        {keys}
      </kbd>
      <span>{label}</span>
    </span>
  );
}
