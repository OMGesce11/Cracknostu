import { listenForIntegration, parseWebIntegrationHash } from "./lib/appIntegration";
import { refreshCursorCatalog } from "./lib/cursorStore";
import { invoke } from "@tauri-apps/api/core";
import { CircleCheck, Download, Network, TriangleAlert, X, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiSidebar } from "./components/AiSidebar";
import { CoBrowseCursors, CoBrowseMedia, CoBrowseStage } from "./components/CoBrowseCursors";
import { CoBrowsePanel } from "./components/CoBrowsePanel";
import { HomePage } from "./components/HomePage";
import { ExtensionBridgeStrip } from "./components/ExtensionBridgeStrip";
import { OfflineStrip } from "./components/OfflineStrip";
import { PreferencesDialog, type PreferenceSection } from "./components/PreferencesDialog";
import { RecoveryScreen } from "./components/RecoveryScreen";
import { Sidebar } from "./components/Sidebar";
import { TabStatusDialog } from "./components/TabStatusDialog";
import { SplitStage } from "./components/SplitStage";
import { TabStrip } from "./components/TabStrip";
import { BookmarksBar } from "./components/BookmarksBar";
import { Toolbar } from "./components/Toolbar";
import { WelcomeSplash } from "./components/WelcomeSplash";
import { VideoExitDialog } from "./components/VideoExitDialog";
import { SplitPickerModal } from "./components/SplitPickerModal";
import { PasswordSavePrompt } from "./components/PasswordSavePrompt";
import { FloatingTabBubble } from "./components/FloatingTabBubble";
import { FriendActivity } from "./components/FriendActivity";
import { UpdateNotification } from "./components/UpdateNotification";
import { useUpdates } from "./hooks/useUpdates";
import { saveCredential } from "./lib/passwordVault";
import { VaultPage } from "./components/VaultPage";
import { WebStage } from "./components/WebStage";
import { ClearDataDialog, type ClearTargets } from "./components/ClearDataDialog";
import { FindBar } from "./components/FindBar";
import { LibraryPanel, type LibraryTab } from "./components/LibraryPanel";
import { MainMenu } from "./components/MainMenu";
import { PersistentMediaTabs } from "./components/PersistentMediaTabs";
import { MobileNav } from "./components/MobileNav";
import { LockScreen } from "./components/LockScreen";
import type { SidebarMode } from "./components/MainMenu";
import {
  appQuit,
  browserDataClear,
  dohProbe as probeDohEndpoint,
  pageFind,
  pageFindStep,
  pageFindStop,
  pageZoom,
  sealClear,
  sealLock,
  sealMasterClear,
  sealMasterSet,
  sealMasterUnlock,
  sealSelfTest,
  sealStatus,
  windowFullscreen,
  windowNew,
  type SealStatus,
  type SealTest,
} from "./lib/seal";
import { nextZoom, zoomLabel } from "./lib/records";
import { bridgeKey, bridgeTarget, pickBestHit, type PopularCard } from "./lib/extensionBridge";
import { useBrowser, type Orientation } from "./hooks/useBrowser";
import { readContentRect, useContentRect } from "./hooks/useContentRect";
import { useCoBrowse } from "./hooks/useCoBrowse";
import { useCompactLayout } from "./hooks/useCompactLayout";
import { useShieldStats } from "./hooks/useShieldStats";
import { useBookmarks } from "./hooks/useBookmarks";
import { useTurbo } from "./hooks/useTurbo";
import {
  closeTabWebview,
  detachTabToWindow,
  dropTabAt,
  isTauriRuntime,
  callCommand,
  mergeAllWindows,
  onMergeTabs,
  onAttachTab,
  onTorStatus,
  connectTorWindow,
  openTorDownload,
  tabMetrics,
  torStart,
  torStatus,
  torStop,
  hibernateTab,
  onEvent,
  applyPageCursor,
  onCursorDownload,
  onContextAction,
  onHtmlFullscreen,
  onTabEvent,
  reloadTabWebview,
  reportWindowTabs,
  syncTab,
  tabHistory,
  type PaneLayout,
  windowBoot,
  editorClose,
  editorOpen,
  editorReset,
  editorSave,
  editorStatus,
  zapperArm,
  zapperClear,
  zapperDisarm,
  zapperForget,
  zapperPoll,
  type EditorStatus,
  type TorStatus,
  type ZapRule,
} from "./lib/bridge";
import {
  addExtension,
  applyExtensions,
  fetchUserscript,
  listExtensions,
  removeExtension,
  searchExtensions,
  toggleExtension,
  type ExtensionItem,
  type ScriptHit,
} from "./lib/extensions";
import {
  addHistoryRequest,
  consumeHistoryRequest,
  hasHistoryRequest,
  isSameDocument,
  isTrackableUrl,
  type HistoryRequest,
} from "./lib/location";
import { SLEEP_SWEEP_MS, backgroundFor, shouldHibernate, normalizeTabRamLimit, effectiveTabRamLimit, exceedsTabRamLimit, prioritizeRamMetrics } from "./lib/memory";
import { isVerticalTabBar } from "./lib/layout";
import { setOverlay, useOverlayState } from "./lib/overlay";
import { isMobileShell } from "./lib/platform";
import {
  DEFAULT_STAGE,
  DEFAULT_BACKGROUND,
  normalizeBackground,
  normalizeStage,
} from "./lib/homeLayout";
import {
  acceptsStoredBackground,
  describeRecovery,
  takeRecoveryReport,
} from "./lib/backgroundMedia";
import { backgroundStore } from "./lib/mediaStore";
import {
  usePersistentFlag,
  usePersistentJson,
  usePersistentNumber,
  usePreferences,
} from "./lib/preferences";
import { fileNameOf, saveCleanPdf } from "./lib/reader";
import {
  AI_DEFAULT,
  clampPaneRect,
  computePaneRects,
  layoutWithAi,
  type PaneRect,
} from "./lib/split";
import { applyAppearance, cursorCss } from "./lib/appearance";
import {
  normalizeCustomShortcuts,
  type CustomShortcut,
} from "./lib/customShortcuts";
import { versionInfo } from "./lib/version";
import { internalUrl, pageForUrl, type InternalPageId } from "./lib/internal";
import {
  SHORTCUTS,
  customShortcut,
  cycleIndex,
  shortcutAction,
  tabIndexForAction,
  type ShortcutAction,
} from "./lib/shortcuts";
import { InternalPages, type InternalPageProps } from "./components/InternalPages";
import { cn, hostOf } from "./lib/utils";
import { nameFromInstallUrl } from "./lib/store";
import { SEARCH_ENGINES } from "./lib/smartUrl";
import { parseUserscript, scriptNameFromFile, scriptNameFromUrl } from "./lib/userscript";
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

/** Yapay zekâ yan panelinde açılan adres. */
const AI_URL = "https://duck.ai";

export default function App() {
  const {
    preferences,
    update,
    updateLayout,
    updateHome,
    updateAppearance,
    resetAppearance,
    resetAll,
    updateDoh,
  } = usePreferences();
  useEffect(() => {
    if (isTauriRuntime && (window as Window & { cracknostuShell?: { kind?: string } }).cracknostuShell?.kind === "electron") {
      void callCommand("shield_global_set", { enabled: preferences.blockTrackers }).catch(console.warn);
    }
  }, [preferences.blockTrackers]);
  const browser = useBrowser(preferences.engine);
  /**
   * Kompakt (telefon) düzen: Android kabuğu ya da 768 px altı pencere.
   * Tek sütun, üstte yalnız adres çubuğu, altta mobil gezinti çubuğu.
   */
  const compact = useCompactLayout();
  const updates = useUpdates();
  // Telefonda kenar çubuğu daraltılmış başlar; genişliği ekranı yemesin.
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentFlag(
    "cracknostu.sidebar.collapsed",
    isMobileShell,
  );
  const [section, setSection] = useState<PreferenceSection | null>(null);
  // Ayarlar açılınca gizlilik/güvenlik bölümü de aynı pencerede.
  const [libraryTab, setLibraryTab] = useState<LibraryTab | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  /** Ctrl+Shift+T yığını: en çok 25 kapatılmış sekme. */
  const closedTabs = useRef<{ url: string; title?: string }[]>([]);
  const [findOpen, setFindOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  /**
   * HTML5 tam ekran (video). `true` iken Chrome'daki gibi **tüm** arayüz
   * çubukları (kenar çubuğu, sekme şeridi, araç çubuğu) gizlenir ve sayfa
   * pencereyi %100 doldurur. `ESC`/çıkış anında ana süreç `false` yayar.
   */
  const [htmlFullscreen, setHtmlFullscreen] = useState(false);
  const [seal, setSeal] = useState<SealStatus | null>(null);
  /* ---------- Dahili Tor ---------- */
  const [tor, setTor] = useState<TorStatus | null>(null);
  const [torBusy, setTorBusy] = useState(false);
  /** Bu pencere Brave tarzı izole Tor özel penceresi mi? */
  const [torWindow, setTorWindow] = useState(false);
  const [torWindowPort, setTorWindowPort] = useState<number | null>(null);
  const [torWindowActive, setTorWindowActive] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(true);
  const [videoExitPending, setVideoExitPending] = useState<{ label: string; run: () => void; newTabUrl?: string } | null>(null);
  const [splitPickerOpen, setSplitPickerOpen] = useState(false);
  const [pendingPassword, setPendingPassword] = useState<{ origin: string; username: string; password: string } | null>(null);
  const [floatingTab, setFloatingTab] = useState<{ id: string; title: string; url: string } | null>(null);
  const [sidebarAuto, setSidebarAuto] = usePersistentFlag("cracknostu.sidebar.auto", false);
  const [sidebarHover, setSidebarHover] = useState(false);

  const { layout, appearance } = preferences;

  /* ---------- Ana sayfa sahnesi: konumlar + canlı arka plan ---------- */
  const [homeStage, setHomeStage] = usePersistentJson(
    "cracknostu.home.stage.v1",
    DEFAULT_STAGE,
    normalizeStage,
  );
  const [homeBackground, setHomeBackground] = usePersistentJson(
    "cracknostu.home.background.v1",
    DEFAULT_BACKGROUND,
    normalizeBackground,
    // Donma koruması: 2 MB üstü / base64 gömülü kayıt açılışta silinir.
    { accepts: acceptsStoredBackground },
  );
  /* ---------- Yeni Sekme: kullanıcı kısayolları (5 hazır + özel) ---------- */
  const [customShortcuts, setCustomShortcuts] = usePersistentJson<CustomShortcut[]>(
    "cracknostu.home.shortcuts.v1",
    [],
    normalizeCustomShortcuts,
  );

  const updateBackground = useCallback(
    (patch: Partial<typeof homeBackground>) =>
      setHomeBackground((current) => normalizeBackground({ ...current, ...patch })),
    [setHomeBackground],
  );

  /* ---------- Canlı görünüm (50+ ayar, anında) ---------- */
  useEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);

  /**
   * İmleç galerilerindeki "⚡ Cracknostu İmleci Yap" düğmesi: ana süreç
   * indirmeyi doğrulayıp `auto: true` ile yayınlar; kullanıcı ayrıca
   * "İndirileni uygula" demeden imleç anında aktif olur.
   */
  useEffect(
    () =>
      onCursorDownload((item) => {
        if (!item.auto) return;
        updateAppearance({ cursorFile: item.dataUrl, cursorName: item.name, cursorRoles: {}, cursorAnimations: {} });
      }),
    [updateAppearance],
  );

  /**
   * Görünüm stüdyosundaki **sekme konumu** gerçek yerleşimi sürer.
   * `top | bottom | left | right` → `layout.tabBar` (Tauri/Electron aynı).
   */
  useEffect(() => {
    if (appearance.tabPosition && appearance.tabPosition !== layout.tabBar) {
      updateLayout({ tabBar: appearance.tabPosition });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appearance.tabPosition]);

  /* ---------- Kasa durumu ---------- */
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultEntries, setVaultEntries] = useState<VaultEntry[]>([]);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTimer = useRef<number | null>(null);

  /* ---------- Element zapper ---------- */
  const [zapperSite, setZapperSite] = useState("");
  const [zapperRules, setZapperRules] = useState<ZapRule[]>([]);
  const [zapperArmed, setZapperArmed] = useState(false);
  const [zapperBusy, setZapperBusy] = useState(false);
  const [zapperPending, setZapperPending] = useState<string | null>(null);
  /** Seçim modunun hangi sekmeye ait olduğu (sekme değişince kapatılır). */
  const zapperLabel = useRef<string | null>(null);

  /* ---------- Temiz PDF ---------- */
  const [savingPdf, setSavingPdf] = useState(false);

  /* ---------- Yapay zekâ yan paneli (Duck.ai) ---------- */
  const [aiOpen, setAiOpen] = useState(false);
  const [aiWidth, setAiWidth] = usePersistentNumber("cracknostu.ai.width", AI_DEFAULT);
  /** Panelin alt webview etiketi (oturum başına benzersiz). */
  const aiLabel = useMemo(() => `ai-${Math.random().toString(36).slice(2, 8)}`, []);

  /* ---------- Eklentiler ---------- */
  const [extensions, setExtensions] = useState<ExtensionItem[]>([]);
  const [extensionsBusy, setExtensionsBusy] = useState(false);
  /** Sayfa üstü “Eklenti Köprüsü” şeridi: kapatılan hedefler (adres bazlı). */
  const [bridgeDismissed, setBridgeDismissed] = useState<string[]>([]);
  /** Ortak oturum paneli açık mı? */
  const [coBrowseOpen, setCoBrowseOpen] = useState(false);
  const [tabStatusOpen, setTabStatusOpen] = useState(false);
  const [tabRamLimit, setTabRamLimit] = useState(() => {
    try { return normalizeTabRamLimit(window.localStorage.getItem("cracknostu.tab-ram-limit")); }
    catch { return 0; }
  });
  const [tabRamOverrides, setTabRamOverrides] = useState<Record<string, number>>({});
  const [ramSlept, setRamSlept] = useState<Record<string, boolean>>({});
  const ramSleepInFlight = useRef(new Set<string>());
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [bridgeError, setBridgeError] = useState<string | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);
  const rect = useContentRect(contentRef);

  /**
   * Açık katmanlar (menü/popover/modal).
   *
   * Electron'da saydam arayüz görünümü üste alınır; sayfanın dikdörtgeni,
   * görünürlüğü ve çalışan oynatıcısı değişmez.
   */
  const overlay = useOverlayState();

  // Ayarlar penceresi tam ekran bir modaldır: açıkken alt webview gizlenir.
  useEffect(() => {
    setOverlay("preferences", section !== null);
    return () => setOverlay("preferences", false);
  }, [section]);

  /** Rust tarafına en son gönderilen adres — gereksiz yeniden yüklemeyi önler. */
  const renderedUrl = useRef<Record<string, string>>({});
  /**
   * Aynı belge içinde başlatılan geri/ileri isteği (zaman damgası).
   *
   * Belge değiştiren geri/ileri gezintilerinde `on_page_load` yeni adresi
   * bildirir; bu damga olmadan o adres **yeni** bir geçmiş girdisi sanılıp
   * geçmiş şişerdi. 4 sn'den eski damgalar yok sayılır.
   */
  const historyRequest = useRef<Record<string, HistoryRequest>>({});
  /**
   * Sürmekte olan belge yüklemesi (yönlendirme tespiti).
   *
   * Sunucu yönlendirmeleri (`http://` → `https://`, `youtube.com` →
   * `www.youtube.com`) Chrome'da olduğu gibi **yeni girdi açmaz**, mevcut
   * girdiyi değiştirir.
   */
  const pendingNav = useRef<Record<string, { url: string; at: number }>>({});
  /**
   * Etiket → sekmenin **arka plana geçtiği** an.
   *
   * Akıllı RAM Tasarrufu bu süreyi kullanır: 5 dakikadan uzun süre görünmeyen
   * sekmenin webview'i kapatılır (hafif uyku).
   */
  const backgroundSince = useRef<Record<string, number>>({});
  /** Özdeş yerleşim, ne kadar zaman geçerse geçsin IPC'ye tekrar yazılmaz. */
  const lastSync = useRef("");
  const lastActiveLayout = useRef<string | null>(null);
  /**
   * Webview'in yeniden kurulması gerektiğinde artırılır. Panel eşitlemesi bu
   * sayaca bağlıdır; böylece sekme durumu değişmese bile alt webview anında
   * yeniden oluşturulur (ör. uyku isteği tam sekme değişirken tamamlandıysa).
   */
  const [wakeNonce, setWakeNonce] = useState(0);
  const bumpWake = useCallback(() => {
    lastSync.current = "";
    setWakeNonce((value) => value + 1);
  }, []);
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
    replaceUrl,
    syncUrl,
    sleepTab,
    wakeTab,
    setLoading,
    setTitle,
  } = browser;
  useEffect(() => { refreshCursorCatalog(); }, []);
  const activeLabel = activeTab.label;
  const activeUrl = activeTab.url;
  /**
   * Özel/galeri imleci yalnız arayüzde kalmaz: açık web sayfalarına da
   * `insertCSS` ile yazılır. Sekme sayısı veya adresi değişince tazelenir;
   * yeni açılan sekme ve gezinmeler imleci kaybetmez.
   */
  useEffect(() => {
    const css = cursorCss(appearance);
    void applyPageCursor(css === "auto" ? null : css, appearance.cursorRoles, appearance.cursorAnimations).catch(() => {
      /* masaüstü dışında sessizce geç */
    });
  }, [
    appearance.cursorStyle,
    appearance.cursorSize,
    appearance.cursorFile,
    appearance.cursorUrl,
    appearance.cursorRoles,
    appearance.cursorAnimations,
    browser.tabs.map((tab) => `${tab.label}:${tab.url ?? ""}`).join("|"),
    activeUrl,
  ]);
  /**
   * Dahili sayfa (`cracknostu://…`, `chrome://…`) kimliği.
   *
   * Yerleşim senkronizasyonundan **önce** tanımlanır: native katman görünürlüğü
   * bu değere bağlıdır (dahili sayfalarda hiçbir `WebContentsView` görünmez).
   */
  const internalId: InternalPageId | null = activeUrl ? (pageForUrl(activeUrl)?.id ?? null) : null;
  const internalActive = internalId !== null;
  // Chrome Web Store / GreasyFork sayfası açıksa yapboz düğmesi vurgulanır.
  const extensionBridge = useMemo(() => bridgeTarget(activeUrl ?? ""), [activeUrl]);

  const offline = isVaultUrl(activeUrl);

  /* ---------- Yer imleri: yıldız + kompakt çubuk ---------- */
  const bookmarksReady = Boolean(seal?.ready && !seal.locked && isTauriRuntime);
  const bookmarks = useBookmarks(bookmarksReady);
  const [bookmarksBar, setBookmarksBar] = usePersistentFlag("cracknostu.bookmarksBar", true);
  const activeBookmark = activeUrl ? bookmarks.byUrl.get(activeUrl) : undefined;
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

  /* ---------- Arka plan kurtarma ---------- */
  // Açılışta bozuk (2 MB üstü ya da base64 gömülü) arka plan kaydı silindiyse
  // kullanıcıya söylenir ve IndexedDB'de kalan şişkin blob da temizlenir.
  useEffect(() => {
    const problem = takeRecoveryReport();
    if (!problem) return;
    void backgroundStore.clear();
    notify(describeRecovery(problem), "info");
  }, [notify]);

  /* ---------- Canlı sayfa düzenleyici (varsayılan KAPALI) ---------- */
  const [editorActive, setEditorActive] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorStatusState, setEditorStatusState] = useState<EditorStatus | null>(null);
  const editorTab = useRef<string | null>(null);

  const toggleEditor = useCallback(async () => {
    if (isMobileShell) {
      notify("Canlı sayfa düzenleyici mobil kabukta kullanılamaz", "error");
      return;
    }
    if (!isTauriRuntime) {
      notify("Canlı sayfa düzenleyici yalnızca masaüstü uygulamasında çalışır", "error");
      return;
    }
    if (!activeUrl || offline) {
      notify("Önce bir site açın", "error");
      return;
    }

    if (editorActive) {
      const label = editorTab.current ?? activeLabel;
      editorTab.current = null;
      setEditorActive(false);
      setEditorStatusState(null);
      await editorClose(label);
      notify("Sayfa düzenleme kapatıldı");
      return;
    }

    setEditorBusy(true);
    const status = await editorOpen(activeLabel);
    setEditorBusy(false);

    if (!status) {
      notify("Düzenleyici bu sayfada açılamadı", "error");
      return;
    }

    editorTab.current = activeLabel;
    setEditorStatusState(status);
    setEditorActive(true);
    notify("Canlı Sayfa Düzenleyici açık · kaydetmek için sayfadaki araç çubuğunu kullanın");
  }, [activeLabel, activeUrl, editorActive, notify, offline]);

  // Sekme değişirse düzenleme modu eski sekmede açık kalmasın.
  useEffect(() => {
    if (!editorActive) return;
    if (editorTab.current && editorTab.current !== activeLabel) {
      const previous = editorTab.current;
      editorTab.current = null;
      setEditorActive(false);
      setEditorStatusState(null);
      void editorClose(previous);
    }
  }, [activeLabel, editorActive]);

  // Açıkken durum yoklanır; sayfadaki “Kaydet”/“Sıfırla” istekleri burada
  // gerçek işleme dönüşür.
  useEffect(() => {
    if (!editorActive) return;

    let stopped = false;
    let inFlight = false;
    // İlk yoklamalar betiğin hazır olmasını bekler; erken kapanmayı önler.
    let polls = 0;

    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      polls += 1;
      try {
        const status = await editorStatus(activeLabel);
        if (stopped || !status) return;

        if (status.saveRequested) {
          const saved = await editorSave(activeLabel);
          if (stopped) return;
          if (saved) {
            setEditorStatusState(saved);
            notify(saved.message || "Sayfa düzenlemesi kaydedildi");
          } else {
            notify("Düzenleme kaydedilemedi", "error");
          }
          return;
        }

        if (status.resetRequested) {
          const reset = await editorReset(activeLabel);
          if (stopped) return;
          if (reset) {
            setEditorStatusState(reset);
            notify(reset.message || "Sayfa orijinaline döndürüldü");
          }
          return;
        }

        // Sayfa yenilendi/gezindi ve betik durumu sıfırlandıysa mod kapanır.
        if (!status.active && polls > 2) {
          editorTab.current = null;
          setEditorActive(false);
          setEditorStatusState(null);
          return;
        }

        setEditorStatusState(status);
      } finally {
        inFlight = false;
      }
    };

    const timer = window.setInterval(() => void tick(), 1200);
    void tick();
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [activeLabel, editorActive, notify]);

  /* ---------- Element zapper akışı ---------- */
  const startZapper = useCallback(async () => {
    if (!isTauriRuntime) {
      notify("Element zapper yalnızca masaüstü uygulamasında çalışır", "error");
      return;
    }
    if (!activeUrl || offline) {
      notify("Önce bir sayfa açın", "error");
      return;
    }

    setZapperBusy(true);
    const state = await zapperArm(activeLabel);
    setZapperBusy(false);

    if (!state) {
      notify("Zapper bu sayfada açılamadı", "error");
      return;
    }

    setZapperSite(state.site);
    setZapperRules(state.rules);
    zapperLabel.current = activeLabel;
    setZapperArmed(true);
  }, [activeLabel, activeUrl, notify, offline]);

  const stopZapper = useCallback(async () => {
    const label = zapperLabel.current ?? activeLabel;
    zapperLabel.current = null;
    setZapperArmed(false);
    await zapperDisarm(label);
  }, [activeLabel]);

  // Sekme değişirse seçim modu eski sekmede açık kalmasın.
  useEffect(() => {
    if (!zapperArmed) return;
    if (zapperLabel.current && zapperLabel.current !== activeLabel) {
      void zapperDisarm(zapperLabel.current);
      zapperLabel.current = null;
      setZapperArmed(false);
    }
  }, [activeLabel, zapperArmed]);

  // Seçim modu açıkken sayfa düzenli aralıklarla yoklanır; yeni seçimler
  // alan adı bazında kalıcı kural olarak yazılır.
  useEffect(() => {
    if (!zapperArmed) return;

    let stopped = false;
    let inFlight = false;

    const tick = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const state = await zapperPoll(activeLabel);
        if (stopped || !state) return;

        setZapperSite(state.site);
        setZapperRules(state.rules);

        if (state.saved.length > 0) {
          notify(
            `${state.saved.length} kutu kalıcı olarak gizlendi · bu sitede ${state.rules.length} kural`,
          );
        }
        if (!state.armed) setZapperArmed(false);
      } finally {
        inFlight = false;
      }
    };

    const timer = window.setInterval(() => void tick(), 750);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [activeLabel, notify, zapperArmed]);

  // Sekme/adres değiştiğinde bu alan adının kayıtlı kuralları tazelenir.
  useEffect(() => {
    if (!isTauriRuntime || zapperArmed) return;

    let cancelled = false;
    void (async () => {
      const state = await zapperPoll(activeLabel);
      if (cancelled || !state) return;
      setZapperSite(state.site);
      setZapperRules(state.rules);
    })();

    return () => {
      cancelled = true;
    };
  }, [activeLabel, activeUrl, zapperArmed]);

  const forgetZapperRule = useCallback(
    async (selector: string) => {
      setZapperPending(selector);
      const removed = await zapperForget(zapperSite, selector);
      setZapperPending(null);

      if (!removed) {
        notify("Kural geri alınamadı", "error");
        return;
      }
      setZapperRules((previous) => previous.filter((rule) => rule.selector !== selector));
      notify("Kural geri alındı · sayfa yenilenince kutu geri gelir");
    },
    [notify, zapperSite],
  );

  const clearZapperRules = useCallback(async () => {
    const removed = await zapperClear(zapperSite);
    setZapperRules([]);
    notify(
      removed > 0
        ? `${removed} kural silindi · sayfayı yenileyince kutular geri gelir`
        : "Silinecek kural yok",
    );
  }, [notify, zapperSite]);

  /* ---------- Eklentiler ---------- */
  useEffect(() => {
    void (async () => {
      setExtensions(await listExtensions());
    })();
  }, []);

  /** Listeyi günceller ve açık sayfaya hemen uygular (yenileme beklemeden). */
  const syncExtensions = useCallback(
    async (next: ExtensionItem[]) => {
      setExtensions(next);
      if (activeUrl && !offline) await applyExtensions(activeLabel, activeUrl);
    },
    [activeLabel, activeUrl, offline],
  );

  const handleToggleExtension = useCallback(
    (id: string, enabled: boolean) => {
      void (async () => {
        setExtensionsBusy(true);
        try {
          await syncExtensions(await toggleExtension(id, enabled));
        } catch (error) {
          notify(error instanceof Error ? error.message : "Eklenti değiştirilemedi", "error");
        } finally {
          setExtensionsBusy(false);
        }
      })();
    },
    [notify, syncExtensions],
  );

  /**
   * Bir userscript adresini indirir, ayrıştırır, kurar ve **hemen etkinleştirir**.
   *
   * Mağaza paneli hem yapıştırılan adres hem de arama sonucu için bu yolu
   * kullanır; hata panelde gösterilebilsin diye yeniden fırlatılır.
   */
  const installExtensionFromUrl = useCallback(
    async (url: string, fallbackName: string) => {
      if (!url.trim()) throw new Error("Betik adresi boş");
      setExtensionsBusy(true);
      try {
        const code = await fetchUserscript(url);
        const meta = parseUserscript(code, fallbackName.trim() || scriptNameFromUrl(url));
        await syncExtensions(
          await addExtension({
            name: meta.name,
            matches: meta.matches,
            code,
            origin: url,
          }),
        );
        notify(`${meta.name} kuruldu ve etkinleştirildi`);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Betik kurulamadı";
        notify(message, "error");
        throw error instanceof Error ? error : new Error(message);
      } finally {
        setExtensionsBusy(false);
      }
    },
    [notify, syncExtensions],
  );

  /** Mağaza: yapıştırılan adres (GreasyFork sayfası, OpenUserJS, GitHub, .js). */
  const handleInstallExtensionUrl = useCallback(
    (url: string, name: string) =>
      installExtensionFromUrl(url, name || nameFromInstallUrl(url)),
    [installExtensionFromUrl],
  );

  /** Mağaza: GreasyFork araması (ağ erişimi Rust üzerinden). */
  const handleSearchExtensions = useCallback(
    (query: string) => searchExtensions(query, 8),
    [],
  );

  /** Mağaza: arama sonucunu tek tıkla kur. */
  const handleInstallExtensionHit = useCallback(
    (hit: ScriptHit) => installExtensionFromUrl(hit.codeUrl || hit.url, hit.name),
    [installExtensionFromUrl],
  );

  /**
   * Açık sayfadaki eklentiyi kur.
   *
   * - GreasyFork/OpenUserJS/.js sayfası → betik doğrudan kurulur.
   * - Chrome Web Store eklentisi → adından GreasyFork karşılığı aranır,
   *   `pickBestHit` en yakın **çalışan** betiği seçer; alakasız sonuç kurulmaz.
   */
  const handleInstallExtensionFromPage = useCallback(async () => {
    const target = extensionBridge;
    if (!target) return;

    if (target.kind === "userscript") {
      await installExtensionFromUrl(target.installUrl, target.name);
      return;
    }

    const hits = await searchExtensions(target.query, 8);
    const best = pickBestHit(hits, target);
    if (!best) {
      const message = `“${target.name}” için GreasyFork'ta eşdeğer betik bulunamadı`;
      notify(message, "error");
      throw new Error(message);
    }
    await installExtensionFromUrl(best.codeUrl || best.url, best.name);
  }, [extensionBridge, installExtensionFromUrl, notify]);

  /**
   * Sayfa üstü köprü şeridi: açık eklenti sayfasındaki eşdeğeri tek tıkla kur.
   *
   * Başarıda şerit o hedef için kapanır; hatada şeridin içinde kısa bir mesaj
   * kalır (sayfa engellenmez).
   */
  const handleInstallFromBridge = useCallback(async () => {
    if (!extensionBridge || bridgeBusy) return;
    if (!isTauriRuntime) {
      const message = "Eklenti kurulumu yalnızca masaüstü uygulamasında çalışır";
      setBridgeError(message);
      notify(message, "error");
      return;
    }

    setBridgeBusy(true);
    setBridgeError(null);
    try {
      await handleInstallExtensionFromPage();
      setBridgeDismissed((previous) =>
        previous.includes(bridgeKey(extensionBridge))
          ? previous
          : [...previous, bridgeKey(extensionBridge)],
      );
    } catch (error) {
      setBridgeError(error instanceof Error ? error.message : "Kurulum başarısız oldu");
    } finally {
      setBridgeBusy(false);
    }
  }, [bridgeBusy, extensionBridge, handleInstallExtensionFromPage, notify]);

  /** Adres değişince şerit hatası sıfırlanır (yeni sayfa, yeni hedef). */
  useEffect(() => {
    setBridgeError(null);
  }, [activeUrl]);

  /** Popüler kart: GreasyFork'ta ara, en yakın betiği kur ve etkinleştir. */
  const handleQuickInstallExtension = useCallback(
    async (card: PopularCard) => {
      const hits = await searchExtensions(card.query, 8);
      const best = pickBestHit(hits, card);
      if (!best) {
        const message = `“${card.name}” için GreasyFork'ta betik bulunamadı`;
        notify(message, "error");
        throw new Error(message);
      }
      await installExtensionFromUrl(best.codeUrl || best.url, best.name);
    },
    [installExtensionFromUrl, notify],
  );

  /** Mağaza: Chrome Web Store / GreasyFork bağlantısını yeni sekmede aç. */
  const handleOpenExtensionLink = useCallback(
    (url: string) => {
      setVaultOpen(false);
      newTab(url);
    },
    [newTab],
  );

  const handleAddExtensionFromFile = useCallback(
    (file: File) => {
      void (async () => {
        setExtensionsBusy(true);
        try {
          const code = await file.text();
          const meta = parseUserscript(code, scriptNameFromFile(file.name));
          await syncExtensions(
            await addExtension({
              name: meta.name,
              matches: meta.matches,
              code,
              origin: file.name,
            }),
          );
          notify(`${meta.name} eklendi`);
        } catch (error) {
          notify(error instanceof Error ? error.message : "Dosya okunamadı", "error");
        } finally {
          setExtensionsBusy(false);
        }
      })();
    },
    [notify, syncExtensions],
  );

  const handleRemoveExtension = useCallback(
    (id: string) => {
      void (async () => {
        setExtensionsBusy(true);
        try {
          await syncExtensions(await removeExtension(id));
          notify("Betik silindi");
        } catch (error) {
          notify(error instanceof Error ? error.message : "Betik silinemedi", "error");
        } finally {
          setExtensionsBusy(false);
        }
      })();
    },
    [notify, syncExtensions],
  );

  const handleCopyAddress = useCallback(async () => {
    if (!activeUrl) {
      notify("Kopyalanacak adres yok", "error");
      return;
    }
    try {
      await navigator.clipboard.writeText(activeUrl);
      notify("Adres kopyalandı");
    } catch {
      notify("Adres kopyalanamadı", "error");
    }
  }, [activeUrl, notify]);

  /* ---------- Temiz PDF ---------- */
  const handleCleanPdf = useCallback(async () => {
    if (!isTauriRuntime) {
      notify("Temiz PDF yalnızca masaüstü uygulamasında çalışır", "error");
      return;
    }
    if (!activeUrl || offline) {
      notify("Önce bir sayfa açın", "error");
      return;
    }

    setSavingPdf(true);
    try {
      const saved = await saveCleanPdf(activeLabel);
      notify(`Temiz PDF kaydedildi: ${fileNameOf(saved.path)}`);
    } catch (error) {
      // Rust komutları düz metin hata döndürür; ikisini de göster.
      const message =
        typeof error === "string"
          ? error
          : error instanceof Error
            ? error.message
            : "PDF oluşturulamadı";
      notify(message, "error");
    } finally {
      setSavingPdf(false);
    }
  }, [activeLabel, activeUrl, notify, offline]);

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

  /* ---------- Pencere kimliği / ayrı pencereden gelen sekme ---------- */
  useEffect(() => {
    if (!isTauriRuntime) return;
    void windowBoot().then((boot) => {
      if (!boot) return;
      setTorWindow(Boolean(boot.torWindow));
      setTorWindowPort(boot.torPort ?? null);
      setTorWindowActive(Boolean(boot.torActive));
      if (boot.detached && boot.initialUrl) newTab(boot.initialUrl);
    });
  }, [newTab]);

  // Tor özel penceresi koyu mor temaya geçer (CSS değişkenleri).
  useEffect(() => {
    const root = document.documentElement;
    if (torWindow) root.dataset.torWindow = "true";
    else delete root.dataset.torWindow;
    return () => {
      delete root.dataset.torWindow;
    };
  }, [torWindow]);

  // Tor penceresi açıkken Tor bağlantısını canlı izle. Tor yoksa veya
  // koparsa pencere **doğrudan internete düşmez**: ana süreç proxy'yi
  // erişilemeyen SOCKS5'e kilitler, burada da engel ekranı gösterilir.
  const torWasActive = useRef(false);
  useEffect(() => {
    if (!isTauriRuntime || !torWindow) return;
    let cancelled = false;
    torWasActive.current = torWindowActive;
    const attempt = async () => {
      const result = await connectTorWindow();
      if (cancelled || !result) return;
      setTorWindowActive(result.active);
      setTorWindowPort(result.active ? result.port ?? null : null);
      if (result.active && !torWasActive.current) notify("Tor ağına bağlandı");
      if (!result.active && torWasActive.current) notify("Tor bağlantısı koptu — trafik durduruldu", "error");
      torWasActive.current = result.active;
    };
    void attempt();
    const timer = window.setInterval(() => void attempt(), 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // Durum değişimi interval'i sıfırlamaz; yalnız pencere kimliği izlenir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTauriRuntime, notify, torWindow]);

  /* ---------- Web bağlantısından gelen adres devri ---------- */
  useEffect(() => {
    if (isTauriRuntime || !window.location.hash.startsWith("#open=")) return;
    const url = parseWebIntegrationHash(window.location.hash);
    // Remove the request even when invalid or declined, so reload cannot repeat it.
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
    if (url && window.confirm(`Başka bir sayfa bu adresi açmak istiyor:\n\n${url}\n\nYeni sekmede açılsın mı?`)) newTab(url);
  }, [newTab]);

  /* ---------- Başka bir mobil uygulamadan gelen adres devri ---------- */
  useEffect(() => {
    if (!isTauriRuntime || (window as Window & { cracknostuShell?: { kind?: string } }).cracknostuShell?.kind === "electron") return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    // The scheme can be invoked by any app or website: never open without consent.
    void (async () => {
      try {
        const api = await import("@tauri-apps/plugin-deep-link");
        const dispose = await listenForIntegration(api, (url) => {
          if (window.confirm(`Başka bir uygulama bu adresi açmak istiyor:\n\n${url}\n\nYeni sekmede açılsın mı?`)) newTab(url);
        }, () => cancelled);
        if (cancelled) dispose(); else unlisten = dispose;
      } catch (error) { if (!cancelled) console.warn("Uygulama bağlantısı başlatılamadı", error); }
    })();
    return () => { cancelled = true; unlisten?.(); };
  }, [newTab]);

  /* ---------- Pencere birleştirme: gelen sekmeler ---------- */
  useEffect(() => {
    if (!isTauriRuntime) return;
    return onMergeTabs((urls) => {
      if (urls.length === 0) return;
      urls.forEach((url) => newTab(url));
      notify(`${urls.length} sekme bu pencereye taşındı`);
    });
  }, [newTab, notify]);

  /* ---------- Başka pencereden sürüklenip bırakılan sekme ---------- */
  useEffect(() => {
    if (!isTauriRuntime) return;
    return onAttachTab((payload) => {
      if (!payload.url) return;
      newTab(payload.url);
      notify("Sekme bu pencereye eklendi");
    });
  }, [newTab, notify]);

  /* ---------- Tor ağı durumu ---------- */
  useEffect(() => {
    if (!isTauriRuntime) return;
    void torStatus().then((value) => value && setTor(value));
    return onTorStatus((value) => setTor(value));
  }, []);

  /* ---------- Bu penceredeki sekmeleri Rust'a bildir ---------- */
  useEffect(() => {
    if (!isTauriRuntime) return;
    const urls = browser.tabs.map((tab) => tab.url).filter((url): url is string => Boolean(url));
    const timer = window.setTimeout(() => void reportWindowTabs(urls), 350);
    return () => window.clearTimeout(timer);
  }, [browser.tabs]);

  /* ---------- Tor komutları ---------- */
  const handleTorStart = useCallback(async () => {
    if (!isTauriRuntime) {
      notify("Tor yalnızca masaüstü uygulamasında kullanılabilir", "error");
      return;
    }
    setTorBusy(true);
    const next = await torStart();
    setTor(next);
    setTorBusy(false);
    notify(
      next?.active
        ? `Tor Ağı Aktif · SOCKS5 127.0.0.1:${next.port ?? 9050}`
        : next?.message || "Tor başlatılamadı. Tor Browser'ı kurup yeniden deneyin.",
      next?.active ? "info" : "error",
    );
  }, [notify]);

  const handleTorStop = useCallback(async () => {
    setTorBusy(true);
    const next = await torStop();
    setTor(next);
    setTorBusy(false);
    notify("Tor ağı kapatıldı");
  }, [notify]);

  const handleTorDownload = useCallback(() => {
    void openTorDownload();
    notify("Tor indirme sayfası açıldı");
  }, [notify]);

  /* ---------- Tauri olayları ---------- */
  const handleTabEvent = useCallback(
    (event: { label: string; kind: string; url: string; title: string; active?: boolean }) => {
      if (event.kind === "created") {
        if (!tabsRef.current.some((tab) => tab.label === event.label)) {
          renderedUrl.current[event.label] = event.url;
          newTab(event.url, event.title || undefined, { label: event.label, active: event.active !== false });
        }
        return;
      }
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
        case "closed":
          closeTab(tab.id);
          return;
        case "selected":
        case "focus":
          browser.activate(tab.id);
          return;
        case "navigate": {
          // Adres yalnızca geçerli bir http(s) adresi ise yazılır.
          if (!event.url || !isTrackableUrl(event.url)) break;
          if (isSameDocument(tab.url, event.url)) break;
          renderedUrl.current[event.label] = event.url;

          const now = Date.now();
          const request = historyRequest.current[event.label];
          const pending = pendingNav.current[event.label];

          if (hasHistoryRequest(request, now)) {
            // Geri/ileri ile gelinen belge: imleç taşınır, yeni girdi açılmaz.
            const remaining = consumeHistoryRequest(request, now);
            if (remaining) historyRequest.current[event.label] = remaining;
            else delete historyRequest.current[event.label];
            delete pendingNav.current[event.label];
            syncUrl(tab.id, event.url);
            break;
          }

          if (pending && now - pending.at < 15_000 && pending.url !== event.url) {
            // Yönlendirme zinciri: mevcut girdi yerinde güncellenir.
            pendingNav.current[event.label] = { url: event.url, at: now };
            replaceUrl(tab.id, event.url);
            break;
          }

          pendingNav.current[event.label] = { url: event.url, at: now };
          pageUrl(tab.id, event.url);
          break;
        }
        case "loading":
          setLoading(tab.id, true);
          break;
        case "loaded":
          delete pendingNav.current[event.label];
          setLoading(tab.id, false);
          break;
        case "title":
          setTitle(tab.id, event.title);
          break;
        default:
          break;
      }
    },
    [pageUrl, replaceUrl, syncUrl, setLoading, setTitle, newTab, closeTab, browser.activate, notify],
  );

  useEffect(() => onTabEvent(handleTabEvent), [handleTabEvent]);

  /* ---------- HTML5 tam ekran (video) ---------- */
  // Ana süreç pencereyi tam ekrana alırken bu olayı yayar; arayüz çubukları
  // gizlenir/geri gelir. Çıkışta (`ESC`) aynı olay `fullscreen: false` ile gelir.
  useEffect(
    () =>
      onHtmlFullscreen((event) => {
        setHtmlFullscreen(Boolean(event?.fullscreen));
      }),
    [],
  );

  /* ---------- Adres çubuğu ---------- */
  //
  // Sayfaya hiçbir betik enjekte edilmez. Adres çubuğu yalnızca Rust
  // tarafındaki yerleşik gezinme olaylarından beslenir:
  //   • `on_navigation` → ana çerçeve gezinmesi (reklam/izleme alan adları
  //     Rust tarafında süzülür),
  //   • `on_page_load`   → belge yüklemesi.
  // Aşağıdaki olay işleyicisi bu iki kaynağı da işler; ayrıca bir yoklama
  // (polling) döngüsü **yoktur**.

  /* ---------- Akıllı RAM Tasarrufu (arka plan sekmelerini uyut) ---------- */

  /** Görünür sekmeler: etkin sekme + bölünmüş görünümdeki paneller. */
  const visibleTabs = useMemo(
    () => (browser.panes.length > 0 ? browser.panes : [activeTab]),
    [browser.panes, activeTab],
  );

  // Arka plan süresi yalnızca görünmeyen sekmelerde işler.
  useEffect(() => {
    const stamp = Date.now();
    const visible = new Set(visibleTabs.map((tab) => tab.id));

    for (const tab of browser.tabs) {
      if (visible.has(tab.id)) {
        delete backgroundSince.current[tab.label];
      } else if (!backgroundSince.current[tab.label]) {
        backgroundSince.current[tab.label] = stamp;
      }
    }

    // Kapanan sekmelerin kaydı temizlenir.
    for (const label of Object.keys(backgroundSince.current)) {
      if (!browser.tabs.some((tab) => tab.label === label)) {
        delete backgroundSince.current[label];
      }
    }
  }, [browser.tabs, visibleTabs]);

  /**
   * Uygunluk taraması: 30 saniyede bir çalışır, **yalnızca** eşiği aşmış
   * arka plan sekmelerini uyutur. Ses/video oynatan sekme Rust tarafında
   * reddedilir (`tab_hibernate` → `false`) ve bir sonraki turda yeniden denenir.
   */
  useEffect(() => {
    if (!isTauriRuntime || !preferences.turbo.sleepTabs) return;
    const sleepAfter = preferences.turbo.sleepAfterMs;

    const sweep = () => {
      const stamp = Date.now();
      const visible = new Set(visibleTabs.map((tab) => tab.id));

      for (const tab of tabsRef.current) {
        const idle = backgroundFor(backgroundSince.current[tab.label], stamp);
        const sleepable = shouldHibernate(
          {
            url: tab.url,
            loading: tab.loading,
            sleeping: tab.sleeping,
            active: tab.id === activeTab.id,
            visible: visible.has(tab.id),
            backgroundFor: idle,
          },
          sleepAfter,
        );
        if (!sleepable) continue;

        // Durum yalnızca webview gerçekten kapandıysa "uyuyor" olur.
        void hibernateTab(tab.label).then((slept) => {
          if (!slept) return;
          delete renderedUrl.current[tab.label];
          delete historyRequest.current[tab.label];
          delete pendingNav.current[tab.label];
          sleepTab(tab.id);
          // Yarış koruması: webview kapatılırken sekme etkinleştiyse uyku
          // reddedilir; panel eşitlemesi yine de çalışıp webview'i kurmalı.
          bumpWake();
        });
      }
    };

    const timer = window.setInterval(sweep, SLEEP_SWEEP_MS);
    return () => window.clearInterval(timer);
  }, [
    activeTab.id,
    preferences.turbo.sleepAfterMs,
    preferences.turbo.sleepTabs,
    bumpWake,
    sleepTab,
    visibleTabs,
  ]);

  // Gerçek süreç ölçümü yalnızca sınır açıkken okunur; panelin açık olması gerekmez.
  const visibleTabIdsRef = useRef(new Set<string>());
  visibleTabIdsRef.current = new Set(visibleTabs.map((tab) => tab.id));
  useEffect(() => {
    if (!isTauriRuntime || (!tabRamLimit && !Object.values(tabRamOverrides).some((limit) => limit > 0))) return;
    let cancelled = false;
    let scanning = false;
    const sweep = async () => {
      if (scanning) return;
      scanning = true;
      try {
        const metrics = await tabMetrics();
        if (cancelled) return;
        // Shared renderer totals are approximate, not per-tab hard limits.
        // Prefer the oldest background tab and sleep at most one per process
        // per sweep before measuring again, rather than skipping shared PIDs.
        const handledPids = new Set<number>();
        const oldestFirst = prioritizeRamMetrics(metrics, backgroundSince.current);
        for (const metric of oldestFirst) {
          if (cancelled) break;
          if (metric.pid && handledPids.has(metric.pid)) continue;
          const tab = tabsRef.current.find((item) => item.label === metric.label);
          if (!tab || ramSleepInFlight.current.has(tab.label) || !exceedsTabRamLimit(effectiveTabRamLimit(tabRamLimit, tabRamOverrides, tab.id), {
            url: tab.url, loading: tab.loading, sleeping: tab.sleeping,
            active: tab.id === browser.activeId, visible: visibleTabIdsRef.current.has(tab.id),
          }, metric)) continue;
          ramSleepInFlight.current.add(tab.label);
          try {
            const slept = await hibernateTab(tab.label);
            if (!slept) continue;
            if (metric.pid) handledPids.add(metric.pid);
            delete renderedUrl.current[tab.label];
            delete historyRequest.current[tab.label];
            delete pendingNav.current[tab.label];
            sleepTab(tab.id);
            if (!visibleTabIdsRef.current.has(tab.id)) setRamSlept((previous) => ({ ...previous, [tab.label]: true }));
            bumpWake();
          } finally { ramSleepInFlight.current.delete(tab.label); }
        }
      } finally { scanning = false; }
    };
    void sweep();
    const timer = window.setInterval(() => void sweep(), 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [tabRamLimit, tabRamOverrides, browser.activeId, sleepTab, bumpWake]);

  useEffect(() => {
    setTabRamOverrides((previous) => {
      const next = Object.fromEntries(Object.entries(previous).filter(([id]) => browser.tabs.some((tab) => tab.id === id)));
      return Object.keys(next).length === Object.keys(previous).length ? previous : next;
    });
  }, [browser.tabs]);

  useEffect(() => {
    setRamSlept((previous) => {
      const next = Object.fromEntries(Object.entries(previous).filter(([label]) =>
        browser.tabs.some((tab) => tab.label === label && tab.sleeping)));
      return Object.keys(next).length === Object.keys(previous).length ? previous : next;
    });
  }, [browser.tabs]);

  /**
   * **Görünür hiçbir sekme uyuyamaz.**
   *
   * Etkin sekme ya da bölünmüş görünümdeki bir panel uykuya düşmüşse (ör.
   * uyku isteği ile sekme değişimi aynı anda olduysa) burada anında uyandırılır:
   * webview yeniden oluşturulur, sayfa kaldığı yerden açılır. Aksi hâlde
   * kullanıcı yer tutucu kartla karşılaşırdı.
   */
  useEffect(() => {
    const sleeping = visibleTabs.filter((tab) => tab.sleeping);
    if (sleeping.length === 0) return;
    for (const tab of sleeping) {
      delete renderedUrl.current[tab.label];
      delete historyRequest.current[tab.label];
      delete backgroundSince.current[tab.label];
      wakeTab(tab.id);
    }
    // Bekleme penceresi atlanır: webview hemen kurulur.
    bumpWake();
  }, [bumpWake, visibleTabs, wakeTab]);

  /* ---------- Akıllı Hızlandırma ve Bağlantı Kurtarma Motoru ---------- */
  // Ayarlar → Performans ve Ağ buradan yönetilir; kurtarma ekranı Rust'ın
  // `turbo-event` olaylarıyla beslenir (10 sn zaman aşımı / 5xx / DNS).
  const turbo = useTurbo({
    label: activeLabel,
    url: activeUrl,
    loading: activeTab.loading,
    stored: preferences.turbo,
    onSettings: (settings) => update("turbo", settings),
    onNotice: notify,
  });

  // Kurtarma ekranı açıkken sekme webview'i gizlenir.
  useEffect(() => {
    if (!turbo.recovery) return;
    setLoading(activeTab.id, false);
  }, [turbo.recovery, activeTab.id, setLoading]);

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

  /* ---------- Bölünmüş panel geometrisi ---------- */
  // Bölme yokken de tek panel vardır: aktif sekme.
  const paneTabs = browser.panes.length > 0 ? browser.panes : [activeTab];

  // Panel dışına tıklama / Escape ile kapat (araç çubuğu düğmesi hariç).
  useEffect(() => {
    if (!coBrowseOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest("[data-cobrowse-panel]") || target.closest("[data-cobrowse-toggle]") || target.closest("[data-friend-activity]")) return;
      setCoBrowseOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCoBrowseOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [coBrowseOpen]);

  /* ---------- Ortak oturum (WebRTC) ---------- */
  // İmleçler görünen sayfaların içine çizilir; uzaktan kontrol aktif sekmeye gider.
  const coBrowsePageLabels = useMemo(
    () => paneTabs.filter((tab) => Boolean(tab.url)).map((tab) => tab.label),
    [paneTabs],
  );
  const coBrowse = useCoBrowse({
    pageLabels: coBrowsePageLabels,
    actionLabel: activeUrl ? activeTab.label : "",
    notify,
  });

  // Yan panel açıksa ana içerik o kadar daralır; aynı hesap hem DOM hem
  // alt webview yerleşiminde kullanılır (iki taraf üst üste binmesin).
  //
  // Geometri **tek bir fonksiyonda** üretilir: hem React yerleşimi (DOM) hem de
  // `tab_sync` çağrısı bu fonksiyonu kullanır. Böylece ölçüm bir kare gecikse
  // bile iki katman aynı sonucu alır.
  const paneGeometry = useCallback(
    (area: { width: number; height: number }) => {
      const layout = layoutWithAi(
        { width: area.width, height: area.height },
        aiOpen && !isMobileShell ? aiWidth : null,
      );
      return {
        main: layout.main,
        panel: layout.panel,
        rects: computePaneRects(
          Math.max(1, paneTabs.length),
          browser.splitOrientation,
          browser.splitRatio,
          browser.splitRowRatio,
          layout.main,
        ),
      };
    },
    [
      aiOpen,
      aiWidth,
      paneTabs.length,
      browser.splitOrientation,
      browser.splitRatio,
      browser.splitRowRatio,
    ],
  );

  const geometry = useMemo(
    () => paneGeometry({ width: rect.width, height: rect.height }),
    [paneGeometry, rect.width, rect.height],
  );

  const aiLayout = geometry;
  const paneRects = geometry.rects;

  const paneSources = JSON.stringify(paneTabs.map(({ label, url }) => ({ label, url })));
  const shellScreen = vaultOpen || internalActive || !activeUrl || section !== null;
  useEffect(() => {
    const root = document.documentElement;
    if ((window as unknown as { cracknostuShell?: { kind?: string } }).cracknostuShell?.kind === "electron" && overlay.open && !shellScreen && !turbo.recovery) {
      root.dataset.nativeLiveOverlay = "true";
    } else delete root.dataset.nativeLiveOverlay;
    return () => { delete root.dataset.nativeLiveOverlay; };
  }, [overlay.open, shellScreen, turbo.recovery]);

  /* ---------- Sekme webview senkronizasyonu ---------- */
  /**
   * Alt webview'leri yerleştirir.
   *
   * Üç kural:
   *
   * 1. **Taze ölçüm.** Konum her çağrıda doğrudan DOM'dan okunur; React
   *    state'i bir kare gecikse bile alt webview doğru yere oturur.
   * 2. **Geometrik güvence.** Her panel `clampPaneRect` ile içerik alanına
   *    kırpılır; `y` hiçbir zaman içerik alanının üst kenarının (araç çubuğu +
   *    sekme şeridi + şeritlerin altı) üstüne çıkamaz → araç çubuğu örtülmez.
   * 3. **Anında + düzeltme.** İlk çağrı hemen yapılır (sekme değişiminde alt
   *    webview eski konumda bir kare bile görünmesin), 140 ms sonraki çağrı
   *    yazı tipi/şerit yüksekliği oturduktan sonra geometriyi tazeler.
   */
  useEffect(() => {
    if (!isTauriRuntime) return;
    if (rect.width < 2 || rect.height < 2) return;

    let cancelled = false;

    const run = () => {
      if (cancelled) return;

      // 1) Konum: her zaman taze (state'e güvenilmez).
      const live = readContentRect(contentRef.current) ?? rect;
      if (live.width < 2 || live.height < 2) return;

      /** Alt webview'lerin asla taşamayacağı alan. */
      const safeArea: PaneRect = {
        x: live.x,
        y: live.y,
        width: live.width,
        height: live.height,
      };
      // Ölçülen dikdörtgen **olduğu gibi** Rust'a gider: hiçbir pay eklenmez,
      // hiçbir yükseklik çıkarılmaz. Sayfa araç çubuğunun bittiği çizgiden
      // başlar ve pencerenin en altına kadar uzanır.
      const topInset = live.y;

      // 2) Geometri: canlı alanla yeniden üretilir (yalnızca bölünmüş ekran
      //    için; tek panelde sonuç tam olarak `live` dikdörtgenidir).
      const stage = paneGeometry({ width: live.width, height: live.height });
      const stagePanes = stage.rects;

      const activeChanged = lastActiveLayout.current !== activeLabel;
      const panes: PaneLayout[] = [];
      const sources = JSON.parse(paneSources) as { label: string; url: string | null }[];
      sources.forEach((tab, index) => {
        const paneRect = stagePanes[index];
        if (!paneRect || !tab.url) return;
        // Dahili sayfalar (cracknostu://, chrome://) React ile çizilir:
        // onlar için native WebContentsView **açılmaz**.
        if (pageForUrl(tab.url)) return;

        // 3) Güvenli alana kırp: araç çubuğunun üzerine binmek imkânsız.
        const placed = clampPaneRect(
          {
            x: safeArea.x + paneRect.x,
            y: safeArea.y + paneRect.y,
            width: paneRect.width,
            height: paneRect.height,
          },
          safeArea,
        );
        if (!placed) return;

        const navigate = renderedUrl.current[tab.label] !== tab.url;
        if (navigate) {
          renderedUrl.current[tab.label] = tab.url;
        }
        panes.push({ label: tab.label, url: tab.url, navigate, ...placed });
      });

      // Duck.ai yan paneli de gerçek bir alt webview olarak yerleştirilir.
      if (stage.panel && !htmlFullscreen) {
        const panelRect = stage.panel;
        const placed = clampPaneRect(
          {
            x: safeArea.x + panelRect.x,
            y: safeArea.y + panelRect.y,
            width: panelRect.width,
            height: panelRect.height,
          },
          safeArea,
        );
        if (placed) {
          panes.push({ label: aiLabel, url: AI_URL, navigate: false, ...placed });
        }
      }

      const request = {
        panes,
        visible: !shellScreen && !turbo.recovery,
        overlay: overlay.open,
        // A tab switch, new-tab screen or settings page must not pause background media.
        suspendMedia: false,
        active: activeLabel,
        // Yalnızca gerçek sekme seçimi odak ister; geometri, istatistik veya
        // Duck.ai güncellemesi focus/blur üretmez. Popup kapanışı da çalmaz.
        focus: activeChanged && !shellScreen ? activeLabel : null,
        topInset,
      };
      const signature = JSON.stringify({ ...request, focus: null, panes: panes.map(({ navigate: _navigate, ...pane }) => pane) });
      if (signature === lastSync.current) return;
      lastSync.current = signature;
      // Menü açıkken sekme değiştiyse odak menü kapanınca uygulanır.
      lastActiveLayout.current = overlay.open ? lastActiveLayout.current : activeLabel;

      void syncTab(request);
    };

    run();
    const timer = window.setTimeout(run, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    paneGeometry,
    paneSources,
    shellScreen,
    rect,
    overlay.open,
    vaultOpen,
    turbo.recovery,
    activeLabel,
    aiLabel,
    wakeNonce,
    htmlFullscreen,
    // Dahili sayfaya geçişte native katman gizlenir (React sayfası görünür).
    internalActive,
  ]);

  /* ---------- Eylemler ---------- */
  const handleCloseTab = useCallback(
    (id: string) => {
      const tab = tabsRef.current.find((item) => item.id === id);
      if (tab) {
        // Ctrl+Shift+T için son kapatılan sekmeler (en çok 25).
        closedTabs.current.push({ url: tab.url ?? "", title: tab.title });
        if (closedTabs.current.length > 25) closedTabs.current.shift();
        delete renderedUrl.current[tab.label];
        void closeTabWebview(tab.label);
      }
      closeTab(id);
    },
    [closeTab],
  );

  /** Uyuyan sekmeyi elle uyandırır (yenile / geri / ileri basıldığında). */
  const wakeActiveTab = useCallback(() => {
    delete renderedUrl.current[activeLabel];
    delete historyRequest.current[activeLabel];
    delete backgroundSince.current[activeLabel];
    wakeTab(activeTab.id);
    // Bekleme penceresi sıfırlanır: alt webview anında yeniden kurulur.
    bumpWake();
  }, [activeLabel, activeTab.id, bumpWake, wakeTab]);

  /**
   * Yenile: **doğrudan** aktif `WebContentsView`'un `webContents`'ine bağlanır.
   *
   * @param hard `true` → önbelleği atlayarak yenile (`Ctrl+Shift+R`).
   *
   * `hard` yalnızca gerçek `true` olduğunda önbelleksiz yenilenir; araç
   * çubuğu düğmesinden gelen tıklama olayı gibi **nesne** argümanlar sessizce
   * `false` sayılır. Böylece `Ctrl+R` ve `F5` her zaman yumuşak yenileme yapar.
   */
  const handleReload = useCallback(
    (hard: boolean | unknown = false) => {
      const ignoreCache = hard === true;
      if (!activeUrl) return;
      // Dahili sayfa React ile çizilir: yenilenecek bir webview yok.
      if (pageForUrl(activeUrl)) {
        notify("Dahili sayfa yenilendi");
        return;
      }
      // Uyuyan sekmede "yenile" = uyandır: sayfa zaten sıfırdan açılır.
      if (activeTab.sleeping) {
        wakeActiveTab();
        return;
      }
      // Önce gerçek sayfa yenilenir; arayüz durumu (dönen simge) hemen ardından
      // güncellenir. `reload()` tek başına yalnızca simgeyi döndürürdü.
      void reloadTabWebview(activeLabel, ignoreCache);
      reload();
    },
    [activeLabel, activeTab.sleeping, activeUrl, reload, wakeActiveTab],
  );

  /**
   * Geri (←): **webview'in kendi geçmişinde** gezinir.
   *
   * Eski davranış adresi yeniden yüklüyordu (SPA girdileri kayboluyordu).
   * Artık `history.back()` çağrılır; adres Rust'ın yerleşik gezinme
   * olaylarından (`on_navigation` / `on_page_load`) güncellenir. Webview yoksa
   * (tarayıcı önizlemesi veya kapalı sekme) yerel geçmişe düşülür.
   */
  const handleBack = useCallback(() => {
    // Dahili sayfalarda gezinme arayüz geçmişiyle yürür (webview yok).
    if (!activeUrl || !isTauriRuntime || pageForUrl(activeUrl)) {
      goBack();
      return;
    }
    // Webview kapalıysa (uykuda) önce sayfa geri getirilir.
    if (activeTab.sleeping) {
      wakeActiveTab();
      return;
    }
    historyRequest.current[activeLabel] = addHistoryRequest(
      historyRequest.current[activeLabel],
      Date.now(),
    );
    void tabHistory(activeLabel, "back").then((started) => {
      if (started) return;
      delete historyRequest.current[activeLabel];
      goBack();
    });
  }, [activeLabel, activeTab.sleeping, activeUrl, goBack, wakeActiveTab]);

  /** İleri (→): geri ile aynı mantık (`history.forward()`). */
  const handleForward = useCallback(() => {
    if (!activeUrl || !isTauriRuntime || pageForUrl(activeUrl)) {
      goForward();
      return;
    }
    if (activeTab.sleeping) {
      wakeActiveTab();
      return;
    }
    historyRequest.current[activeLabel] = addHistoryRequest(
      historyRequest.current[activeLabel],
      Date.now(),
    );
    void tabHistory(activeLabel, "forward").then((started) => {
      if (started) return;
      delete historyRequest.current[activeLabel];
      goForward();
    });
  }, [activeLabel, activeTab.sleeping, activeUrl, goForward, wakeActiveTab]);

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
    // Kabuk ana sayfası açık belgeyi değiştirmez: eski sekme/medya korunur.
    if (activeUrl) newTab();
    else goHome();
  }, [activeUrl, newTab, goHome]);

  /* ---------- Bölme / pencere eylemleri ---------- */
  const handleSplit = useCallback(
    (mode: Orientation | "grid" | "all" | "selected") => {
      setVaultOpen(false);
      if (mode === "selected") { setSplitPickerOpen(true); return; }
      if (mode === "all") {
        if (browser.tabs.length < 2) { notify("Bölmek için en az iki sekme gerekli", "error"); return; }
        browser.splitAll();
        return;
      }
      if (mode === "grid") {
        if (browser.tabs.length < 2) {
          notify("Izgara için en az iki sekme gerekli", "error");
          return;
        }
        browser.splitGrid();
        return;
      }
      if (browser.tabs.length < 2) {
        notify("Bölmek için ikinci bir sekme açın", "error");
        return;
      }
      browser.splitWith(browser.activeId, mode);
    },
    [browser, notify],
  );

  const handleTabMenuAction = useCallback(
    async (action: "split-v" | "split-h" | "grid" | "detach" | "close", id: string) => {
      if (action === "close") {
        handleCloseTab(id);
        return;
      }
      if (action === "split-v" || action === "split-h") {
        setVaultOpen(false);
        if (browser.tabs.length < 2) {
          notify("Bölmek için ikinci bir sekme açın", "error");
          return;
        }
        browser.splitWith(id, action === "split-v" ? "vertical" : "horizontal");
        return;
      }
      if (action === "grid") {
        setVaultOpen(false);
        if (browser.tabs.length < 2) {
          notify("Izgara için en az iki sekme gerekli", "error");
          return;
        }
        browser.splitGrid(id);
        return;
      }

      // Ayrı pencereye taşı
      const tab = tabsRef.current.find((item) => item.id === id);
      if (!tab?.url) {
        notify("Yalnızca açık bir sayfa yeni pencereye taşınabilir", "error");
        return;
      }
      const ok = await detachTabToWindow(tab.url, tab.title);
      if (!ok) {
        notify("Ayrı pencere yalnızca masaüstü uygulamasında açılır", "error");
        return;
      }
      handleCloseTab(id);
      notify(`Sekme ayrı pencerede açıldı: ${tab.title}`);
    },
    [browser, handleCloseTab, notify],
  );

  const handleMergeWindows = useCallback(async () => {
    if (!isTauriRuntime) {
      notify("Pencere birleştirme yalnızca masaüstü uygulamasında çalışır", "error");
      return;
    }
    const urls = await mergeAllWindows();
    if (urls.length === 0) {
      notify("Birleştirilecek ayrı pencere yok");
      return;
    }
    // Sekmeler `merge-tabs` olayıyla açılır; burada yalnızca bilgi verilir.
    notify(`${urls.length} sekme tek pencerede birleştirildi`);
  }, [notify]);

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

  /* ---------- Gizlilik motoru: mühür, ana parola, DoH ---------- */
  const refreshSeal = useCallback(async () => {
    const next = await sealStatus();
    setSeal(next);
    if (next?.master && next.locked) setLockOpen(true);
    else if (!next?.master) setLockOpen(false);
    return next ?? null;
  }, []);

  useEffect(() => {
    void refreshSeal();
  }, [refreshSeal]);

  const handleUnlock = useCallback(
    async (password: string) => {
      const next = await sealMasterUnlock(password);
      if (!next) return false;
      setSeal(next);
      setLockOpen(next.locked);
      if (!next.locked) notify(`Kasa açıldı · ${next.fingerprint}`);
      return !next.locked;
    },
    [notify],
  );

  const handleMasterSet = useCallback(
    async (password: string) => {
      const next = await sealMasterSet(password);
      if (!next) return false;
      setSeal(next);
      return true;
    },
    [],
  );

  const handleMasterClear = useCallback(async (password: string) => {
    const next = await sealMasterClear(password);
    if (!next) return false;
    setSeal(next);
    return true;
  }, []);

  const handleSealLock = useCallback(async () => {
    const next = await sealLock();
    if (next) {
      setSeal(next);
      setLockOpen(true);
    }
  }, []);

  const handleSelfTest = useCallback(async (): Promise<SealTest | null> => sealSelfTest(), []);

  const handleDohProbe = useCallback(
    async (server: string) => {
      const result = await probeDohEndpoint(server);
      if (!result) notify("DoH sondası yalnızca masaüstü uygulamasında çalışır", "error");
      return result;
    },
    [notify],
  );

  /* ---------- Sayfa içinde bul ---------- */
  const pageLabel = isTauriRuntime && activeUrl && !vaultOpen ? activeTab.label : null;

  const openFind = useCallback(() => {
    if (!pageLabel) {
      notify("Sayfa içinde arama için bir site açın", "error");
      return;
    }
    setFindOpen(true);
  }, [notify, pageLabel]);

  const closeFind = useCallback(() => {
    if (pageLabel && isTauriRuntime) void pageFindStop(pageLabel);
    setFindOpen(false);
  }, [pageLabel]);

  const handleFindSearch = useCallback(
    async (query: string) => (pageLabel ? pageFind(pageLabel, query) : null),
    [pageLabel],
  );

  const handleFindStep = useCallback(
    async (backward: boolean) => (pageLabel ? pageFindStep(pageLabel, backward) : null),
    [pageLabel],
  );

  /* ---------- Yakınlaştırma / tam ekran ---------- */
  const applyZoom = useCallback(
    async (scale: number) => {
      if (pageLabel) {
        const applied = await pageZoom(pageLabel, scale);
        setZoom(applied ?? scale);
        return;
      }
      setZoom(scale);
    },
    [pageLabel],
  );

  const zoomBy = useCallback(
    (direction: 1 | -1 | 0) => {
      if (direction === 0) {
        void applyZoom(1).then(() => notify("Yakınlaştırma sıfırlandı"));
        return;
      }
      const next = nextZoom(zoom, direction);
      void applyZoom(next).then(() => notify(`Yakınlaştırma ${zoomLabel(next)}`));
    },
    [applyZoom, notify, zoom],
  );

  const toggleFullscreen = useCallback(async () => {
    const target = !fullscreen;
    const applied = pageLabel ? await windowFullscreen(pageLabel, target) : target;
    setFullscreen(applied);
    notify(applied ? "Tam ekran" : "Tam ekrandan çıkıldı");
  }, [fullscreen, notify, pageLabel]);

  /* ---------- Pencereler, tarama verisi, kapanış ---------- */
  const handleNewWindow = useCallback(
    async (privateWindow: boolean, torWindowMode = false) => {
      const label = await windowNew(privateWindow, torWindowMode);
      if (!label) notify("Yeni pencere açılamadı (masaüstü gerekir)", "error");
    },
    [notify],
  );

  /** Brave tarzı: bağımsız, izole Tor özel penceresi. */
  const handleNewTorWindow = useCallback(
    () => handleNewWindow(false, true),
    [handleNewWindow],
  );

  const handleQuit = useCallback(async () => {
    await appQuit();
  }, []);

  const handleClearData = useCallback(
    async (targets: ClearTargets) => {
      let removed = 0;
      if (targets.history) removed += await sealClear("history");
      if (targets.downloads) removed += await sealClear("downloads");
      if (targets.cookies || targets.cache) {
        removed += await browserDataClear();
      }
      return removed;
    },
    [activeTab.label],
  );

  /* ---------- Kenar çubuğu kipi ---------- */
  const sidebarOff = layout.sidebar === "hidden";
  const sidebarMode: SidebarMode = sidebarOff ? "off" : sidebarAuto ? "auto" : "on";
  const changeSidebarMode = useCallback(
    (mode: SidebarMode) => {
      if (mode === "off") {
        updateLayout({ sidebar: "hidden" });
        return;
      }
      if (sidebarOff) updateLayout({ sidebar: layout.sidebar === "right" ? "right" : "left" });
      setSidebarAuto(mode === "auto");
    },
    [layout.sidebar, setSidebarAuto, sidebarOff, updateLayout],
  );

  /**
   * Dahili sayfayı açar.
   *
   * Chrome davranışı: mevcut sekme bir web sayfasıysa **yeni sekmede**, sekmeler
   * boş/dahili ise **aynı sekmede** açılır. Bölünmüş ekran varsa önce kaldırılır
   * (dahili sayfalar tek panelde tam sayfa çizilir).
   */
  const openInternal = useCallback(
    (id: InternalPageId, anchor?: string) => {
      const base = internalUrl(id);
      const url = anchor ? `${base}#${anchor}` : base;
      setVaultOpen(false);
      setSection(null);
      setLibraryTab(null);
      if (browser.panes.length > 1) browser.unsplit();
      // Açık web belgesi ayarlara giderken kaybolmaz/yüklenmez. Aynı sekmeye
      // dönünce bellekteki oynatıcı tam kaldığı yerde devam edebilir.
      if (browser.activeTab.url && !pageForUrl(browser.activeTab.url)) browser.newTab(url);
      else browser.navigate(url);
    },
    [browser],
  );

  const handleReopenTab = useCallback(() => {
    const last = closedTabs.current.pop();
    if (!last) {
      notify("Geri açılacak sekme yok");
      return;
    }
    handleNewTab(last.url || undefined);
  }, [handleNewTab, notify]);

  /**
   * `Ctrl+D` — mevcut sayfayı **şifreli yere işaretleri** koleksiyonuna ekler.
   *
   * Kayıt motoru `seal_put` üzerinden yazılır (AES-256-GCM, cihaza bağlı
   * anahtar). Sayfa yoksa kullanıcı bilgilendirilir; dahili sayfalar
   * işaretlenmez.
   */
  const handleQuickBookmark = useCallback(async () => {
    const tab = tabsRef.current.find((item) => item.id === browser.activeId);
    if (!tab?.url || pageForUrl(tab.url)) {
      notify("Yer imi için bir web sayfası açık olmalı", "error");
      return;
    }
    if (!bookmarksReady) {
      notify("Yer imleri için kasayı açın (masaüstü uygulaması)", "error");
      return;
    }
    const existing = bookmarks.byUrl.get(tab.url);
    if (existing) {
      const removed = await bookmarks.remove(existing.code);
      notify(removed ? "Yer imi kaldırıldı" : "Yer imi kaldırılamadı", removed ? "info" : "error");
      return;
    }
    const saved = await bookmarks.add(tab.url, tab.title || hostOf(tab.url) || tab.url);
    notify(saved ? "Sayfa yer imlerine eklendi" : "Yer imi eklenemedi", saved ? "info" : "error");
  }, [bookmarks, bookmarksReady, browser.activeId, notify]);

  /** Sürüklenen sekmeyi bırakma noktasına göre taşır (yeni pencere / hedef pencere). */
  const handleDropTab = useCallback(
    async (tab: { id: string; url: string | null; title: string }, point: { clientX: number; clientY: number }) => {
      if (!tab.url) {
        notify("Ana sayfa sekmesi taşınamaz", "error");
        return;
      }
      const result = await dropTabAt({
        url: tab.url,
        title: tab.title || hostOf(tab.url) || "",
        clientX: point.clientX,
        clientY: point.clientY,
      });
      if (!result.ok) {
        notify("Sekme taşınamadı", "error");
        return;
      }
      handleCloseTab(tab.id);
      notify(result.attached ? "Sekme diğer pencereye taşındı" : "Sekme yeni pencerede açıldı");
    },
    [handleCloseTab, notify],
  );

  /**
   * **Tüm standart tarayıcı kısayollarının** tek uygulama noktası.
   *
   * Hem arayüz odaktayken (`keydown`) hem de bir sayfa odaktayken (ana süreçten
   * gelen `shortcut` olayı) bu fonksiyon çağrılır; böylece davranış iki odak
   * durumunda birebir aynıdır.
   */
  const runShortcut = useCallback(
    (action: ShortcutAction) => {
      switch (action) {
        case "new-tab":
          handleNewTab();
          return;
        case "close-tab": {
          const current = tabsRef.current.find((item) => item.id === browser.activeId);
          if (current) handleCloseTab(current.id);
          return;
        }
        case "reopen-tab":
          handleReopenTab();
          return;
        case "next-tab":
        case "prev-tab": {
          const list = tabsRef.current;
          const index = list.findIndex((item) => item.id === browser.activeId);
          if (list.length < 2) return;
          const next = cycleIndex(index, list.length, action === "next-tab" ? 1 : -1);
          handleSelectTab(list[next].id);
          return;
        }
        case "tab-last": {
          const list = tabsRef.current;
          if (list.length === 0) return;
          handleSelectTab(list[list.length - 1].id);
          return;
        }
        case "focus-address":
          window.dispatchEvent(new Event("cracknostu:focus-address"));
          return;
        case "reload":
          handleReload(false);
          return;
        case "hard-reload":
          handleReload(true);
          return;
        case "back":
          handleBack();
          return;
        case "forward":
          handleForward();
          return;
        case "find":
          openFind();
          return;
        case "history":
          openInternal("history");
          return;
        case "downloads":
          openInternal("downloads");
          return;
        case "bookmark":
          void handleQuickBookmark();
          return;
        case "bookmarks-bar":
          setBookmarksBar((value) => !value);
          return;
        case "zoom-in":
          zoomBy(1);
          return;
        case "zoom-out":
          zoomBy(-1);
          return;
        case "zoom-reset":
          zoomBy(0);
          return;
        case "fullscreen":
          void toggleFullscreen();
          return;
        case "tor-window":
          void handleNewTorWindow();
          return;
        default: {
          const index = tabIndexForAction(action);
          if (index === null) return;
          const list = tabsRef.current;
          const target = index === 8 ? list[list.length - 1] : list[index];
          if (target) handleSelectTab(target.id);
        }
      }
    },
    [
      browser.activeId,
      handleBack,
      handleCloseTab,
      handleForward,
      handleNewTab,
      handleNewTorWindow,
      handleReopenTab,
      handleReload,
      handleSelectTab,
      openFind,
      openInternal,
      zoomBy,
      toggleFullscreen,
      handleQuickBookmark,
      setBookmarksBar,
    ],
  );

  /* ---------- Klavye kısayolları ---------- */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // 0) Uygulamaya özel (standart olmayan) kısayollar önce.
      const custom = customShortcut(event);
      if (custom) {
        switch (custom) {
          case "zapper":
            event.preventDefault();
            if (zapperArmed) void stopZapper();
            else void startZapper();
            return;
          case "editor":
            event.preventDefault();
            void toggleEditor();
            return;
          case "pdf":
            event.preventDefault();
            void handleCleanPdf();
            return;
          case "split":
            event.preventDefault();
            handleSplit("vertical");
            return;
          case "clear":
            event.preventDefault();
            setClearOpen(true);
            return;
          case "bookmarks":
            event.preventDefault();
            setLibraryTab("bookmarks");
            return;
          case "new-window":
            event.preventDefault();
            void handleNewWindow(false);
            return;
          case "private-window":
            event.preventDefault();
            void handleNewWindow(true);
            return;
          case "print":
            event.preventDefault();
            void handleCleanPdf();
            return;
          default:
            return;
        }
      }

      // 1) Standart tarayıcı kısayolları (tek tablo, iki odak durumu).
      const action = shortcutAction(event);
      if (action) {
        event.preventDefault();
        runShortcut(action);
        return;
      }

      // 2) Kapatma sırası: modal → kütüphane → veri → bul → kasa.
      if (event.key === "Escape") {
        if (section) setSection(null);
        else if (libraryTab) setLibraryTab(null);
        else if (clearOpen) setClearOpen(false);
        else if (findOpen) closeFind();
        else if (vaultOpen) setVaultOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    clearOpen,
    closeFind,
    findOpen,
    handleCleanPdf,
    handleNewWindow,
    handleSplit,
    libraryTab,
    runShortcut,
    section,
    startZapper,
    stopZapper,
    toggleEditor,
    vaultOpen,
    zapperArmed,
  ]);

  /**
   * **Sayfa odaktayken** gelen kısayollar.
   *
   * `WebContentsView` içindeki sayfa odağındayken `keydown` arayüze ulaşmaz;
   * ana süreç `before-input-event` ile yakalar ve `shortcut` olayı yollar.
   */
  useEffect(() => {
    return onEvent<{ action?: ShortcutAction }>("shortcut", (payload) => {
      if (payload?.action) runShortcut(payload.action);
    });
  }, [runShortcut]);

  /**
   * **Sağ tık menüsü** eylemleri.
   *
   * Menünün kendisi ana süreçte çizilir; yalnızca arayüz durumuna dokunan
   * eylemler buraya gelir: seçili metni seçili arama motorunda yeni sekmede
   * aramak, Canlı Web Stüdyosu'nu açmak ve mühürleme sonucunu bildirmek.
   */
  useEffect(() => {
    return onContextAction((payload) => {
      if (payload.action === "search") {
        const engine = SEARCH_ENGINES[preferences.engine] ?? SEARCH_ENGINES.google;
        const text = String(payload.text || "").trim();
        if (!text) return;
        handleNewTab(`${engine.searchUrl}${encodeURIComponent(text)}`);
        return;
      }
      if (payload.action === "editor") {
        void toggleEditor();
        return;
      }
      if (payload.action === "sealed") {
        notify("Seçili metin gizli dille şifrelendi; kod panoya kopyalandı");
        return;
      }
      if (payload.action === "seal-error") {
        notify(payload.message || "Metin şifrelenemedi", "error");
        return;
      }
      if (payload.action === "notice" && payload.message) {
        notify(payload.message, "error");
      }
    });
  }, [handleNewTab, notify, preferences.engine, toggleEditor]);

  // Dahili sayfa tek panelde tam sayfa çizilir; bölünmüş ekran kapatılır.
  useEffect(() => {
    if (internalActive && browser.panes.length > 1) browser.unsplit();
  }, [internalActive, browser]);

  /* ---------- Ana sayfa düğümü (boş sekme ve cracknostu://newtab) ---------- */
  const homeNode = (
    <HomePage
      key={activeTab.id}
      engine={preferences.engine}
      home={layout.home}
      onNavigate={handleSubmitAddress}
      stage={homeStage}
      onStage={setHomeStage}
      background={homeBackground}
      onBackground={updateBackground}
      compact={compact}
      customShortcuts={customShortcuts}
      onShortcuts={setCustomShortcuts}
      torWindow={torWindow}
      torActive={torWindowActive}
      torPort={torWindowPort}
      onTorDownload={() => void handleTorDownload()}
    />
  );

  /* ---------- Dahili sayfa verisi ---------- */
  const internalProps: InternalPageProps | null = internalId
    ? {
        page: internalId,
        anchor: activeUrl && activeUrl.includes("#") ? activeUrl.split("#")[1] : "",
        preferences,
        onUpdate: update,
        onLayout: updateLayout,
        onHome: updateHome,
        appearance,
        onAppearance: updateAppearance,
        onResetAppearance: resetAppearance,
        onResetAll: () => {
          resetAll();
          notify("Tüm ayarlar fabrika değerine döndü");
        },
        onMergeWindows: () => void handleMergeWindows(),
        seal,
        onSealRefresh: async () => {
          await refreshSeal();
        },
        onSealSelfTest: handleSelfTest,
        onMasterSet: handleMasterSet,
        onMasterClear: handleMasterClear,
        onSealLock: handleSealLock,
        onDohProbe: handleDohProbe,
        onDoh: updateDoh,
        onClearData: () => setClearOpen(true),
        turboSettings: turbo.settings,
        turboStats: turbo.stats,
        turboProbe: turbo.probe,
        turboProbing: turbo.probing,
        turboSlow: turbo.slow,
        turboTextMode: turbo.textMode,
        turboDesktop: isTauriRuntime,
        onTurboSettings: turbo.update,
        onTurboProbe: () => void turbo.probeConnection(),
        onTurboClearCache: () => void turbo.clearCache(),
        onTurboFastRead: () => void turbo.fastRead(),
        onNavigate: handleSubmitAddress,
        onOpenInternal: openInternal,
        onOpenLibrary: (tab) => setLibraryTab(tab),
        onNotice: notify,
        recordsReady: Boolean(seal?.ready && !seal.locked && isTauriRuntime),
        vaultCount: vaultEntries.length,
        vaultEntries,
        vaultLoading,
        onOpenVaultEntry: (entry) => void handleOpenVaultEntry(entry),
        onDeleteVaultEntry: (entry) => void handleDeleteVaultEntry(entry),
        onRefreshVault: () => void refreshVault(),
        version: versionInfo(),
        updates,
        shortcuts: SHORTCUTS.map((item) => ({ keys: item.keys, label: item.label })),
        home: homeNode,
      }
    : null;

  /* ---------- Yerleşim ---------- */
  const verticalTabs = isVerticalTabBar(layout.tabBar);
  const sidebarVisible =
    layout.sidebar !== "hidden" && sidebarMode !== "off" && !htmlFullscreen && !compact;
  const sidebarSide = layout.sidebar === "right" ? "right" : "left";
  const tabBarFirst = layout.tabBar === "top" || layout.tabBar === "left";
  const toolbarTop = layout.toolbar === "top";

  const splitActive = browser.panes.length > 1;

  const showNativeTabMenu = async (tab: (typeof browser.tabs)[number], point: { x: number; y: number }) => {
    const list = tabsRef.current;
    const index = list.findIndex((item) => item.id === tab.id);
    if (index < 0) return;
    const state = {
      pinned: !!tab.pinned, muted: !!tab.muted, canMute: !!tab.url && !pageForUrl(tab.url),
      hasOther: list.length > 1, canCloseOthers: list.some((item) => item.id !== tab.id && !item.pinned),
      hasRight: list.slice(index + 1).some((item) => !item.pinned),
      canDetach: !!tab.url, canSave: !!tab.url && /^https?:/i.test(tab.url), canReopen: closedTabs.current.length > 0,
    };
    try {
      const action = await invoke<string | null>("tab_context_menu", { ...point, state });
      const current = tabsRef.current.find((item) => item.id === tab.id);
      if (!current || !action) return;
      switch (action) {
        case "new-right": setVaultOpen(false); newTab(undefined, undefined, { afterId: current.id }); break;
        case "reload":
          if (current.sleeping) { delete renderedUrl.current[current.label]; wakeTab(current.id); bumpWake(); }
          else if (current.url && !pageForUrl(current.url)) void reloadTabWebview(current.label);
          break;
        case "pin": browser.pinTab(current.id); break;
        case "mute":
          await invoke("tab_set_muted", { label: current.label, muted: !current.muted });
          browser.muteTab(current.id); break;
        case "close-others":
          tabsRef.current.filter((item) => item.id !== current.id && !item.pinned).forEach((item) => handleCloseTab(item.id)); break;
        case "close-right": {
          const items = tabsRef.current;
          items.slice(items.findIndex((item) => item.id === current.id) + 1).filter((item) => !item.pinned).forEach((item) => handleCloseTab(item.id));
          break;
        }
        case "reopen": handleReopenTab(); break;
        case "vault": {
          if (!current.url || !/^https?:/i.test(current.url)) break;
          if (current.sleeping) {
            const ready = new Promise<boolean>((resolve) => {
              const timer = window.setTimeout(() => { stop(); resolve(false); }, 30000);
              const stop = onTabEvent((event) => {
                if (event.label !== current.label || event.kind !== "loaded") return;
                window.clearTimeout(timer);
                stop();
                resolve(true);
              });
            });
            setVaultOpen(false);
            delete renderedUrl.current[current.label];
            browser.activate(current.id);
            wakeTab(current.id);
            bumpWake();
            if (!await ready) { notify("Sekme yüklenemedi; kasaya kaydedilemedi", "error"); break; }
          }
          const result = await savePageToVault(current.label);
          if (result.entry) { notify(`Kasaya kaydedildi: ${result.entry.title}`); void refreshVault(); }
          else notify(result.error ?? "Sayfa kasaya kaydedilemedi", "error");
          break;
        }
        case "split-v": case "split-h": case "grid": case "detach": case "close":
          void handleTabMenuAction(action, current.id); break;
      }
    } catch (error) { console.error("Sekme menüsü açılamadı", error); }
  };

  const tabStrip = (
    <div className={cn("shrink-0", verticalTabs ? "py-0" : "px-1 pt-0.5")}>
      <TabStrip
        tabs={browser.tabs}
        activeId={browser.activeId}
        paneIds={paneTabs.map((tab) => tab.id)}
        orientation={verticalTabs ? "vertical" : "horizontal"}
        onSelect={handleSelectTab}
        onClose={handleCloseTab}
        onNewTab={() => handleNewTab()}
        onMenuAction={(action, id) => void handleTabMenuAction(action, id)}
        onNativeMenu={(window as unknown as { cracknostuShell?: { kind?: string } }).cracknostuShell?.kind === "electron" ? (tab, point) => void showNativeTabMenu(tab, point) : undefined}
        onDropTab={(tab, point) => void handleDropTab(tab, point)}
        onFloatTab={(id) => {
          const t = browser.tabs.find((x) => x.id === id);
          if (t) setFloatingTab({ id: t.id, title: t.title, url: t.url ?? "" });
        }}
      />
    </div>
  );

  const toolbar = (
    <Toolbar
      compact={compact}
      tab={activeTab}
      engine={preferences.engine}
      canGoBack={browser.canGoBack}
      canGoForward={browser.canGoForward}
      onBack={handleBack}
      onForward={handleForward}
      onReload={handleReload}
      onDraftChange={(value) => browser.setDraft(activeTab.id, value)}
      onSubmit={handleSubmitAddress}
      onOpenPrivacy={() => openInternal("settings", "privacy")}
      onSavePage={handleSavePage}
      saving={saving}
      canSave={Boolean(activeUrl) && !offline && !vaultOpen}
      shield={shield}
      shieldBusy={shieldBusy}
      onToggleShield={(enabled) => void setShield(enabled)}
      layout={layout}
      onLayout={updateLayout}
      onHomeLayout={updateHome}
      onMergeWindows={() => void handleMergeWindows()}
      splitActive={splitActive}
      onSplit={handleSplit}
      onUnsplit={() => browser.unsplit()}
      zapperSite={zapperSite}
      zapperRules={zapperRules}
      zapperArmed={zapperArmed}
      zapperBusy={zapperBusy}
      zapperPending={zapperPending}
      onZapperStart={() => void startZapper()}
      onZapperStop={() => void stopZapper()}
      onZapperForget={(selector) => void forgetZapperRule(selector)}
      onZapperClear={() => void clearZapperRules()}
      editorActive={editorActive}
      editorBusy={editorBusy}
      editorHint={
        editorStatusState
          ? editorStatusState.changes > 0
            ? `${editorStatusState.changes} değişiklik`
            : editorStatusState.saved
              ? "kayıtlı düzenleme var"
              : "değişiklik yok"
          : ""
      }
      onToggleEditor={() => void toggleEditor()}
      editorDisabled={!activeUrl || offline}
      onSavePdf={() => void handleCleanPdf()}
      savingPdf={savingPdf}
      onCopyAddress={() => void handleCopyAddress()}
      bookmarked={Boolean(activeBookmark)}
      onToggleBookmark={() => void handleQuickBookmark()}
      aiOpen={aiOpen}
      onToggleAi={() => setAiOpen((value) => !value)}
      coBrowseOpen={coBrowseOpen}
      coBrowseCount={Math.max(coBrowse.state.participants.length, coBrowse.friends.hasRoom ? 1 + coBrowse.friends.state.sessions.filter((session) => session.room).length : 0)}
      onToggleCoBrowse={() => setCoBrowseOpen((value) => !value)}
      extensions={extensions}
      extensionsBusy={extensionsBusy}
      onToggleExtension={handleToggleExtension}
      onAddExtensionFromFile={handleAddExtensionFromFile}
      onRemoveExtension={handleRemoveExtension}
      onInstallExtensionUrl={handleInstallExtensionUrl}
      onSearchExtensions={handleSearchExtensions}
      onInstallExtensionHit={handleInstallExtensionHit}
      onOpenExtensionLink={handleOpenExtensionLink}
      extensionBridge={extensionBridge}
      onInstallExtensionFromPage={handleInstallExtensionFromPage}
      onQuickInstallExtension={handleQuickInstallExtension}
      privateWindow={false}
      torWindow={torWindow}
      onNewTab={() => handleNewTab()}
      onNewWindow={() => void handleNewWindow(false)}
      onNewPrivateWindow={() => void handleNewWindow(true)}
      onNewTorWindow={() => void handleNewTorWindow()}
      sidebarMode={sidebarMode}
      onSidebarMode={changeSidebarMode}
      onBookmarks={() => setLibraryTab("bookmarks")}
      onHistory={() => setLibraryTab("history")}
      onDownloads={() => setLibraryTab("downloads")}
      onPasswords={() => setLibraryTab("passwords")}
      onClearData={() => setClearOpen(true)}
      menuZoom={zoom}
      onMenuZoom={zoomBy}
      menuFullscreen={fullscreen}
      onMenuFullscreen={() => void toggleFullscreen()}
      onFind={openFind}
      onSettings={() => openInternal("settings")}
      onQuit={() => void handleQuit()}
    />
  );


  /** Adres çubuğunun hemen altındaki kompakt yer imleri şeridi. */
  const bookmarksBarNode =
    bookmarksBar && !compact && !htmlFullscreen ? (
      <BookmarksBar
        openUp={!toolbarTop}
        items={bookmarks.items}
        onOpen={(url) => handleSubmitAddress(url)}
        onRemove={(code) => void bookmarks.remove(code)}
        onUpdate={(code, patch) => bookmarks.update(code, patch)}
        onManage={() => setLibraryTab("bookmarks")}
        onHide={() => setBookmarksBar(false)}
      />
    ) : null;

  /* ---------- Mobil gezinti çubuğu ---------- */
  /**
   * Telefonda masaüstü sekme şeridi ve kenar çubuğu yerine kullanılan alt
   * çubuk: Geri · İleri · Ana Sayfa · Sekmeler · Menü. Menü içeriği
   * masaüstündeki `MainMenu` ile aynıdır, ama alt sayfa (bottom sheet) olarak
   * açılır ve sayfayı örtmez.
   */
  const mobileMenu = (close: () => void) => (
    <MainMenu
      onClose={close}
      privateWindow={false}
      torWindow={torWindow}
      mobile
      sheet
      onReload={handleReload}
      onCopyAddress={() => void handleCopyAddress()}
      onNewTab={() => handleNewTab()}
      onNewWindow={() => void handleNewWindow(false)}
      onNewPrivateWindow={() => void handleNewWindow(true)}
      onNewTorWindow={() => void handleNewTorWindow()}
      sidebarMode={sidebarMode}
      onSidebarMode={changeSidebarMode}
      onBookmarks={() => setLibraryTab("bookmarks")}
      onHistory={() => setLibraryTab("history")}
      onDownloads={() => setLibraryTab("downloads")}
      onPasswords={() => setLibraryTab("passwords")}
      onClearData={() => setClearOpen(true)}
      zoom={zoom}
      onZoom={zoomBy}
      fullscreen={fullscreen}
      onFullscreen={() => void toggleFullscreen()}
      onFind={openFind}
      onPrint={() => void handleCleanPdf()}
      onSavePage={() => void handleSavePage()}
      canSave={Boolean(activeUrl) && !offline && !vaultOpen && !saving}
      saving={saving}
      printing={savingPdf}
      onSettings={() => openInternal("settings")}
      onQuit={() => void handleQuit()}
    />
  );

  const mobileNav = (
    <MobileNav
      canGoBack={browser.canGoBack}
      canGoForward={browser.canGoForward}
      onBack={handleBack}
      onForward={handleForward}
      onHome={handleHome}
      tabs={browser.tabs.map((tab) => ({
        id: tab.id,
        title: tab.title ?? "",
        url: tab.url ?? "",
      }))}
      activeId={browser.activeId}
      onSelectTab={handleSelectTab}
      onCloseTab={handleCloseTab}
      onNewTab={() => handleNewTab()}
      renderMenu={mobileMenu}
    />
  );

  return (
    <div
      data-mobile-layout={compact ? "true" : undefined}
      style={{
        flexDirection: sidebarSide === "right" ? "row-reverse" : "row",
        // Android durum çubuğu (saat/pil) ve gezinme tuşlarıyla çakışma yok:
        // üstte en az 28 px, altta en az 20 px güvenli boşluk.
        ...(compact && !htmlFullscreen
          ? {
              paddingTop: "max(env(safe-area-inset-top), 28px)",
              paddingBottom: "max(env(safe-area-inset-bottom), 20px)",
            }
          : null),
      }}
      className={cn(
        "flex h-full w-full select-none",
        htmlFullscreen ? "gap-0 p-0" : compact ? "gap-0 p-0" : "gap-2 p-2",
      )}
    >
      {welcomeOpen && <WelcomeSplash onDone={() => setWelcomeOpen(false)} />}
      <UpdateNotification
        api={updates}
        visible={updates.state.noticeOpen && !welcomeOpen && !lockOpen && !htmlFullscreen}
      />
      <FriendActivity api={coBrowse.friends} />
      <FloatingTabBubble
        tab={floatingTab}
        onRestore={(id) => {
          browser.activate(id);
          setFloatingTab(null);
        }}
        onClose={() => setFloatingTab(null)}
      />
      <PasswordSavePrompt
        open={pendingPassword !== null}
        origin={pendingPassword?.origin ?? ""}
        username={pendingPassword?.username ?? ""}
        onDismiss={() => setPendingPassword(null)}
        onSave={() => {
          if (pendingPassword) {
            void saveCredential(pendingPassword.origin, pendingPassword.username, pendingPassword.password);
          }
          setPendingPassword(null);
        }}
      />
      <SplitPickerModal
        open={splitPickerOpen}
        tabs={browser.tabs.map((t) => ({ id: t.id, title: t.title, url: t.url ?? "" }))}
        onClose={() => setSplitPickerOpen(false)}
        onSplitAll={() => {
          setVaultOpen(false);
          browser.splitAll();
        }}
        onSplitSelected={(ids) => {
          setVaultOpen(false);
          browser.splitSelected(ids);
        }}
      />
      <VideoExitDialog
        open={videoExitPending !== null}
        onCancel={() => setVideoExitPending(null)}
        onConfirmLeave={() => {
          const action = videoExitPending;
          setVideoExitPending(null);
          action?.run();
        }}
        onOpenNewTab={() => {
          const action = videoExitPending;
          setVideoExitPending(null);
          if (action?.newTabUrl) {
            void newTab(action.newTabUrl);
          } else {
            action?.run();
          }
        }}
      />
      {sidebarVisible && (
        <div
          // Telefonda kenar çubuğu yok; gezinme alta taşındı.
          className="hidden h-full shrink-0 md:flex"
          onPointerEnter={() => setSidebarHover(true)}
          onPointerLeave={() => setSidebarHover(false)}
          data-sidebar-shell={sidebarMode}
        >
          <Sidebar
            collapsed={sidebarCollapsed || (sidebarMode === "auto" && !sidebarHover)}
            side={sidebarSide}
            onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
            onHome={handleHome}
            onNewTab={() => handleNewTab()}
            onOpenVault={() => setVaultOpen(true)}
            onOpenMedia={() => openInternal("media")}
            onOpenCursors={() => openInternal("cursors")}
            mediaActive={internalId === "media" && !vaultOpen}
            onOpenPreferences={(target) => openInternal("settings", target)}
            onOpenTabStatus={() => setTabStatusOpen(true)}
            homeActive={!activeUrl && !vaultOpen}
            vaultActive={vaultOpen}
            vaultCount={vaultEntries.length}
          />
        </div>
      )}

      <div
        className={cn("flex min-h-0 min-w-0 flex-1 gap-2", compact && "gap-0")}
        style={{ flexDirection: compact ? "column" : verticalTabs ? "row" : "column" }}
      >
        {/* Telefonda sekme şeridi gizli: sekmeler alt çubuktaki [n] ile açılır. */}
        {tabBarFirst && !htmlFullscreen && !compact && tabStrip}

        {/* `relative isolate`: kabuk katmanları (araç çubuğu/sekme şeridi z-40)
            içerikteki arka plan katmanından (z-0) her zaman üstte kalır. */}
        <main
          data-glass
          data-native-surface={!shellScreen && !turbo.recovery ? "live" : undefined}
          data-page-anim={appearance.pageTransition}
          className={cn(
            "relative isolate flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-content",
            htmlFullscreen || compact ? "rounded-none" : "rounded-2xl",
          )}
        >
          {/* Telefonda adres çubuğu **her zaman** üstte, tek satır. */}
          {(toolbarTop || compact) && !htmlFullscreen && toolbar}
          {toolbarTop && bookmarksBarNode}

          {offline && (
            <OfflineStrip
              title={activeTab.title || "Kasa kaydı"}
              liveUrl={vaultEntry?.url ?? ""}
              onOpenLive={() => {
                if (vaultEntry?.url) handleNewTab(vaultEntry.url);
              }}
            />
          )}

          {/* Eklenti Köprüsü: Chrome Web Store sayfasında açık kaynak karşılığı */}
          {extensionBridge &&
            !offline &&
            !vaultOpen &&
            !bridgeDismissed.includes(bridgeKey(extensionBridge)) && (
              <ExtensionBridgeStrip
                target={extensionBridge}
                busy={bridgeBusy}
                error={bridgeError}
                onInstall={() => void handleInstallFromBridge()}
                onDismiss={() =>
                  setBridgeDismissed((previous) => [...previous, bridgeKey(extensionBridge)])
                }
              />
            )}

          {zapperArmed && (
            <div
              data-zapper-banner
              className="mx-3 mb-1.5 flex items-center gap-2 rounded-xl bg-accent/10 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-medium text-accent animate-fade"
            >
              <Zap size={12} strokeWidth={1.5} className="shrink-0 animate-pulse-soft" />
              <span className="truncate">
                Kutu seç modu · sayfada rahatsız eden kutuyu tıklayın
              </span>
              <button
                type="button"
                onClick={() => void stopZapper()}
                className="ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-[calc(11px*var(--cn-text))] font-semibold transition hover:bg-accent/15"
              >
                Bitir
              </button>
            </div>
          )}

          {notice && (
            <div
              className={cn(
                "mx-3 mb-1.5 flex items-center gap-2 text-[calc(11.5px*var(--cn-text))] font-medium",
                notice.tone === "error" ? "text-[#7a1d24]" : "text-[#14503a]",
              )}
              role="status"
            >
              {notice.tone === "error" ? (
                <TriangleAlert size={12} strokeWidth={1.5} className="shrink-0" />
              ) : (
                <CircleCheck size={12} strokeWidth={1.5} className="shrink-0" />
              )}
              <span className="truncate">{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Bildirimi kapat"
                title="Kapat"
                className="ml-auto grid h-5 w-5 shrink-0 place-items-center rounded-md transition hover:bg-ink/8"
              >
                <X size={11} strokeWidth={1.5} />
              </button>
            </div>
          )}

          <div ref={contentRef} className="relative flex min-h-0 flex-1 gap-2 overflow-hidden">
            {/* İçerik alanının zemini sayfanın kendisiyle aynı renktedir:
                alt webview bir an için henüz kurulmamışsa bile ekranda renkli
                bir şerit/kart görünmez. */}
            <div data-native-stage className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-content">
            <PersistentMediaTabs tabs={browser.tabs} activeId={browser.activeId} visible={internalId === "media" && !turbo.recovery} />
            {turbo.recovery ? (
              <RecoveryScreen
                offer={turbo.recovery.offer}
                attempt={turbo.recovery.attempt}
                probe={turbo.probe}
                desktop={isTauriRuntime}
                onOption={(id) => void turbo.applyOption(id)}
                onProbe={() => void turbo.probeConnection()}
                onDismiss={turbo.dismissRecovery}
              />
            ) : internalId === "media" ? null : internalId && internalProps ? (
              <InternalPages key={activeUrl ?? internalId} {...internalProps} />
            ) : vaultOpen ? (
              <VaultPage
                entries={vaultEntries}
                loading={vaultLoading}
                onOpen={(entry) => void handleOpenVaultEntry(entry)}
                onDelete={(entry) => void handleDeleteVaultEntry(entry)}
                onRefresh={() => void refreshVault()}
              />
            ) : splitActive ? (
              <SplitStage
                tabs={paneTabs}
                activeId={browser.activeId}
                rects={paneRects}
                orientation={browser.splitOrientation}
                size={aiLayout.main}
                onFocus={handleSelectTab}
                onRatio={browser.setRatio}
                onRowRatio={browser.setRowRatio}
                renderPane={(tab) =>
                  // Masaüstünde panelin tamamı alt webview'e aittir: yer tutucu
                  // bileşen **hiç render edilmez** (`null`).
                  isTauriRuntime ? null : (
                    <WebStage
                      tab={tab}
                      compact={paneTabs.length > 1}
                      onHome={() => {
                        handleSelectTab(tab.id);
                        handleHome();
                      }}
                    />
                  )
                }
              />
            ) : activeUrl ? (
              // Geçerli bir adres varsa masaüstünde yer tutucu **render
              // edilmez** (`null`): alanın tamamı alt webview'e aittir ve
              // sayfa araç çubuğunun bittiği çizgiden başlar.
              isTauriRuntime ? null : <WebStage tab={activeTab} onHome={handleHome} />
            ) : (
              homeNode
            )}
              {findOpen && (
                <FindBar
                  onSearch={handleFindSearch}
                  onStep={handleFindStep}
                  onClose={closeFind}
                />
              )}
            </div>

            {aiOpen && !htmlFullscreen && !isMobileShell && (
              <AiSidebar
                width={aiLayout.panel?.width ?? aiWidth}
                availableWidth={rect.width}
                onWidth={setAiWidth}
                onClose={() => setAiOpen(false)}
                webviewVisible={!shellScreen && !turbo.recovery && isTauriRuntime}
              />
            )}
          </div>

          {/* Ortak oturum paneli (araç çubuğunun üstünde, kabuk katmanı) */}
          {coBrowseOpen && !htmlFullscreen && (
            <CoBrowsePanel api={coBrowse} onClose={() => setCoBrowseOpen(false)} />
          )}

          {!toolbarTop && !compact && !htmlFullscreen && bookmarksBarNode}
          {!toolbarTop && !compact && !htmlFullscreen && toolbar}
        </main>

        {/* Mobil alt gezinti: Geri · İleri · Ana Sayfa · Sekmeler · Menü */}
        {compact && !htmlFullscreen && mobileNav}

        {/* Canlı çoklu imleç + uzak ses/ekran katmanları */}
        {(coBrowse.state.status === "live" || coBrowse.direct.state === "ready" || coBrowse.friends.hasRoom) && (
          <>
            <CoBrowseCursors cursors={coBrowse.cursors} selfId={coBrowse.state.selfId} />
            {coBrowse.direct.role === "guest" && (
              <CoBrowseStage
                frame={coBrowse.direct.frame}
                name={coBrowse.direct.peerName || "Oda sahibi"}
                onClose={coBrowse.leaveDirect}
              />
            )}
            {coBrowse.friends.state.sessions.filter((session) => session.room && !session.hosting).map((session) => (
              <CoBrowseStage key={session.code} frame={session.remoteFrame} name={session.name} onClose={() => coBrowse.friends.leaveRoom(session.code)} />
            ))}
            <CoBrowseMedia
              streams={coBrowse.remoteStreams}
              names={Object.fromEntries(
                coBrowse.state.participants.map((participant) => [participant.id, participant.name]),
              )}
            />
          </>
        )}

        {!tabBarFirst && !htmlFullscreen && !compact && tabStrip}
      </div>

      {/* Tor kill-switch ekranı: proxy kapalıyken içerik tıklanamaz. */}
      {torWindow && !torWindowActive && (
        <div
          data-tor-killswitch
          role="alertdialog"
          aria-modal="true"
          aria-label="Tor bağlantısı bulunamadı"
          className="fixed inset-0 z-[120] grid place-items-center bg-[#1b1029]/92 p-6 backdrop-blur-sm"
        >
          <div className="w-[min(520px,94vw)] rounded-2xl border border-violet-300/35 bg-[#2b1745] p-6 text-center text-[#f4ecff] shadow-lift">
            <Network size={34} strokeWidth={1.5} aria-hidden className="mx-auto" />
            <h2 className="mt-2 text-[calc(17px*var(--cn-text))] font-bold">Tor bağlantısı bulunamadı</h2>
            <p className="mt-2 text-[calc(12px*var(--cn-text))] leading-relaxed text-[#d8c8ef]">
              IP sızıntısını önlemek için trafik durduruldu. Tor Browser'ı kurup başlatın;
              bağlantı kurulduğunda engel kendiliğinden kalkar.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleTorDownload()}
                data-tor-killswitch-download
                className="inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-violet-500 px-4 text-[calc(12px*var(--cn-text))] font-semibold text-white transition hover:bg-violet-400"
              >
                <Download size={14} strokeWidth={1.5} aria-hidden /> Tor İndir
              </button>
              <button
                type="button"
                onClick={() => window.close()}
                data-tor-killswitch-close
                className="inline-flex h-9 items-center justify-center rounded-xl px-4 text-[calc(11px*var(--cn-text))] font-medium text-[#d8c8ef] ring-1 ring-violet-300/30 transition hover:bg-violet-300/10"
              >
                Pencereyi kapat
              </button>
            </div>
            <p className="mt-3 text-[calc(9.5px*var(--cn-text))] text-[#c9b3e6]">
              SOCKS5 127.0.0.1:9050 / 9150 · proxy yoksa bağlantı yok
            </p>
          </div>
        </div>
      )}

      {section && (
        <PreferencesDialog
          section={section}
          preferences={preferences}
          onSectionChange={setSection}
          onUpdate={update}
          onLayout={updateLayout}
          onHome={updateHome}
          appearance={appearance}
          onAppearance={updateAppearance}
          onResetAppearance={resetAppearance}
          onMergeWindows={() => void handleMergeWindows()}
          onOpenCursorStore={() => openInternal("cursors")}
          onClose={() => setSection(null)}
          seal={seal}
          onSealRefresh={async () => {
            await refreshSeal();
          }}
          onSealSelfTest={handleSelfTest}
          onMasterSet={handleMasterSet}
          onMasterClear={handleMasterClear}
          onSealLock={handleSealLock}
          onDohProbe={handleDohProbe}
          onDoh={updateDoh}
          onNotice={notify}
          tor={tor}
          torBusy={torBusy}
          onTorStart={() => void handleTorStart()}
          onTorStop={() => void handleTorStop()}
          onTorDownload={handleTorDownload}
          turboSettings={turbo.settings}
          turboStats={turbo.stats}
          turboProbe={turbo.probe}
          turboProbing={turbo.probing}
          turboSlow={turbo.slow}
          turboTextMode={turbo.textMode}
          turboDesktop={isTauriRuntime}
          onTurboSettings={turbo.update}
          onTurboProbe={() => void turbo.probeConnection()}
          onTurboClearCache={() => void turbo.clearCache()}
          onTurboFastRead={() => void turbo.fastRead()}
        />
      )}

      <LibraryPanel
        tab={libraryTab}
        onTab={setLibraryTab}
        onClose={() => setLibraryTab(null)}
        currentUrl={activeUrl ?? ""}
        currentTitle={activeTab.title ?? ""}
        onNavigate={(url) => {
          setLibraryTab(null);
          handleNewTab(url);
        }}
        ready={Boolean(seal?.ready && !seal.locked && isTauriRuntime)}
        onNotice={notify}
      />

      {tabStatusOpen && (
        <TabStatusDialog
          tabs={browser.tabs}
          activeId={browser.activeId}
          onMetrics={tabMetrics}
          ramLimit={tabRamLimit}
          ramOverrides={tabRamOverrides}
          onRamOverride={(id, value) => setTabRamOverrides((previous) => {
            const next = { ...previous };
            if (value === null) delete next[id]; else next[id] = normalizeTabRamLimit(value);
            return next;
          })}
          ramSlept={ramSlept}
          onRamLimit={(value) => {
            const normalized = normalizeTabRamLimit(value);
            setTabRamLimit(normalized);
            try { window.localStorage.setItem("cracknostu.tab-ram-limit", String(normalized)); } catch { /* unavailable */ }
          }}
          onClose={() => setTabStatusOpen(false)}
        />
      )}

      {clearOpen && (
        <ClearDataDialog
          onClose={() => setClearOpen(false)}
          onClear={handleClearData}
          onNotice={notify}
        />
      )}

      {lockOpen && seal?.master && (
        <LockScreen
          fingerprint={seal.fingerprint}
          onUnlock={handleUnlock}
          onSkip={() => setLockOpen(false)}
        />
      )}
    </div>
  );
}
