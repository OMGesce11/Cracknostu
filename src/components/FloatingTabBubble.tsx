import { Globe, Maximize2, Minimize2, X } from "lucide-react";
import { useState } from "react";

type FloatingTabBubbleProps = {
  tab: { id: string; title: string; url: string } | null;
  onRestore: (id: string) => void;
  onClose: () => void;
};

/**
 * Sekme yukarı/aşağı sürüklendiğinde veya ayrıldığında köşede beliren
 * yüzen sekme baloncuğu. Tıklandığında mini önizleme kutusunu açar/kapatır.
 */
export function FloatingTabBubble({ tab, onRestore, onClose }: FloatingTabBubbleProps) {
  const [expanded, setExpanded] = useState(false);

  if (!tab) return null;

  return (
    <div
      data-floating-tab-bubble
      className="fixed bottom-6 right-6 z-[95] flex flex-col items-end gap-2"
    >
      {expanded && (
        <div
          data-floating-mini-box
          className="w-[min(360px,calc(100vw-32px))] overflow-hidden rounded-2xl bg-panel shadow-lift ring-1 ring-ink/15 animate-pop"
        >
          <div className="flex items-center gap-2 border-b border-ink/10 px-3 py-2">
            <Globe size={13} className="shrink-0 text-accent" />
            <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-ink">
              {tab.title || tab.url}
            </span>
            <button
              type="button"
              title="Ana sekmelere geri al"
              onClick={() => onRestore(tab.id)}
              className="grid h-6 w-6 place-items-center rounded-md text-inkmuted hover:bg-ink/8 hover:text-ink"
            >
              <Maximize2 size={12} />
            </button>
            <button
              type="button"
              title="Baloncuğu kapat"
              onClick={onClose}
              className="grid h-6 w-6 place-items-center rounded-md text-inkmuted hover:bg-ink/8 hover:text-ink"
            >
              <X size={12} />
            </button>
          </div>
          <div className="bg-surface/60 p-3 text-[11.5px] text-inkmuted">
            <p className="truncate font-mono text-[10.5px] text-ink">{tab.url}</p>
            <button
              type="button"
              onClick={() => onRestore(tab.id)}
              className="mt-2.5 w-full rounded-xl bg-accent/14 py-1.5 text-[11.5px] font-semibold text-accent transition hover:bg-accent/22"
            >
              Sekmeyi Büyüt
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        data-floating-bubble-trigger
        onClick={() => setExpanded((prev) => !prev)}
        title={tab.title || tab.url}
        className="flex h-12 items-center gap-2 rounded-full bg-accent px-4 text-surface shadow-lift transition hover:brightness-110 active:scale-95"
      >
        {expanded ? <Minimize2 size={16} /> : <Globe size={16} />}
        <span className="max-w-[140px] truncate text-[12px] font-semibold">
          {tab.title || "Yüzen Sekme"}
        </span>
      </button>
    </div>
  );
}
