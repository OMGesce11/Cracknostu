/**
 * Akıllı yükleme şeridi (kural 3).
 *
 * Sayfa **4 saniyeyi** geçtiğinde adres çubuğunun hemen altında ince bir
 * ilerleme çubuğu ve sağında "⚡ Hızlı Okuma Moduna Geç" düğmesi belirir.
 * Düğme, sayfayı yalnızca metinle anında çizer (`turbo_text_mode`).
 */
export type LoadMeterProps = {
  visible: boolean;
  /** 0–96 arası ilerleme (yükleme bitince şerit kalkar). */
  progress: number;
  onFastRead: () => void;
  /** Metin modu zaten açıkken düğme pasifleşir. */
  textMode?: boolean;
};

export function LoadMeter({ visible, progress, onFastRead, textMode = false }: LoadMeterProps) {
  if (!visible) return null;
  const width = Math.max(6, Math.min(96, Math.round(progress)));

  return (
    <div
      data-smart-load
      className="mx-3 mb-1 flex items-center gap-2 animate-fade"
      role="status"
      aria-label="Sayfa yavaş yükleniyor"
    >
      <div className="relative h-[3px] min-w-0 flex-1 overflow-hidden rounded-full bg-ink/10">
        <span
          data-load-progress
          className="absolute inset-y-0 left-0 rounded-full bg-accent transition-[width] duration-300 ease-out"
          style={{ width: `${width}%` }}
        />
      </div>
      <span className="shrink-0 text-[calc(10px*var(--cn-text))] font-medium tabular-nums text-inkmuted/75">
        %{width}
      </span>
      <button
        type="button"
        data-fast-read
        onClick={onFastRead}
        disabled={textMode}
        title="Sayfa yalnızca metin olarak anında çizilir; ağır görseller durdurulur."
        className="shrink-0 rounded-lg bg-accent/12 px-2.5 py-1 text-[calc(11px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/20 active:scale-[0.98] disabled:opacity-50"
      >
        <span className="inline-flex items-center gap-1">⚡ Hızlı Okuma Moduna Geç</span>
      </button>
    </div>
  );
}
