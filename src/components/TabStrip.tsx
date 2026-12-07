import { LoaderCircle, Plus, X, Zap } from "lucide-react";
import type { Tab } from "../hooks/useBrowser";
import { cn, hostOf, monogramOf, tintOf } from "../lib/utils";
import { isVaultUrl } from "../lib/vault";

type TabStripProps = {
  tabs: Tab[];
  activeId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNewTab: () => void;
};

export function TabStrip({ tabs, activeId, onSelect, onClose, onNewTab }: TabStripProps) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div
          role="tablist"
          aria-label="Sekmeler"
          className="no-scrollbar flex min-w-0 shrink items-center gap-1.5 overflow-x-auto pb-0.5"
        >
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              onClick={() => onSelect(tab.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(tab.id);
                }
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  onClose(tab.id);
                }
              }}
              className={cn(
                "group relative flex h-9 min-w-[136px] max-w-[220px] shrink-0 cursor-default items-center gap-2 rounded-xl pl-2.5 pr-1.5",
                "text-[13px] transition-all duration-150 outline-none",
                active
                  ? "bg-surface text-ink shadow-[0_8px_18px_-14px_rgba(11,32,51,0.85)] ring-1 ring-ink/10"
                  : "text-inkmuted hover:bg-surface/45 hover:text-ink",
              )}
            >
              <TabMark tab={tab} />
              <span className="min-w-0 flex-1 truncate font-medium">{tab.title}</span>
              <button
                type="button"
                aria-label="Sekmeyi kapat"
                title="Kapat"
                onClick={(event) => {
                  event.stopPropagation();
                  onClose(tab.id);
                }}
                onKeyDown={(event) => event.stopPropagation()}
                className={cn(
                  "grid h-6 w-6 shrink-0 place-items-center rounded-lg text-inkmuted transition",
                  "hover:bg-ink/10 hover:text-ink",
                  active ? "opacity-70 hover:opacity-100" : "opacity-0 group-hover:opacity-70",
                )}
              >
                <X size={13} strokeWidth={2.4} />
              </button>
              {active && (
                <span className="pointer-events-none absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-accent/85" />
              )}
            </div>
          );
        })}

        </div>
        <button
          type="button"
          onClick={onNewTab}
          aria-label="Yeni sekme"
          title="Yeni sekme (Ctrl+T)"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-inkmuted transition-all duration-150 hover:bg-surface/60 hover:text-ink active:scale-95"
        >
          <Plus size={16} strokeWidth={2.4} />
        </button>
      </div>

      <span className="hidden shrink-0 items-center gap-1.5 rounded-lg border border-ink/10 bg-surface/45 px-2 py-1 text-[11px] font-medium text-inkmuted md:flex">
        {tabs.length} sekme
      </span>
    </div>
  );
}

function TabMark({ tab }: { tab: Tab }) {
  if (tab.loading) {
    return <LoaderCircle size={13} className="shrink-0 animate-spin text-accent" />;
  }

  if (!tab.url) {
    return (
      <span className="grid h-[18px] w-[18px] shrink-0 place-items-center overflow-hidden rounded-[6px] bg-ink">
        <img src="/logo-mark.png" alt="" className="h-full w-full object-cover" draggable={false} />
      </span>
    );
  }

  if (isVaultUrl(tab.url)) {
    return (
      <span
        className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[6px] bg-accent/12 text-accent"
        title="Çevrimdışı kasa kaydı"
      >
        <Zap size={11} strokeWidth={2.6} />
      </span>
    );
  }

  const host = hostOf(tab.url);
  return (
    <span
      className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[6px] text-[9px] font-bold text-surface"
      style={{ background: tintOf(host) }}
      aria-hidden
    >
      {monogramOf(tab.url)}
    </span>
  );
}
