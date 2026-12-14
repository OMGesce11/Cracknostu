import { Check, Globe2, Search, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n";
import { cn } from "../lib/utils";

type LanguagePickerProps = {
  /** Ayarlar kartında daha dar görünüm. */
  compact?: boolean;
  className?: string;
};

/**
 * 🌐 25 Dil — aranabilir, klavyeyle kullanılabilir dil seçici.
 *
 * Seçim `I18nProvider` üzerinden tüm arayüze anında uygulanır ve
 * `cracknostu.language.v1` anahtarıyla cihazda saklanır.
 */
export function LanguagePicker({ compact = false, className }: LanguagePickerProps) {
  const { language, meta, languages, setLanguage, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: 16, top: 16, width: 240 });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node) && !panelRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.clearTimeout(timer);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(330, Math.max(0, window.innerWidth - 32));
      const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16));
      const height = panelRef.current?.offsetHeight || 330;
      const top = rect.bottom + 8 + height > window.innerHeight - 16
        ? Math.max(16, rect.top - height - 8) : rect.bottom + 8;
      setPosition({ left, top, width });
    };
    reposition();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => { window.removeEventListener("resize", reposition); window.removeEventListener("scroll", reposition, true); };
  }, [open]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const matches = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return languages;
    return languages.filter((item) =>
      `${item.native} ${item.english} ${item.code}`.toLocaleLowerCase().includes(needle),
    );
  }, [languages, query]);

  const choose = (code: typeof language) => {
    setLanguage(code);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className={cn("relative", className)} data-language-picker>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t("settings.languageTitle")} — ${meta.native}`}
        title={`${t("settings.languageTitle")} — ${meta.native}`}
        className={cn(
          "flex items-center gap-1.5 rounded-lg border border-ink/12 bg-surface/75 px-2.5 py-1.5",
          "text-[calc(11px*var(--cn-text))] font-medium text-ink transition-colors hover:bg-surface",
          compact && "px-2 py-1",
        )}
      >
        <Globe2 size={14} strokeWidth={1.6} className="shrink-0 text-accent" aria-hidden />
        <span className="whitespace-nowrap">{compact ? meta.native : t("language.button")}</span>
        <span className="text-[calc(9px*var(--cn-text))] text-inkmuted">{language.toUpperCase()}</span>
      </button>

      {open && createPortal(
        <div
          ref={panelRef}
          style={{ position: "fixed", left: position.left, top: position.top, width: position.width, maxHeight: "calc(100dvh - 32px)" }}
          role="dialog"
          aria-label={t("settings.languageTitle")}
          data-language-panel
          className={cn(
            "z-[110] min-w-[min(240px,calc(100vw-32px))]",
            "overflow-y-auto rounded-xl border border-ink/12 bg-panel p-2 shadow-lift animate-pop",
          )}
        >
          <div className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-ink/5 px-2 py-1.5">
            <Search size={13} strokeWidth={1.6} className="shrink-0 text-inkmuted" aria-hidden />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("settings.languageSearch")}
              aria-label={t("settings.languageSearch")}
              className="min-w-0 flex-1 bg-transparent text-[calc(11px*var(--cn-text))] text-ink outline-none placeholder:text-inkmuted"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={t("common.close")}
                title={t("common.close")}
                className="grid h-5 w-5 place-items-center rounded text-inkmuted hover:text-ink"
              >
                <X size={12} strokeWidth={1.6} />
              </button>
            )}
          </div>

          <p className="px-1 pb-1 text-[calc(9.5px*var(--cn-text))] leading-snug text-inkmuted">
            {t("settings.languageHint")}
          </p>

          <div role="listbox" aria-label={t("settings.languageTitle")} className="max-h-[250px] overflow-y-auto pr-0.5">
            {matches.map((item) => {
              const active = item.code === language;
              return (
                <button
                  key={item.code}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-language-option={item.code}
                  onClick={() => choose(item.code)}
                  dir={item.dir}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors",
                    active ? "bg-accent/12 text-ink" : "text-inkmuted hover:bg-ink/5 hover:text-ink",
                  )}
                >
                  <span className="w-6 shrink-0 text-[calc(9px*var(--cn-text))] font-bold uppercase text-inkmuted/70">
                    {item.code}
                  </span>
                  <span className="min-w-0 flex-1 text-[calc(11.5px*var(--cn-text))] font-medium">
                    {item.native}
                  </span>
                  <span className="shrink-0 text-[calc(9.5px*var(--cn-text))] text-inkmuted/75">
                    {item.english}
                  </span>
                  {active && <Check size={13} strokeWidth={2} className="shrink-0 text-accent" aria-hidden />}
                </button>
              );
            })}
            {matches.length === 0 && (
              <p className="px-2 py-3 text-center text-[calc(11px*var(--cn-text))] text-inkmuted">
                {t("language.empty")}
              </p>
            )}
          </div>
        </div>, document.body
      )}
    </div>
  );
}
