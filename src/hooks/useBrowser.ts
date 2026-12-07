import { useCallback, useMemo, useReducer } from "react";
import { hostOf } from "../lib/utils";
import { isVaultUrl } from "../lib/vault";
import { resolveInput, type SearchEngineId } from "../lib/smartUrl";

export type Tab = {
  id: string;
  /** Tauri alt webview etiketi (benzersiz). */
  label: string;
  title: string;
  /** null ise sekme ana sayfayı gösterir. */
  url: string | null;
  /** Adres çubuğundaki geçici metin. */
  draft: string;
  history: string[];
  index: number;
  loading: boolean;
};

type BrowserState = {
  tabs: Tab[];
  activeId: string;
};

type Action =
  | { type: "new-tab"; url?: string; title?: string }
  | { type: "close-tab"; id: string }
  | { type: "activate"; id: string }
  | { type: "home"; id: string }
  | { type: "set-draft"; id: string; value: string }
  | { type: "commit"; id: string; url: string; title?: string }
  | { type: "page-url"; id: string; url: string }
  | { type: "back"; id: string }
  | { type: "forward"; id: string }
  | { type: "reload"; id: string }
  | { type: "loading"; id: string; loading: boolean }
  | { type: "title"; id: string; title: string };

let sequence = 0;

function createTab(): Tab {
  sequence += 1;
  return {
    id: `t${sequence}`,
    label: `cracknostu-tab-${sequence}`,
    title: "Yeni Sekme",
    url: null,
    draft: "",
    history: [],
    index: -1,
    loading: false,
  };
}

function titleFor(url: string): string {
  if (isVaultUrl(url)) return "Çevrimdışı Kasa";
  const host = hostOf(url);
  return host ? host : "Yeni Sekme";
}

function updateTab(state: BrowserState, id: string, updater: (tab: Tab) => Tab): BrowserState {
  return {
    ...state,
    tabs: state.tabs.map((tab) => (tab.id === id ? updater(tab) : tab)),
  };
}

function pushUrl(tab: Tab, url: string, title?: string): Tab {
  const history = tab.history.slice(0, tab.index + 1);
  if (history[history.length - 1] !== url) history.push(url);
  return {
    ...tab,
    url,
    draft: url,
    history,
    index: history.length - 1,
    loading: true,
    title: title ?? titleFor(url),
  };
}

function reducer(state: BrowserState, action: Action): BrowserState {
  switch (action.type) {
    case "new-tab": {
      const fresh = createTab();
      const tab = action.url ? pushUrl(fresh, action.url, action.title) : fresh;
      return { tabs: [...state.tabs, tab], activeId: tab.id };
    }

    case "close-tab": {
      const index = state.tabs.findIndex((tab) => tab.id === action.id);
      if (index === -1) return state;
      const tabs = state.tabs.filter((tab) => tab.id !== action.id);
      if (tabs.length === 0) {
        const tab = createTab();
        return { tabs: [tab], activeId: tab.id };
      }
      const activeId =
        state.activeId === action.id
          ? (tabs[Math.min(index, tabs.length - 1)]?.id ?? tabs[0].id)
          : state.activeId;
      return { tabs, activeId };
    }

    case "home":
      return updateTab(state, action.id, (tab) => ({
        ...tab,
        url: null,
        draft: "",
        history: [],
        index: -1,
        loading: false,
        title: "Yeni Sekme",
      }));

    case "activate":
      return state.activeId === action.id ? state : { ...state, activeId: action.id };

    case "set-draft":
      return updateTab(state, action.id, (tab) => ({ ...tab, draft: action.value }));

    case "commit":
      return updateTab(state, action.id, (tab) => pushUrl(tab, action.url, action.title));

    case "page-url":
      return updateTab(state, action.id, (tab) => {
        if (tab.url === action.url) return tab;
        return pushUrl(tab, action.url);
      });

    case "back":
      return updateTab(state, action.id, (tab) => {
        if (tab.index <= 0) return tab;
        const index = tab.index - 1;
        const url = tab.history[index];
        return { ...tab, index, url, draft: url, loading: true };
      });

    case "forward":
      return updateTab(state, action.id, (tab) => {
        if (tab.index >= tab.history.length - 1) return tab;
        const index = tab.index + 1;
        const url = tab.history[index];
        return { ...tab, index, url, draft: url, loading: true };
      });

    case "reload":
      return updateTab(state, action.id, (tab) => ({ ...tab, loading: Boolean(tab.url) }));

    case "loading":
      return updateTab(state, action.id, (tab) =>
        tab.loading === action.loading ? tab : { ...tab, loading: action.loading },
      );

    case "title":
      return updateTab(state, action.id, (tab) =>
        tab.title === action.title || !action.title ? tab : { ...tab, title: action.title },
      );

    default:
      return state;
  }
}

function initialState(): BrowserState {
  const tab = createTab();
  return { tabs: [tab], activeId: tab.id };
}

export function useBrowser(engine: SearchEngineId) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const { tabs, activeId } = state;

  const activeTab = useMemo(
    () => tabs.find((tab) => tab.id === activeId) ?? tabs[0],
    [tabs, activeId],
  );

  const newTab = useCallback(
    (url?: string, title?: string) => dispatch({ type: "new-tab", url, title }),
    [],
  );
  const closeTab = useCallback((id: string) => dispatch({ type: "close-tab", id }), []);
  const activate = useCallback((id: string) => dispatch({ type: "activate", id }), []);
  const setDraft = useCallback(
    (id: string, value: string) => dispatch({ type: "set-draft", id, value }),
    [],
  );

  const navigate = useCallback(
    (raw: string, tabId?: string) => {
      const target = resolveInput(raw, engine);
      if (!target) return;
      dispatch({ type: "commit", id: tabId ?? activeTab.id, url: target.url });
    },
    [activeTab.id, engine],
  );

  const openUrl = useCallback(
    (url: string, title?: string) => dispatch({ type: "commit", id: activeTab.id, url, title }),
    [activeTab.id],
  );

  const goHome = useCallback(() => dispatch({ type: "home", id: activeTab.id }), [activeTab.id]);

  const goBack = useCallback(() => dispatch({ type: "back", id: activeTab.id }), [activeTab.id]);
  const goForward = useCallback(
    () => dispatch({ type: "forward", id: activeTab.id }),
    [activeTab.id],
  );
  const reload = useCallback(() => dispatch({ type: "reload", id: activeTab.id }), [activeTab.id]);

  const pageUrl = useCallback(
    (id: string, url: string) => dispatch({ type: "page-url", id, url }),
    [],
  );
  const setLoading = useCallback(
    (id: string, loading: boolean) => dispatch({ type: "loading", id, loading }),
    [],
  );
  const setTitle = useCallback(
    (id: string, title: string) => dispatch({ type: "title", id, title }),
    [],
  );

  const findTabByLabel = useCallback(
    (label: string) => tabs.find((tab) => tab.label === label),
    [tabs],
  );

  const canGoBack = activeTab.index > 0;
  const canGoForward = activeTab.index < activeTab.history.length - 1;

  return {
    tabs,
    activeTab,
    activeId,
    canGoBack,
    canGoForward,
    newTab,
    closeTab,
    goHome,
    activate,
    setDraft,
    navigate,
    openUrl,
    goBack,
    goForward,
    reload,
    pageUrl,
    setLoading,
    setTitle,
    findTabByLabel,
  };
}

export type BrowserApi = ReturnType<typeof useBrowser>;
