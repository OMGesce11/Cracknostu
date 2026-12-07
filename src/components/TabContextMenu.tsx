import { Columns2, ExternalLink, Rows2, LayoutGrid, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Orientation } from "../hooks/useBrowser";
import { useOverlayPanel } from "../lib/overlay";
import { cn } from "../lib/utils";

export type TabMenuState = {
  tabId: string;
  x: number;
  y: number;
};

type TabContextMenuProps = {
  state: TabMenuState;
  onSplit: (id: string, orientation: Orientation) => void;
  onGrid: (id: string) => void;
  onDetach: (id: string) => void;
  onClose: (id: string) => void;
  onDismiss: () => void;
};

/** Sekmeye sağ tıklandığında açılan bölme / pencere menüsü. */
export function TabContextMenu({
  state,
  onSplit,
  onGrid,
  onDetach,
  onClose,
  onDismiss,
}: TabContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x: state.x, y: state.y });
  // Menünün alt kenarı ölçülür: sayfa gizlenmez, menünün altından başlar.
  const overlayRef = useOverlayPanel("tab-context", true);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const x = Math.min(state.x, window.innerWidth - box.width - 10);
    const y = Math.min(state.y, window.innerHeight - box.height - 10);
    setPosition({ x: Math.max(8, x), y: Math.max(8, y) });
  }, [state.x, state.y]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onDismiss();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismiss();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onDismiss]);

  return (
    <div
      ref={(node) => {
        ref.current = node;
        overlayRef(node);
      }}
      role="menu"
      aria-label="Sekme menüsü"
      style={{ left: position.x, top: position.y }}
      className="fixed z-[70] w-[228px] overflow-hidden rounded-xl bg-panel p-1 text-[calc(12px*var(--cn-text))] shadow-lift ring-1 ring-ink/10 animate-pop"
    >
      <MenuItem
        icon={Columns2}
        label="Sağa böl"
        hint="Dikey"
        onClick={() => onSplit(state.tabId, "vertical")}
      />
      <MenuItem
        icon={Rows2}
        label="Aşağı böl"
        hint="Yatay"
        onClick={() => onSplit(state.tabId, "horizontal")}
      />
      <MenuItem icon={LayoutGrid} label="Izgaraya ekle" hint="4'lü" onClick={() => onGrid(state.tabId)} />
      <div className="my-1 h-px bg-ink/10" />
      <MenuItem icon={ExternalLink} label="Yeni pencerede aç" onClick={() => onDetach(state.tabId)} />
      <MenuItem icon={X} label="Sekmeyi kapat" onClick={() => onClose(state.tabId)} />
    </div>
  );
}

type MenuItemProps = {
  icon: typeof Columns2;
  label: string;
  hint?: string;
  onClick: () => void;
};

function MenuItem({ icon: Icon, label, hint, onClick }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left font-medium text-ink",
        "transition-colors hover:bg-accent/12",
      )}
    >
      <Icon size={15} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
      <span className="truncate">{label}</span>
      {hint && <span className="ml-auto text-[calc(10.5px*var(--cn-text))] font-normal text-inkmuted/70">{hint}</span>}
    </button>
  );
}
