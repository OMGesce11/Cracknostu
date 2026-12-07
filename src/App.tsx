import { CircleCheck, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { HomePage } from "./components/HomePage";
import { OfflineStrip } from "./components/OfflineStrip";
import { PreferencesDialog, type PreferenceSection } from "./components/PreferencesDialog";
import { Sidebar } from "./components/Sidebar";
import { TabStrip } from "./components/TabStrip";
import { Toolbar } from "./components/Toolbar";
import { VaultPage } from "./components/VaultPage";
import { WebStage } from "./components/WebStage";
import { useBrowser } from "./hooks/useBrowser";
import { useContentRect } from "./hooks/useContentRect";
import { useShieldStats } from "./hooks/useShieldStats";
import {
  closeTabWebview,
  isTauriRuntime,
  onTabEvent,
  reloadTabWebview,
  syncTab,
} from "./lib/bridge";
import { usePersistentFlag, usePreferences } from "./lib/preferences";
import { cn, hostOf } from "./lib/utils";
import {
  deleteVaultEntry,
  isVaultUrl,
  listVaultEntries,
  onVaultProgress,
  savePageToVault,
  vaultIdFromUrl,
  vaultPageUrl,
  type VaultEntry,
} from "./lib/vault";

type Notice = { text: string; tone: "info" | "error" };

export default function App() {
  const { preferences, update } = usePreferences();
  const browser = useBrowser(preferences.engine);
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentFlag(
    "cracknostu.sidebar.collapsed",
    false,
  );
  const [section, setSection] = useState<PreferenceSection | null>(null);

  /* ---------- Kasa durumu ---------- */
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultEntries, setVaultEntries] = useState<VaultEntry[]>([]);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTimer = useRef<number | null>(null);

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

  const offline = isVaultUrl(activeUrl);
  const vaultId = vaultIdFromUrl(activeUrl);
  const vaultEntry = vaultId ? vaultEntries.find((entry) => entry.id === vaultId) : undefined;

  /* ---------- Bildirimler ---------- */
  const notify = useCallback((text: string, tone: Notice["tone"] = "info") => {
    setNotice({ text, tone });
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 4600);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    },
    [],
  );

  /* ---------- Kasa kaydetme ilerlemesi ---------- */
  useEffect(
    () =>
      onVaultProgress((progress) => {
        if (progress.running && progress.label) notify(progress.label);
      }),
    [notify],
  );

  /* ---------- Kasa listesi ---------- */
  const refreshVault = useCallback(async () => {
    setVaultLoading(true);
    const entries = await listVaultEntries();
    setVaultEntries(entries);
    setVaultLoading(false);
  }, []);

  useEffect(() => {
    void refreshVault();
  }, [refreshVault]);

  /* ---------- Gizlilik kalkanı sayaçları ---------- */
  const { snapshot: shield, busy: shieldBusy, setShield } = useShieldStats(
    activeLabel,
    !vaultOpen && Boolean(activeUrl) && !offline,
  );

  /* ---------- Tauri olayları ---------- */
  const handleTabEvent = useCallback(
    (event: { label: string; kind: string; url: string; title: string }) => {
      if (event.kind === "new-window") {
        if (event.url) {
          setVaultOpen(false);
          newTab(event.url);
        }
        return;
      }

      if (event.kind === "shield") {
        const target = hostOf(event.url);
        notify(`Kalkan zararlı bir yönlendirmeyi engelledi: ${target || event.url}`);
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
    [pageUrl, setLoading, setTitle, newTab, notify],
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
        active: activeUrl && !vaultOpen ? activeLabel : null,
        url: activeUrl,
        navigate: shouldNavigate,
        visible: section === null && !vaultOpen,
        focus: shouldNavigate && section === null && !vaultOpen,
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      });
    }, 90);

    return () => window.clearTimeout(timer);
  }, [activeLabel, activeUrl, rect, section, vaultOpen]);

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
      setVaultOpen(false);
      navigate(value);
    },
    [navigate],
  );

  const handleNewTab = useCallback(
    (url?: string) => {
      setVaultOpen(false);
      newTab(url);
    },
    [newTab],
  );

  const handleSelectTab = useCallback(
    (id: string) => {
      setVaultOpen(false);
      browser.activate(id);
    },
    [browser],
  );

  const handleHome = useCallback(() => {
    setVaultOpen(false);
    goHome();
  }, [goHome]);

  /* ---------- Kasa eylemleri ---------- */
  const handleSavePage = useCallback(async () => {
    if (saving) return;

    if (!isTauriRuntime) {
      notify("Çevrimdışı kasa yalnızca masaüstü uygulamasında çalışır", "error");
      return;
    }
    if (!activeUrl || offline || !/^https?:/i.test(activeUrl)) {
      notify("Kasaya kaydetmek için Dünya'ya açık bir sayfa gerekir", "error");
      return;
    }

    setSaving(true);
    const { entry, error } = await savePageToVault(activeLabel);
    setSaving(false);

    if (entry) {
      notify(`Kasaya kaydedildi: ${entry.title}`);
      void refreshVault();
    } else {
      notify(error ?? "Sayfa kasaya kaydedilemedi", "error");
    }
  }, [activeLabel, activeUrl, notify, offline, refreshVault, saving]);

  const handleOpenVaultEntry = useCallback(
    async (entry: VaultEntry) => {
      const url = await vaultPageUrl(entry.id);
      if (!url) {
        notify("Kasa kaydı açılamadı, liste yenileniyor", "error");
        void refreshVault();
        return;
      }
      setVaultOpen(false);
      newTab(url, entry.title);
    },
    [newTab, notify, refreshVault],
  );

  const handleDeleteVaultEntry = useCallback(
    async (entry: VaultEntry) => {
      const { ok, error } = await deleteVaultEntry(entry.id);
      if (!ok) {
        notify(error ?? "Kayıt silinemedi", "error");
        return;
      }
      setVaultEntries((previous) => previous.filter((item) => item.id !== entry.id));
      notify(`Kasa kaydı silindi: ${entry.title}`);
    },
    [notify],
  );

  /* ---------- Klavye kısayolları ---------- */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const meta = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (meta && key === "t") {
        event.preventDefault();
        handleNewTab();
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
      if (event.key === "Escape") {
        if (section) setSection(null);
        else if (vaultOpen) setVaultOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    browser.activeId,
    goBack,
    goForward,
    handleCloseTab,
    handleNewTab,
    handleReload,
    section,
    vaultOpen,
  ]);

  return (
    <div className="flex h-full w-full select-none gap-3 p-3">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        onHome={handleHome}
        onNewTab={() => handleNewTab()}
        onOpenVault={() => setVaultOpen(true)}
        onOpenPreferences={setSection}
        homeActive={!activeUrl && !vaultOpen}
        vaultActive={vaultOpen}
        vaultCount={vaultEntries.length}
      />

      <main className="flex min-w-0 flex-1 flex-col gap-2.5">
        <TabStrip
          tabs={browser.tabs}
          activeId={browser.activeId}
          onSelect={handleSelectTab}
          onClose={handleCloseTab}
          onNewTab={() => handleNewTab()}
        />

        <section className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-white/60 bg-surface/55 shadow-soft backdrop-blur-xl">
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
              onSavePage={handleSavePage}
              saving={saving}
              canSave={Boolean(activeUrl) && !offline && !vaultOpen}
              shield={shield}
              shieldBusy={shieldBusy}
              onToggleShield={(enabled) => void setShield(enabled)}
            />
          </div>

          {offline && (
            <OfflineStrip
              title={activeTab.title || "Kasa kaydı"}
              liveUrl={vaultEntry?.url ?? ""}
              onOpenLive={() => {
                if (vaultEntry?.url) handleNewTab(vaultEntry.url);
              }}
            />
          )}

          {notice && (
            <div
              className={cn(
                "mx-2 mb-2 flex h-8 items-center gap-2 rounded-xl border px-2.5 text-[11px] font-medium backdrop-blur-md",
                notice.tone === "error"
                  ? "border-rose-200/70 bg-rose-500/10 text-rose-700"
                  : "border-emerald-200/70 bg-emerald-500/10 text-emerald-700",
              )}
              role="status"
            >
              {notice.tone === "error" ? (
                <TriangleAlert size={12} className="shrink-0" />
              ) : (
                <CircleCheck size={12} className="shrink-0" />
              )}
              <span className="truncate">{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Bildirimi kapat"
                title="Kapat"
                className="ml-auto grid h-5 w-5 shrink-0 place-items-center rounded-full transition hover:bg-black/5"
              >
                <X size={11} strokeWidth={2.6} />
              </button>
            </div>
          )}

          <div ref={contentRef} className="relative min-h-0 flex-1 overflow-hidden bg-white/35">
            {vaultOpen ? (
              <VaultPage
                entries={vaultEntries}
                loading={vaultLoading}
                onOpen={(entry) => void handleOpenVaultEntry(entry)}
                onDelete={(entry) => void handleDeleteVaultEntry(entry)}
                onRefresh={() => void refreshVault()}
              />
            ) : activeUrl ? (
              <WebStage tab={activeTab} onHome={handleHome} />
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
