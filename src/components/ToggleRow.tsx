import { cn } from "../lib/utils";

/**
 * Ayar anahtarı satırı: başlık, açıklama ve sağda erişilebilir anahtar.
 * `PreferencesDialog` ile Performans paneli aynı görünümü paylaşır.
 */
export type ToggleRowProps = {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  /** Anahtar kapalıyken satır soluklaşır (üst anahtara bağlı alt seçenekler). */
  muted?: boolean;
};

export function ToggleRow({ title, description, checked, onChange, muted = false }: ToggleRowProps) {
  return (
    <div className={cn("flex items-start justify-between gap-4", muted && "opacity-55")}>
      <div className="min-w-0">
        <p className="text-[calc(12.5px*var(--cn-text))] font-medium text-ink">{title}</p>
        <p className="mt-0.5 text-[calc(11px*var(--cn-text))] leading-relaxed text-inkmuted/85">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        data-toggle={title}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors duration-200",
          checked ? "bg-accent" : "bg-ink/20",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-4 w-4 rounded-full bg-surface transition-all duration-200",
            checked ? "left-[18px]" : "left-0.5",
          )}
        />
      </button>
    </div>
  );
}
