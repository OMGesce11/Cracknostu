import { KeyRound, X } from "lucide-react";

type PasswordSavePromptProps = {
  open: boolean;
  origin: string;
  username: string;
  onSave: () => void;
  onDismiss: () => void;
};

/**
 * Adres çubuğunun sağ alt köşesinde açılan şifre kaydetme bildirimi.
 */
export function PasswordSavePrompt({
  open,
  origin,
  username,
  onSave,
  onDismiss,
}: PasswordSavePromptProps) {
  if (!open) return null;

  return (
    <div
      data-password-save-prompt
      role="dialog"
      aria-label="Şifre kaydet"
      className="fixed right-4 top-16 z-[105] w-[min(340px,calc(100vw-32px))] rounded-2xl bg-panel p-3.5 shadow-lift ring-1 ring-ink/12 animate-pop"
    >
      <div className="flex items-start gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent/14 text-accent">
          <KeyRound size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-semibold leading-snug text-ink">
            🔐 Bu şifreyi Cihaza Özgü Gizli Dil kasasına kaydetmek ister misiniz?
          </p>
          <p className="mt-1 truncate text-[11px] text-inkmuted">
            {origin} {username ? `· ${username}` : ""}
          </p>
        </div>
        <button
          type="button"
          aria-label="Kapat"
          onClick={onDismiss}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted hover:bg-ink/8 hover:text-ink"
        >
          <X size={13} />
        </button>
      </div>

      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          data-password-dismiss
          onClick={onDismiss}
          className="rounded-xl px-3 py-1.5 text-[11.5px] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
        >
          Şimdi Değil
        </button>
        <button
          type="button"
          data-password-save
          onClick={onSave}
          className="rounded-xl bg-accent px-3.5 py-1.5 text-[11.5px] font-semibold text-surface transition hover:brightness-110"
        >
          Kaydet
        </button>
      </div>
    </div>
  );
}
