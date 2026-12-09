import {
  ArrowDownLeft,
  House,
  PanelLeftClose,
  PictureInPicture2,
  PanelLeftOpen,
  Plus,
  Settings,
  ShieldCheck,
  Vault,
  type LucideIcon,
} from "lucide-react";
import { cn } from "../lib/utils";
import type { PreferenceSection } from "./PreferencesDialog";
import { LOGO_INK } from "../lib/brand";

type SidebarProps = {
  collapsed: boolean;
  /** Kenar çubuğu sağda mı? (kapatma oku yönü değişir) */
  side: "left" | "right";
  onToggle: () => void;
  onHome: () => void;
  onNewTab: () => void;
  onOpenVault: () => void;
  onOpenPreferences: (section: PreferenceSection) => void;
  homeActive: boolean;
  vaultActive: boolean;
  vaultCount: number;
  /** Kenar çubuğunu bağımsız yüzen pencereye ayır. */
  onDetach?: () => void;
  /** Ayrık pencere modunda mı? */
  detachedMode?: boolean;
  /** Ayrık pencereyi ana tarayıcıya geri yerleştir. */
  onAttach?: () => void;
};

/**
 * Yan menü — çerçevesiz, ince çizgili ve sakin.
 * Yalnızca üç gezinme öğesi ve iki ayar simgesi taşır.
 */
export function Sidebar({
  collapsed,
  side,
  onToggle,
  onHome,
  onNewTab,
  onOpenVault,
  onOpenPreferences,
  homeActive,
  vaultActive,
  vaultCount,
  onDetach,
  detachedMode = false,
  onAttach,
}: SidebarProps) {
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside
      aria-label="Yan menü"
      data-glass
      style={{ width: collapsed ? 60 : "var(--cn-sidebar-w, 214px)" }}
      className={cn(
        "flex h-full shrink-0 flex-col transition-[width] duration-200",
        collapsed && "w-[60px]",
      )}
    >
      <div
        className={cn(
          "flex h-9 items-center gap-2",
          collapsed ? "justify-center px-0" : side === "left" ? "px-1" : "flex-row-reverse px-1",
        )}
      >
        {detachedMode && onAttach ? (
          <button
            type="button"
            data-sidebar-attach
            onClick={onAttach}
            title="Ana pencereye geri yerleştir"
            aria-label="Ana pencereye geri yerleştir"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent/15 text-accent transition-colors hover:bg-accent/25"
          >
            <ArrowDownLeft size={14} strokeWidth={1.7} />
          </button>
        ) : onDetach ? (
          <button
            type="button"
            data-sidebar-detach
            onClick={onDetach}
            onPointerDown={(event) => {
              const startX = event.clientX;
              const onMove = (moveEvent: PointerEvent) => {
                if (Math.abs(moveEvent.clientX - startX) > 48) {
                  window.removeEventListener("pointermove", onMove);
                  window.removeEventListener("pointerup", onUp);
                  onDetach();
                }
              };
              const onUp = () => {
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
              };
              window.addEventListener("pointermove", onMove);
              window.addEventListener("pointerup", onUp, { once: true });
            }}
            title="Kenar çubuğunu ayır (veya dışarı sürükle)"
            aria-label="Kenar çubuğunu ayır"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
          >
            <PictureInPicture2 size={14} strokeWidth={1.6} />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? "Kenar çubuğunu genişlet" : "Kenar çubuğunu daralt"}
          aria-label={collapsed ? "Kenar çubuğunu genişlet" : "Kenar çubuğunu daralt"}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
        >
          <ToggleIcon size={16} strokeWidth={1.5} />
        </button>

        {!collapsed && (
          <div className={cn("flex min-w-0 items-center gap-2", side === "right" && "flex-row-reverse")}>
            <img
              src={LOGO_INK}
              alt=""
              aria-hidden
              draggable={false}
              className="h-[22px] w-[22px] shrink-0 object-contain opacity-90"
            />
            <span className="truncate text-[calc(13.5px*var(--cn-text))] font-medium tracking-[-0.01em] text-ink/90">
              Cracknostu
            </span>
          </div>
        )}
      </div>

      <nav
        data-compactable
        className={cn("mt-5 flex flex-col gap-0.5", collapsed ? "items-center px-1" : "px-0")}
      >
        <NavItem icon={House} label="Ana Sayfa" active={homeActive} collapsed={collapsed} onClick={onHome} />
        <NavItem icon={Plus} label="Yeni Sekme" collapsed={collapsed} onClick={onNewTab} />
        <NavItem
          icon={Vault}
          label="Çevrimdışı Kasa"
          active={vaultActive}
          collapsed={collapsed}
          onClick={onOpenVault}
          badge={vaultCount > 0 ? vaultCount : undefined}
        />
      </nav>

      <div className={cn("mt-auto flex gap-0.5 pb-3", collapsed ? "flex-col items-center px-1" : "px-0")}>
        <button
          type="button"
          onClick={() => onOpenPreferences("settings")}
          title="Ayarlar"
          aria-label="Ayarlar"
          className="grid h-8 w-8 place-items-center rounded-lg text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
        >
          <Settings size={16} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={() => onOpenPreferences("privacy")}
          title="Gizlilik"
          aria-label="Gizlilik"
          className="grid h-8 w-8 place-items-center rounded-lg text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
        >
          <ShieldCheck size={16} strokeWidth={1.5} />
        </button>
      </div>
    </aside>
  );
}

type NavItemProps = {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  collapsed: boolean;
  onClick: () => void;
  badge?: number;
};

function NavItem({ icon: Icon, label, active, collapsed, onClick, badge }: NavItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-9 items-center gap-2.5 rounded-lg text-[calc(13px*var(--cn-text))] transition-colors duration-150",
        collapsed ? "w-9 justify-center" : "w-full px-2.5",
        active ? "bg-surface/85 font-medium text-ink" : "font-normal text-inkmuted hover:bg-ink/7 hover:text-ink",
      )}
    >
      <Icon size={16} strokeWidth={1.5} className="shrink-0" />
      {!collapsed && <span className="truncate">{label}</span>}
      {!collapsed && badge !== undefined && (
        <span className="ml-auto text-[calc(11px*var(--cn-text))] font-medium text-inkmuted/80 tabular-nums">{badge}</span>
      )}
    </button>
  );
}
