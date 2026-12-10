import { Check, FileDown, X } from "lucide-react";
import { formatBytes, type P2PFileOffer } from "../lib/p2pTransfer";

type IncomingTransferDialogProps = {
  offer: P2PFileOffer | null;
  progress: number | null;
  onAccept: () => void;
  onReject: () => void;
  inline?: boolean;
};

/**
 * Alıcı ekranında açılan doğrudan P2P dosya alma bildirimi:
 * "[Gönderen Adı] size [dosyaismi.uzantı] ([Boyut]) göndermek istiyor."
 */
export function IncomingTransferDialog({
  offer,
  progress,
  onAccept,
  onReject,
  inline = false,
}: IncomingTransferDialogProps) {
  if (!offer) return null;

  const transferring = progress !== null;

  return (
    <div
      data-incoming-transfer-dialog
      role="dialog"
      aria-modal="true"
      aria-label="Gelen dosya transferi"
      className={`${inline ? "relative w-full" : "fixed bottom-5 right-5 z-[115] w-[min(360px,calc(100vw-32px))]"} rounded-2xl bg-panel p-4 shadow-lift ring-1 ring-ink/14 animate-pop`}
    >
      <div className="flex items-start gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
          <FileDown size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-semibold leading-snug text-ink">
            {offer.senderName} size {offer.fileName} ({formatBytes(offer.fileSize)}) göndermek istiyor.
          </p>
          {transferring && (
            <div className="mt-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-inkmuted">
                <span>Aktarılıyor…</span>
                <span className="tabular-nums">%{progress}</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-ink/12">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}
        </div>
        {!transferring && (
          <button
            type="button"
            aria-label="Kapat"
            onClick={onReject}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted hover:bg-ink/8 hover:text-ink"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {!transferring && (
        <div className="mt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            data-transfer-reject
            onClick={onReject}
            className="rounded-xl px-3 py-1.5 text-[12px] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            Reddet
          </button>
          <button
            type="button"
            data-transfer-accept
            onClick={onAccept}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-surface transition hover:brightness-110"
          >
            <Check size={13} />
            Kabul Et
          </button>
        </div>
      )}
    </div>
  );
}
