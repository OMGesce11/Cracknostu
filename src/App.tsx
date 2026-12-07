import { CircleCheck, TriangleAlert, X, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiSidebar } from "./components/AiSidebar";
import { HomePage } from "./components/HomePage";
import { OfflineStrip } from "./components/OfflineStrip";
import { PreferencesDialog, type PreferenceSection } from "./components/PreferencesDialog";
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
import { bridgeTarget, pickBestHit, type PopularCard } from "./lib/extensionBridge";
import { useBrowser, type Orientation } from "./hooks/useBrowser";
import { useContentRect } from "./hooks/useContentRect";
import { useShieldStats } from "./hooks/useShieldStats";
import {
  closeTabWebview,
  detachTabToWindow,
  isTauriRuntime,
  mergeAllWindows,
  onMergeTabs,
  onTabEvent,
  reloadTabWebview,
  reportWindowTabs,
  syncTab,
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
import { AI_DEFAULT, computePaneRects, insetPaneRects, layoutWithAi } from "./lib/split";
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

  /* ---------- Bölünmüş panel geometrisi ---------- */
  // Bölme yokken de tek panel vardır: aktif sekme.
  const paneTabs = browser.panes.length > 0 ? browser.panes : [activeTab];

  // Yan panel açıksa ana içerik o kadar daralır; aynı hesap hem DOM hem
  // alt webview yerleşiminde kullanılır (iki taraf üst üste binmesin).
  const aiLayout = useMemo(
    () =>
      layoutWithAi(
        { width: rect.width, height: rect.height },
        aiOpen && !isMobileShell ? aiWidth : null,
      ),
    [aiOpen, aiWidth, rect.width, rect.height],
  );

  const paneRects = useMemo(
    () =>
      computePaneRects(
        Math.max(1, paneTabs.length),
        browser.splitOrientation,
        browser.splitRatio,
        browser.splitRowRatio,
        aiLayout.main,
      ),
    [
      paneTabs.length,
      browser.splitOrientation,
      browser.splitRatio,
      browser.splitRowRatio,
      aiLayout.main,
    ],
  );

  /**
   * Açık menünün altına kadar olan kaydırma (px).
   *
   * Menü ölçülmüşse tam alt kenarı, ölçülmemişse güvenli varsayılan kullanılır.
   * Sayfadan her zaman görünür bir şerit kalacak şekilde sınırlanır.
   */
  const menuInset = overlayInset(overlay, rect.y, rect.height);

  /* ---------- Sekme webview senkronizasyonu ---------- */
  useEffect(() => {
    if (!isTauriRuntime) return;
    if (rect.width < 2 || rect.height < 2) return;

    const timer = window.setTimeout(() => {
      // Kasa kitaplığı içerik alanını kaplar: sekmeler tamamen gizlenir.
      if (vaultOpen) {
        void syncTab({ panes: [], visible: false, focus: null });
        return;
      }

      // Menü açıkken panellerin üstü kırpılır: sayfa gizlenmez, menünün
      // altından başlar; menü kapanınca eski tam yüksekliğine döner.
      const stagePanes = menuInset > 0 ? insetPaneRects(paneRects, menuInset) : paneRects;

      let focusLabel: string | null = null;
      const panes = paneTabs
        .map((tab, index) => {
          const paneRect = stagePanes[index];
          if (!paneRect || !tab.url) return null;
          const navigate = renderedUrl.current[tab.label] !== tab.url;
          if (navigate) {
            renderedUrl.current[tab.label] = tab.url;
            focusLabel = tab.label;
          }
          return {
            label: tab.label,
            url: tab.url,
            navigate,
            x: rect.x + paneRect.x,
            y: rect.y + paneRect.y,
            width: paneRect.width,
            height: paneRect.height,
          };
        })
        .filter((pane): pane is NonNullable<typeof pane> => Boolean(pane));

      // Duck.ai yan paneli de gerçek bir alt webview olarak yerleştirilir.
      if (aiLayout.panel) {
        const [aiRect] =
          menuInset > 0 ? insetPaneRects([aiLayout.panel], menuInset) : [aiLayout.panel];
        panes.push({
          label: aiLabel,
          url: AI_URL,
          navigate: false,
          x: rect.x + aiRect.x,
          y: rect.y + aiRect.y,
          width: aiRect.width,
          height: aiRect.height,
        });
      }

      const tabLabels = panes.filter((pane) => pane.label !== aiLabel).map((pane) => pane.label);

      void syncTab({
        panes,
        // Yalnızca tam ekran modal (ayarlar) sayfayı gizler. Menü ve
        // popover'larda sayfa görünür kalır; paneller menünün altına kayar.
        visible: !overlay.hide && !vaultOpen,
        focus: focusLabel ?? (tabLabels.length === 1 ? tabLabels[0] : null),
      });
    }, 90);

    return () => window.clearTimeout(timer);
  }, [
    paneTabs,
    paneRects,
    rect,
    menuInset,
    overlay.hide,
    vaultOpen,
    activeLabel,
    aiLayout,
    aiLabel,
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
    goBack,
    goForward,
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
      aiOpen={aiOpen}
      onToggleAi={() => setAiOpen((value) => !value)}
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

        <main data-glass className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-content">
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
            {vaultOpen ? (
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
                renderPane={(tab) => (
                  <WebStage
                    tab={tab}
                    compact={paneTabs.length > 1}
                    onHome={() => {
                      handleSelectTab(tab.id);
                      handleHome();
                    }}
                  />
                )}
              />
            ) : activeUrl ? (
              <WebStage tab={activeTab} onHome={handleHome} />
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
                webviewVisible={!overlay.hide && !vaultOpen && isTauriRuntime}
              />
            )}
          </div>

          {!toolbarTop && toolbar}
        </main>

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
