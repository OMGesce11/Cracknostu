import { ArrowDown, ArrowUp, Combine, LayoutGrid, Palette, RotateCcw } from "lucide-react";
import {
  HOME_ITEMS,
  SIDEBAR_OPTIONS,
  TAB_BAR_OPTIONS,
  TOOLBAR_OPTIONS,
  type HomeItemId,
  type LayoutConfig,
  type SidebarPosition,
  type TabBarPosition,
  type ToolbarPosition,
} from "../lib/layout";
import { DEFAULT_THEME, THEME_PRESETS, type ThemeColors } from "../lib/theme";
import { cn } from "../lib/utils";
import { Segmented } from "./Segmented";

type AppearancePanelProps = {
  layout: LayoutConfig;
  theme: ThemeColors;
  onLayout: (patch: Partial<LayoutConfig>) => void;
  onHome: (patch: Partial<LayoutConfig["home"]>) => void;
  onTheme: (patch: Partial<ThemeColors>) => void;
  onResetTheme: () => void;
  onMergeWindows: () => void;
};

/** Ayarlar → Görünüm: yerleşim + canlı renkler. */
export function AppearancePanel({
  layout,
  theme,
  onLayout,
  onHome,
  onTheme,
  onResetTheme,
  onMergeWindows,
}: AppearancePanelProps) {
  const move = (id: HomeItemId, direction: -1 | 1) => {
    const order = [...layout.home.order];
    const index = order.indexOf(id);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= order.length) return;
    [order[index], order[next]] = [order[next], order[index]];
    onHome({ order });
  };

  return (
    <div className="flex flex-col gap-5">
      <section>
        <SectionTitle icon={LayoutGrid} title="Yerleşim" />
        <div className="flex flex-col gap-2.5">
          <Field label="Sekme çubuğu">
            <Segmented
              options={TAB_BAR_OPTIONS}
              value={layout.tabBar}
              onChange={(value) => onLayout({ tabBar: value as TabBarPosition })}
              columns={4}
            />
          </Field>
          <Field label="Araç çubuğu">
            <Segmented
              options={TOOLBAR_OPTIONS}
              value={layout.toolbar}
              onChange={(value) => onLayout({ toolbar: value as ToolbarPosition })}
            />
          </Field>
          <Field label="Yan menü">
            <Segmented
              options={SIDEBAR_OPTIONS}
              value={layout.sidebar}
              onChange={(value) => onLayout({ sidebar: value as SidebarPosition })}
              columns={3}
            />
          </Field>
        </div>
      </section>

      <div className="h-px w-full bg-ink/8" />

      <section>
        <SectionTitle icon={LayoutGrid} title="Ana sayfa öğeleri" />
        <div className="flex flex-col gap-1">
          {layout.home.order.map((id, index) => {
            const meta = HOME_ITEMS.find((item) => item.id === id);
            if (!meta) return null;
            const enabled = layout.home[id];
            return (
              <div key={id} className="flex items-center gap-2 py-1">
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={`${meta.label} göster`}
                  onClick={() => onHome({ [id]: !enabled })}
                  className={cn(
                    "relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200",
                    enabled ? "bg-accent" : "bg-ink/20",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 h-4 w-4 rounded-full bg-surface transition-all duration-200",
                      enabled ? "left-[18px]" : "left-0.5",
                    )}
                  />
                </button>
                <span className={cn("text-[12.5px]", enabled ? "text-ink" : "text-inkmuted/70")}>
                  {meta.label}
                </span>
                <div className="ml-auto flex gap-0.5">
                  <button
                    type="button"
                    onClick={() => move(id, -1)}
                    disabled={index === 0}
                    aria-label={`${meta.label} yukarı`}
                    className="grid h-6 w-6 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink disabled:opacity-25"
                  >
                    <ArrowUp size={12} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(id, 1)}
                    disabled={index === layout.home.order.length - 1}
                    aria-label={`${meta.label} aşağı`}
                    className="grid h-6 w-6 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink disabled:opacity-25"
                  >
                    <ArrowDown size={12} strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="h-px w-full bg-ink/8" />

      <section>
        <SectionTitle icon={Palette} title="Renkler" />
        <div className="grid grid-cols-3 gap-2">
          <ColorField label="Arka plan" value={theme.background} onChange={(v) => onTheme({ background: v })} />
          <ColorField label="Kutular" value={theme.surface} onChange={(v) => onTheme({ surface: v })} />
          <ColorField label="Vurgu" value={theme.accent} onChange={(v) => onTheme({ accent: v })} />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {THEME_PRESETS.map((preset) => {
            const active = preset.colors.background === theme.background && preset.colors.surface === theme.surface;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onTheme(preset.colors)}
                aria-pressed={active}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors",
                  active ? "bg-accent/15 text-accent" : "bg-ink/6 text-inkmuted hover:bg-ink/10",
                )}
              >
                <span
                  className="h-3 w-3 rounded-full ring-1 ring-ink/15"
                  style={{ background: preset.colors.background }}
                />
                {preset.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onResetTheme}
            className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
          >
            <RotateCcw size={11} strokeWidth={1.5} />
            Varsayılan
          </button>
        </div>
        <p className="mt-2 text-[10.5px] text-inkmuted/70">
          Varsayılan orta mavi: {DEFAULT_THEME.background.toUpperCase()}
        </p>
      </section>

      <div className="h-px w-full bg-ink/8" />

      <button
        type="button"
        onClick={onMergeWindows}
        className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-inkmuted transition-colors hover:bg-ink/7 hover:text-ink"
      >
        <Combine size={14} strokeWidth={1.5} />
        Tüm pencereleri tek pencerede birleştir
      </button>
    </div>
  );
}

function SectionTitle({ icon: Icon, title }: { icon: typeof Palette; title: string }) {
  return (
    <div className="mb-2.5 flex items-center gap-2">
      <Icon size={13} strokeWidth={1.5} className="text-inkmuted" />
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-inkmuted">{title}</h3>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-[104px] shrink-0 text-[12px] text-ink">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[10.5px] font-medium text-inkmuted">{label}</span>
      <span className="relative flex h-8 items-center gap-1.5 rounded-lg bg-ink/6 px-1.5">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={`${label} rengi`}
          className="h-5 w-5 shrink-0 cursor-pointer rounded-[5px] border-0 bg-transparent p-0"
        />
        <span className="truncate text-[10px] font-medium uppercase text-inkmuted">
          {value.replace("#", "")}
        </span>
      </span>
    </label>
  );
}
