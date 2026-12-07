import { House, PanelLeftClose, PanelLeftOpen, Plus, Settings, ShieldCheck, Vault } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { IconButton } from "./IconButton";

type SidebarProps = {
  collapsed: boolean;
  onToggle: () => void;
  onHome: () => void;
  onNewTab: () => void;
  onOpenVault: () => void;
  onOpenPreferences: (section: "settings" | "privacy") => void;
  homeActive: boolean;
  vaultActive: boolean;
  vaultCount: number;
};

export function Sidebar({
  collapsed,
  onToggle,
  onHome,
  onNewTab,
  onOpenVault,
  onOpenPreferences,
  homeActive,
  vaultActive,
  vaultCount,
}: SidebarProps) {
  return (
    <aside
      className={cn(
        "relative z-20 flex h-full shrink-0 flex-col rounded-3xl border border-white/60 bg-surface/65 shadow-soft backdrop-blur-xl",
        "transition-[width] duration-300 ease-out",
        collapsed ? "w-[76px]" : "w-[246px]",
      )}
    >
      {/* Daraltma düğmesi + marka */}
      <div className={cn("flex items-center gap-2 px-3 pt-3", collapsed && "flex-col gap-2.5 px-0")}>
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? "Kenar çubuğunu genişlet" : "Kenar çubuğunu daralt"}
          aria-label={collapsed ? "Kenar çubuğunu genişlet" : "Kenar çubuğunu daralt"}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-inkmuted/70 transition-colors duration-150 hover:bg-white/70 hover:text-ink active:scale-95"
        >
          {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>

        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-[11px] bg-white/70 ring-1 ring-white/80 shadow-[0_6px_14px_-10px_rgba(15,23,42,0.45)]">
          <img
            src="/logo-ink.png"
            alt="Cracknostu"
            draggable={false}
            className="h-[22px] w-[22px] object-contain"
          />
        </div>

        {!collapsed && (
          <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-ink">
            Cracknostu
          </span>
        )}
      </div>

      {/* Gezinme */}
      <nav className={cn("mt-6 flex flex-col gap-1", collapsed ? "items-center px-2" : "px-2.5")}>
        <NavItem
          icon={House}
          label="Ana Sayfa"
          active={homeActive}
          collapsed={collapsed}
          onClick={onHome}
        />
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

      {/* Alt: yalnızca Ayarlar + Gizlilik */}
      <div className={cn("mt-auto px-2.5 pb-3.5 pt-3", collapsed && "px-2")}>
        <div className="mb-2 h-px w-full bg-white/70" />
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <IconButton
            icon={Settings}
            label="Ayarlar"
            className="h-9 w-9"
            onClick={() => onOpenPreferences("settings")}
          />
          <IconButton
            icon={ShieldCheck}
            label="Gizlilik"
            className="h-9 w-9"
            onClick={() => onOpenPreferences("privacy")}
          />
        </div>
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
        "group relative flex h-9 items-center gap-2.5 rounded-xl text-[13px] font-medium transition-all duration-150 active:scale-[0.99]",
        collapsed ? "w-9 justify-center" : "w-full px-2.5",
        active
          ? "bg-white/85 text-ink shadow-[0_2px_10px_rgba(15,23,42,0.06)] ring-1 ring-white/85"
          : "text-inkmuted hover:bg-white/50 hover:text-ink",
      )}
    >
      {active && (
        <span className="absolute left-0.5 top-1/2 h-4 w-[2.5px] -translate-y-1/2 rounded-full bg-accent" />
      )}
      <Icon
        size={16}
        strokeWidth={2}
        className={cn("shrink-0", active ? "text-accent" : "text-inkmuted/85")}
      />
      {!collapsed && <span className="truncate">{label}</span>}
      {!collapsed && badge !== undefined && (
        <span className="ml-auto rounded-full bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
          {badge}
        </span>
      )}
    </button>
  );
}
