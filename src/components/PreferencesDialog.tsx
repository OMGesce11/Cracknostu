import { Gauge, Globe2, Palette, Search, ShieldCheck, Settings as SettingsIcon, X } from "lucide-react";
import { useEffect } from "react";
import type { LayoutConfig } from "../lib/layout";
import type { Preferences } from "../lib/preferences";
import { SEARCH_ENGINES, type SearchEngineId } from "../lib/smartUrl";
import type { AppearanceSettings } from "../lib/appearance";
import { cn } from "../lib/utils";
import { AppearancePanel } from "./AppearancePanel";
import { LanguagePicker } from "./LanguagePicker";
import { useI18n } from "../i18n";
import { PerformancePanel } from "./PerformancePanel";
import { SecurePanel } from "./SecurePanel";
import { TorPanel } from "./TorPanel";
import type { TorStatus } from "../lib/bridge";
import { ToggleRow } from "./ToggleRow";
import type { DohProbe, SealStatus, SealTest } from "../lib/seal";
import type { DohConfig } from "../lib/doh";
import type { ProbeResult, TurboSettings } from "../lib/turbo";

export type PreferenceSection = "settings" | "appearance" | "performance" | "privacy";

type PreferencesDialogProps = {
  section: PreferenceSection;
  preferences: Preferences;
  onSectionChange: (section: PreferenceSection) => void;
  onUpdate: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  onLayout: (patch: Partial<LayoutConfig>) => void;
  onHome: (patch: Partial<LayoutConfig["home"]>) => void;
  appearance: AppearanceSettings;
  onAppearance: (patch: Partial<AppearanceSettings>) => void;
  onResetAppearance: () => void;
  onMergeWindows: () => void;
  onOpenCursorStore: () => void;
  onClose: () => void;
  /* Gizlilik ve güvenlik */
  seal: SealStatus | null;
  onSealRefresh: () => Promise<void>;
  onSealSelfTest: () => Promise<SealTest | null>;
  onMasterSet: (password: string) => Promise<boolean>;
  onMasterClear: (password: string) => Promise<boolean>;
  onSealLock: () => Promise<void>;
  onDohProbe: (server: string) => Promise<DohProbe | null>;
  onDoh: (patch: Partial<DohConfig>) => void;
  onNotice: (text: string, tone?: "info" | "error") => void;
  /* Tor ağı */
  tor: TorStatus | null;
  torBusy: boolean;
  onTorStart: () => void;
  onTorStop: () => void;
  onTorDownload: () => void;
  /* Performans ve Ağ */
  turboSettings: TurboSettings;
  turboStats: {
    blocked: number;
    heavyBlocked: number;
    cacheHits: number;
    savedBytes: number;
    textMode: boolean;
    site: string;
    enabled: boolean;
  };
  turboProbe: ProbeResult | null;
  turboProbing: boolean;
  turboSlow: boolean;
  turboTextMode: boolean;
  turboDesktop: boolean;
  onTurboSettings: (patch: Partial<TurboSettings>) => void;
  onTurboProbe: () => void;
  onTurboClearCache: () => void;
  onTurboFastRead: () => void;
};

const TITLE_KEYS: Record<PreferenceSection, string> = {
  settings: "settings.title",
  appearance: "settings.appearance",
  performance: "settings.performance",
  privacy: "settings.privacy",
};

export function PreferencesDialog({
  section,
  preferences,
  onSectionChange,
  onUpdate,
  onLayout,
  onHome,
  appearance,
  onAppearance,
  onResetAppearance,
  onMergeWindows,
  onOpenCursorStore,
  onClose,
  seal,
  onSealRefresh,
  onSealSelfTest,
  onMasterSet,
  onMasterClear,
  onSealLock,
  onDohProbe,
  onDoh,
  onNotice,
  tor,
  torBusy,
  onTorStart,
  onTorStop,
  onTorDownload,
  turboSettings,
  turboStats,
  turboProbe,
  turboProbing,
  turboSlow,
  turboTextMode,
  turboDesktop,
  onTurboSettings,
  onTurboProbe,
  onTurboClearCache,
  onTurboFastRead,
}: PreferencesDialogProps) {
  const { t } = useI18n();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-5">
      <div className="absolute inset-0 bg-navy/30 animate-fade" onClick={onClose} aria-hidden />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={t(TITLE_KEYS[section])}
        className="relative w-full max-w-[560px] overflow-hidden rounded-2xl bg-panel shadow-lift ring-1 ring-ink/10 animate-pop"
      >
        <div className="flex items-center gap-1 px-4 pt-3">
          <SectionTab
            active={section === "settings"}
            icon={SettingsIcon}
            label={t("settings.title")}
            onClick={() => onSectionChange("settings")}
          />
          <SectionTab
            active={section === "appearance"}
            icon={Palette}
            label={t("settings.appearance")}
            onClick={() => onSectionChange("appearance")}
          />
          <SectionTab
            active={section === "performance"}
            icon={Gauge}
            label={t("settings.performance")}
            onClick={() => onSectionChange("performance")}
          />
          <SectionTab
            active={section === "privacy"}
            icon={ShieldCheck}
            label={t("settings.privacy")}
            onClick={() => onSectionChange("privacy")}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            title={`${t("common.close")} (Esc)`}
            className="mb-1.5 ml-auto grid h-7 w-7 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>

        <div className="max-h-[64vh] overflow-y-auto scroll-quiet px-5 pb-5 pt-4">
          {section === "settings" && (
            <div className="flex flex-col gap-5">
              <section data-settings-language>
                <div className="mb-2.5 flex items-center gap-2">
                  <Globe2 size={13} strokeWidth={1.5} className="text-inkmuted" />
                  <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
                    {t("settings.languageTitle")}
                  </h3>
                </div>
                <p className="mb-2 text-[calc(11px*var(--cn-text))] leading-relaxed text-inkmuted/80">
                  {t("settings.languageHint")}
                </p>
                <LanguagePicker className="w-fit" />
              </section>

              <div className="h-px w-full bg-ink/8" />

              <section>
                <div className="mb-2.5 flex items-center gap-2">
                  <Search size={13} strokeWidth={1.5} className="text-inkmuted" />
                  <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
                    Arama motoru
                  </h3>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((id) => {
                    const engine = SEARCH_ENGINES[id];
                    const active = preferences.engine === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdate("engine", id)}
                        aria-pressed={active}
                        className={cn(
                          "rounded-lg px-3 py-2 text-[calc(12px*var(--cn-text))] font-medium transition-colors",
                          active
                            ? "bg-accent/15 text-accent"
                            : "bg-ink/5 text-inkmuted hover:bg-ink/9 hover:text-ink",
                        )}
                      >
                        {engine.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="h-px w-full bg-ink/8" />

              <ToggleRow
                title="Ana sayfada kısayollar"
                description="Sık kullanılan beş siteyi giriş ekranında göster."
                checked={preferences.layout.home.shortcuts}
                onChange={(value) => onHome({ shortcuts: value })}
              />

              <p className="text-[calc(11px*var(--cn-text))] leading-relaxed text-inkmuted/80">
                Yerleşim ve renkler <span className="font-medium text-inkmuted">Görünüm</span> sekmesinde.
              </p>
            </div>
          )}

          {section === "appearance" && (
            <AppearancePanel
              layout={preferences.layout}
              onLayout={onLayout}
              onHome={onHome}
              appearance={appearance}
              onAppearance={onAppearance}
              onResetAppearance={onResetAppearance}
              onMergeWindows={onMergeWindows}
              onOpenCursorStore={onOpenCursorStore}
            />
          )}

          {section === "performance" && (
            <PerformancePanel
              settings={turboSettings}
              stats={turboStats}
              probe={turboProbe}
              probing={turboProbing}
              slow={turboSlow}
              textMode={turboTextMode}
              desktop={turboDesktop}
              onSettings={onTurboSettings}
              onProbe={onTurboProbe}
              onClearCache={onTurboClearCache}
              onFastRead={onTurboFastRead}
            />
          )}

          {section === "privacy" && (
            <div className="flex flex-col gap-4">
              <p className="text-[calc(11.5px*var(--cn-text))] leading-relaxed text-inkmuted">
                Cracknostu hesap, giriş ekranı veya telemetri içermez. Tarama verisi cihazınızda
                şifreli kodlar hâlinde kalır.
              </p>

              <TorPanel
                status={tor}
                busy={torBusy}
                onStart={onTorStart}
                onStop={onTorStop}
                onDownload={onTorDownload}
              />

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
              <ToggleRow
                title="Arama önerileri gönderme"
                description="Açıkken yazdığınız hiçbir karakter arama motoruna iletilmez."
                checked={!preferences.sendSearchHints}
                onChange={(value) => onUpdate("sendSearchHints", !value)}
              />

              <p className="text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/70">
                Kalkan sayaçları sayfa yüklenirken Rust tarafında tutulur; üçüncü taraf çerez
                engeli WebView politikasına bağlıdır. DoH seçimi yukarıda, mühür ve ana parola
                aynı bölümde.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-ink/8 px-5 py-3">
          <span className="text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted/70">Cracknostu v0.1</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-accent px-4 py-1.5 text-[calc(12px*var(--cn-text))] font-medium text-surface transition hover:brightness-110 active:scale-[0.98]"
          >
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
}

type SectionTabProps = {
  active: boolean;
  icon: typeof SettingsIcon;
  label: string;
  onClick: () => void;
};

function SectionTab({ active, icon: Icon, label, onClick }: SectionTabProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[calc(12px*var(--cn-text))] font-medium transition-colors",
        active ? "bg-ink/8 text-ink" : "text-inkmuted hover:bg-ink/5 hover:text-ink",
      )}
    >
      <Icon size={13} strokeWidth={1.5} />
      {label}
    </button>
  );
}
