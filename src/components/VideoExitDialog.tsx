import { ExternalLink, Film, X } from "lucide-react";

type VideoExitDialogProps = {
  open: boolean;
  onConfirmLeave: () => void;
  onCancel: () => void;
  onOpenNewTab: () => void;
};

/**
 * Etkin sekmede video oynatılırken Ayarlar / Kasa / Ana Sayfa gibi
 * sayfadan çıkacak bir eyleme tıklandığında gösterilen onay penceresi.
 */
export function VideoExitDialog({
  open,
  onConfirmLeave,
  onCancel,
  onOpenNewTab,
}: VideoExitDialogProps) {
  if (!open) return null;

  return (
    <div
      data-video-exit-dialog
      role="dialog"
      aria-modal="true"
      aria-label="Video oynatılıyor"
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-[380px] rounded-2xl bg-panel p-4 shadow-lift ring-1 ring-ink/12 animate-pop">
        <div className="flex items-start gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
            <Film size={18} strokeWidth={1.7} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[14px] font-semibold text-ink">
              Şu an video oynatılıyor
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-inkmuted">
              Şu an video oynatılıyor. Buradan çıkmak ister misiniz?
            </p>
          </div>
          <button
            type="button"
            aria-label="Kapat"
            onClick={onCancel}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            data-video-exit-cancel
            onClick={onCancel}
            className="rounded-xl px-3 py-1.5 text-[12px] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            Vazgeç
          </button>
          <button
            type="button"
            data-video-exit-newtab
            onClick={onOpenNewTab}
            className="inline-flex items-center gap-1.5 rounded-xl bg-ink/8 px-3 py-1.5 text-[12px] font-medium text-ink transition hover:bg-ink/14"
          >
            <ExternalLink size={13} />
            Yeni Sekmede Aç
          </button>
          <button
            type="button"
            data-video-exit-confirm
            onClick={onConfirmLeave}
            className="rounded-xl bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-surface transition hover:brightness-110"
          >
            Evet, Çık
          </button>
        </div>
      </div>
    </div>
  );
}
