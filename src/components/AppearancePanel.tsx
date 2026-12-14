import { Combine, LayoutGrid, Palette } from "lucide-react";
import {
  HOME_ITEMS,
  SIDEBAR_OPTIONS,
  TAB_BAR_OPTIONS,
  TOOLBAR_OPTIONS,
  type LayoutConfig,
  type SidebarPosition,
  type TabBarPosition,
  type ToolbarPosition,
} from "../lib/layout";
import type { AppearanceSettings } from "../lib/appearance";
import { cn } from "../lib/utils";
import { AppearanceStudio } from "./AppearanceStudio";
import { Segmented } from "./Segmented";

type AppearancePanelProps = {
  layout: LayoutConfig;
  onLayout: (patch: Partial<LayoutConfig>) => void;
  onHome: (patch: Partial<LayoutConfig["home"]>) => void;

  appearance: AppearanceSettings;
  onAppearance: (patch: Partial<AppearanceSettings>) => void;
  onResetAppearance: () => void;
  onMergeWindows: () => void;
  onOpenCursorStore: () => void;
};

/** Ayarlar → Görünüm: yerleşim + canlı renkler. */
export function AppearancePanel({
  layout,
  onLayout,
  onHome,
  appearance,
  onAppearance,
  onResetAppearance,
  onMergeWindows,
  onOpenCursorStore,
}: AppearancePanelProps) {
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
          {layout.home.order.map((id) => {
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
                <span className={cn("text-[calc(12.5px*var(--cn-text))]", enabled ? "text-ink" : "text-inkmuted/70")}>
                  {meta.label}
                </span>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/70">
          Konumlar yeni sekmede <span className="font-medium text-inkmuted">Yerleşimi düzenle</span>{" "}
          düğmesiyle fareyle sürüklenerek ayarlanır; arka plan da oradan seçilir.
        </p>
      </section>

      <div className="h-px w-full bg-ink/8" />

      {/* 20 tema + 10 renk + 9 tipografi + 14 şekil/efekt = 53 seçenek */}
      <AppearanceStudio
        appearance={appearance}
        onChange={onAppearance}
        onReset={onResetAppearance}
        onOpenCursorStore={onOpenCursorStore}
      />

      <div className="h-px w-full bg-ink/8" />

      <button
        type="button"
        onClick={onMergeWindows}
        className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[calc(12px*var(--cn-text))] font-medium text-inkmuted transition-colors hover:bg-ink/7 hover:text-ink"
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
      <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">{title}</h3>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-[104px] shrink-0 text-[calc(12px*var(--cn-text))] text-ink">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
