import { CircleCheck, TriangleAlert, X, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiSidebar } from "./components/AiSidebar";
import { CoBrowseCursors, CoBrowseMedia } from "./components/CoBrowseCursors";
import { CoBrowsePanel } from "./components/CoBrowsePanel";
import { HomePage } from "./components/HomePage";
import { ExtensionBridgeStrip } from "./components/ExtensionBridgeStrip";
import { OfflineStrip } from "./components/OfflineStrip";
import { PreferencesDialog, type PreferenceSection } from "./components/PreferencesDialog";
import { RecoveryScreen } from "./components/RecoveryScreen";
import { Sidebar } from "./components/Sidebar";
import { SplitStage } from "./components/SplitStage";
import { TabStrip } from "./components/TabStrip";
import { Toolbar } from "./components/Toolbar";
import { VaultPage } from "./components/VaultPage";
import { WebStage } from "./components/WebStage";
import { ClearDataDialog, type ClearTargets } from "./components/ClearDataDialog";
import { FindBar } from "./components/FindBar";
import { LibraryPanel, type LibraryTab } from "./components/LibraryPanel";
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
import { bottomGapOf, readContentRect, useContentRect } from "./hooks/useContentRect";
import { useCoBrowse } from "./hooks/useCoBrowse";
import { useShieldStats } from "./hooks/useShieldStats";
import { useTurbo } from "./hooks/useTurbo";
import {
  closeTabWebview,
  detachTabToWindow,
  isTauriRuntime,
  mergeAllWindows,
  onMergeTabs,
  hibernateTab,
  onTabEvent,
  readLocation,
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
  isFreshSnapshot,
  isSameDocument,
  locationAction,
  normalizeLocation,
  type HistoryRequest,
} from "./lib/location";
import { SLEEP_SWEEP_MS, backgroundFor, shouldHibernate } from "./lib/memory";
import { isVerticalTabBar } from "./lib/layout";
import { overlayInset, setOverlay, useOverlayState } from "./lib/overlay";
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
  insetPaneRects,
  layoutWithAi,
  type PaneRect,
} from "./lib/split";
import { applyAppearance } from "./lib/appearance";
import { cn, hostOf } from "./lib/utils";
import { nameFromInstallUrl } from "./lib/store";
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
    updateDoh,
  } = usePreferences();
  const browser = useBrowser(preferences.engine);
  // Telefonda kenar çubuğu daraltılmış başlar; genişliği ekranı yemesin.
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentFlag(
    "cracknostu.sidebar.collapsed",
    isMobileShell,
  );
  const [section, setSection] = useState<PreferenceSection | null>(null);
  // Ayarlar açılınca gizlilik/güvenlik bölümü de aynı pencerede.
  const [libraryTab, setLibraryTab] = useState<LibraryTab | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [seal, setSeal] = useState<SealStatus | null>(null);
  const [lockOpen, setLockOpen] = useState(false);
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
  const updateBackground = useCallback(
    (patch: Partial<typeof homeBackground>) =>
      setHomeBackground((current) => normalizeBackground({ ...current, ...patch })),
    [setHomeBackground],
  );

  /* ---------- Canlı görünüm (50+ ayar, anında) ---------- */
  useEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);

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
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [bridgeError, setBridgeError] = useState<string | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);
  const rect = useContentRect(contentRef);

  /**
   * Açık katmanlar (menü/popover/modal).
   *
   * Menü açıkken sayfa **gizlenmez**: `tab_sync` dikdörtgeni menünün alt
   * kenarından başlatılır. Yalnızca tam ekran modal (ayarlar) `hide` ister.
   */
  const overlay = useOverlayState();

  // Ayarlar penceresi tam ekran bir modaldır: açıkken alt webview gizlenir.
  useEffect(() => {
    setOverlay("preferences", section !== null, { hide: true });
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
   * Son uygulanan adres okuması (belge kimliği + sayaç).
   *
   * Eski belgeden gecikmiş bir okuma geldiğinde adres çubuğu geri alınmaz;
   * ayrıca aynı okuma iki kez uygulanmaz.
   */
  const lastLocation = useRef<Record<string, { doc: string; seq: number }>>({});
  /**
   * Etiket → sekmenin **arka plana geçtiği** an.
   *
   * Akıllı RAM Tasarrufu bu süreyi kullanır: 5 dakikadan uzun süre görünmeyen
   * sekmenin webview'i kapatılır (hafif uyku).
   */
  const backgroundSince = useRef<Record<string, number>>({});
  /**
   * En son gönderilen yerleşimin imzası ve zamanı.
   *
   * Yerleşim artık **anında** (gecikmesiz) gönderiliyor; aynı geometrinin her
   * karede yeniden yazılmasını önlemek için 400 ms içinde tekrarlanan özdeş
   * istek atlanır. Daha sonraki her istek yine gönderilir (kendini onarma).
   */
  const lastSync = useRef<{ signature: string; at: number }>({ signature: "", at: 0 });
  /**
   * Webview'in yeniden kurulması gerektiğinde artırılır. Panel eşitlemesi bu
   * sayaca bağlıdır; böylece sekme durumu değişmese bile alt webview anında
   * yeniden oluşturulur (ör. uyku isteği tam sekme değişirken tamamlandıysa).
   */
  const [wakeNonce, setWakeNonce] = useState(0);
  const bumpWake = useCallback(() => {
    lastSync.current = { signature: "", at: 0 };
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
  const activeLabel = activeTab.label;
  const activeUrl = activeTab.url;
  // Chrome Web Store / GreasyFork sayfası açıksa yapboz düğmesi vurgulanır.
  const extensionBridge = useMemo(() => bridgeTarget(activeUrl ?? ""), [activeUrl]);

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
      if (boot?.detached && boot.initialUrl) newTab(boot.initialUrl);
    });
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

  /* ---------- Bu penceredeki sekmeleri Rust'a bildir ---------- */
  useEffect(() => {
    if (!isTauriRuntime) return;
    const urls = browser.tabs.map((tab) => tab.url).filter((url): url is string => Boolean(url));
    const timer = window.setTimeout(() => void reportWindowTabs(urls), 350);
    return () => window.clearTimeout(timer);
  }, [browser.tabs]);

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
        case "navigate": {
          // **Yalnızca ana belge** yüklemesi (iframe'ler bu olayı üretmez).
          if (!event.url || isSameDocument(tab.url, event.url)) break;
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
    [pageUrl, replaceUrl, syncUrl, setLoading, setTitle, newTab, notify],
  );

  useEffect(() => onTabEvent(handleTabEvent), [handleTabEvent]);

  /* ---------- Adres çubuğu: ana çerçevenin gerçek adresi ---------- */
  //
  // `pushState` / `replaceState` / `popstate` / `yt-navigate-finish`
  // (YouTube'da yorum → video, /shorts/…, SPA bölümleri) sayfa içinde
  // yakalanır; burada 200 ms'de bir okunur ve adres çubuğu **anında**
  // güncellenir. Sayfa yenilenmez, hiçbir ağ isteği beklenmez.
  //
  // `mode: "load"` yok sayılır: belge yüklemeleri zaten `on_page_load`
  // olayından gelir. Böylece yeni belge yüklenirken eski belgenin adresi
  // geçici olarak yazılmaz. Alt çerçeveler (reklam/izleme iframe'leri)
  // betiği hiç çalıştırmaz; adres çubuğuna dokunamaz.
  useEffect(() => {
    if (!isTauriRuntime || !activeUrl) return;
    const label = activeLabel;
    let alive = true;
    let busy = false;

    const tick = async () => {
      if (busy || !alive) return;
      busy = true;
      try {
        const tab = tabsRef.current.find((item) => item.label === label);
        if (!alive || !tab || !tab.url) return;

        // Belge yüklemesi sürüyorsa adres `on_page_load`'dan gelir; eski
        // belgenin gecikmiş okuması adres çubuğunu geri almasın.
        if (tab.loading && renderedUrl.current[label] !== tab.url) return;

        const snapshot = normalizeLocation(await readLocation(label));
        if (!alive || !snapshot || snapshot.mode === "load") return;
        if (!isFreshSnapshot(lastLocation.current[label], snapshot)) return;
        lastLocation.current[label] = { doc: snapshot.doc, seq: snapshot.seq };

        if (isSameDocument(tab.url, snapshot.href)) return;

        // Arayüz "adres değişti" diye webview'ü yeniden yüklemesin.
        renderedUrl.current[label] = snapshot.href;

        // Bu pop, arayüzün istediği geri/ileri adımlarından biridir.
        const request = historyRequest.current[label];
        const remaining = consumeHistoryRequest(request, Date.now());
        if (remaining) historyRequest.current[label] = remaining;
        else delete historyRequest.current[label];

        const action = locationAction(snapshot.mode);
        if (action === "replace-url") replaceUrl(tab.id, snapshot.href);
        else if (action === "sync-url") syncUrl(tab.id, snapshot.href);
        else pageUrl(tab.id, snapshot.href);
      } catch {
        /* adres senkronizasyonu arayüzü asla bozmaz */
      } finally {
        busy = false;
      }
    };

    const timer = window.setInterval(() => void tick(), 200);
    void tick();
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [activeLabel, activeUrl, pageUrl, replaceUrl, syncUrl]);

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
          delete lastLocation.current[tab.label];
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
      delete lastLocation.current[tab.label];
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
      if (target.closest("[data-cobrowse-panel]") || target.closest("[data-cobrowse-toggle]")) return;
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

  /**
   * Açık menünün altına kadar olan kaydırma (px).
   *
   * Menü ölçülmüşse tam alt kenarı, ölçülmemişse güvenli varsayılan kullanılır.
   * Sayfadan her zaman görünür bir şerit kalacak şekilde sınırlanır.
   */
  const menuInset = overlayInset(overlay, rect.y, rect.height);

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
      // Rust tarafına da aynı sınırlar gider: ikinci bir savunma katmanı.
      const topInset = live.y;
      const bottomInset = bottomGapOf(live, window.innerHeight);

      // Kasa kitaplığı içerik alanını kaplar: sekmeler tamamen gizlenir.
      if (vaultOpen) {
        void syncTab({ panes: [], visible: false, focus: null, topInset, bottomInset });
        return;
      }

      // 2) Geometri: canlı alanla yeniden üretilir.
      const stage = paneGeometry({ width: live.width, height: live.height });
      const clip = (rects: PaneRect[]) =>
        menuInset > 0 ? insetPaneRects(rects, menuInset) : rects;
      const stagePanes = clip(stage.rects);

      let focusLabel: string | null = null;
      const panes: PaneLayout[] = [];

      paneTabs.forEach((tab, index) => {
        const paneRect = stagePanes[index];
        if (!paneRect || !tab.url) return;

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
          focusLabel = tab.label;
        }
        panes.push({ label: tab.label, url: tab.url, navigate, ...placed });
      });

      // Duck.ai yan paneli de gerçek bir alt webview olarak yerleştirilir.
      if (stage.panel) {
        const [panelRect] = clip([stage.panel]);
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

      const tabLabels = panes.filter((pane) => pane.label !== aiLabel).map((pane) => pane.label);

      const request = {
        panes,
        // Yalnızca tam ekran modal (ayarlar) sayfayı gizler. Menü ve
        // popover'larda sayfa görünür kalır; paneller menünün altına kayar.
        visible: !overlay.hide && !vaultOpen && !turbo.recovery,
        focus: focusLabel ?? (tabLabels.length === 1 ? tabLabels[0] : null),
        topInset,
        bottomInset,
      };

      // Aynı yerleşim 400 ms içinde tekrar tekrar yazılmaz (IPC boşa gitmez).
      const signature = JSON.stringify(request);
      const now = Date.now();
      if (signature === lastSync.current.signature && now - lastSync.current.at < 400) return;
      lastSync.current = { signature, at: now };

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
    paneTabs,
    rect,
    menuInset,
    overlay.hide,
    vaultOpen,
    turbo.recovery,
    activeLabel,
    aiLabel,
    wakeNonce,
  ]);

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

  /** Uyuyan sekmeyi elle uyandırır (yenile / geri / ileri basıldığında). */
  const wakeActiveTab = useCallback(() => {
    delete renderedUrl.current[activeLabel];
    delete lastLocation.current[activeLabel];
    delete historyRequest.current[activeLabel];
    delete backgroundSince.current[activeLabel];
    wakeTab(activeTab.id);
    // Bekleme penceresi sıfırlanır: alt webview anında yeniden kurulur.
    bumpWake();
  }, [activeLabel, activeTab.id, bumpWake, wakeTab]);

  const handleReload = useCallback(() => {
    if (!activeUrl) return;
    // Uyuyan sekmede "yenile" = uyandır: sayfa zaten sıfırdan açılır.
    if (activeTab.sleeping) {
      wakeActiveTab();
      return;
    }
    void reloadTabWebview(activeLabel);
    reload();
  }, [activeLabel, activeTab.sleeping, activeUrl, reload, wakeActiveTab]);

  /**
   * Geri (←): **webview'in kendi geçmişinde** gezinir.
   *
   * Eski davranış adresi yeniden yüklüyordu (SPA girdileri kayboluyordu).
   * Artık `history.back()` çağrılır; adres `popstate` → ana çerçeve betiği →
   * `tab_location` zinciriyle güncellenir. Webview yoksa (tarayıcı önizlemesi
   * veya kapalı sekme) yerel geçmişe düşülür.
   */
  const handleBack = useCallback(() => {
    if (!activeUrl || !isTauriRuntime) {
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
    if (!activeUrl || !isTauriRuntime) {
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
    goHome();
  }, [goHome]);

  /* ---------- Bölme / pencere eylemleri ---------- */
  const handleSplit = useCallback(
    (mode: Orientation | "grid") => {
      setVaultOpen(false);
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
    async (privateWindow: boolean) => {
      const label = await windowNew(privateWindow);
      if (!label) notify("Yeni pencere açılamadı (masaüstü gerekir)", "error");
    },
    [notify],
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
      if (meta && event.shiftKey && key === "x") {
        event.preventDefault();
        if (zapperArmed) void stopZapper();
        else void startZapper();
        return;
      }
      if (meta && event.shiftKey && key === "p") {
        event.preventDefault();
        void toggleEditor();
        return;
      }
      if (meta && event.shiftKey && key === "d") {
        event.preventDefault();
        void handleCleanPdf();
        return;
      }
      if (meta && event.shiftKey && key === "e") {
        event.preventDefault();
        handleSplit("vertical");
        return;
      }
      if (meta && key === "f") {
        event.preventDefault();
        openFind();
        return;
      }
      if (meta && key === "n") {
        event.preventDefault();
        if (event.shiftKey) void handleNewWindow(true);
        else handleNewTab();
        return;
      }
      if (meta && key === "h") {
        event.preventDefault();
        setLibraryTab("history");
        return;
      }
      if (meta && key === "j") {
        event.preventDefault();
        setLibraryTab("downloads");
        return;
      }
      if (meta && event.shiftKey && key === "delete") {
        event.preventDefault();
        setClearOpen(true);
        return;
      }
      if (meta && key === "p") {
        event.preventDefault();
        void handleCleanPdf();
        return;
      }
      if (meta && (key === "+" || key === "=")) {
        event.preventDefault();
        zoomBy(1);
        return;
      }
      if (meta && key === "-") {
        event.preventDefault();
        zoomBy(-1);
        return;
      }
      if (meta && key === "0") {
        event.preventDefault();
        zoomBy(0);
        return;
      }
      if (meta && key === "b") {
        event.preventDefault();
        setLibraryTab("bookmarks");
        return;
      }
      if (event.key === "F11") {
        event.preventDefault();
        void toggleFullscreen();
        return;
      }
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        handleBack();
        return;
      }
      if (event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        handleForward();
        return;
      }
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
    browser.activeId,
    handleBack,
    handleForward,
    handleCloseTab,
    handleNewTab,
    handleReload,
    handleSplit,
    handleCleanPdf,
    startZapper,
    stopZapper,
    zapperArmed,
    toggleEditor,
    section,
    vaultOpen,
    openFind,
    closeFind,
    findOpen,
    handleNewWindow,
    handleCleanPdf,
    zoomBy,
    toggleFullscreen,
    libraryTab,
    clearOpen,
  ]);

  /* ---------- Yerleşim ---------- */
  const verticalTabs = isVerticalTabBar(layout.tabBar);
  const sidebarVisible = layout.sidebar !== "hidden" && sidebarMode !== "off";
  const sidebarSide = layout.sidebar === "right" ? "right" : "left";
  const tabBarFirst = layout.tabBar === "top" || layout.tabBar === "left";
  const toolbarTop = layout.toolbar === "top";

  const splitActive = browser.panes.length > 1;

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
      />
    </div>
  );

  const toolbar = (
    <Toolbar
      tab={activeTab}
      engine={preferences.engine}
      canGoBack={browser.canGoBack}
      canGoForward={browser.canGoForward}
      onBack={handleBack}
      onForward={handleForward}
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
      slowLoad={turbo.slow && !turbo.recovery}
      loadProgress={turbo.progress}
      onFastRead={() => void turbo.fastRead()}
      textMode={turbo.textMode}
      aiOpen={aiOpen}
      onToggleAi={() => setAiOpen((value) => !value)}
      coBrowseOpen={coBrowseOpen}
      coBrowseCount={coBrowse.state.participants.length}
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
      onNewTab={() => handleNewTab()}
      onNewWindow={() => void handleNewWindow(false)}
      onNewPrivateWindow={() => void handleNewWindow(true)}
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
      onSettings={() => setSection("settings")}
      onQuit={() => void handleQuit()}
    />
  );

  return (
    <div
      className="flex h-full w-full select-none gap-2 p-2"
      style={{ flexDirection: sidebarSide === "right" ? "row-reverse" : "row" }}
    >
      {sidebarVisible && (
        <div
          className="flex h-full shrink-0"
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
            onOpenPreferences={setSection}
            homeActive={!activeUrl && !vaultOpen}
            vaultActive={vaultOpen}
            vaultCount={vaultEntries.length}
          />
        </div>
      )}

      <div
        className="flex min-h-0 min-w-0 flex-1 gap-2"
        style={{ flexDirection: verticalTabs ? "row" : "column" }}
      >
        {tabBarFirst && tabStrip}

        {/* `relative isolate`: kabuk katmanları (araç çubuğu/sekme şeridi z-40)
            içerikteki arka plan katmanından (z-0) her zaman üstte kalır. */}
        <main
          data-glass
          className="relative isolate flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-content"
        >
          {toolbarTop && toolbar}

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
            <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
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
                  // Masaüstünde sayfa alt webview'de çizilir: panelin altında
                  // **kart/yer tutucu yoktur**, yalnızca sayfa zemini.
                  isTauriRuntime ? (
                    <div className="h-full w-full bg-content" data-pane-surface />
                  ) : (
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
              // Masaüstünde içerik alanının tamamı alt webview'e aittir.
              // Yer tutucu kart yalnızca tarayıcı önizlemesinde gösterilir.
              isTauriRuntime ? (
                <div className="h-full w-full bg-content" data-stage-surface />
              ) : (
                <WebStage tab={activeTab} onHome={handleHome} />
              )
            ) : (
              <HomePage
                key={activeTab.id}
                engine={preferences.engine}
                home={layout.home}
                onNavigate={handleSubmitAddress}
                stage={homeStage}
                onStage={setHomeStage}
                background={homeBackground}
                onBackground={updateBackground}
              />
            )}
              {findOpen && (
                <FindBar
                  onSearch={handleFindSearch}
                  onStep={handleFindStep}
                  onClose={closeFind}
                />
              )}
            </div>

            {aiOpen && !isMobileShell && (
              <AiSidebar
                width={aiLayout.panel?.width ?? aiWidth}
                availableWidth={rect.width}
                onWidth={setAiWidth}
                onClose={() => setAiOpen(false)}
                webviewVisible={!overlay.hide && !vaultOpen && !turbo.recovery && isTauriRuntime}
              />
            )}
          </div>

          {/* Ortak oturum paneli (araç çubuğunun üstünde, kabuk katmanı) */}
          {coBrowseOpen && (
            <CoBrowsePanel api={coBrowse} onClose={() => setCoBrowseOpen(false)} />
          )}

          {!toolbarTop && toolbar}
        </main>

        {/* Canlı çoklu imleç + uzak ses/ekran katmanları */}
        {coBrowse.state.status === "live" && (
          <>
            <CoBrowseCursors cursors={coBrowse.cursors} selfId={coBrowse.state.selfId} />
            <CoBrowseMedia
              streams={coBrowse.remoteStreams}
              names={Object.fromEntries(
                coBrowse.state.participants.map((participant) => [participant.id, participant.name]),
              )}
            />
          </>
        )}

        {!tabBarFirst && tabStrip}
      </div>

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
