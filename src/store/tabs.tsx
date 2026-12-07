import React, { createContext, useContext, useState, useCallback, useMemo } from "react";

export type Tab = {
  id: string;
  title: string;
  url: string; // empty or internal => homepage
  favicon?: string;
  canGoBack?: boolean;
  canGoForward?: boolean;
};

type TabsContextType = {
  tabs: Tab[];
  activeId: string;
  activeTab: Tab;
  addTab: (url?: string) => void;
  closeTab: (id: string) => void;
  setActive: (id: string) => void;
  updateTab: (id: string, patch: Partial<Tab>) => void;
  navigate: (url: string) => void;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
};

const TabsContext = createContext<TabsContextType | null>(null);

let counter = 1;
function genId() {
  return `tab-${Date.now()}-${counter++}`;
}

function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  // if it looks like search query (no dot, has space) -> google search
  const isProbablyUrl =
    /^(https?:\/\/)/i.test(trimmed) ||
    /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed) ||
    trimmed.startsWith("localhost") ||
    trimmed.startsWith("127.");
  if (isProbablyUrl) {
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }
  // google search
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

export function TabsProvider({ children }: { children: React.ReactNode }) {
  const [tabs, setTabs] = useState<Tab[]>(() => [
    { id: genId(), title: "Yeni Sekme", url: "" },
  ]);
  const [activeId, setActiveId] = useState<string>(() => tabs[0].id);
  // navigation stacks per tab (separate from Tab to keep simple)
  const [stacks, setStacks] = useState<Record<string, { history: string[]; index: number }>>(
    () => {
      const id = tabs[0].id;
      return { [id]: { history: [""], index: 0 } };
    },
  );

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeId) ?? tabs[0],
    [tabs, activeId],
  );

  const addTab = useCallback((url?: string) => {
    const normalized = url ? normalizeUrl(url) : "";
    const id = genId();
    const title = normalized ? normalized : "Yeni Sekme";
    setTabs((prev) => [...prev, { id, title, url: normalized }]);
    setStacks((prev) => ({ ...prev, [id]: { history: [normalized], index: 0 } }));
    setActiveId(id);
  }, []);

  const closeTab = useCallback(
    (id: string) => {
      setTabs((prev) => {
        if (prev.length === 1) {
          // keep at least one tab
          const newId = genId();
          setStacks((s) => {
            const copy = { ...s };
            delete copy[id];
            copy[newId] = { history: [""], index: 0 };
            return copy;
          });
          setActiveId(newId);
          return [{ id: newId, title: "Yeni Sekme", url: "" }];
        }
        const idx = prev.findIndex((t) => t.id === id);
        const next = prev.filter((t) => t.id !== id);
        if (id === activeId) {
          const fallback = next[Math.max(0, idx - 1)] ?? next[0];
          setActiveId(fallback.id);
        }
        setStacks((s) => {
          const copy = { ...s };
          delete copy[id];
          return copy;
        });
        return next;
      });
    },
    [activeId],
  );

  const setActive = useCallback((id: string) => setActiveId(id), []);

  const updateTab = useCallback((id: string, patch: Partial<Tab>) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const pushHistory = useCallback(
    (tabId: string, url: string) => {
      setStacks((prev) => {
        const cur = prev[tabId] ?? { history: [""], index: 0 };
        // truncate forward
        const hist = cur.history.slice(0, cur.index + 1);
        hist.push(url);
        return { ...prev, [tabId]: { history: hist, index: hist.length - 1 } };
      });
    },
    [],
  );

  const navigate = useCallback(
    (raw: string) => {
      const url = normalizeUrl(raw);
      const title = url ? new URL(url).hostname.replace(/^www\./, "") || url : "Yeni Sekme";
      // naive favicon
      let favicon: string | undefined;
      try {
        favicon = `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=32`;
      } catch {
        favicon = undefined;
      }
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeId ? { ...t, url, title: title || "Yeni Sekme", favicon } : t,
        ),
      );
      pushHistory(activeId, url);
    },
    [activeId, pushHistory],
  );

  const goBack = useCallback(() => {
    const st = stacks[activeId];
    if (!st || st.index <= 0) return;
    const newIdx = st.index - 1;
    const url = st.history[newIdx];
    setStacks((prev) => ({ ...prev, [activeId]: { ...st, index: newIdx } }));
    setTabs((prev) =>
      prev.map((t) => (t.id === activeId ? { ...t, url, title: url ? new URL(url).hostname : "Yeni Sekme" } : t)),
    );
  }, [activeId, stacks]);

  const goForward = useCallback(() => {
    const st = stacks[activeId];
    if (!st || st.index >= st.history.length - 1) return;
    const newIdx = st.index + 1;
    const url = st.history[newIdx];
    setStacks((prev) => ({ ...prev, [activeId]: { ...st, index: newIdx } }));
    setTabs((prev) =>
      prev.map((t) => (t.id === activeId ? { ...t, url, title: url ? (() => { try { return new URL(url).hostname; } catch { return url; } })() : "Yeni Sekme" } : t)),
    );
  }, [activeId, stacks]);

  const reload = useCallback(() => {
    // trigger reload by briefly toggling – handled by BrowserView via key
    // we dispatch a custom event that BrowserView listens to
    window.dispatchEvent(new CustomEvent("cracknostu:reload", { detail: { tabId: activeId } }));
  }, [activeId]);

  // enrich activeTab canGo flags
  const enrichedTabs = useMemo(() => {
    return tabs.map((t) => {
      const st = stacks[t.id];
      return {
        ...t,
        canGoBack: st ? st.index > 0 : false,
        canGoForward: st ? st.index < st.history.length - 1 : false,
      };
    });
  }, [tabs, stacks]);

  const value: TabsContextType = {
    tabs: enrichedTabs,
    activeId,
    activeTab: enrichedTabs.find((t) => t.id === activeId) ?? enrichedTabs[0],
    addTab,
    closeTab,
    setActive,
    updateTab,
    navigate,
    goBack,
    goForward,
    reload,
  };

  return <TabsContext.Provider value={value}>{children}</TabsContext.Provider>;
}

export function useTabs() {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error("useTabs must be used within TabsProvider");
  return ctx;
}

export { normalizeUrl };
