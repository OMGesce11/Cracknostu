import { Activity, Database, Gauge, MemoryStick, Trash2, Wifi, Zap } from "lucide-react";
import { useEffect, useState } from "react";

import {
  formatBytes,
  probeSummary,
  statsSummary,
  turboSummary,
  type ProbeResult,
  type TurboSettings,
  type TurboStats,
} from "../lib/turbo";
import {
  MEMORY_MODE_INFO,
  readMemoryMode,
  sleepLabel,
  writeMemoryMode,
  type MemoryModeId,
  type MemoryModeState,
} from "../lib/memoryMode";
import { cn } from "../lib/utils";
import { ToggleRow } from "./ToggleRow";

/**
 * **Ayarlar → Performans ve Ağ** (kural 4).
 *
 * Kullanıcı buradan iki ana motoru yönetir:
 *  • **Turbo Hızlandırma Modu** — reklam/izleyici ve ağır kaynak engeli +
 *    yerel statik önbellek.
 *  • **Otomatik Kurtarma** — açılamayan sitede kasa kopyası ya da 3 saniyelik
 *    akıllı yeniden deneme kendiliğinden başlar.
 *
 * Altında etkin sekmenin canlı sayaçları (engellenen istek, önbellek isabeti,
 * kazanılan bayt) ve "Bağlantıyı sına" / "Önbelleği temizle" eylemleri yer alır.
 */
export type PerformancePanelProps = {
  settings: TurboSettings;
  stats: TurboStats;
  probe: ProbeResult | null;
  probing: boolean;
  slow: boolean;
  textMode: boolean;
  /** Masaüstü (Tauri) mi? Önizlemede bazı eylemler bilgilendirir. */
  desktop: boolean;
  onSettings: (patch: Partial<TurboSettings>) => void;
  onProbe: () => void;
  onClearCache: () => void;
  onFastRead: () => void;
};

/** Zaman aşımı ve yeniden deneme için hazır değerler. */
const TIMEOUT_CHOICES = [5_000, 10_000, 15_000, 20_000];
const RETRY_CHOICES = [2_000, 3_000, 5_000, 10_000];

export function PerformancePanel({
  settings,
  stats,
  probe,
  probing,
  slow,
  textMode,
  desktop,
  onSettings,
  onProbe,
  onClearCache,
  onFastRead,
}: PerformancePanelProps) {
  const [memory, setMemory] = useState<MemoryModeState | null>(null);

  useEffect(() => {
    let alive = true;
    void readMemoryMode().then((state) => {
      if (alive) setMemory(state);
    });
    return () => {
      alive = false;
    };
  }, []);

  const chooseMemory = (mode: MemoryModeId) => {
    void writeMemoryMode(mode).then((state) => {
      if (state) setMemory(state);
    });
  };

  return (
    <div className="flex flex-col gap-4" data-performance-panel>
      <div className="flex items-center gap-2">
        <Gauge size={13} strokeWidth={1.5} className="text-inkmuted" />
        <h3 className="text-[calc(11px*var(--cn-text))] font-semibold uppercase tracking-[0.12em] text-inkmuted">
          Performans ve Ağ
        </h3>
      </div>

      <p className="text-[calc(11px*var(--cn-text))] leading-relaxed text-inkmuted/85">
        {turboSummary(settings)}
      </p>

      <ToggleRow
        title="Turbo Hızlandırma Modu"
        description="İzleyici ve reklam isteklerini, ağır çerçeveleri ve 1,5 MB üstü kaynakları istek aşamasında keser; statik bileşenleri yerelde saklar."
        checked={settings.enabled}
        onChange={(value) => onSettings({ enabled: value })}
      />
      <ToggleRow
        title="Otomatik Kurtarma"
        description="Sayfa 10 saniye içinde açılmazsa kurtarma ekranı kendiliğinden devreye girer: kasa kopyası varsa açar, yoksa 3 saniyede bir yeniden dener."
        checked={settings.autoRecover}
        onChange={(value) => onSettings({ autoRecover: value })}
        muted={!settings.enabled}
      />
      <ToggleRow
        title="Ağır kaynakları engelle"
        description="Reklam çerçeveleri ve büyük medya dosyaları hiç indirilmez; sayfa çok daha hızlı çizilir."
        checked={settings.blockHeavy}
        onChange={(value) => onSettings({ blockHeavy: value })}
        muted={!settings.enabled}
      />
      <ToggleRow
        title="Yerel önbellek"
        description="Sık ziyaret edilen sitelerin CSS/JS/görselleri 7 gün boyunca cihazda tutulur; sonraki açılış anında olur."
        checked={settings.cacheAssets}
        onChange={(value) => onSettings({ cacheAssets: value })}
        muted={!settings.enabled}
      />

      <div className="h-px w-full bg-ink/8" />

      {/* Akıllı RAM Tasarrufu — Turbo'dan bağımsız çalışır. */}
      <ToggleRow
        title="Akıllı RAM Tasarrufu (Arka Plan Sekmelerini Uyut)"
        description="5 dakikadan uzun süre kullanılmayan arka plan sekmelerinin sayfası bellekten boşaltılır; başlık, simge ve adres korunur. Sekmeye döndüğünüz an sayfa kaldığı yerden açılır. Ses/video oynatan sekmeler uyutulmaz."
        checked={settings.sleepTabs}
        onChange={(value) => onSettings({ sleepTabs: value })}
      />

      <div className="h-px w-full bg-ink/8" />

      <div className={cn("flex flex-col gap-3", !settings.enabled && "opacity-55")}>
        <ChoiceRow
          label="Zaman aşımı"
          hint="Bu süre içinde açılmayan sayfa kurtarma ekranına düşer."
          choices={TIMEOUT_CHOICES}
          value={settings.timeoutMs}
          format={(ms) => `${Math.round(ms / 1000)} sn`}
          onSelect={(value) => onSettings({ timeoutMs: value })}
          disabled={!settings.enabled}
        />
        <ChoiceRow
          label="Yeniden deneme aralığı"
          hint="Akıllı yeniden deneme bu aralıkla sunucuyu yoklar (hafif TCP kontrolü)."
          choices={RETRY_CHOICES}
          value={settings.retryMs}
          format={(ms) => `${Math.round(ms / 1000)} sn`}
          onSelect={(value) => onSettings({ retryMs: value })}
          disabled={!settings.enabled}
        />
      </div>

      <div className="h-px w-full bg-ink/8" />

      <div className="rounded-xl bg-ink/4 p-3" data-performance-stats>
        <div className="flex items-center gap-2">
          <Activity size={12} strokeWidth={1.6} className="text-accent" />
          <p className="text-[calc(11.5px*var(--cn-text))] font-medium text-ink">
            {stats.site ? stats.site : "Etkin sayfa"}
          </p>
          <span className="ml-auto text-[calc(10px*var(--cn-text))] text-inkmuted/75">
            {statsSummary(stats)}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <Stat label="Engellenen istek" value={String(stats.blocked)} icon={Zap} />
          <Stat label="Önbellek isabeti" value={String(stats.cacheHits)} icon={Database} />
          <Stat label="Kazanılan veri" value={formatBytes(stats.savedBytes)} icon={Activity} />
          <Stat
            label="Sayaç durumu"
            value={stats.enabled ? (textMode ? "metin modu" : "turbo açık") : "kapalı"}
            icon={Wifi}
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onProbe}
            disabled={probing || !desktop}
            data-performance-probe
            className="inline-flex items-center gap-1.5 rounded-lg bg-ink/6 px-2.5 py-1 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/10 hover:text-ink disabled:opacity-50"
          >
            <Wifi size={11} strokeWidth={1.8} />
            Bağlantıyı sına
          </button>
          <button
            type="button"
            onClick={onClearCache}
            disabled={!desktop}
            data-performance-clear
            className="inline-flex items-center gap-1.5 rounded-lg bg-ink/6 px-2.5 py-1 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/10 hover:text-ink disabled:opacity-50"
          >
            <Trash2 size={11} strokeWidth={1.8} />
            Önbelleği temizle
          </button>
          <button
            type="button"
            onClick={onFastRead}
            disabled={!desktop || textMode || !slow}
            data-performance-fast-read
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent/12 px-2.5 py-1 text-[calc(11px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/20 disabled:opacity-45"
          >
            <Zap size={12} strokeWidth={1.5} aria-hidden /> Hızlı Okuma Moduna Geç
          </button>
        </div>

        <p className="mt-2 text-[calc(10px*var(--cn-text))] leading-relaxed text-inkmuted/70">
          {probe
            ? probeSummary(probe)
            : "Bağlantı kontrolü yalnızca TCP el sıkışması yapar; sitenin betikleri çalıştırılmaz."}
        </p>
      </div>

      {memory ? (
        <div
          className="rounded-xl border border-line/60 bg-ink/4 p-3"
          data-performance-memory
          data-memory-mode={memory.mode}
        >
          <div className="flex items-center gap-2">
            <MemoryStick size={13} strokeWidth={1.6} className="text-inkmuted" />
            <p className="text-[calc(12px*var(--cn-text))] font-semibold text-ink">RAM Modu</p>
            <span className="ml-auto text-[calc(10px*var(--cn-text))] text-inkmuted/80">
              uyku {sleepLabel(memory.sleepAfterMs)} · JS {memory.heapMb} MB · {memory.rendererLimit} işlem
            </span>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="RAM Modu">
            {memory.options.map((option) => {
              const active = option.id === memory.mode;
              const info = MEMORY_MODE_INFO[option.id];
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  data-memory-option={option.id}
                  onClick={() => chooseMemory(option.id)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-[calc(10.5px*var(--cn-text))] font-medium transition-colors",
                    active
                      ? "bg-accent/15 text-accent"
                      : "bg-ink/5 text-inkmuted hover:bg-ink/9 hover:text-ink",
                  )}
                >
                  {info.label}
                </button>
              );
            })}
          </div>

          <p className="mt-2 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/80">
            {MEMORY_MODE_INFO[memory.mode].hint}
          </p>
          <p className="mt-1 text-[calc(10px*var(--cn-text))] leading-relaxed text-inkmuted/65">
            Arka planda bekleyen sekmeler eşik dolunca otomatik uyur (RAM ve donanım çözücüleri
            serbest kalır; başlık, simge ve adres korunur). Chromium bayrakları bir sonraki açılışta
            uygulanır{memory.restartRequired ? " — değişiklik için uygulamayı yeniden başlatın" : ""}.
          </p>
        </div>
      ) : null}

      <p className="text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/70">
        Kurtarma ekranı: 502/503/504, DNS hatası ve 10 saniyelik zaman aşımında açılır. Üç seçenek
        sunar — çevrimdışı kasa kopyası, Wayback Machine kopyası ve 3 saniyede bir otomatik yeniden
        deneme.
      </p>
    </div>
  );
}

type ChoiceRowProps = {
  label: string;
  hint: string;
  choices: number[];
  value: number;
  format: (value: number) => string;
  onSelect: (value: number) => void;
  disabled?: boolean;
};

function ChoiceRow({ label, hint, choices, value, format, onSelect, disabled = false }: ChoiceRowProps) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[calc(12px*var(--cn-text))] font-medium text-ink">{label}</p>
        <div className="flex items-center gap-1" role="group" aria-label={label}>
          {choices.map((choice) => {
            const active = choice === value;
            return (
              <button
                key={choice}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                data-choice={`${label}:${choice}`}
                onClick={() => onSelect(choice)}
                className={cn(
                  "rounded-lg px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-medium transition-colors",
                  active
                    ? "bg-accent/15 text-accent"
                    : "bg-ink/5 text-inkmuted hover:bg-ink/9 hover:text-ink",
                )}
              >
                {format(choice)}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-0.5 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/70">{hint}</p>
    </div>
  );
}

function Stat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Zap;
}) {
  return (
    <div className="rounded-lg bg-surface px-2.5 py-1.5 ring-1 ring-ink/6">
      <p className="flex items-center gap-1 text-[calc(9.5px*var(--cn-text))] font-medium uppercase tracking-[0.08em] text-inkmuted/70">
        <Icon size={9.5} strokeWidth={1.8} />
        {label}
      </p>
      <p className="mt-0.5 truncate text-[calc(12.5px*var(--cn-text))] font-semibold tabular-nums text-ink">
        {value}
      </p>
    </div>
  );
}
