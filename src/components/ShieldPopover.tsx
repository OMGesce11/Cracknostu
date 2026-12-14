import { usePopoverClamp } from "../hooks/usePopoverClamp";
import { ChevronRight, CircleCheck, ShieldOff, X } from "lucide-react";
import { useEffect } from "react";
import { useOverlayLayer } from "../lib/overlay";
import { categoryBreakdown, type ShieldSnapshot } from "../lib/shield";
import { cn } from "../lib/utils";

type ShieldPopoverProps = {
  snapshot: ShieldSnapshot | null;
  /** Sayaçlar henüz gelmediyse gösterilecek alan adı. */
  fallbackSite?: string;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onOpenSettings: () => void;
  onClose: () => void;
  openUp?: boolean;
};

const CATEGORY_COLORS: Record<string, string> = {
  reklam: "bg-accent",
  izleyici: "bg-indigo-400",
  zararli: "bg-rose-500",
};

/**
 * Kalkan simgesine tıklanınca açılan mini özet.
 *
 * Engellenen istek sayısı, kategori dağılımı ve en çok engellenen alan adları
 * burada görünür; alttaki anahtarla kalkan bu site için kapatılabilir.
 */
export function ShieldPopover({
  snapshot,
  fallbackSite,
  busy,
  onToggle,
  onOpenSettings,
  onClose,
  openUp = false,
}: ShieldPopoverProps) {
  const popoverRef = usePopoverClamp(openUp);
  // Escape tuşu popover'ı kapatır (klavye ile gezinme).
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

  // Panelin alt kenarı ölçülür: alt webview gizlenmez, buradan aşağı kaydırılır.
  useOverlayLayer("shield-popover", true);

  const total = snapshot?.total ?? 0;
  const paused = snapshot?.paused ?? false;
  const categories = categoryBreakdown(snapshot);
  const peak = categories.reduce((max, item) => Math.max(max, item.count), 0) || 1;
  const hosts = snapshot?.hosts?.slice(0, 3) ?? [];

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-label="Gizlilik kalkanı özeti"
        ref={popoverRef}
        className={cn(
          openUp ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]",
          "absolute right-0 z-40 w-[min(282px,calc(100vw-16px))] overflow-hidden rounded-2xl",
          "max-h-[min(70vh,600px)] overflow-y-auto border border-ink/12 bg-surface p-3.5 shadow-[0_30px_60px_-26px_rgba(11,32,51,0.75)]",
          "animate-pop",
        )}
      >
        <div className="flex items-center justify-between">
          <span className="text-[calc(12px*var(--cn-text))] font-semibold tracking-[-0.01em] text-ink">
            Gizlilik Kalkanı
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

        <div className="mt-2.5 flex items-end justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[calc(26px*var(--cn-text))] font-semibold leading-none tracking-[-0.03em] text-ink">
                {total}
              </span>
              <span className="text-[calc(11px*var(--cn-text))] font-medium text-inkmuted">istek engellendi</span>
            </div>
            <p className="mt-1 truncate text-[calc(10.5px*var(--cn-text))] text-inkmuted/85">
              {snapshot?.site || fallbackSite || "Sayfa bekleniyor"}
            </p>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-[calc(10px*var(--cn-text))] font-semibold",
              paused ? "bg-amber-500/12 text-amber-600" : "bg-emerald-500/12 text-emerald-600",
            )}
          >
            {paused ? "Duraklatıldı" : "Etkin"}
          </span>
        </div>

        {categories.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {categories.map((category) => (
              <div key={category.key} className="flex items-center gap-2">
                <span className="w-[54px] shrink-0 text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted">
                  {category.label}
                </span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/8">
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      CATEGORY_COLORS[category.key] ?? "bg-accent",
                    )}
                    style={{ width: `${Math.max(8, (category.count / peak) * 100)}%` }}
                  />
                </span>
                <span className="w-5 shrink-0 text-right text-[calc(10.5px*var(--cn-text))] font-semibold text-ink">
                  {category.count}
                </span>
              </div>
            ))}
          </div>
        )}

        {hosts.length > 0 && (
          <div className="mt-3 space-y-1 rounded-xl bg-canvas/30 px-2.5 py-2 ring-1 ring-ink/10">
            {hosts.map((hit) => (
              <div key={hit.host} className="flex items-center justify-between gap-2">
                <span className="truncate text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted">{hit.host}</span>
                <span className="shrink-0 text-[calc(10px*var(--cn-text))] font-semibold text-inkmuted/80">
                  {hit.count}×
                </span>
              </div>
            ))}
          </div>
        )}

        {total === 0 && !paused && snapshot && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-500/8 px-2.5 py-2">
            <CircleCheck size={13} className="mt-[1px] shrink-0 text-emerald-600" />
            <p className="text-[calc(10.5px*var(--cn-text))] leading-relaxed text-emerald-700/90">
              Bu sayfada henüz izleyici ya da reklam isteği görülmedi.
            </p>
          </div>
        )}

        {paused && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/8 px-2.5 py-2">
            <ShieldOff size={13} className="mt-[1px] shrink-0 text-amber-600" />
            <p className="text-[calc(10.5px*var(--cn-text))] leading-relaxed text-amber-700/90">
              Kalkan bu sitede kapalı; istekler engellenmiyor.
            </p>
          </div>
        )}

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/50 pt-2.5">
          <div className="min-w-0">
            <p className="text-[calc(11px*var(--cn-text))] font-semibold text-ink">Bu site için kalkan</p>
            <p className="text-[calc(10px*var(--cn-text))] text-inkmuted/85">
              {snapshot?.rules
                ? `${snapshot.rules} kural etkin`
                : "Masaüstü uygulamasında etkin"}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!paused}
            aria-label="Bu site için kalkanı aç/kapat"
            disabled={busy || !snapshot}
            onClick={() => onToggle(paused)}
            className={cn(
              "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200",
              paused ? "bg-ink/25" : "bg-accent",
              (busy || !snapshot) && "cursor-not-allowed opacity-50",
            )}
          >
            <span
              className={cn(
                "absolute top-[3px] h-4 w-4 rounded-full bg-surface shadow-[0_2px_6px_-2px_rgba(11,32,51,0.8)] transition-all duration-200",
                paused ? "left-[3px]" : "left-[19px]",
              )}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className="mt-2.5 flex w-full items-center justify-between rounded-lg px-1 py-1 text-[calc(10.5px*var(--cn-text))] font-semibold text-accent/90 transition hover:text-accent"
        >
          Gizlilik ayarları
          <ChevronRight size={12} />
        </button>
      </div>
    </>
  );
}
