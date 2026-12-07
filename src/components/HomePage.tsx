import { ArrowRight, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SHORTCUTS } from "../data/shortcuts";
import type { HomeConfig, HomeItemId } from "../lib/layout";
import { hintFor, type SearchEngineId } from "../lib/smartUrl";
import { cn } from "../lib/utils";
import { Clock } from "./Clock";
import { Favicon } from "./Favicon";

type HomePageProps = {
  engine: SearchEngineId;
  home: HomeConfig;
  onNavigate: (value: string) => void;
};

/**
 * Giriş ekranı.
 *
 * Bilinçli olarak çok sade: logo doğrudan zeminin üzerinde durur, kısayollar
 * kutusuz gerçek favicon'lardan oluşur. Öğelerin sırası ve görünürlüğü
 * Ayarlar → Görünüm'den değiştirilebilir.
 */
export function HomePage({ engine, home, onNavigate }: HomePageProps) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const hint = hintFor(value, engine);

  // Arama alanına otomatik odaklan; ancak kullanıcı başka bir alana
  // (ör. adres çubuğuna) yazmaya başladıysa odağı çalma.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      const typing =
        active instanceof HTMLElement &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable);
      if (!typing) inputRef.current?.focus();
    }, 120);
    return () => window.clearTimeout(timer);
  }, []);

  const shortcuts = useMemo(() => SHORTCUTS.slice(0, 5), []);

  const blocks: Record<HomeItemId, ReactNode> = {
    clock: home.clock ? <Clock /> : null,
    search: home.search ? (
      <form
        className="w-full"
        onSubmit={(event) => {
          event.preventDefault();
          if (!value.trim()) return;
          onNavigate(value);
        }}
      >
        <div
          className={cn(
            "group flex h-[52px] items-center gap-3 rounded-full bg-surface/85 px-5",
            "transition-all duration-150 focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent/25",
          )}
        >
          <Search size={17} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
          <input
            ref={inputRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="Ara veya bir adres yaz"
            aria-label="Ara veya adres yaz"
            spellCheck={false}
            autoComplete="off"
            className="h-full min-w-0 flex-1 select-text bg-transparent text-[14px] font-normal text-ink outline-none placeholder:text-inkmuted/70"
          />
          {value.trim() && (
            <button
              type="submit"
              aria-label="Git"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-accent transition hover:bg-accent/10 active:scale-95"
            >
              <ArrowRight size={16} strokeWidth={1.5} />
            </button>
          )}
          {!value.trim() && hint ? (
            <span className="hidden shrink-0 text-[11px] font-medium text-inkmuted/60 sm:block">
              {hint}
            </span>
          ) : null}
        </div>
      </form>
    ) : null,
    shortcuts:
      home.shortcuts && shortcuts.length > 0 ? (
        <div className="flex w-full flex-wrap items-start justify-center gap-x-9 gap-y-5">
          {shortcuts.map((shortcut) => (
            <button
              key={shortcut.id}
              type="button"
              onClick={() => onNavigate(shortcut.url)}
              title={shortcut.label}
              className="group flex w-[74px] flex-col items-center gap-2 rounded-xl py-1 transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-95"
            >
              <Favicon domain={shortcut.domain} size={26} />
              <span className="max-w-full truncate text-[11.5px] font-medium text-inkmuted transition-colors group-hover:text-ink">
                {shortcut.label}
              </span>
            </button>
          ))}
        </div>
      ) : null,
  };

  const visible = home.order.filter((item) => blocks[item]);

  return (
    <div className="scroll-quiet h-full overflow-y-auto overflow-x-hidden">
      <div className="mx-auto flex min-h-full w-full max-w-[640px] flex-col items-center justify-center px-8 py-12">
        <img
          src="/logo-ink.png"
          alt="Cracknostu"
          draggable={false}
          className="h-[74px] w-[74px] object-contain opacity-90 animate-fade"
        />
        <h1 className="mt-4 text-[26px] font-medium leading-none tracking-[-0.03em] text-ink/90">
          Cracknostu
        </h1>

        <div className="mt-10 flex w-full flex-col items-center gap-9">
          {visible.map((item) => (
            <div key={item} className="w-full animate-rise">
              {blocks[item]}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
