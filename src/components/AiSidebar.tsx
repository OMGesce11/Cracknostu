import { Sparkles, X } from "lucide-react";
import { useCallback, useRef } from "react";
import { isTauriRuntime } from "../lib/bridge";
import { AI_DEFAULT, AI_HEADER, clampAiWidth } from "../lib/split";
import { cn } from "../lib/utils";

type AiSidebarProps = {
  /** Panelin geçerli genişliği (mantıksal px). */
  width: number;
  /** Sürükleme sınırlarını hesaplamak için kullanılabilir toplam genişlik. */
  availableWidth: number;
  onWidth: (width: number) => void;
  onClose: () => void;
  /** Alt webview görünür mü? Değilse yer tutucu metin gösterilir. */
  webviewVisible: boolean;
};

/**
 * Duck.ai yapay zekâ yan paneli.
 *
 * Sayfa, bu panelin üzerine yerleştirilen **gerçek bir Tauri alt webview'inde**
 * açılır (`https://duck.ai`). Panelin yalnızca başlık şeridi arayüzde kalır;
 * alt webview başlığın hemen altına yerleşir (`AI_HEADER`), böylece başlık ve
 * kapatma düğmesi her zaman erişilebilir olur.
 *
 * Genişlik, soldaki tutamaktan sürüklenerek değiştirilir; çift tıklama
 * varsayılana döndürür.
 */
export function AiSidebar({
  width,
  availableWidth,
  onWidth,
  onClose,
  webviewVisible,
}: AiSidebarProps) {
  const dragRef = useRef<{ x: number; width: number } | null>(null);

  const startDrag = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const handle = event.currentTarget;
      handle.setPointerCapture(event.pointerId);
      dragRef.current = { x: event.clientX, width };

      const move = (moveEvent: PointerEvent) => {
        const start = dragRef.current;
        if (!start) return;
        onWidth(clampAiWidth(start.width + (start.x - moveEvent.clientX), availableWidth));
      };

      const end = () => {
        dragRef.current = null;
        handle.releasePointerCapture?.(event.pointerId);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
      };

      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
    },
    [availableWidth, onWidth, width],
  );

  return (
    <aside
      data-ai-sidebar
      style={{ width }}
      className="relative flex h-full shrink-0 flex-col overflow-hidden rounded-2xl bg-content ring-1 ring-ink/8"
    >
      {/* Genişlik tutamağı: iki alan arasındaki boşlukta durur. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Yapay zekâ paneli genişliği"
        title="Sürükleyerek genişlet · çift tıkla: varsayılan"
        onPointerDown={startDrag}
        onDoubleClick={() => onWidth(AI_DEFAULT)}
        className={cn(
          "absolute -left-2 top-1/2 z-10 h-24 w-2 -translate-y-1/2 cursor-col-resize rounded-full",
          "bg-ink/15 transition-colors hover:bg-accent/60 active:bg-accent",
        )}
      />

      <header
        style={{ height: AI_HEADER }}
        className="flex shrink-0 items-center gap-1.5 px-2.5"
      >
        <Sparkles size={13} strokeWidth={1.5} className="shrink-0 text-accent" />
        <span className="text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">Duck.ai</span>
        <span className="truncate text-[calc(10.5px*var(--cn-text))] font-normal text-inkmuted/70">yapay zekâ sohbeti</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Yapay zekâ panelini kapat"
          title="Kapat"
          className="ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink active:scale-95"
        >
          <X size={12} strokeWidth={1.5} />
        </button>
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {(!isTauriRuntime || !webviewVisible) && (
          <div
            data-ai-placeholder
            className="flex h-full flex-col items-center justify-center gap-2 px-5 text-center"
          >
            <Sparkles size={22} strokeWidth={1.5} className="text-accent/70" />
            <p className="text-[calc(12px*var(--cn-text))] font-medium text-ink">Duck.ai</p>
            <p className="max-w-[240px] text-[calc(11px*var(--cn-text))] leading-relaxed text-inkmuted/80">
              {isTauriRuntime
                ? "Panel açık; sayfa bir alt webview'de yükleniyor."
                : "Duck.ai paneli masaüstü uygulamasında gerçek bir webview ile açılır."}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
