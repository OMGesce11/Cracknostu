import { Check, Grid, LayoutGrid, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useOverlayLayer } from "../lib/overlay";

type TabSummary = {
  id: string;
  title: string;
  url: string;
};

type SplitPickerModalProps = {
  open: boolean;
  tabs: TabSummary[];
  onClose: () => void;
  onSplitAll: () => void;
  onSplitSelected: (ids: string[]) => void;
};

/**
 * Gelişmiş bölünmüş ekran seçicisi:
 *  - "Açık Olan Tüm Sekmeleri Böl"
 *  - "Seçilen Sekmeleri Böl" (onay kutularıyla N sekme seçimi)
 */
export function SplitPickerModal({
  open,
  tabs,
  onClose,
  onSplitAll,
  onSplitSelected,
}: SplitPickerModalProps) {
  useOverlayLayer("split-picker", open);
  const [selected, setSelected] = useState<string[]>(() => tabs.map((tab) => tab.id));
  const available = selected.filter((id) => tabs.some((tab) => tab.id === id));
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open, onClose]);

  if (!open) return null;

  const toggle = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <div
      data-split-picker-modal
      role="dialog"
      aria-modal="true"
      aria-label="Sekmeleri böl"
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-[420px] rounded-2xl bg-panel p-4 shadow-lift ring-1 ring-ink/12 animate-pop">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <LayoutGrid size={16} className="text-accent" />
            <h2 className="text-[14px] font-semibold text-ink">
              Gelişmiş Bölünmüş Ekran
            </h2>
          </div>
          <button
            type="button"
            aria-label="Kapat"
            onClick={onClose}
            className="grid h-7 w-7 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>

        <button
          type="button"
          data-split-all-tabs
          disabled={tabs.length < 2}
          onClick={() => {
            onSplitAll();
            onClose();
          }}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-accent/14 px-3 py-2 text-[12.5px] font-semibold text-accent transition hover:bg-accent/22 disabled:opacity-40"
        >
          <Grid size={14} />
          Açık Olan Tüm Sekmeleri Böl ({tabs.length} sekme)
        </button>

        <div className="mt-3">
          <p className="mb-1.5 text-[11px] font-medium text-inkmuted">
            Seçilen Sekmeleri Böl (en az 2 sekme işaretleyin):
          </p>
          <div className="max-h-[220px] space-y-1 overflow-y-auto pr-1">
            {tabs.map((tab) => {
              const checked = selected.includes(tab.id);
              return (
                <label
                  key={tab.id}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-ink/4 px-2.5 py-2 text-[12px] transition hover:bg-ink/8"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(tab.id)}
                    className="sr-only"
                  />
                  <span
                    className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${
                      checked
                        ? "border-accent bg-accent text-surface"
                        : "border-ink/25 bg-panel"
                    }`}
                  >
                    {checked && <Check size={11} strokeWidth={2.5} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">
                    {tab.title || tab.url}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-3 py-1.5 text-[12px] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            Vazgeç
          </button>
          <button
            type="button"
            data-split-selected-confirm
            disabled={available.length < 2}
            onClick={() => {
              onSplitSelected(available);
              onClose();
            }}
            className="rounded-xl bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-surface transition hover:brightness-110 disabled:opacity-40"
          >
            Seçilen Sekmeleri Böl ({available.length})
          </button>
        </div>
      </div>
    </div>
  );
}
