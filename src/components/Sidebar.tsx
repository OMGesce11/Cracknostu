import {
  House,
  MousePointer2,
  Film,
  Activity,
  PanelLeftClose,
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
import { useI18n } from "../i18n";

type SidebarProps = {
  collapsed: boolean;
  /** Kenar çubuğu sağda mı? (kapatma oku yönü değişir) */
  side: "left" | "right";
  onToggle: () => void;
  onHome: () => void;
  onNewTab: () => void;
  onOpenVault: () => void;
  onOpenMedia: () => void;
  onOpenCursors: () => void;
  mediaActive: boolean;
  onOpenPreferences: (section: PreferenceSection) => void;
  onOpenTabStatus: () => void;
  homeActive: boolean;
  vaultActive: boolean;
  vaultCount: number;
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
  onOpenMedia,
  onOpenCursors,
  mediaActive,
  onOpenPreferences,
  onOpenTabStatus,
  homeActive,
  vaultActive,
  vaultCount,
}: SidebarProps) {
  const { t } = useI18n();
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <aside
      aria-label={t("app.sideMenu")}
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
        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? t("app.sidebarExpand") : t("app.sidebarCollapse")}
          aria-label={collapsed ? t("app.sidebarExpand") : t("app.sidebarCollapse")}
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
        <NavItem icon={House} label={t("app.homePage")} active={homeActive} collapsed={collapsed} onClick={onHome} />
        <NavItem icon={Plus} label={t("app.newTab")} collapsed={collapsed} onClick={onNewTab} />
        <NavItem
          icon={Vault}
          label={t("app.offlineVault")}
          active={vaultActive}
          collapsed={collapsed}
          onClick={onOpenVault}
          badge={vaultCount > 0 ? vaultCount : undefined}
        />
        <NavItem icon={MousePointer2} label="İmleç Mağazasını Aç" collapsed={collapsed} onClick={onOpenCursors} />
        <NavItem icon={Film} label={t("app.mediaPlayer")} active={mediaActive} collapsed={collapsed} onClick={onOpenMedia} />
      </nav>

      <div className={cn("mt-auto flex gap-0.5 pb-3", collapsed ? "flex-col items-center px-1" : "px-0")}>
        <button
          type="button"
          onClick={onOpenTabStatus}
          title={t("app.tabStatus")}
          aria-label={t("app.tabStatus")}
          data-tab-status-toggle
          className={cn(
            "flex h-8 items-center rounded-lg text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink",
            collapsed ? "w-8 justify-center" : "gap-1.5 px-2",
          )}
        >
          <Activity size={15} strokeWidth={1.5} aria-hidden />
          {!collapsed && (
            <span className="whitespace-nowrap text-[calc(10px*var(--cn-text))] font-medium">{t("app.tabStatus")}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => onOpenPreferences("settings")}
          title={t("common.settings")}
          aria-label={t("common.settings")}
          className="grid h-8 w-8 place-items-center rounded-lg text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
        >
          <Settings size={16} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={() => onOpenPreferences("privacy")}
          title={t("settings.privacy")}
          aria-label={t("settings.privacy")}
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
