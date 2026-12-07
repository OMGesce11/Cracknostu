import { Check, GaugeCircle, Search, ShieldCheck, Settings as SettingsIcon, X } from "lucide-react";
import { useEffect } from "react";
import type { Preferences } from "../lib/preferences";
import { SEARCH_ENGINES, type SearchEngineId } from "../lib/smartUrl";
import { cn } from "../lib/utils";

export type PreferenceSection = "settings" | "privacy";

type PreferencesDialogProps = {
  section: PreferenceSection;
  preferences: Preferences;
  onSectionChange: (section: PreferenceSection) => void;
  onUpdate: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  onClose: () => void;
};

export function PreferencesDialog({
  section,
  preferences,
  onSectionChange,
  onUpdate,
  onClose,
}: PreferencesDialogProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-5">
      <div
        className="absolute inset-0 bg-navy/35 backdrop-blur-[3px] animate-fade"
        onClick={onClose}
        aria-hidden
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={section === "settings" ? "Ayarlar" : "Gizlilik"}
        className="relative w-full max-w-[520px] overflow-hidden rounded-3xl border border-ink/12 bg-panel shadow-lift animate-pop"
      >
        <div className="flex items-center gap-2 border-b border-ink/10 px-5 pt-4">
          <SectionTab
            active={section === "settings"}
            icon={SettingsIcon}
            label="Ayarlar"
            onClick={() => onSectionChange("settings")}
          />
          <SectionTab
            active={section === "privacy"}
            icon={ShieldCheck}
            label="Gizlilik"
            onClick={() => onSectionChange("privacy")}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            title="Kapat (Esc)"
            className="mb-2 ml-auto grid h-8 w-8 place-items-center rounded-xl text-inkmuted transition hover:bg-ink/10 hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto scroll-quiet px-5 py-5">
          {section === "settings" ? (
            <div className="flex flex-col gap-5">
              <section>
                <div className="mb-2.5 flex items-center gap-2">
                  <Search size={14} className="text-accent" />
                  <h3 className="text-[12px] font-semibold uppercase tracking-[0.12em] text-inkmuted">
                    Arama motoru
                  </h3>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((id) => {
                    const engine = SEARCH_ENGINES[id];
                    const active = preferences.engine === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdate("engine", id)}
                        className={cn(
                          "flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-[12px] font-semibold transition",
                          active
                            ? "border-accent/50 bg-accent/12 text-accent"
                            : "border-ink/10 bg-canvas/30 text-inkmuted hover:bg-canvas/50 hover:text-ink",
                        )}
                      >
                        {active && <Check size={12} strokeWidth={3} />}
                        {engine.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="h-px w-full bg-ink/10" />

              <ToggleRow
                title="Ana sayfada kısayollar"
                description="Sık kullanılan 5 siteyi giriş ekranında göster."
                checked={preferences.showShortcuts}
                onChange={(value) => onUpdate("showShortcuts", value)}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="flex items-start gap-3 rounded-2xl border border-accent/15 bg-accent/6 p-3.5">
                <ShieldCheck size={16} className="mt-0.5 shrink-0 text-accent" />
                <p className="text-[11.5px] leading-relaxed text-inkmuted">
                  Cracknostu hesap, giriş ekranı veya telemetri içermez. Tarama verisi cihazınızda
                  kalır.
                </p>
              </div>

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

              <div className="flex items-start gap-2.5 rounded-2xl bg-canvas/35 p-3">
                <GaugeCircle size={14} className="mt-0.5 shrink-0 text-inkmuted" />
                <p className="text-[11px] leading-relaxed text-inkmuted">
                  Bu anahtarlar iskelet sürümünde yalnızca tercih olarak saklanır; motor tarafındaki
                  uygulama sonraki adımlarda eklenecek.
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-ink/10 bg-canvas/30 px-5 py-3.5">
          <span className="text-[10.5px] font-medium text-inkmuted/80">Cracknostu v0.1</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-accent px-4 py-2 text-[12px] font-semibold text-surface shadow-glow transition hover:brightness-105 active:scale-[0.98]"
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
      className={cn(
        "flex items-center gap-2 border-b-2 px-1 pb-2.5 pt-1 text-[12.5px] font-semibold transition",
        active
          ? "border-accent text-accent"
          : "border-transparent text-inkmuted hover:text-ink",
      )}
    >
      <Icon size={14} />
      {label}
    </button>
  );
}

type ToggleRowProps = {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
};

function ToggleRow({ title, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-inkmuted">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors duration-200",
          checked ? "bg-accent" : "bg-ink/25",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow-sm transition-all duration-200",
            checked ? "left-[22px]" : "left-0.5",
          )}
        />
      </button>
    </div>
  );
}
