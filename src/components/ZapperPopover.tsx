import { usePopoverClamp } from "../hooks/usePopoverClamp";
import { MousePointerClick, Trash2, Undo2, X, Zap } from "lucide-react";
import { useEffect } from "react";
import type { ZapRule } from "../lib/bridge";
import { useOverlayLayer } from "../lib/overlay";
import { cn } from "../lib/utils";

type ZapperPopoverProps = {
  /** Kuralların ait olduğu alan adı (boşsa etkin sayfa yok). */
  site: string;
  rules: ZapRule[];
  armed: boolean;
  busy: boolean;
  /** Bir kural silinirken hangi seçicinin işlemde olduğu. */
  pendingSelector: string | null;
  onStart: () => void;
  onStop: () => void;
  onForget: (selector: string) => void;
  onClear: () => void;
  onClose: () => void;
  openUp?: boolean;
};

/**
 * Element zapper menüsü.
 *
 * Seçim modunu başlatır, o alan adı için kayıtlı gizleme kurallarını listeler
 * ve tek tek geri almaya izin verir. Kurallar `app_data_dir/zapper.json`
 * dosyasında tutulur; haftalar sonra geri dönüldüğünde kutular yine gizlidir.
 */
export function ZapperPopover({
  site,
  rules,
  armed,
  busy,
  pendingSelector,
  onStart,
  onStop,
  onForget,
  onClear,
  onClose,
  openUp = false,
}: ZapperPopoverProps) {
  const popoverRef = usePopoverClamp(openUp);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  // Panelin alt kenarı ölçülür: alt webview menünün altından başlar.
  useOverlayLayer("zapper-popover", true);

  const count = rules.length;

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-label="Element zapper"
        data-zapper-popover
        ref={popoverRef}
        className={cn(
          openUp ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]",
          "absolute right-0 z-40 w-[min(300px,calc(100vw-16px))] overflow-hidden rounded-2xl",
          "max-h-[min(70vh,600px)] overflow-y-auto border border-ink/12 bg-surface p-3.5 shadow-[0_30px_60px_-26px_rgba(11,32,51,0.75)]",
          "animate-pop",
        )}
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[calc(12px*var(--cn-text))] font-semibold tracking-[-0.01em] text-ink">
            <Zap size={13} strokeWidth={1.5} className="text-accent" />
            Element Zapper
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            title="Kapat"
            className="grid h-6 w-6 place-items-center rounded-full text-inkmuted transition hover:bg-ink/10 hover:text-ink"
          >
            <X size={12} strokeWidth={1.5} />
          </button>
        </div>

        <p className="mt-1 text-[calc(11px*var(--cn-text))] leading-[1.45] text-inkmuted">
          {site
            ? "Rahatsız eden kutuyu seçin; bu sitede kalıcı olarak gizlenir."
            : "Bir sayfa açıkken çalışır. Bir kutuya tıklayınca kalıcı olarak gizlenir."}
        </p>

        <button
          type="button"
          onClick={armed ? onStop : onStart}
          disabled={busy}
          className={cn(
            "mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-[calc(12px*var(--cn-text))] font-medium transition",
            armed
              ? "bg-accent/14 text-accent ring-1 ring-inset ring-accent/30"
              : "bg-accent text-surface hover:bg-accent/90 active:scale-[0.99]",
            busy && "pointer-events-none opacity-60",
          )}
        >
          <MousePointerClick size={13} strokeWidth={1.5} />
          {armed ? "Seçim modunu bitir" : "Kutu seç"}
        </button>

        {armed && (
          <p className="mt-2 text-[calc(10.5px*var(--cn-text))] leading-[1.4] text-inkmuted">
            Sayfada fareyle gezinin, ince mavi çerçeve kutuyu gösterir. Çıkmak için{" "}
            <kbd className="rounded bg-ink/8 px-1 py-[1px] font-medium text-ink">Esc</kbd>.
          </p>
        )}

        <div className="mt-3 flex items-baseline justify-between">
          <span className="text-[calc(10.5px*var(--cn-text))] font-semibold uppercase tracking-[0.08em] text-inkmuted/80">
            Bu sitedeki kurallar
          </span>
          <span className="text-[calc(10.5px*var(--cn-text))] font-semibold tabular-nums text-accent">{count}</span>
        </div>

        {count === 0 ? (
          <p className="mt-1.5 rounded-xl bg-ink/4 px-2.5 py-2 text-[calc(10.5px*var(--cn-text))] leading-[1.45] text-inkmuted">
            Henüz kural yok. İlk kutuyu seçtiğinizde burada görünür.
          </p>
        ) : (
          <ul className="mt-1.5 max-h-[184px] space-y-0.5 overflow-y-auto pr-0.5">
            {rules.map((rule) => (
              <li key={rule.selector}>
                <div className="group flex items-center gap-2 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-ink/5">
                  <span
                    className="min-w-0 flex-1 truncate text-[calc(11.5px*var(--cn-text))] font-medium text-ink"
                    title={rule.selector}
                  >
                    {rule.label || rule.selector}
                  </span>
                  <button
                    type="button"
                    onClick={() => onForget(rule.selector)}
                    disabled={pendingSelector === rule.selector}
                    aria-label={`${rule.label || rule.selector} kuralını geri al`}
                    title="Geri al"
                    className={cn(
                      "grid h-5 w-5 shrink-0 place-items-center rounded-md text-inkmuted transition",
                      "hover:bg-ink/10 hover:text-ink",
                      pendingSelector === rule.selector && "pointer-events-none opacity-40",
                    )}
                  >
                    <Undo2 size={11} strokeWidth={1.5} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {count > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/6 hover:text-ink"
          >
            <Trash2 size={11} strokeWidth={1.5} />
            Bu sitedeki tüm kuralları sil
          </button>
        )}
      </div>
    </>
  );
}
