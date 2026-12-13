import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useOverlayLayer } from "../lib/overlay";
import type { FindResult } from "../lib/seal";
import { useI18n } from "../i18n";

type FindBarProps = {
  /** Her arama değişiminde çağrılır. */
  onSearch: (query: string) => Promise<FindResult | null>;
  onStep: (backward: boolean) => Promise<FindResult | null>;
  onClose: () => void;
};

/**
 * Sayfa içinde bul şeridi (Ctrl+F).
 *
 * Sağ üstte, araç çubuğunun altında açılır; arama sonucu sayfadaki betikten
 * gelir (`__cnFind`). Kapatılınca vurgular temizlenir.
 */
export function FindBar({ onSearch, onStep, onClose }: FindBarProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<FindResult | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // Alt webview yerel çizildiği için şeridin alt kenarı kadar sayfa aşağı kayar.
  useOverlayLayer("find-bar", true);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const search = async (value: string) => {
    setQuery(value);
    setBusy(true);
    const found = await onSearch(value);
    setBusy(false);
    setResult(found);
  };

  const step = async (backward: boolean) => {
    if (!query.trim()) return;
    setBusy(true);
    const found = await onStep(backward);
    setBusy(false);
    if (found) setResult(found);
  };

  const close = () => {
    onClose();
  };

  return (
    <div
      role="search"
      aria-label={t("app.find")}
      data-find-bar
      className="absolute right-3 top-1 z-40 flex items-center gap-1 rounded-xl bg-panel px-1.5 py-1 shadow-lift ring-1 ring-ink/10 animate-pop"
    >
      <Search size={13} strokeWidth={1.5} className="ml-1 shrink-0 text-inkmuted" />
      <input
        ref={inputRef}
        value={query}
        onChange={(event) => void search(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void step(event.shiftKey);
          }
          if (event.key === "Escape") {
            event.preventDefault();
            close();
          }
        }}
        placeholder={t("find.placeholder")}
        aria-label={t("find.placeholder")}
        spellCheck={false}
        className="h-7 w-[168px] select-text bg-transparent text-[calc(11.5px*var(--cn-text))] text-ink outline-none placeholder:text-inkmuted/60"
      />
      <span className="min-w-[46px] shrink-0 text-center text-[calc(10px*var(--cn-text))] tabular-nums text-inkmuted">
        {busy ? "…" : result && result.matches > 0 ? `${result.index}/${result.matches}` : query ? "0/0" : ""}
      </span>
      <button
        type="button"
        onClick={() => void step(true)}
        aria-label={`${t("find.prev")} (Shift+Enter)`}
        title={`${t("find.prev")} (Shift+Enter)`}
        className="grid h-6 w-6 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
      >
        <ArrowUp size={12} strokeWidth={1.5} />
      </button>
      <button
        type="button"
        onClick={() => void step(false)}
        aria-label={`${t("find.next")} (Enter)`}
        title={`${t("find.next")} (Enter)`}
        className="grid h-6 w-6 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
      >
        <ArrowDown size={12} strokeWidth={1.5} />
      </button>
      <button
        type="button"
        onClick={close}
        aria-label={t("common.close")}
        title={`${t("common.close")} (Esc)`}
        className="grid h-6 w-6 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
      >
        <X size={12} strokeWidth={1.5} />
      </button>
    </div>
  );
}
