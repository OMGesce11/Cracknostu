import { Activity, Cpu, Moon, RefreshCw, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Tab } from "../hooks/useBrowser";
import type { TabMetrics } from "../lib/bridge";
import { useOverlayLayer } from "../lib/overlay";
import { useI18n } from "../i18n";
import { cn } from "../lib/utils";

type TabStatusDialogProps = {
  tabs: Tab[];
  activeId: string;
  onMetrics: (label: string) => Promise<TabMetrics[]>;
  onClose: () => void;
  ramLimit: number;
  ramSlept: Record<string, boolean>;
  onRamLimit: (value: number) => void;
  ramOverrides: Record<string, number>;
  onRamOverride: (id: string, value: number | null) => void;
};

/**
 * **📊 Sekme Durumu** — hover kartının yerini alan toplu ölçüm paneli.
 *
 * Her sekme için gerçek ana süreç ölçümü (`app.getAppMetrics` +
 * `getProcessMemoryInfo`) alınır; RAM (MB), ses çalıyor/kapalı ve uyku durumu
 * tek listede görünür. Panel açıkken 2 saniyede bir tazelenir.
 */
export function TabStatusDialog({ tabs, activeId, onMetrics, onClose, ramLimit, ramSlept, onRamLimit, ramOverrides, onRamOverride }: TabStatusDialogProps) {
  const { t } = useI18n();
  useOverlayLayer("tab-status", true);
  const [metrics, setMetrics] = useState<Record<string, TabMetrics>>({});
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await onMetrics("");
      if (!Array.isArray(list)) return;
      const next: Record<string, TabMetrics> = {};
      for (const item of list) if (item?.label) next[item.label] = item;
      setMetrics(next);
      setUpdatedAt(Date.now());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sekme ölçümü alınamadı");
    } finally {
      setLoading(false);
    }
  }, [onMetrics]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Multiple tabs can share one Chromium process; count it only once.
  const seenPids = new Set<number>();
  const totalMB = tabs.reduce((sum, tab) => {
    const item = metrics[tab.label];
    if (item?.pid && seenPids.has(item.pid)) return sum;
    if (item?.pid) seenPids.add(item.pid);
    return sum + (item?.memoryMB || 0);
  }, 0);

  return (
    <div
      className="fixed inset-0 z-[95] grid place-items-center bg-ink/35 p-4 backdrop-blur-[2px]"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        data-tab-status
        role="dialog"
        aria-modal="true"
        aria-label={t("app.tabStatus")}
        className="flex max-h-[min(620px,86vh)] w-[min(460px,94vw)] flex-col overflow-hidden rounded-2xl bg-panel shadow-lift ring-1 ring-ink/12 animate-pop"
      >
        <header className="flex items-center gap-2 border-b border-line/70 px-3 py-2.5">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent/12 text-accent" aria-hidden>
            <Activity size={15} strokeWidth={1.6} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[calc(12.5px*var(--cn-text))] font-semibold text-ink">{t("app.tabStatus")}</h2>
            <p className="text-[calc(9.5px*var(--cn-text))] text-inkmuted">
              {tabs.length} sekme · toplam {Math.round(totalMB)} MB
              {updatedAt ? ` · ${new Date(updatedAt).toLocaleTimeString("tr-TR")}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            title="Ölçümü yenile"
            aria-label="Ölçümü yenile"
            className="ml-auto grid h-7 w-7 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            <RefreshCw size={13} strokeWidth={1.6} className={cn(loading && "animate-spin")} />
          </button>
          <button
            type="button"
            onClick={onClose}
            title={t("common.close")}
            aria-label={`${t("app.tabStatus")} — ${t("common.close")}`}
            className="grid h-7 w-7 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            <X size={13} strokeWidth={1.6} />
          </button>
        </header>

        <label className="flex items-center justify-between gap-3 border-b border-line/70 px-3 py-2 text-[calc(10.5px*var(--cn-text))] text-ink">
          <span>{t("tabStatus.ramLimit")}</span>
          <select value={ramLimit} onChange={(event) => onRamLimit(Number(event.target.value))} className="rounded-lg bg-surface px-2 py-1 text-ink ring-1 ring-ink/10">
            <option value={0}>{t("tabStatus.ramOff")}</option>
            <option value={256}>256 MB</option><option value={512}>512 MB</option>
            <option value={1024}>1 GB</option><option value={2048}>2 GB</option>
          </select>
        </label>
        <p className="border-b border-line/70 px-3 py-1.5 text-[10px] text-inkmuted">Sınır kesin bellek kotası değildir: aşan süreçte uygun arka plan sekmeleri uyutulur. Paylaşılan süreçlerde ölçüm ortaktır; etkin ve ses çalan sekmeler korunur.</p>
        <ul className="min-h-0 flex-1 overflow-y-auto p-2">
          {tabs.map((tab) => {
            const item = metrics[tab.label];
            const memory = item?.memoryMB ?? 0;
            const sleeping = Boolean(item?.sleeping ?? tab.sleeping);
            const measuring = loading && !updatedAt;
            return (
              <li
                key={tab.id}
                data-tab-status-row={tab.label}
                data-active={tab.id === activeId ? "true" : "false"}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-2.5 py-2",
                  tab.id === activeId ? "bg-surface/90 ring-1 ring-ink/10" : "hover:bg-ink/4",
                )}
              >
                <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", tab.id === activeId ? "bg-accent" : "bg-ink/20")} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[calc(11.5px*var(--cn-text))] font-medium text-ink">{tab.title || "Yeni sekme"}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[calc(9.5px*var(--cn-text))] text-inkmuted">
                    <Cpu size={10} strokeWidth={1.6} aria-hidden />
                    {measuring
                      ? "Ölçülüyor…"
                      : sleeping
                        ? (ramSlept[tab.label] ? t("tabStatus.ramSlept") : "Uyuyor — bellekten boşaltıldı")
                        : memory > 0
                          ? `${Math.round(memory)} MB RAM`
                          : "Bellek ölçülemedi"}
                  </p>
                </div>
                <select
                  aria-label={`${tab.title || t("app.newTab")} — ${t("tabStatus.ramLimit")}`}
                  value={ramOverrides[tab.id] ?? "global"}
                  onChange={(event) => onRamOverride(tab.id, event.target.value === "global" ? null : Number(event.target.value))}
                  className="max-w-[112px] rounded-lg bg-surface px-1 py-1 text-[10px] text-ink ring-1 ring-ink/10"
                >
                  <option value="global">{t("tabStatus.ramGlobal")}</option>
                  <option value={0}>{t("tabStatus.ramOff")}</option>
                  <option value={256}>256 MB</option><option value={512}>512 MB</option>
                  <option value={1024}>1 GB</option><option value={2048}>2 GB</option>
                </select>
                <span
                  title={item?.muted ? "Ses kapalı" : item?.audible ? "Ses çalıyor" : "Ses yok"}
                  className={cn(
                    "flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[calc(9px*var(--cn-text))] font-semibold",
                    item?.audible ? "bg-[#d7efe1] text-[#14503a]" : "bg-ink/8 text-inkmuted",
                  )}
                >
                  {sleeping ? (
                    <Moon size={10} strokeWidth={1.7} aria-hidden />
                  ) : item?.muted ? (
                    <VolumeX size={10} strokeWidth={1.7} aria-hidden />
                  ) : item?.audible ? (
                    <Volume2 size={10} strokeWidth={1.7} aria-hidden />
                  ) : (
                    <VolumeX size={10} strokeWidth={1.7} aria-hidden />
                  )}
                  {sleeping ? "uyku" : item?.muted ? "kapalı" : item?.audible ? "ses açık" : "ses yok"}
                </span>
              </li>
            );
          })}
          {tabs.length === 0 && <li className="px-3 py-6 text-center text-[calc(11px*var(--cn-text))] text-inkmuted">Açık sekme yok.</li>}
        </ul>

        {error && (
          <p role="status" className="border-t border-line/70 bg-[#f6e2e2] px-3 py-2 text-[calc(10px*var(--cn-text))] text-[#7a1d24]">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
