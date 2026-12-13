import { useCallback, useEffect, useMemo, useReducer } from "react";
import { resolvePopIndex, shouldReplaceDraft } from "../lib/location";
import { hostOf } from "../lib/utils";
import { isVaultUrl } from "../lib/vault";
import { pageForUrl } from "../lib/internal";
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
  /**
   * **Hafif uyku** (Akıllı RAM Tasarrufu): sayfa webview'i kapatıldı, bellek
   * boşaltıldı. Başlık, simge ve adres korunur; sekmeye dönüldüğü an sayfa
   * yeniden oluşturulur (`wake`).
   */
  sleeping: boolean;
  pinned?: boolean;
  muted?: boolean;
};

export type Orientation = "vertical" | "horizontal";

/**
 * Yükleme göstergesi için **son çare** süresi.
 *
 * Ana süreç `did-stop-loading` / `did-finish-load` / `did-navigate-in-page`
 * olaylarında spinner'ı kapatır; yine de bir olay kaybolursa (askıda kalan
 * istek, askıya alınmış alt çerçeve) sekme 8 saniye sonra "yükleniyor"
 * görünmeyi bırakır — ikon sonsuza kadar dönmez.
 */
export const LOADING_TIMEOUT_MS = 8000;

type BrowserState = {
  tabs: Tab[];
  activeId: string;
  /** Bölünmüş ekrandaki panellerin sekme kimlikleri (ilk eleman odaklıdır). */
  panes: string[];
  orientation: Orientation;
  /** Dikey bölmede sol panelin oranı. */
  ratio: number;
  /** Yatay bölmede üst panelin oranı. */
  rowRatio: number;
};

type Action =
  | { type: "new-tab"; url?: string; title?: string; label?: string; active?: boolean; afterId?: string }
  | { type: "pin-tab"; id: string }
  | { type: "mute-tab"; id: string }
  | { type: "close-tab"; id: string }
  | { type: "activate"; id: string }
  | { type: "home"; id: string }
  | { type: "set-draft"; id: string; value: string }
  | { type: "commit"; id: string; url: string; title?: string }
  | { type: "page-url"; id: string; url: string; title?: string }
  | { type: "replace-url"; id: string; url: string }
  | { type: "sync-url"; id: string; url: string }
  | { type: "back"; id: string }
  | { type: "forward"; id: string }
  | { type: "reload"; id: string }
  | { type: "loading"; id: string; loading: boolean }
  | { type: "sleep"; id: string }
  | { type: "wake"; id: string }
  | { type: "title"; id: string; title: string }
  | { type: "split"; id: string; orientation: Orientation }
  | { type: "split-grid"; primaryId?: string }
  | { type: "split-selected"; ids: string[] }
  | { type: "unsplit" }
  | { type: "orientation"; value: Orientation }
  | { type: "ratio"; value: number }
  | { type: "row-ratio"; value: number };

let sequence = 0;

/**
 * Aynı uygulamada birden çok pencere olabildiği için sekme webview etiketleri
 * oturum başına rastgele bir ön ek taşır; etiketler uygulama genelinde benzersiz
 * kalır (Tauri aynı etiketi ikinci kez kabul etmez).
 */
const SESSION = Math.random().toString(36).slice(2, 8);

const CLAMP_MIN = 0.2;
const CLAMP_MAX = 0.8;

const clamp = (value: number) => Math.min(CLAMP_MAX, Math.max(CLAMP_MIN, value));

function createTab(): Tab {
  sequence += 1;
  return {
    id: `t${sequence}`,
    label: `tab-${SESSION}-${sequence}`,
    title: "Yeni Sekme",
    url: null,
    draft: "",
    history: [],
    index: -1,
    loading: false,
    sleeping: false,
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

/**
 * Yeni geçmiş girdisi ekler.
 *
 * • Kullanıcı gezinmesinde `loading` açıktır; sayfanın kendi bildirdiği SPA
 *   gezinmelerinde belge yenilenmediği için yükleme göstergesi açılmaz.
 * • `keepDraft`: kullanıcı adres çubuğuna yazıyorsa yazdığı metin ezilmez
 *   (Chrome'da da arka plandaki gezinme omnibox'ı temizlemez).
 */
type PushOptions = { loading?: boolean; keepDraft?: boolean };

function pushUrl(tab: Tab, url: string, title?: string, options: PushOptions = {}): Tab {
  const { loading = true, keepDraft = false } = options;
  const history = tab.history.slice(0, tab.index + 1);
  if (history[history.length - 1] !== url) history.push(url);
  const draft = keepDraft && !shouldReplaceDraft(tab.draft, tab.url) ? tab.draft : url;
  // Dahili sayfalar (`cracknostu://…`, `chrome://…`) webview yüklemez:
  // yükleme göstergesi hiç açılmaz ve başlık adresten türetilir.
  const internal = pageForUrl(url);
  return {
    ...tab,
    url,
    draft,
    history,
    index: history.length - 1,
    loading: loading && !internal,
    // Yeni gezinme sekmeyi uyandırır: sayfa yeniden oluşturulur.
    sleeping: false,
    title: title ?? (internal ? internal.title : titleFor(url)),
  };
}

export function browserReducer(state: BrowserState, action: Action): BrowserState {
  switch (action.type) {
    case "new-tab": {
      const fresh = createTab();
      if (action.label) fresh.label = action.label;
      const tab = action.url ? pushUrl(fresh, action.url, action.title) : fresh;
      const activeId = action.active === false ? state.activeId : tab.id;
      // Yeni sekme bölünmüş görünümde de gerçekten açılır (gizli bir panelde kalmaz).
      const panes = action.active === false || state.panes.length < 2 ? state.panes :
        state.panes.map((id) => id === state.activeId ? tab.id : id);
      const tabs = [...state.tabs];
      const target = tabs.findIndex((item) => item.id === action.afterId);
      const pinnedCount = tabs.filter((item) => item.pinned).length;
      const index = target < 0 ? tabs.length : Math.max(target + 1, pinnedCount);
      tabs.splice(index, 0, tab);
      return { ...state, tabs, activeId, panes };
    }

    case "pin-tab": {
      const tab = state.tabs.find((item) => item.id === action.id);
      if (!tab) return state;
      const rest = state.tabs.filter((item) => item.id !== tab.id);
      const index = rest.filter((item) => item.pinned).length;
      rest.splice(index, 0, { ...tab, pinned: !tab.pinned });
      return { ...state, tabs: rest };
    }
    case "mute-tab":
      return updateTab(state, action.id, (tab) => ({ ...tab, muted: !tab.muted }));

    case "close-tab": {
      const index = state.tabs.findIndex((tab) => tab.id === action.id);
      if (index === -1) return state;
      const tabs = state.tabs.filter((tab) => tab.id !== action.id);
      const panes = state.panes.filter((id) => id !== action.id);
      if (tabs.length === 0) {
        const tab = createTab();
        return { ...state, tabs: [tab], activeId: tab.id, panes: [] };
      }
      const activeId =
        state.activeId === action.id
          ? (panes[0] ?? tabs[Math.min(index, tabs.length - 1)]?.id ?? tabs[0].id)
          : state.activeId;
      return {
        ...state,
        tabs,
        activeId,
        panes: panes.length >= 2 ? panes : [],
      };
    }

    case "home":
      return updateTab(state, action.id, (tab) => ({
        ...tab,
        url: null,
        draft: "",
        history: [],
        index: -1,
        loading: false,
        sleeping: false,
        title: "Yeni Sekme",
      }));

    case "activate": {
      if (state.activeId === action.id) return state;
      // Etkinleşen sekme uyanır (webview bir sonraki senkronizasyonda kurulur).
      const awake = (tab: Tab): Tab =>
        tab.id === action.id && tab.sleeping
          ? { ...tab, sleeping: false, loading: Boolean(tab.url) }
          : tab;
      // Bölünmüş görünümde odaklanan panel tıklanan sekmeyi gösterir.
      if (state.panes.length >= 2 && !state.panes.includes(action.id)) {
        const panes = state.panes.map((id) => (id === state.activeId ? action.id : id));
        return { ...state, activeId: action.id, panes, tabs: state.tabs.map(awake) };
      }
      return { ...state, activeId: action.id, tabs: state.tabs.map(awake) };
    }

    case "set-draft":
      return updateTab(state, action.id, (tab) => ({ ...tab, draft: action.value }));

    case "commit":
      return updateTab(state, action.id, (tab) => pushUrl(tab, action.url, action.title));

    case "page-url":
      return updateTab(state, action.id, (tab) => {
        if (tab.url === action.url) return tab;
        // Ana çerçevenin pushState/yt-navigate-finish bildirimi: belge
        // yenilenmediği için yükleme göstergesi açılmaz, gezinme geçmişine
        // normal bir tarayıcı gibi yeni girdi eklenir.
        return pushUrl(tab, action.url, action.title, { loading: false, keepDraft: true });
      });

    case "replace-url":
      return updateTab(state, action.id, (tab) => {
        if (tab.url === action.url) return tab;
        // replaceState: geçmiş **büyümez**, mevcut girdi yerinde güncellenir.
        const history = tab.history.slice();
        if (tab.index >= 0 && tab.index < history.length) history[tab.index] = action.url;
        else {
          history.push(action.url);
        }
        return {
          ...tab,
          url: action.url,
          draft: shouldReplaceDraft(tab.draft, tab.url) ? action.url : tab.draft,
          history,
          index: Math.max(0, history.length - 1),
        };
      });

    case "sync-url":
      return updateTab(state, action.id, (tab) => {
        if (tab.url === action.url) return tab;
        // popstate: geri/ileri. Adres geçmişte varsa imleç oraya taşınır,
        // yoksa (sayfa kendi girdisini eklemiş) yeni girdi olarak eklenir.
        const found = resolvePopIndex(tab.history, tab.index, action.url);
        if (found < 0) {
          return pushUrl(tab, action.url, undefined, { loading: false, keepDraft: true });
        }
        return {
          ...tab,
          url: action.url,
          draft: shouldReplaceDraft(tab.draft, tab.url) ? action.url : tab.draft,
          index: found,
          loading: false,
        };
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

    case "sleep":
      // **Etkin sekme asla uyutulmaz**: kullanıcının baktığı sayfa bellekte
      // kalmalı, yer tutucu kart görünmemeli.
      if (action.id === state.activeId) return state;
      // Webview kapatıldı: yükleme göstergesi de durur, adres korunur.
      return updateTab(state, action.id, (tab) =>
        tab.sleeping ? tab : { ...tab, sleeping: true, loading: false },
      );

    case "wake":
      // Sekmeye dönüldü: sayfa yeniden oluşturulacak, gösterge açılır.
      return updateTab(state, action.id, (tab) =>
        tab.sleeping ? { ...tab, sleeping: false, loading: Boolean(tab.url) } : tab,
      );

    case "title":
      return updateTab(state, action.id, (tab) =>
        tab.title === action.title || !action.title ? tab : { ...tab, title: action.title },
      );

    case "split": {
      // Aynı sekme seçildiyse sıradaki sekmeyle bölünür.
      const primary = state.activeId;
      const secondary =
        action.id === primary
          ? (state.tabs.find((tab) => tab.id !== primary)?.id ?? "")
          : action.id;
      if (!secondary) return state;
      return {
        ...state,
        panes: [primary, secondary],
        orientation: action.orientation,
      };
    }

    case "split-grid": {
      const primary = action.primaryId ?? state.activeId;
      const others = state.tabs
        .map((tab) => tab.id)
        .filter((id) => id !== primary)
        .slice(0, 3);
      if (others.length === 0) return state;
      return { ...state, activeId: primary, panes: [primary, ...others] };
    }

    case "split-selected": {
      const ids = [...new Set(action.ids)].filter((id) => state.tabs.some((tab) => tab.id === id));
      if (ids.length < 2) return state;
      return { ...state, panes: ids, activeId: ids.includes(state.activeId) ? state.activeId : ids[0] };
    }

    case "unsplit":
      return state.panes.length === 0 ? state : { ...state, panes: [] };

    case "orientation":
      return { ...state, orientation: action.value };

    case "ratio":
      return { ...state, ratio: clamp(action.value) };

    case "row-ratio":
      return { ...state, rowRatio: clamp(action.value) };

    default:
      return state;
  }
}

function initialState(): BrowserState {
  const tab = createTab();
  return {
    tabs: [tab],
    activeId: tab.id,
    panes: [],
    orientation: "vertical",
    ratio: 0.5,
    rowRatio: 0.5,
  };
}

export function useBrowser(engine: SearchEngineId) {
  const [state, dispatch] = useReducer(browserReducer, undefined, initialState);
  const { tabs, activeId, panes, orientation, ratio, rowRatio } = state;

  // 8 sn güvenlik ağı: her yükleme başlangıcı için tek sayaç.
  const loadingKey = tabs
    .filter((tab) => tab.loading)
    .map((tab) => tab.id)
    .join(",");
  useEffect(() => {
    if (!loadingKey) return;
    const timers = loadingKey
      .split(",")
      .map((id) => setTimeout(() => dispatch({ type: "loading", id, loading: false }), LOADING_TIMEOUT_MS));
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [loadingKey]);

  const activeTab = useMemo(
    () => tabs.find((tab) => tab.id === activeId) ?? tabs[0],
    [tabs, activeId],
  );

  const paneTabs = useMemo(
    () =>
      panes
        .map((id) => tabs.find((tab) => tab.id === id))
        .filter((tab): tab is Tab => Boolean(tab)),
    [panes, tabs],
  );

  const newTab = useCallback(
    (url?: string, title?: string, options?: { label?: string; active?: boolean; afterId?: string }) => dispatch({ type: "new-tab", url, title, ...options }),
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

  /** Sekmeyi hafif uykuya alır (webview zaten kapatılmış olmalı). */
  const sleepTab = useCallback((id: string) => dispatch({ type: "sleep", id }), []);

  /** Uyuyan sekmeyi uyandırır: sayfa yeniden oluşturulur. */
  const wakeTab = useCallback((id: string) => dispatch({ type: "wake", id }), []);

  const pageUrl = useCallback(
    (id: string, url: string) => dispatch({ type: "page-url", id, url }),
    [],
  );
  /**
   * Ana çerçevenin `replaceState` bildirimi: mevcut geçmiş girdisi yerinde
   * güncellenir (geçmiş büyümez).
   */
  const replaceUrl = useCallback(
    (id: string, url: string) => dispatch({ type: "replace-url", id, url }),
    [],
  );
  /**
   * Ana çerçevenin `popstate` bildirimi: geri/ileri gezintisinde imleç
   * gerçek adrese taşınır (adres yeniden yüklenmez).
   */
  const syncUrl = useCallback(
    (id: string, url: string) => dispatch({ type: "sync-url", id, url }),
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

  const splitWith = useCallback(
    (id: string, mode: Orientation) => dispatch({ type: "split", id, orientation: mode }),
    [],
  );
  const splitGrid = useCallback(
    (primaryId?: string) => dispatch({ type: "split-grid", primaryId }),
    [],
  );
  const splitSelected = useCallback((ids: string[]) => dispatch({ type: "split-selected", ids }), []);
  const splitAll = useCallback(() => dispatch({ type: "split-selected", ids: tabs.map((tab) => tab.id) }), [tabs]);
  const unsplit = useCallback(() => dispatch({ type: "unsplit" }), []);
  const setOrientation = useCallback(
    (value: Orientation) => dispatch({ type: "orientation", value }),
    [],
  );
  const setRatio = useCallback((value: number) => dispatch({ type: "ratio", value }), []);
  const setRowRatio = useCallback((value: number) => dispatch({ type: "row-ratio", value }), []);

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
    panes: paneTabs,
    splitOrientation: orientation,
    splitRatio: ratio,
    splitRowRatio: rowRatio,
    newTab,
    pinTab: (id: string) => dispatch({ type: "pin-tab", id }),
    muteTab: (id: string) => dispatch({ type: "mute-tab", id }),
    closeTab,
    goHome,
    activate,
    setDraft,
    navigate,
    openUrl,
    goBack,
    goForward,
    reload,
    sleepTab,
    wakeTab,
    pageUrl,
    replaceUrl,
    syncUrl,
    setLoading,
    setTitle,
    findTabByLabel,
    splitWith,
    splitGrid,
    splitSelected,
    splitAll,
    unsplit,
    setOrientation,
    setRatio,
    setRowRatio,
  };
}

export type BrowserApi = ReturnType<typeof useBrowser>;
