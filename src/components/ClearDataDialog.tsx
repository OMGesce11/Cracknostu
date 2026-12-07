import { LoaderCircle, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useOverlayLayer } from "../lib/overlay";
import { cn } from "../lib/utils";

export type ClearTargets = {
  history: boolean;
  cookies: boolean;
  cache: boolean;
  downloads: boolean;
};

type ClearDataDialogProps = {
  onClose: () => void;
  /** Seçilenleri gerçekten siler; silinen kayıt sayısını döndürür. */
  onClear: (targets: ClearTargets) => Promise<number>;
  onNotice: (text: string, tone?: "info" | "error") => void;
};

const OPTIONS: { key: keyof ClearTargets; label: string; detail: string }[] = [
  { key: "history", label: "Gezinme geçmişi", detail: "Şifreli geçmiş kodları silinir" },
  { key: "cookies", label: "Çerezler ve oturum verisi", detail: "Sitelerden çıkış yapılır" },
  { key: "cache", label: "Önbellek", detail: "Sayfa ve görsel önbelleği boşaltılır" },
  { key: "downloads", label: "İndirilenler listesi", detail: "Yalnızca liste silinir, dosyalar kalır" },
];

/**
 * Tarama verilerini sil penceresi (Ctrl+Shift+Del).
 *
 * Seçimler Rust'a iletilir: geçmiş/indirilenler şifreli koleksiyonlardan,
 * çerez-önbellek ise webview'ün kendi veri deposundan silinir.
 */
export function ClearDataDialog({ onClose, onClear, onNotice }: ClearDataDialogProps) {
  const [targets, setTargets] = useState<ClearTargets>({
    history: true,
    cookies: true,
    cache: true,
    downloads: false,
  });
  const [busy, setBusy] = useState(false);
  useOverlayLayer("clear-data", true, { hide: true });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const selected = Object.values(targets).some(Boolean);

  const run = async () => {
    setBusy(true);
    const removed = await onClear(targets);
    setBusy(false);
    onNotice(
      removed > 0
        ? `${removed} kayıt silindi · seçilen tarama verileri temizlendi`
        : "Seçilen tarama verileri temizlendi",
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy/25 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Tarama verilerini sil"
      data-clear-data-dialog
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-[min(430px,94vw)] rounded-2xl bg-panel p-4 shadow-lift ring-1 ring-ink/12 animate-pop">
        <div className="mb-3 flex items-center gap-2">
          <Trash2 size={14} strokeWidth={1.5} className="text-inkmuted" />
          <h2 className="text-[calc(13px*var(--cn-text))] font-semibold text-ink">Tarama verilerini sil</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="ml-auto grid h-7 w-7 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            <X size={13} strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex flex-col gap-1">
          {OPTIONS.map((option) => {
            const active = targets[option.key];
            return (
              <button
                key={option.key}
                type="button"
                role="checkbox"
                aria-checked={active}
                onClick={() => setTargets({ ...targets, [option.key]: !active })}
                className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-ink/6"
              >
                <span
                  className={cn(
                    "grid h-4 w-4 shrink-0 place-items-center rounded-[5px] ring-1 transition-colors",
                    active ? "bg-accent ring-accent" : "bg-surface ring-ink/25",
                  )}
                >
                  {active && (
                    <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 6 9 17l-5-5" style={{ color: "var(--color-surface)" }} />
                    </svg>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[calc(12px*var(--cn-text))] font-medium text-ink">
                    {option.label}
                  </span>
                  <span className="block text-[calc(10px*var(--cn-text))] text-inkmuted/70">
                    {option.detail}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-3 rounded-lg bg-ink/5 px-2.5 py-2 text-[calc(10px*var(--cn-text))] leading-snug text-inkmuted/80">
          Silinen kayıtların şifreli kodları diskten kaldırılır; geri alınamaz.
        </p>

        <div className="mt-3 flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg px-2.5 text-[calc(11.5px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={() => void run()}
            disabled={!selected || busy}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[calc(11.5px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 disabled:opacity-40"
          >
            {busy ? (
              <LoaderCircle size={12} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <Trash2 size={12} strokeWidth={1.5} />
            )}
            Verileri sil
          </button>
        </div>
      </div>
    </div>
  );
}
