import { Combine, X } from "lucide-react";
import { useEffect } from "react";
import { usePopoverClamp } from "../hooks/usePopoverClamp";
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
import { useOverlayLayer } from "../lib/overlay";
import { cn } from "../lib/utils";

type LayoutPopoverProps = {
  layout: LayoutConfig;
  onLayout: (patch: Partial<LayoutConfig>) => void;
  onHome: (patch: Partial<LayoutConfig["home"]>) => void;
  onMergeWindows?: () => void;
  onClose: () => void;
};

/** Araç çubuğundaki "Düzen" düğmesinin açtığı hızlı yerleşim paneli. */
export function LayoutPopover({
  layout,
  onLayout,
  onHome,
  onMergeWindows,
  onClose,
}: LayoutPopoverProps) {
  const ref = usePopoverClamp(layout.toolbar === "bottom");
  // Panelin alt kenarı: sayfa buradan başlar, gizlenmez.
  useOverlayLayer("layout-popover", true);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Düzen"
      className={cn("absolute right-0 z-40 w-[min(268px,calc(100vw-16px))] max-h-[70vh] overflow-y-auto rounded-2xl bg-panel p-3.5 shadow-lift ring-1 ring-ink/10 animate-pop", layout.toolbar === "bottom" ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]")}
    >
      <div className="mb-3 flex items-center">
        <p className="text-[calc(12px*var(--cn-text))] font-semibold text-ink">Düzen</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Düzeni kapat"
          className="ml-auto grid h-6 w-6 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
        >
          <X size={13} strokeWidth={1.5} />
        </button>
      </div>

      <Row label="Sekme çubuğu">
        <Segmented
          options={TAB_BAR_OPTIONS}
          value={layout.tabBar}
          onChange={(value) => onLayout({ tabBar: value as TabBarPosition })}
          columns={4}
        />
      </Row>

      <Row label="Araç çubuğu">
        <Segmented
          options={TOOLBAR_OPTIONS}
          value={layout.toolbar}
          onChange={(value) => onLayout({ toolbar: value as ToolbarPosition })}
          columns={2}
        />
      </Row>

      <Row label="Yan menü">
        <Segmented
          options={SIDEBAR_OPTIONS}
          value={layout.sidebar}
          onChange={(value) => onLayout({ sidebar: value as SidebarPosition })}
          columns={3}
        />
      </Row>

      <Row label="Ana sayfa">
        <div className="flex flex-wrap gap-1.5">
          {HOME_ITEMS.map((item) => {
            const enabled = layout.home[item.id];
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={enabled}
                onClick={() => onHome({ [item.id]: !enabled })}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-[calc(11px*var(--cn-text))] font-medium transition-colors",
                  enabled ? "bg-accent/15 text-accent" : "bg-ink/6 text-inkmuted hover:bg-ink/10",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </Row>

      {onMergeWindows && (
        <button
          type="button"
          onClick={onMergeWindows}
          className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[calc(11.5px*var(--cn-text))] font-medium text-inkmuted transition-colors hover:bg-ink/7 hover:text-ink"
        >
          <Combine size={14} strokeWidth={1.5} />
          Tüm pencereleri tek pencerede birleştir
        </button>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <p className="mb-1.5 text-[calc(10.5px*var(--cn-text))] font-medium uppercase tracking-[0.09em] text-inkmuted/75">
        {label}
      </p>
      {children}
    </div>
  );
}

function Segmented({
  options,
  value,
  onChange,
  columns,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  columns: number;
}) {
  return (
    <div
      className="grid gap-1 rounded-lg bg-ink/5 p-0.5"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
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
