import { MediaPlayerPage } from "./MediaPlayerPage";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  Clock3,
  Download,
  ExternalLink,
  FileUp,
  Gauge,
  Globe2,
  HardDriveDownload,
  Info,
  KeyRound,
  LoaderCircle,
  Lock,
  Palette,
  Puzzle,
  RotateCcw,
  Rocket,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AppearanceSettings } from "../lib/appearance";
import type { LayoutConfig } from "../lib/layout";
import type { DohProbe, SealStatus, SealTest } from "../lib/seal";
import type { Preferences } from "../lib/preferences";
import {
  INTERNAL_PAGES,
  internalPage,
  type InternalPageId,
} from "../lib/internal";
import {
  SETTINGS_SECTIONS,
  highlightParts,
  searchSettings,
  type SettingsSectionId,
} from "../lib/settingsSearch";
import { LOGO_INK } from "../lib/brand";
import { SEARCH_ENGINES, type SearchEngineId } from "../lib/smartUrl";
import { sealClear, sealList, type SealedRecord } from "../lib/seal";
import { cn } from "../lib/utils";
import { AppearancePanel } from "./AppearancePanel";
import { CursorStorePanel } from "./CursorStorePanel";
import { CrxSection } from "./CrxSection";
import { PerformancePanel } from "./PerformancePanel";
import { SecurePanel } from "./SecurePanel";
import { Segmented } from "./Segmented";
import { ToggleRow } from "./ToggleRow";
import { LanguagePicker } from "./LanguagePicker";
import { useI18n } from "../i18n";
import { UpdateSettings } from "./UpdateNotification";
import type { UpdatesApi } from "../lib/updateClient";
import {
  clockTime,
  hostOf,
  parseData,
  relativeTime,
  visitTitle,
  type DownloadData,
  type HistoryData,
} from "../lib/records";

/* ------------------------------------------------------------------ */
/* Tipler                                                              */
/* ------------------------------------------------------------------ */

export type InternalVersion = {
  app: string;
  chromium: string;
  electron: string;
  node: string;
  platform: string;
};

export type ShortcutInfo = { keys: string; label: string };

export type InternalPageProps = {
  page: InternalPageId;
  /** Adresteki `#çapa` (ör. `cracknostu://settings#privacy`). */
  anchor?: string;
  /** Ayarlar / görünüm verisi */
  preferences: Preferences;
  onUpdate: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  onLayout: (patch: Partial<LayoutConfig>) => void;
  onHome: (patch: Partial<LayoutConfig["home"]>) => void;
  appearance: AppearanceSettings;
  onAppearance: (patch: Partial<AppearanceSettings>) => void;
  onResetAppearance: () => void;
  onResetAll: () => void;
  onMergeWindows: () => void;
  /** Gizlilik */
  seal: SealStatus | null;
  onSealRefresh: () => Promise<void>;
  onSealSelfTest: () => Promise<SealTest | null>;
  onMasterSet: (password: string) => Promise<boolean>;
  onMasterClear: (password: string) => Promise<boolean>;
  onSealLock: () => Promise<void>;
  onDohProbe: (server: string) => Promise<DohProbe | null>;
  onDoh: (patch: Partial<Preferences["doh"]>) => void;
  onClearData: () => void;
  /** Performans */
  turboSettings: Preferences["turbo"];
  turboStats: Parameters<typeof PerformancePanel>[0]["stats"];
  turboProbe: Parameters<typeof PerformancePanel>[0]["probe"];
  turboProbing: boolean;
  turboSlow: boolean;
  turboTextMode: boolean;
  turboDesktop: boolean;
  onTurboSettings: (patch: Partial<Preferences["turbo"]>) => void;
  onTurboProbe: () => void;
  onTurboClearCache: () => void;
  onTurboFastRead: () => void;
  /** Gezinme */
  onNavigate: (url: string) => void;
  onOpenInternal: (id: InternalPageId) => void;
  onOpenLibrary: (tab: "bookmarks" | "history" | "downloads" | "passwords") => void;
  onNotice: (text: string, tone?: "info" | "error") => void;
  /** Kayıtlar */
  recordsReady: boolean;
  vaultCount: number;
  vaultEntries: Parameters<typeof import("./VaultPage").VaultPage>[0]["entries"];
  vaultLoading: boolean;
  onOpenVaultEntry: (entry: Parameters<typeof import("./VaultPage").VaultPage>[0]["entries"][number]) => void;
  onDeleteVaultEntry: (entry: Parameters<typeof import("./VaultPage").VaultPage>[0]["entries"][number]) => void;
  onRefreshVault: () => void;
  /** Sürüm ve kısayollar */
  version: InternalVersion;
  updates?: UpdatesApi;
  shortcuts: ShortcutInfo[];
  /** `cracknostu://newtab` için hazır ana sayfa düğümü. */
  home: ReactNode;
};

/* ------------------------------------------------------------------ */
/* Ortak parçalar                                                      */
/* ------------------------------------------------------------------ */

const SECTION_ICONS: Record<string, typeof Rocket> = {
  rocket: Rocket,
  palette: Palette,
  shield: ShieldCheck,
  lock: Lock,
  search: Search,
  puzzle: Puzzle,
  key: KeyRound,
  download: Download,
  gauge: Gauge,
  rotate: RotateCcw,
  info: Info,
};

/** Sorguya göre metni vurgular (`<mark>`). */
export function Highlight({ text, query }: { text: string; query: string }) {
  const parts = highlightParts(text, query);
  if (!query.trim()) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) =>
        part.match ? (
          <mark
            key={`${part.text}-${index}`}
            data-highlight
            className="rounded bg-amber-300/60 px-0.5 text-ink"
          >
            {part.text}
          </mark>
        ) : (
          <span key={`${part.text}-${index}`}>{part.text}</span>
        ),
      )}
    </>
  );
}

/**
 * Adres çapasını kategoriye çevirir.
 * (`cracknostu://settings#privacy`, eski menüdeki `performance` → `system`.)
 */
export function sectionFromAnchor(anchor?: string): SettingsSectionId {
  const value = String(anchor || "").trim().toLowerCase();
  const aliases: Record<string, SettingsSectionId> = {
    settings: "start",
    start: "start",
    appearance: "appearance",
    gorunum: "appearance",
    shields: "shields",
    kalkanlar: "shields",
    privacy: "privacy",
    gizlilik: "privacy",
    search: "search",
    extensions: "extensions",
    uzantilar: "extensions",
    vault: "vault",
    kasa: "vault",
    downloads: "downloads",
    system: "system",
    performance: "system",
    performans: "system",
    reset: "reset",
    about: "about",
  };
  return aliases[value] ?? "start";
}

/** Tam sayfa dahili ekran kabuğu (Chrome'daki `chrome://` sayfaları gibi). */
export function InternalFrame({
  id,
  title,
  subtitle,
  icon: Icon,
  actions,
  children,
  wide = false,
  bare = false,
}: {
  /** Dahili sayfa kimliği (`data-internal-page` çengeli). */
  id?: InternalPageId;
  title: string;
  subtitle?: string;
  icon: typeof Rocket;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  bare?: boolean;
}) {
  return (
    <div
      data-internal-page={id}
      className="flex h-full min-h-0 w-full flex-col overflow-y-auto scroll-quiet bg-content"
    >
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-4 px-6 py-6",
          wide ? "max-w-[1180px]" : "max-w-[880px]",
          bare && "px-0 py-0",
        )}
      >
        {!bare && (
          <header className="flex items-start gap-3" data-internal-header>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent/12 text-accent ring-1 ring-accent/20">
              <Icon size={20} strokeWidth={1.5} />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[calc(20px*var(--cn-text))] font-semibold text-ink">{title}</h1>
              {subtitle && (
                <p className="mt-0.5 text-[calc(11.5px*var(--cn-text))] leading-relaxed text-inkmuted/85">
                  {subtitle}
                </p>
              )}
            </div>
            {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
          </header>
        )}
        {children}
      </div>
    </div>
  );
}

/** Yuvarlatılmış ayar kartı. */
export function SettingCard({
  title,
  description,
  children,
  icon: Icon,
  query = "",
  id,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  icon?: typeof Rocket;
  query?: string;
  id?: string;
}) {
  return (
    <section
      data-setting={id}
      className="rounded-2xl bg-panel/85 p-4 shadow-soft ring-1 ring-ink/8"
    >
      <div className="flex items-start gap-2">
        {Icon && <Icon size={14} strokeWidth={1.5} className="mt-0.5 shrink-0 text-inkmuted" />}
        <div className="min-w-0 flex-1">
          <h2 className="text-[calc(13.5px*var(--cn-text))] font-semibold text-ink">
            <Highlight text={title} query={query} />
          </h2>
          {description && (
            <p className="mt-0.5 text-[calc(11px*var(--cn-text))] leading-relaxed text-inkmuted/85">
              <Highlight text={description} query={query} />
            </p>
          )}
        </div>
      </div>
      {children && <div className="mt-3 flex flex-col gap-3">{children}</div>}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ayarlar                                                             */
/* ------------------------------------------------------------------ */

/**
 * **Tam sayfa modern Ayarlar** (`cracknostu://settings`, `chrome://settings`).
 *
 * Brave/Chrome düzeni: solda logo + kategoriler, üstte "Ayarlarda arayın"
 * kutusu, ortada yuvarlatılmış kartlar. Arama canlıdır: eşleşmeyen kartlar
 * gizlenir, eşleşen parça vurgulanır, boş sonuçta "sonuç yok" görünür.
 */
export function SettingsPage(props: InternalPageProps) {
  const {
    preferences,
    onUpdate,
    onLayout,
    onHome,
    appearance,
    onAppearance,
    onResetAppearance,
    onResetAll,
    onMergeWindows,
    seal,
    onSealRefresh,
    onSealSelfTest,
    onMasterSet,
    onMasterClear,
    onSealLock,
    onDohProbe,
    onDoh,
    onClearData,
    onOpenLibrary,
    onOpenInternal,
    onNavigate,
    onNotice,
    version,
    shortcuts,
  } = props;
  const { t } = useI18n();

  const [query, setQuery] = useState("");
  const [section, setSection] = useState<SettingsSectionId>(() => sectionFromAnchor(props.anchor));
  /** Kaydırma kabı ve bölüm çıpaları: sol menü → yumuşak kaydırma. */
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Partial<Record<SettingsSectionId, HTMLDivElement | null>>>({});
  /** Kullanıcı menüden bir kategori seçtiğinde kaydırma sürüyor mu? */
  const smoothTarget = useRef<SettingsSectionId | null>(null);
  const result = useMemo(() => searchSettings(query), [query]);
  const searching = result.query.length > 0;
  const matches = result.matches;

  const showSection = (id: SettingsSectionId) => !searching || result.sections.includes(id);
  const show = (id: string) => !searching || !matches || matches.has(id);
  const visibleSections = SETTINGS_SECTIONS.filter((entry) => showSection(entry.id));
  const activeSection = searching ? (visibleSections[0]?.id ?? section) : section;

  /**
   * Sol menüden kategori seçimi: ilgili bölüm **yumuşakça** görünür alana
   * kaydırılır (`scrollIntoView({ behavior: "smooth" })`), kategori anında
   * vurgulanır. Arama sırasında liste eşleşenlerle daraldığı için sorgu
   * temizlenir.
   */
  const pickSection = useCallback((id: SettingsSectionId) => {
    setSection(id);
    setQuery("");
    smoothTarget.current = id;
    // Önce DOM güncellensin (arama temizlenince bölümler geri gelir).
    const scroll = () => {
      const target = sectionRefs.current[id];
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    if (typeof window === "undefined") return;
    window.requestAnimationFrame(() => window.requestAnimationFrame(scroll));
  }, []);

  /**
   * Kaydırma konumuna göre **aktif kategori** (scroll-spy).
   *
   * Bölümün üst kenarı kabın üstüne en son geçen bölüm etkin sayılır; böylece
   * menüde hangi bölümde olduğunuz her zaman görünür.
   */
  const handleScroll = useCallback(() => {
    if (searching) return;
    const container = scrollRef.current;
    if (!container) return;
    const top = container.scrollTop;
    let current: SettingsSectionId = SETTINGS_SECTIONS[0]?.id ?? "start";
    for (const entry of SETTINGS_SECTIONS) {
      const node = sectionRefs.current[entry.id];
      if (!node) continue;
      // `offsetTop` kapsayıcıya göre; 48 px pay menü vurgusunu erken kaydırır.
      if (node.offsetTop - top <= 48) current = entry.id;
    }
    setSection((previous) => (previous === current ? previous : current));
  }, [searching]);

  return (
    <div data-settings-page className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-content md:flex-row">
      {/* Sol kenar çubuğu */}
      <aside
        data-settings-sidebar
        className="flex w-full shrink-0 flex-col gap-3 border-b border-ink/8 bg-panel/60 px-3 py-3 md:w-[268px] md:border-b-0 md:border-r md:py-4"
      >
        <div className="flex items-center gap-2 px-1">
          <img src={LOGO_INK} alt="Cracknostu" className="h-7 w-7 rounded-lg" />
          <div className="min-w-0">
            <p className="truncate text-[calc(13px*var(--cn-text))] font-semibold text-ink">Cracknostu</p>
            <p className="truncate text-[calc(9.5px*var(--cn-text))] uppercase tracking-[0.14em] text-inkmuted/70">
              Ayarlar
            </p>
          </div>
        </div>

        <nav aria-label="Ayar kategorileri" className="flex flex-row gap-0.5 overflow-x-auto scroll-quiet md:flex-col md:overflow-y-auto">
          {SETTINGS_SECTIONS.map((entry) => {
            const Icon = SECTION_ICONS[entry.icon] ?? Info;
            const active = activeSection === entry.id;
            const hidden = searching && !showSection(entry.id);
            return (
              <button
                key={entry.id}
                type="button"
                data-settings-nav={entry.id}
                aria-current={active ? "page" : undefined}
                onClick={() => pickSection(entry.id)}
                className={cn(
                  "flex shrink-0 items-center gap-2 rounded-xl px-2 py-2 text-left transition-colors",
                  active ? "bg-accent/14 text-accent ring-1 ring-accent/25" : "text-inkmuted hover:bg-ink/6 hover:text-ink",
                  hidden && "opacity-40",
                )}
              >
                <Icon size={14} strokeWidth={1.5} className="shrink-0" />
                <span className="min-w-0 flex-1 truncate text-[calc(11.5px*var(--cn-text))] font-medium">
                  {entry.label}
                </span>
                {searching && (result.bySection.get(entry.id)?.length ?? 0) > 0 && (
                  <span className="shrink-0 rounded-full bg-accent/15 px-1.5 text-[calc(9px*var(--cn-text))] font-semibold text-accent">
                    {result.bySection.get(entry.id)?.length}
                  </span>
                )}
                <ChevronRight size={11} strokeWidth={1.5} className={cn("shrink-0 opacity-0", active && "opacity-60")} />
              </button>
            );
          })}
        </nav>

        <div className="mt-auto hidden rounded-xl bg-ink/4 px-2.5 py-2 text-[calc(9.5px*var(--cn-text))] leading-relaxed text-inkmuted/70 md:block">
          <p className="font-semibold text-inkmuted">cracknostu://settings</p>
          <p>chrome://settings yazımı da çalışır.</p>
        </div>
      </aside>

      {/* Orta içerik */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-ink/8 px-5 py-3">
          <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-surface/85 px-3 ring-1 ring-ink/10 focus-within:ring-accent/45">
            <Search size={14} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Ayarlarda arayın"
              aria-label="Ayarlarda arayın"
              data-settings-search
              spellCheck={false}
              className="h-full min-w-0 flex-1 select-text bg-transparent text-[calc(12px*var(--cn-text))] text-ink outline-none placeholder:text-inkmuted/60"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Aramayı temizle"
                className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-inkmuted transition hover:bg-ink/10 hover:text-ink"
              >
                <X size={11} strokeWidth={1.5} />
              </button>
            )}
          </div>
          {searching && (
            <span
              data-settings-result-count
              className="shrink-0 rounded-full bg-accent/12 px-2 py-1 text-[calc(10px*var(--cn-text))] font-semibold text-accent"
            >
              {result.count} sonuç
            </span>
          )}
        </div>

        <div
          ref={scrollRef}
          onScroll={handleScroll}
          data-settings-scroll
          className="min-h-0 flex-1 overflow-y-auto scroll-quiet px-5 py-4"
        >
          {searching && result.count === 0 && (
            <div data-settings-empty className="flex flex-col items-center gap-2 py-16 text-center">
              <Search size={26} strokeWidth={1.25} className="text-inkmuted/50" />
              <p className="text-[calc(13px*var(--cn-text))] font-semibold text-ink">
                “{query.trim()}” için sonuç yok
              </p>
              <p className="max-w-[320px] text-[calc(11px*var(--cn-text))] leading-relaxed text-inkmuted/80">
                Farklı bir kelime deneyin: kalkan, ram, tema, uzantı, mühür…
              </p>
            </div>
          )}

          <div className="mx-auto flex w-full max-w-[820px] flex-col gap-3">
            {/* Başlayın */}
            {showSection("start") && (
              <div
                ref={(node) => {
                  sectionRefs.current.start = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="start"
              >
                {show("language") && (
                  <SettingCard
                    id="language"
                    icon={Globe2}
                    title={t("settings.languageTitle")}
                    description={t("settings.languageHint")}
                    query={query}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <LanguagePicker />
                      <span className="text-[calc(10.5px*var(--cn-text))] text-inkmuted">
                        {t("language.current")}
                      </span>
                    </div>
                  </SettingCard>
                )}

                {show("engine") && (
                  <SettingCard
                    id="engine"
                    icon={Rocket}
                    title="Arama motoru"
                    description="Adres çubuğuna yazılan kelimeler bu motorda aranır."
                    query={query}
                  >
                    <div className="grid grid-cols-3 gap-1.5">
                      {(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((id) => {
                        const engine = SEARCH_ENGINES[id];
                        const active = preferences.engine === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onUpdate("engine", id)}
                            className={cn(
                              "rounded-xl px-3 py-2 text-[calc(12px*var(--cn-text))] font-medium transition-colors",
                              active ? "bg-accent/15 text-accent ring-1 ring-accent/30" : "bg-ink/5 text-inkmuted hover:bg-ink/9 hover:text-ink",
                            )}
                          >
                            {engine.label}
                          </button>
                        );
                      })}
                    </div>
                  </SettingCard>
                )}

                {show("home-shortcuts") && (
                  <SettingCard id="home-shortcuts" title="Yeni sekme" description="Giriş ekranında görünecek öğeler." query={query}>
                    <ToggleRow
                      title="Kısayollar"
                      description="Sık kullanılan siteleri giriş ekranında göster."
                      checked={preferences.layout.home.shortcuts}
                      onChange={(value) => onHome({ shortcuts: value })}
                    />
                    <ToggleRow
                      title="Saat"
                      description="Canlı saati göster."
                      checked={preferences.layout.home.clock}
                      onChange={(value) => onHome({ clock: value })}
                    />
                    <ToggleRow
                      title="Arama kutusu"
                      description="Büyük arama alanını göster."
                      checked={preferences.layout.home.search}
                      onChange={(value) => onHome({ search: value })}
                    />
                  </SettingCard>
                )}

                {show("tab-bar") && (
                  <SettingCard id="tab-bar" title="Yerleşim" description="Sekmeler ve araç çubuğu nerede dursun?" query={query}>
                    <div className="flex flex-col gap-2">
                      <span className="text-[calc(11.5px*var(--cn-text))] font-medium text-ink">Sekme şeridi</span>
                      <Segmented
                        label="Sekme şeridi konumu"
                        options={[
                          { value: "top", label: "Üst" },
                          { value: "bottom", label: "Alt" },
                          { value: "left", label: "Sol" },
                          { value: "right", label: "Sağ" },
                        ]}
                        value={preferences.layout.tabBar}
                        onChange={(value) => onLayout({ tabBar: value as LayoutConfig["tabBar"] })}
                      />
                      <span className="text-[calc(11.5px*var(--cn-text))] font-medium text-ink">Kenar çubuğu</span>
                      <Segmented
                        label="Kenar çubuğu konumu"
                        options={[
                          { value: "left", label: "Sol" },
                          { value: "right", label: "Sağ" },
                          { value: "hidden", label: "Gizli" },
                        ]}
                        value={preferences.layout.sidebar}
                        onChange={(value) => onLayout({ sidebar: value as LayoutConfig["sidebar"] })}
                      />
                    </div>
                  </SettingCard>
                )}
              </div>
            )}

            {/* Görünüm */}
            {showSection("appearance") && (
              <div
                ref={(node) => {
                  sectionRefs.current.appearance = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="appearance"
              >
                <SettingCard
                  id="appearance-studio"
                  icon={Palette}
                  title="Görünüm ve kişiselleştirme"
                  description="157 seçenek: tema paketleri, tipografi, arka plan, imleç ve animasyon."
                  query={query}
                >
                  <AppearancePanel
                    layout={preferences.layout}
                    onLayout={onLayout}
                    onHome={onHome}
                    appearance={appearance}
                    onAppearance={onAppearance}
                    onResetAppearance={onResetAppearance}
                    onMergeWindows={onMergeWindows}
                    onOpenCursorStore={() => props.onOpenInternal("cursors")}
                  />
                </SettingCard>
              </div>
            )}

            {/* Kalkanlar */}
            {showSection("shields") && (
              <div
                ref={(node) => {
                  sectionRefs.current.shields = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="shields"
              >
                {show("block-trackers") && (
                  <SettingCard
                    id="block-trackers"
                    icon={ShieldCheck}
                    title="Kalkanlar"
                    description="İzleyici, reklam ve üçüncü taraf çerez engeli."
                    query={query}
                  >
                    <ToggleRow
                      title="İzleyici ve reklam engelleme"
                      description="Bilinen izleme alan adlarına yapılan istekleri engelle."
                      checked={preferences.blockTrackers}
                      onChange={(value) => onUpdate("blockTrackers", value)}
                    />
                    <ToggleRow
                      title="Üçüncü taraf çerezler"
                      description="Siteler arası takibi azaltmak için üçüncü taraf çerezleri engelle."
                      checked={preferences.blockThirdPartyCookies}
                      onChange={(value) => onUpdate("blockThirdPartyCookies", value)}
                    />
                  </SettingCard>
                )}
                {show("shield-sites") && (
                  <SettingCard
                    id="shield-sites"
                    title="Site bazlı kurallar"
                    description="Adres çubuğundaki kalkan düğmesinden siteyi geçici olarak serbest bırakabilir, element zapper ile kutuları gizleyebilirsin."
                    query={query}
                  >
                    <p className="text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/75">
                      Kalkan sayaçları her sayfa için ayrı tutulur; kural yoksa site varsayılan politikayla açılır.
                    </p>
                  </SettingCard>
                )}
              </div>
            )}

            {/* Gizlilik */}
            {showSection("privacy") && (
              <div
                ref={(node) => {
                  sectionRefs.current.privacy = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="privacy"
              >
                {show("seal") && (
                  <SettingCard
                    id="seal"
                    icon={Lock}
                    title="Gizli dil şifrelemesi"
                    description="AES-256-GCM, cihaza bağlı anahtar. Anahtar hiçbir zaman arayüze verilmez."
                    query={query}
                  >
                    <SecurePanel
                      status={seal}
                      onRefresh={onSealRefresh}
                      onNotice={onNotice}
                      onSelfTest={onSealSelfTest}
                      onMasterSet={onMasterSet}
                      onMasterClear={onMasterClear}
                      onLock={onSealLock}
                      onProbe={onDohProbe}
                      doh={preferences.doh}
                      onDoh={onDoh}
                    />
                  </SettingCard>
                )}
                {show("search-hints") && (
                  <SettingCard id="search-hints" title="Gizlilik" query={query}>
                    <ToggleRow
                      title="Arama önerileri gönderme"
                      description="Açıkken yazdığınız hiçbir karakter arama motoruna iletilmez."
                      checked={!preferences.sendSearchHints}
                      onChange={(value) => onUpdate("sendSearchHints", !value)}
                    />
                  </SettingCard>
                )}
                {show("clear-data") && (
                  <SettingCard
                    id="clear-data"
                    title="Tarama verilerini temizle"
                    description="Geçmiş, çerez ve önbellek kayıtlarını seçerek sil."
                    query={query}
                  >
                    <button
                      type="button"
                      onClick={onClearData}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-ink/6 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-ink transition hover:bg-ink/10"
                    >
                      <Trash2 size={12} strokeWidth={1.5} /> Verileri temizle…
                    </button>
                  </SettingCard>
                )}
              </div>
            )}

            {/* Arama motoru */}
            {showSection("search") && (
              <div
                ref={(node) => {
                  sectionRefs.current.search = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="search"
              >
                {show("search-engine") && (
                  <SettingCard
                    id="search-engine"
                    icon={Search}
                    title="Arama motoru"
                    description="Varsayılan arama sağlayıcısı."
                    query={query}
                  >
                    <div className="grid grid-cols-3 gap-1.5">
                      {(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((id) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={preferences.engine === id}
                          onClick={() => onUpdate("engine", id)}
                          className={cn(
                            "rounded-xl px-3 py-2 text-[calc(12px*var(--cn-text))] font-medium transition-colors",
                            preferences.engine === id
                              ? "bg-accent/15 text-accent ring-1 ring-accent/30"
                              : "bg-ink/5 text-inkmuted hover:bg-ink/9 hover:text-ink",
                          )}
                        >
                          {SEARCH_ENGINES[id].label}
                        </button>
                      ))}
                    </div>
                  </SettingCard>
                )}
                {show("search-engine-home") && (
                  <SettingCard
                    id="search-engine-home"
                    title="Başlangıç adresi"
                    description="Yeni sekmede açılacak adres."
                    query={query}
                  >
                    <p className="select-text rounded-xl bg-ink/5 px-3 py-2 font-mono text-[calc(11px*var(--cn-text))] text-inkmuted">
                      {SEARCH_ENGINES[preferences.engine].home}
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate(SEARCH_ENGINES[preferences.engine].home)}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-accent/12 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/20"
                    >
                      <ExternalLink size={12} strokeWidth={1.5} /> Aç
                    </button>
                  </SettingCard>
                )}
              </div>
            )}

            {/* Uzantılar */}
            {showSection("extensions") && (
              <div
                ref={(node) => {
                  sectionRefs.current.extensions = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="extensions"
              >
                {(show("extensions-list") || show("extensions-load")) && (
                  <SettingCard
                    id="extensions-list"
                    icon={Puzzle}
                    title="Uzantılar"
                    description="Kurulu Chrome uzantıları: aç/kapat, raptiye, kaldır."
                    query={query}
                  >
                    <CrxSection />
                    <button
                      type="button"
                      onClick={() => onOpenInternal("extensions")}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-accent/12 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/20"
                    >
                      Tüm uzantılar <ArrowRight size={12} strokeWidth={1.5} />
                    </button>
                  </SettingCard>
                )}
              </div>
            )}

            {/* Şifreler & Kasa */}
            {showSection("vault") && (
              <div
                ref={(node) => {
                  sectionRefs.current.vault = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="vault"
              >
                {show("passwords") && (
                  <SettingCard
                    id="passwords"
                    icon={KeyRound}
                    title="Şifreler"
                    description="Şifreli yerel kasada tutulan giriş bilgileri."
                    query={query}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenLibrary("passwords")}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-ink/6 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-ink transition hover:bg-ink/10"
                    >
                      Şifre kütüphanesini aç <ArrowRight size={12} strokeWidth={1.5} />
                    </button>
                  </SettingCard>
                )}
                {show("vault-pages") && (
                  <SettingCard
                    id="vault-pages"
                    icon={HardDriveDownload}
                    title="Çevrimdışı kasa"
                    description={`${props.vaultCount} sayfa çevrimdışı açılabilir durumda.`}
                    query={query}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenInternal("vault")}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-accent/12 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/20"
                    >
                      Kasayı aç <ArrowRight size={12} strokeWidth={1.5} />
                    </button>
                  </SettingCard>
                )}
              </div>
            )}

            {/* İndirilenler */}
            {showSection("downloads") && (
              <div
                ref={(node) => {
                  sectionRefs.current.downloads = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="downloads"
              >
                {show("downloads-list") && (
                  <SettingCard
                    id="downloads-list"
                    icon={Download}
                    title="İndirilenler"
                    description="İndirilen dosyalar ve kayıtlar."
                    query={query}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenInternal("downloads")}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-accent/12 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/20"
                    >
                      İndirme geçmişini aç <ArrowRight size={12} strokeWidth={1.5} />
                    </button>
                  </SettingCard>
                )}
                {show("downloads-save") && (
                  <SettingCard
                    id="downloads-save"
                    title="Sayfayı kasaya kaydet"
                    description="Açık sayfayı çevrimdışı kasa kaydı olarak sakla."
                    query={query}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenLibrary("downloads")}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-ink/6 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-ink transition hover:bg-ink/10"
                    >
                      <FileUp size={12} strokeWidth={1.5} /> Kayıt kütüphanesi
                    </button>
                  </SettingCard>
                )}
              </div>
            )}

            {/* Sistem */}
            {showSection("system") && (
              <div
                ref={(node) => {
                  sectionRefs.current.system = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="system"
              >
                {show("memory-mode") && (
                  <SettingCard
                    id="memory-mode"
                    icon={Gauge}
                    title="Sistem ve performans"
                    description="RAM modu, Turbo hızlandırma ve otomatik kurtarma."
                    query={query}
                  >
                    <PerformancePanel
                      settings={props.turboSettings}
                      stats={props.turboStats}
                      probe={props.turboProbe}
                      probing={props.turboProbing}
                      slow={props.turboSlow}
                      textMode={props.turboTextMode}
                      desktop={props.turboDesktop}
                      onSettings={props.onTurboSettings}
                      onProbe={props.onTurboProbe}
                      onClearCache={props.onTurboClearCache}
                      onFastRead={props.onTurboFastRead}
                    />
                  </SettingCard>
                )}
              </div>
            )}

            {/* Sıfırla */}
            {showSection("reset") && (
              <div
                ref={(node) => {
                  sectionRefs.current.reset = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="reset"
              >
                {show("reset-appearance") && (
                  <SettingCard
                    id="reset-appearance"
                    icon={RotateCcw}
                    title="Görünümü sıfırla"
                    description="Tema, renk ve tipografi ayarlarını varsayılana döndür."
                    query={query}
                  >
                    <button
                      type="button"
                      onClick={onResetAppearance}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-ink/6 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-ink transition hover:bg-ink/10"
                    >
                      <RotateCcw size={12} strokeWidth={1.5} /> Görünümü sıfırla
                    </button>
                  </SettingCard>
                )}
                {show("reset-all") && (
                  <SettingCard
                    id="reset-all"
                    title="Tüm ayarları sıfırla"
                    description="Arama motoru, kalkanlar, görünüm ve performans tercihleri fabrika değerine döner."
                    query={query}
                  >
                    <button
                      type="button"
                      onClick={onResetAll}
                      data-settings-reset-all
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-rose-500/12 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-rose-700 transition hover:bg-rose-500/20"
                    >
                      <Trash2 size={12} strokeWidth={1.5} /> Tüm ayarları sıfırla
                    </button>
                  </SettingCard>
                )}
              </div>
            )}

            {/* Hakkında */}
            {showSection("about") && (
              <div
                ref={(node) => {
                  sectionRefs.current.about = node;
                }}
                className="flex flex-col gap-3"
                data-settings-section="about"
              >
                {show("about-version") && (
                  <SettingCard
                    id="about-version"
                    icon={Info}
                    title="Cracknostu Hakkında"
                    description="Hesapsız, telemetrisiz masaüstü tarayıcı."
                    query={query}
                  >
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[calc(11px*var(--cn-text))]">
                      {[
                        ["Cracknostu", version.app],
                        ["Chromium", version.chromium],
                        ["Electron", version.electron],
                        ["Node", version.node],
                        ["Platform", version.platform],
                      ].map(([label, value]) => (
                        <div key={label} className="flex items-baseline justify-between gap-2 rounded-lg bg-ink/4 px-2 py-1">
                          <dt className="text-inkmuted/80">{label}</dt>
                          <dd className="truncate font-mono text-ink">{value || "—"}</dd>
                        </div>
                      ))}
                    </dl>
                    <button
                      type="button"
                      onClick={() => onOpenInternal("version")}
                      className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-accent/12 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/20"
                    >
                      cracknostu://version <ArrowRight size={12} strokeWidth={1.5} />
                    </button>
                  </SettingCard>
                )}
                {show("about-updates") && (
                  <SettingCard
                    id="about-updates"
                    icon={Download}
                    title="Güncellemeler"
                    description="Yeni sürüm ve paketleri GitHub Releases üzerinden güvenle indir."
                    query={query}
                  >
                    <UpdateSettings api={props.updates} />
                  </SettingCard>
                )}
                {show("about-links") && (
                  <SettingCard
                    id="about-links"
                    title="Dahili sayfalar ve kısayollar"
                    description="cracknostu:// ve chrome:// yazımlarının tamamı."
                    query={query}
                  >
                    <div className="flex flex-wrap gap-1.5">
                      {INTERNAL_PAGES.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => onOpenInternal(entry.id)}
                          className="rounded-lg bg-ink/5 px-2 py-1 font-mono text-[calc(10px*var(--cn-text))] text-inkmuted transition hover:bg-accent/12 hover:text-accent"
                        >
                          {entry.url}
                        </button>
                      ))}
                    </div>
                    <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-[calc(10.5px*var(--cn-text))] text-inkmuted/85">
                      {shortcuts.map((item) => (
                        <li key={item.keys} className="flex items-baseline justify-between gap-2">
                          <span className="truncate">{item.label}</span>
                          <kbd className="shrink-0 rounded bg-ink/8 px-1.5 py-0.5 font-mono text-[calc(9px*var(--cn-text))] text-ink">
                            {item.keys}
                          </kbd>
                        </li>
                      ))}
                    </ul>
                  </SettingCard>
                )}
              </div>
            )}

            <p className="pt-1 text-center text-[calc(9.5px*var(--cn-text))] text-inkmuted/55">
              {SETTINGS_SECTIONS.length} kategori · değişiklikler anında uygulanır ve bu cihazda saklanır.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Uzantılar                                                           */
/* ------------------------------------------------------------------ */

/** Tam sayfa uzantı yönetimi (`cracknostu://extensions`). */
export function ExtensionsPage(_props: InternalPageProps) {
  return (
    <InternalFrame
      id="extensions"
      icon={Puzzle}
      title="Uzantılar"
      subtitle="Chrome Web Store uzantıları gerçek Chromium motorunda çalışır. Raptiyelenen uzantılar araç çubuğunda görünür."
      actions={
        <button
          type="button"
          onClick={() => _props.onNavigate("https://chromewebstore.google.com/")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-accent/12 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/20"
        >
          <ExternalLink size={12} strokeWidth={1.5} /> Chrome Web Store
        </button>
      }
      wide
    >
      <div className="rounded-2xl bg-panel/85 p-4 shadow-soft ring-1 ring-ink/8">
        <CrxSection />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl bg-panel/70 p-4 ring-1 ring-ink/8">
          <h2 className="text-[calc(12.5px*var(--cn-text))] font-semibold text-ink">Kurulum yolları</h2>
          <ul className="mt-2 flex flex-col gap-1.5 text-[calc(11px*var(--cn-text))] leading-relaxed text-inkmuted/85">
            <li>• Mağaza sayfasında <strong>Cracknostu'ya İndir</strong> düğmesi.</li>
            <li>• Yönetim görünümünden mağaza bağlantısı veya uzantı kimliği.</li>
            <li>• <code>.crx</code> dosyası ya da açılmış klasör seçerek.</li>
          </ul>
        </div>
        <div className="rounded-2xl bg-panel/70 p-4 ring-1 ring-ink/8">
          <h2 className="text-[calc(12.5px*var(--cn-text))] font-semibold text-ink">Kısayollar</h2>
          <ul className="mt-2 flex flex-col gap-1 text-[calc(10.5px*var(--cn-text))] text-inkmuted/85">
            {[
              ["cracknostu://extensions", "Bu sayfa"],
              ["chrome://extensions", "Aynı sayfa"],
              ["Ctrl+Shift+X", "Element zapper"],
            ].map(([keys, label]) => (
              <li key={keys} className="flex items-baseline justify-between gap-2">
                <span>{label}</span>
                <kbd className="rounded bg-ink/8 px-1.5 py-0.5 font-mono text-[calc(9px*var(--cn-text))] text-ink">{keys}</kbd>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </InternalFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Geçmiş / İndirilenler                                               */
/* ------------------------------------------------------------------ */

type HistoryRow = { code: string; data: HistoryData; at: string };
type DownloadRow = { code: string; data: DownloadData; at: string };

/** Tam sayfa geçmiş (`cracknostu://history`, `chrome://history`). */
export function HistoryPage(props: InternalPageProps) {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  const load = async () => {
    setLoading(true);
    const list = await sealList("history");
    setRows(
      list.map((record: SealedRecord) => ({
        code: record.code,
        at: record.at,
        data: parseData<HistoryData>(record.data) ?? { url: "" },
      })),
    );
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = rows.filter((row) => {
    const needle = query.trim().toLocaleLowerCase("tr-TR");
    if (!needle) return true;
    return `${visitTitle(row.data)} ${row.data.url}`.toLocaleLowerCase("tr-TR").includes(needle);
  });

  return (
    <InternalFrame
      id="history"
      icon={Clock3}
      title="Geçmiş"
      subtitle="Ziyaret ettiğin sayfalar şifreli yerel kayıtta tutulur; hesapla eşitlenmez."
      wide
      actions={
        <button
          type="button"
          onClick={async () => {
            const removed = await sealClear("history");
            props.onNotice(`${removed} geçmiş kaydı silindi`);
            void load();
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink/6 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-ink transition hover:bg-ink/10"
        >
          <Trash2 size={12} strokeWidth={1.5} /> Geçmişi temizle
        </button>
      }
    >
      <div className="flex h-9 items-center gap-2 rounded-full bg-surface/85 px-3 ring-1 ring-ink/10 focus-within:ring-accent/45">
        <Search size={13} strokeWidth={1.5} className="text-inkmuted" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Geçmişte ara"
          aria-label="Geçmişte ara"
          className="h-full min-w-0 flex-1 bg-transparent text-[calc(12px*var(--cn-text))] text-ink outline-none placeholder:text-inkmuted/60"
        />
      </div>

      {loading ? (
        <p className="flex items-center gap-2 py-10 text-[calc(11.5px*var(--cn-text))] text-inkmuted">
          <LoaderCircle size={14} strokeWidth={1.5} className="animate-spin" /> Yükleniyor…
        </p>
      ) : filtered.length === 0 ? (
        <p data-empty-state className="py-12 text-center text-[calc(12px*var(--cn-text))] text-inkmuted/80">
          {rows.length === 0 ? "Henüz geçmiş kaydı yok." : "Aramanla eşleşen kayıt yok."}
        </p>
      ) : (
        <ul className="flex flex-col gap-1" data-history-list>
          {filtered.map((row) => (
            <li key={row.code}>
              <div className="group flex items-center gap-2 rounded-xl bg-panel/70 px-3 py-2 ring-1 ring-ink/8 hover:ring-accent/30">
                <button
                  type="button"
                  onClick={() => props.onNavigate(row.data.url)}
                  className="min-w-0 flex-1 text-left"
                  title={row.data.url}
                >
                  <p className="truncate text-[calc(12px*var(--cn-text))] font-medium text-ink">
                    {visitTitle(row.data)}
                  </p>
                  <p className="truncate text-[calc(10px*var(--cn-text))] text-inkmuted/75">
                    {hostOf(row.data.url) || row.data.url}
                  </p>
                </button>
                <span className="shrink-0 text-[calc(9.5px*var(--cn-text))] tabular-nums text-inkmuted/70">
                  {relativeTime(row.at)} · {clockTime(row.at)}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await sealClear("history");
                    void load();
                  }}
                  aria-label="Geçmişi temizle"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted/70 opacity-0 transition hover:bg-ink/8 hover:text-ink group-hover:opacity-100"
                >
                  <Trash2 size={11} strokeWidth={1.5} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </InternalFrame>
  );
}

/** Tam sayfa indirilenler (`cracknostu://downloads`, `chrome://downloads`). */
export function DownloadsPage(props: InternalPageProps) {
  const [rows, setRows] = useState<DownloadRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const list = await sealList("downloads");
    setRows(
      list.map((record: SealedRecord) => ({
        code: record.code,
        at: record.at,
        data: parseData<DownloadData>(record.data) ?? { name: "Dosya" },
      })),
    );
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <InternalFrame
      id="downloads"
      icon={Download}
      title="İndirilenler"
      subtitle="İndirilen dosyalar ve kasaya kaydedilen sayfalar."
      wide
      actions={
        <button
          type="button"
          onClick={async () => {
            const removed = await sealClear("downloads");
            props.onNotice(`${removed} indirme kaydı silindi`);
            void load();
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink/6 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-ink transition hover:bg-ink/10"
        >
          <Trash2 size={12} strokeWidth={1.5} /> Listeyi temizle
        </button>
      }
    >
      {loading ? (
        <p className="flex items-center gap-2 py-10 text-[calc(11.5px*var(--cn-text))] text-inkmuted">
          <LoaderCircle size={14} strokeWidth={1.5} className="animate-spin" /> Yükleniyor…
        </p>
      ) : rows.length === 0 ? (
        <p data-empty-state className="py-12 text-center text-[calc(12px*var(--cn-text))] text-inkmuted/80">
          Henüz indirilen dosya yok. İndirdiğin dosyalar burada listelenir.
        </p>
      ) : (
        <ul className="flex flex-col gap-1" data-downloads-list>
          {rows.map((row) => (
            <li
              key={row.code}
              className="flex items-center gap-2 rounded-xl bg-panel/70 px-3 py-2 ring-1 ring-ink/8"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent">
                <Download size={13} strokeWidth={1.5} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[calc(12px*var(--cn-text))] font-medium text-ink">
                  {row.data.name || "Dosya"}
                </p>
                <p className="truncate text-[calc(10px*var(--cn-text))] text-inkmuted/75">
                  {row.data.path || row.data.url || "kayıt"}
                </p>
              </div>
              <span className="shrink-0 text-[calc(9.5px*var(--cn-text))] text-inkmuted/70">
                {relativeTime(row.at)}
              </span>
              {row.data.url && (
                <button
                  type="button"
                  onClick={() => props.onNavigate(String(row.data.url))}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
                  aria-label="Kaynağı aç"
                >
                  <ExternalLink size={11} strokeWidth={1.5} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </InternalFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Sürüm                                                               */
/* ------------------------------------------------------------------ */

/** `cracknostu://version` — Cracknostu ve Chromium motor sürümleri. */
export function VersionPage(props: InternalPageProps) {
  const { version } = props;
  const rows: [string, string][] = [
    ["Cracknostu", version.app],
    ["Chromium motoru", version.chromium],
    ["Electron", version.electron],
    ["Node.js", version.node],
    ["Platform", version.platform],
    ["Kullanıcı aracısı", navigator.userAgent],
  ];

  return (
    <InternalFrame
      id="version"
      icon={Info}
      title="Sürüm"
      subtitle="Cracknostu hesapsız bir tarayıcıdır: telemetri, giriş ekranı ve bulut eşitleme yoktur."
      actions={
        <button
          type="button"
          onClick={() => props.onOpenInternal("settings")}
          className="inline-flex items-center gap-1.5 rounded-xl bg-accent/12 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/20"
        >
          Ayarlar <ArrowRight size={12} strokeWidth={1.5} />
        </button>
      }
    >
      <div className="overflow-hidden rounded-2xl bg-panel/85 ring-1 ring-ink/8">
        <table className="w-full text-left text-[calc(11.5px*var(--cn-text))]" data-version-table>
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label} className="border-b border-ink/6 last:border-0">
                <th scope="row" className="w-[190px] px-4 py-2.5 font-medium text-inkmuted">
                  {label}
                </th>
                <td className="select-text px-4 py-2.5 font-mono text-[calc(10.5px*var(--cn-text))] text-ink">
                  {value || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-2xl bg-panel/70 p-4 ring-1 ring-ink/8">
          <h2 className="text-[calc(12.5px*var(--cn-text))] font-semibold text-ink">Dahili adresler</h2>
          <ul className="mt-2 flex flex-col gap-1 text-[calc(10.5px*var(--cn-text))] text-inkmuted/85">
            {INTERNAL_PAGES.map((page) => (
              <li key={page.id} className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => props.onOpenInternal(page.id)}
                  className="truncate font-mono text-left text-accent hover:underline"
                >
                  {page.url.replace("cracknostu://", "chrome://")}
                </button>
                <span className="shrink-0 text-inkmuted/70">{page.title}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl bg-panel/70 p-4 ring-1 ring-ink/8">
          <h2 className="text-[calc(12.5px*var(--cn-text))] font-semibold text-ink">Kısayollar</h2>
          <ul className="mt-2 grid grid-cols-1 gap-1 text-[calc(10.5px*var(--cn-text))] text-inkmuted/85">
            {props.shortcuts.map((item) => (
              <li key={item.keys} className="flex items-baseline justify-between gap-2">
                <span className="truncate">{item.label}</span>
                <kbd className="shrink-0 rounded bg-ink/8 px-1.5 py-0.5 font-mono text-[calc(9px*var(--cn-text))] text-ink">
                  {item.keys}
                </kbd>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </InternalFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Kasa bağlantısı                                                     */
/* ------------------------------------------------------------------ */

/** `cracknostu://vault` — tam sayfa çevrimdışı kasa. */
export function VaultInternalPage(props: InternalPageProps) {
  return (
    <InternalFrame
      id="vault"
      icon={HardDriveDownload}
      title="Çevrimdışı Kasa"
      subtitle="Kaydedilen sayfalar internet olmadan açılır. Tüm kayıtlar cihazda şifreli tutulur."
      wide
      actions={
        <button
          type="button"
          onClick={props.onRefreshVault}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink/6 px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-ink transition hover:bg-ink/10"
        >
          <RotateCcw size={12} strokeWidth={1.5} /> Yenile
        </button>
      }
    >
      {props.vaultLoading ? (
        <p className="flex items-center gap-2 py-10 text-[calc(11.5px*var(--cn-text))] text-inkmuted">
          <LoaderCircle size={14} strokeWidth={1.5} className="animate-spin" /> Yükleniyor…
        </p>
      ) : props.vaultEntries.length === 0 ? (
        <p data-empty-state className="py-12 text-center text-[calc(12px*var(--cn-text))] text-inkmuted/80">
          Kasa boş. Araç çubuğundaki “Kasaya kaydet” düğmesiyle sayfa ekleyebilirsin.
        </p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2" data-vault-list>
          {props.vaultEntries.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center gap-2 rounded-2xl bg-panel/75 px-3 py-2.5 ring-1 ring-ink/8"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent">
                <BookOpen size={14} strokeWidth={1.5} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[calc(12px*var(--cn-text))] font-medium text-ink">{entry.title}</p>
                <p className="truncate text-[calc(10px*var(--cn-text))] text-inkmuted/75">{entry.url}</p>
              </div>
              <button
                type="button"
                onClick={() => props.onOpenVaultEntry(entry)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-accent transition hover:bg-accent/12"
                aria-label={`${entry.title} aç`}
              >
                <ArrowRight size={13} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => props.onDeleteVaultEntry(entry)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-inkmuted transition hover:bg-rose-500/12 hover:text-rose-700"
                aria-label={`${entry.title} sil`}
              >
                <Trash2 size={12} strokeWidth={1.5} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </InternalFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Yönlendirici                                                        */
/* ------------------------------------------------------------------ */

/** Adrese göre tam sayfa dahili ekranı çizer. */
export function InternalPages(props: InternalPageProps) {
  const page = internalPage(props.page);
  switch (props.page) {
    case "cursors":
      return <div className="h-full overflow-y-auto"><CursorStorePanel
        onApplyGallery={(id) => props.onAppearance({ cursorRoles: {}, cursorAnimations: {}, cursorFile: "", cursorUrl: "", cursorName: "", cursorStyle: id as AppearanceSettings["cursorStyle"] })}
        onApply={(roles, animations) => props.onAppearance({ cursorRoles: roles, cursorAnimations: animations || {}, cursorFile: "", cursorUrl: "", cursorName: "", cursorStyle: "default" })}
        onApplySingle={(cursor, name) => props.onAppearance({ cursorRoles: {}, cursorAnimations: cursor.frames.length > 1 ? { default: cursor } : {}, cursorFile: cursor.frames[0], cursorUrl: "", cursorName: name, cursorStyle: "default" })}
      /></div>;
    case "media":
      return <MediaPlayerPage />;
    case "newtab":
      return <>{props.home}</>;
    case "settings":
      return <SettingsPage {...props} />;
    case "extensions":
      return <ExtensionsPage {...props} />;
    case "history":
      return <HistoryPage {...props} />;
    case "downloads":
      return <DownloadsPage {...props} />;
    case "vault":
      return <VaultInternalPage {...props} />;
    case "version":
      return <VersionPage {...props} />;
    default:
      return (
        <InternalFrame icon={Info} title={page.title} subtitle={page.description}>
          <p className="text-[calc(12px*var(--cn-text))] text-inkmuted">Bu sayfa henüz hazır değil.</p>
        </InternalFrame>
      );
  }
}

/** Dahili sayfa sekmesi için kısa başlık. */
export function internalTitle(id: InternalPageId): string {
  return internalPage(id).title;
}
