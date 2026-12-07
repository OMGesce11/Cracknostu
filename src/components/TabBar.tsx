import { X, Plus, Globe } from "lucide-react";
import { useTabs } from "../store/tabs";

export function TabBar() {
  const { tabs, activeId, setActive, addTab, closeTab } = useTabs();

  return (
    <div className="h-10 flex items-center gap-1 px-2 bg-crack-card border-b border-crack-border shrink-0 overflow-hidden">
      <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto scrollbar-thin">
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          return (
            <button
              key={tab.id}
              onClick={() => setActive(tab.id)}
              className={`group no-drag flex items-center gap-2 h-7 px-3 pr-2 rounded-full text-[13px] whitespace-nowrap shrink-0 border transition-colors ${
                active
                  ? "bg-crack-bg border-crack-border text-crack-text shadow-sm"
                  : "bg-transparent border-transparent text-crack-muted hover:bg-crack-bg/70 hover:text-crack-text"
              }`}
              title={tab.url || "Yeni Sekme"}
            >
              {tab.favicon ? (
                <img src={tab.favicon} alt="" className="w-3.5 h-3.5 rounded-sm object-contain" />
              ) : (
                <Globe className="w-3.5 h-3.5 opacity-70" />
              )}
              <span className="max-w-[160px] truncate">
                {tab.title || "Yeni Sekme"}
              </span>
              <span
                role="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
                className={`ml-1 p-1 rounded-full hover:bg-black/10 ${
                  active ? "opacity-100" : "opacity-60 group-hover:opacity-100"
                }`}
                title="Sekmeyi kapat"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            </button>
          );
        })}
      </div>

      <button
        onClick={() => addTab()}
        className="no-drag ml-1 p-2 rounded-full hover:bg-crack-bg text-crack-muted hover:text-crack-text transition-colors shrink-0"
        title="Yeni sekme"
        aria-label="Yeni sekme"
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
}
