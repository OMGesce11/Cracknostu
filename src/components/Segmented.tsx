import { cn } from "../lib/utils";

type SegmentedProps = {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  columns?: number;
  label?: string;
};

/** Küçük, çerçevesiz segment düğmesi grubu. */
export function Segmented({ options, value, onChange, columns, label }: SegmentedProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid gap-1 rounded-lg bg-ink/5 p-0.5"
      style={{ gridTemplateColumns: `repeat(${columns ?? options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-md py-1 text-[calc(11px*var(--cn-text))] font-medium transition-colors",
            value === option.value
              ? "bg-surface text-ink shadow-[0_1px_2px_rgba(11,32,51,0.12)]"
              : "text-inkmuted hover:text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
