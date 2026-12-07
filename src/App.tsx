import { useCallback, useEffect, useRef, useState } from "react";
import { HomePage } from "./components/HomePage";
import { PreferencesDialog, type PreferenceSection } from "./components/PreferencesDialog";
import { Sidebar } from "./components/Sidebar";
import { TabStrip } from "./components/TabStrip";
import { Toolbar } from "./components/Toolbar";
import { WebStage } from "./components/WebStage";
import { useBrowser } from "./hooks/useBrowser";
import { useContentRect } from "./hooks/useContentRect";
import {
  closeTabWebview,
  isTauriRuntime,
  onTabEvent,
  reloadTabWebview,
  syncTab,
} from "./lib/bridge";
import { usePersistentFlag, usePreferences } from "./lib/preferences";

export default function App() {
  const { preferences, update } = usePreferences();
  const browser = useBrowser(preferences.engine);
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentFlag(
    "cracknostu.sidebar.collapsed",
    false,
  );
  const [section, setSection] = useState<PreferenceSection | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);
  const rect = useContentRect(contentRef);

  /** Rust tarafına en son gönderilen adres — gereksiz yeniden yüklemeyi önler. */
  const renderedUrl = useRef<Record<string, string>>({});
  const tabsRef = useRef(browser.tabs);

  useEffect(() => {
    tabsRef.current = browser.tabs;
  }, [browser.tabs]);

  const {
    activeTab,
    newTab,
    closeTab,
    goHome,
    goBack,
    goForward,
    reload,
    navigate,
    pageUrl,
    setLoading,
    setTitle,
  } = browser;
  const activeLabel = activeTab.label;
  const activeUrl = activeTab.url;

  /* ---------- Tauri olayları ---------- */
  const handleTabEvent = useCallback(
    (event: { label: string; kind: string; url: string; title: string }) => {
      if (event.kind === "new-window") {
        if (event.url) newTab(event.url);
        return;
      }

      const tab = tabsRef.current.find((item) => item.label === event.label);
      if (!tab) return;

      switch (event.kind) {
        case "navigate":
          if (event.url && event.url !== tab.url) {
            renderedUrl.current[event.label] = event.url;
            pageUrl(tab.id, event.url);
          }
          break;
        case "loading":
          setLoading(tab.id, true);
          break;
        case "loaded":
          setLoading(tab.id, false);
          break;
        case "title":
          setTitle(tab.id, event.title);
          break;
        default:
          break;
      }
    },
    [pageUrl, setLoading, setTitle, newTab],
  );

  useEffect(() => onTabEvent(handleTabEvent), [handleTabEvent]);

  /* ---------- Tarayıcı önizlemesi: yükleme durumunu kapat ---------- */
  useEffect(() => {
    if (isTauriRuntime) return;
    const pending = browser.tabs.filter((tab) => tab.loading);
    if (pending.length === 0) return;
    const timer = window.setTimeout(() => {
      pending.forEach((tab) => setLoading(tab.id, false));
    }, 700);
    return () => window.clearTimeout(timer);
  }, [browser.tabs, setLoading]);

  /* ---------- Sekme webview senkronizasyonu ---------- */
  useEffect(() => {
    if (!isTauriRuntime) return;
    if (rect.width < 2 || rect.height < 2) return;

    const timer = window.setTimeout(() => {
      let shouldNavigate = false;
      if (activeUrl) {
        if (renderedUrl.current[activeLabel] !== activeUrl) {
          shouldNavigate = true;
          renderedUrl.current[activeLabel] = activeUrl;
        }
      }

      void syncTab({
        active: activeUrl ? activeLabel : null,
        url: activeUrl,
        navigate: shouldNavigate,
        visible: section === null,
        focus: shouldNavigate && section === null,
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      });
    }, 90);

    return () => window.clearTimeout(timer);
  }, [activeLabel, activeUrl, rect, section]);

  /* ---------- Eylemler ---------- */
  const handleCloseTab = useCallback(
    (id: string) => {
      const tab = tabsRef.current.find((item) => item.id === id);
      if (tab) {
        delete renderedUrl.current[tab.label];
        void closeTabWebview(tab.label);
      }
      closeTab(id);
    },
    [closeTab],
  );

  const handleReload = useCallback(() => {
    if (activeUrl) void reloadTabWebview(activeLabel);
    reload();
  }, [activeLabel, activeUrl, reload]);

  const handleSubmitAddress = useCallback(
    (value: string) => {
      if (!value.trim()) return;
      navigate(value);
    },
    [navigate],
  );

  /* ---------- Klavye kısayolları ---------- */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const meta = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (meta && key === "t") {
        event.preventDefault();
        newTab();
        return;
      }
      if (meta && key === "w") {
        event.preventDefault();
        const current = tabsRef.current.find((item) => item.id === browser.activeId);
        if (current) handleCloseTab(current.id);
        return;
      }
      if (meta && key === "l") {
        event.preventDefault();
        window.dispatchEvent(new Event("cracknostu:focus-address"));
        return;
      }
      if (meta && key === "r") {
        event.preventDefault();
        handleReload();
        return;
      }
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        goBack();
        return;
      }
      if (event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        goForward();
        return;
      }
      if (event.key === "Escape" && section) {
        setSection(null);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [browser.activeId, goBack, goForward, handleCloseTab, handleReload, newTab, section]);

  return (
    <div className="flex h-full w-full select-none gap-3 p-3">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        onHome={goHome}
        onNewTab={() => newTab()}
        onOpenPreferences={setSection}
        homeActive={!activeUrl}
      />

      <main className="flex min-w-0 flex-1 flex-col gap-2.5">
        <TabStrip
          tabs={browser.tabs}
          activeId={browser.activeId}
          onSelect={browser.activate}
          onClose={handleCloseTab}
          onNewTab={() => newTab()}
        />

        <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-line/70 bg-panel/85 shadow-soft backdrop-blur-xl">
          <div className="pt-1.5">
            <Toolbar
              tab={activeTab}
              engine={preferences.engine}
              canGoBack={browser.canGoBack}
              canGoForward={browser.canGoForward}
              onBack={goBack}
              onForward={goForward}
              onReload={handleReload}
              onDraftChange={(value) => browser.setDraft(activeTab.id, value)}
              onSubmit={handleSubmitAddress}
              onOpenPrivacy={() => setSection("privacy")}
            />
          </div>

          <div ref={contentRef} className="relative min-h-0 flex-1 overflow-hidden bg-white/55">
            {activeUrl ? (
              <WebStage tab={activeTab} onHome={goHome} />
            ) : (
              <HomePage
                key={activeTab.id}
                engine={preferences.engine}
                showShortcuts={preferences.showShortcuts}
                onNavigate={handleSubmitAddress}
              />
            )}
          </div>
        </section>
      </main>

      {section && (
        <PreferencesDialog
          section={section}
          preferences={preferences}
          onSectionChange={setSection}
          onUpdate={update}
          onClose={() => setSection(null)}
        />
      )}
    </div>
  );
}
