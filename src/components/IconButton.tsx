import type { LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";

type IconButtonProps = {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  size?: "sm" | "md";
  tone?: "ghost" | "accent";
  className?: string;
};

/**
 * Zarif, ince çizgili ikon düğmesi.
 * Çerçeve ve gölge yoktur: yalnızca 1.5px çizgi ve sakin bir hover tonu.
 */
export function IconButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  active,
  size = "md",
  tone = "ghost",
  className,
}: IconButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        "grid shrink-0 place-items-center rounded-lg transition-colors duration-150",
        size === "md" ? "h-9 w-9" : "h-8 w-8",
        tone === "accent"
          ? "bg-accent text-surface hover:brightness-110 active:scale-95"
          : "text-inkmuted hover:bg-ink/8 hover:text-ink active:scale-95",
        active && tone === "ghost" && "bg-ink/10 text-ink",
        disabled && "pointer-events-none opacity-30",
        className,
      )}
    >
      <Icon size={size === "md" ? 17 : 15} strokeWidth={1.5} aria-hidden />
    </button>
  );
}
