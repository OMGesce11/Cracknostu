import { LoaderCircle, Puzzle, X, Zap } from "lucide-react";
import { bridgeStrip, type BridgeTarget } from "../lib/extensionBridge";
import { cn } from "../lib/utils";

type ExtensionBridgeStripProps = {
  /** Sayfadan algılanan kurulum hedefi (Chrome Web Store eklentisi / betik). */
  target: BridgeTarget;
  /** Kurulum sürüyor mu? */
  busy?: boolean;
  /** Kurulum başarısız olduysa kısa mesaj. */
  error?: string | null;
  onInstall: () => void;
  onDismiss: () => void;
};

/**
 * Sayfa üstü **Eklenti Köprüsü** şeridi.
 *
 * Chrome Web Store'da bir eklenti sayfası açıldığında görünür: `.crx`
 * çalıştırmayan Cracknostu, aynı işi yapan **açık kaynak** userscript'i
 * (GreasyFork) tek tıkla kurar. Şerit incedir, sayfayı engellemez, her an
 * kapatılabilir; sayfa akışında araç çubuğunun **altında** durur (alt webview
 * onu örtmez).
 */
export function ExtensionBridgeStrip({
  target,
  busy = false,
  error = null,
  onInstall,
  onDismiss,
}: ExtensionBridgeStripProps) {
  const strip = bridgeStrip(target);

  return (
    <div
      data-bridge-strip
      className="mx-2 mb-2 flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-accent/25 bg-[linear-gradient(90deg,#f7e7c0_0%,#fdf3d9_58%,#f4e4bb_100%)] px-2.5 py-1 text-ink animate-fade"
      role="note"
      aria-label={strip.title}
    >
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
        <Zap size={11} strokeWidth={1.75} aria-hidden />
      </span>

      <span className="shrink-0 text-[calc(10.5px*var(--cn-text))] font-semibold uppercase tracking-[0.06em] text-accent">
        {strip.title}
      </span>

      <span className="h-3 w-px shrink-0 bg-ink/15" />

      <span className="flex min-w-0 items-center gap-1.5 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted">
        <Puzzle size={11} strokeWidth={1.5} className="shrink-0 text-accent/70" aria-hidden />
        <span className="truncate" title={strip.detail}>
          {strip.detail}
        </span>
      </span>

      {error && (
        <span className="min-w-0 truncate text-[calc(10.5px*var(--cn-text))] text-[#7a1d24]" role="status">
          {error}
        </span>
      )}

      <button
        type="button"
        onClick={onInstall}
        disabled={busy}
        data-bridge-install
        title={strip.action}
        className={cn(
          "ml-auto flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 active:scale-95",
          busy && "pointer-events-none opacity-60",
        )}
      >
        {busy ? (
          <LoaderCircle size={11} strokeWidth={1.5} className="animate-spin" aria-hidden />
        ) : (
          <Zap size={11} strokeWidth={1.75} aria-hidden />
        )}
        {busy ? "Kuruluyor…" : strip.action}
      </button>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Eklenti köprüsü şeridini kapat"
        title="Kapat"
        className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-inkmuted/70 transition hover:bg-ink/10 hover:text-ink"
      >
        <X size={11} strokeWidth={1.5} aria-hidden />
      </button>
    </div>
  );
}
