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
        "grid shrink-0 place-items-center rounded-xl transition-all duration-150",
        size === "md" ? "h-9 w-9" : "h-8 w-8",
        tone === "accent"
          ? "bg-accent text-white shadow-glow hover:brightness-105 active:scale-95"
          : "text-inkmuted hover:bg-white/75 hover:text-ink active:scale-95",
        active && tone === "ghost" && "bg-white text-accent shadow-sm",
        disabled && "pointer-events-none opacity-35",
        className,
      )}
    >
      <Icon size={size === "md" ? 17 : 15} strokeWidth={2} />
    </button>
  );
}
