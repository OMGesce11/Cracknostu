import { House, PanelLeftClose, PanelLeftOpen, Plus, Settings, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { isTauriRuntime } from "../lib/bridge";
import { cn } from "../lib/utils";
import { IconButton } from "./IconButton";

type SidebarProps = {
  collapsed: boolean;
  onToggle: () => void;
  onHome: () => void;
  onNewTab: () => void;
  onOpenPreferences: (section: "settings" | "privacy") => void;
  homeActive: boolean;
};

export function Sidebar({
  collapsed,
  onToggle,
  onHome,
  onNewTab,
  onOpenPreferences,
  homeActive,
}: SidebarProps) {
  return (
    <aside
      className={cn(
        "relative z-20 flex h-full shrink-0 flex-col rounded-3xl border border-line/70 bg-surface/75 shadow-soft backdrop-blur-xl",
        "transition-[width] duration-300 ease-out",
        collapsed ? "w-[78px]" : "w-[252px]",
      )}
    >
      {/* Marka */}
      <div className={cn("flex items-center gap-3 px-4 pt-4", collapsed && "justify-center px-0")}>
        <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-2xl bg-navy ring-1 ring-white/15 shadow-[0_14px_26px_-16px_rgba(11,27,51,0.95)]">
          <img
            src="/logo-mark.png"
            alt="Cracknostu"
            draggable={false}
            className="h-full w-full object-cover"
          />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold tracking-[-0.01em] text-ink">
              Cracknostu
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-inkmuted">
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  isTauriRuntime ? "bg-emerald-500" : "bg-accent/70",
                )}
              />
              {isTauriRuntime ? "Masaüstü motoru" : "Tarayıcı önizlemesi"}
            </p>
          </div>
        )}
      </div>

      {/* Daralt / genişlet */}
      <div className={cn("px-3 pt-4", collapsed && "px-2")}>
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? "Kenar çubuğunu genişlet" : "Kenar çubuğunu daralt"}
          aria-label={collapsed ? "Kenar çubuğunu genişlet" : "Kenar çubuğunu daralt"}
          className={cn(
            "flex h-9 w-full items-center rounded-xl border border-line/70 bg-white/55 text-[12px] font-medium text-inkmuted",
            "transition-colors duration-150 hover:bg-white hover:text-ink active:scale-[0.99]",
            collapsed ? "justify-center" : "justify-start gap-2 px-2.5",
          )}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={15} />}
          {!collapsed && <span>Daralt</span>}
        </button>
      </div>

      {/* Gezinme */}
      <nav className={cn("mt-6 flex flex-col gap-1 px-2.5", collapsed && "items-center px-2")}>
        {!collapsed && (
          <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-inkmuted/70">
            Gezinme
          </p>
        )}
        <NavItem
          icon={House}
          label="Ana Sayfa"
          active={homeActive}
          collapsed={collapsed}
          onClick={onHome}
        />
        <NavItem icon={Plus} label="Yeni Sekme" collapsed={collapsed} onClick={onNewTab} />
      </nav>

      {/* Alt: yalnızca Ayarlar + Gizlilik */}
      <div className={cn("mt-auto px-2.5 pb-3.5 pt-3", collapsed && "px-2")}>
        <div className="mb-2 h-px w-full bg-line/70" />
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <IconButton
            icon={Settings}
            label="Ayarlar"
            className="h-10 w-10"
            onClick={() => onOpenPreferences("settings")}
          />
          <IconButton
            icon={ShieldCheck}
            label="Gizlilik"
            className="h-10 w-10"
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
};

function NavItem({ icon: Icon, label, active, collapsed, onClick }: NavItemProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex h-10 items-center gap-3 rounded-xl text-[13px] font-medium transition-all duration-150 active:scale-[0.99]",
        collapsed ? "w-10 justify-center" : "w-full px-3",
        active
          ? "bg-accent text-white shadow-[0_16px_28px_-18px_rgba(37,99,235,0.95)]"
          : "text-inkmuted hover:bg-white/75 hover:text-ink",
      )}
    >
      <Icon size={17} strokeWidth={2} />
      {!collapsed && <span className="truncate">{label}</span>}
      {!collapsed && active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />}
    </button>
  );
}
