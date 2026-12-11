import { Download, LoaderCircle, Network, Power } from "lucide-react";
import type { TorStatus } from "../lib/bridge";
import { cn } from "../lib/utils";

type TorPanelProps = {
  status: TorStatus | null;
  busy: boolean;
  onStart: () => void;
  onStop: () => void;
  onDownload: () => void;
};

/**
 * **Dahili Tor** kartı (Ayarlar → Gizlilik).
 *
 * "Tor Ağını Başlat" → sistemdeki Tor servisi veya Tor Browser'ın SOCKS5 çıkışı
 * (9050/9150) otomatik bulunur; bulunamazsa `tor` ikilisi arka planda
 * başlatılır. Tüm gezinme `session.setProxy` ile SOCKS5 üzerinden gider.
 *
 * Tor yoksa **butonun hemen altında** resmî indirme bağlantısı belirir:
 * `⬇ Tor İndir` → torproject.org/download.
 */
export function TorPanel({ status, busy, onStart, onStop, onDownload }: TorPanelProps) {
  const active = Boolean(status?.active);
  const missing = status?.status === "missing";
  const starting = busy || status?.status === "starting";

  return (
    <div
      data-tor-panel
      className={cn(
        "rounded-xl p-3 ring-1 transition-colors",
        active ? "bg-accent/12 ring-accent/35" : "bg-surface/60 ring-line/70",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">
            <Network size={13} strokeWidth={1.7} className={active ? "text-accent" : "text-inkmuted"} />
            {active ? "🧅 Tor Ağı Aktif" : "🧅 Tor Ağını Başlat"}
          </p>
          <p className="mt-1 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted">
            {active
              ? `Tüm gezinme SOCKS5 üzerinden gidiyor · 127.0.0.1:${status?.port ?? 9050}`
              : "Tor'u başlatın: sistemdeki servis veya Tor Browser otomatik algılanır; yoksa arka planda çalıştırılır."}
          </p>
          {status?.message && (
            <p className="mt-1 text-[calc(9.5px*var(--cn-text))] leading-relaxed text-inkmuted/70">{status.message}</p>
          )}
        </div>
        <button
          type="button"
          onClick={active ? onStop : onStart}
          disabled={starting}
          data-tor-toggle
          className={cn(
            "flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[calc(11px*var(--cn-text))] font-semibold transition",
            active
              ? "bg-rose-500/15 text-rose-700 hover:bg-rose-500/25"
              : "bg-accent text-surface hover:brightness-110",
            starting && "opacity-70",
          )}
        >
          {starting ? (
            <LoaderCircle size={12} strokeWidth={1.8} className="animate-spin" />
          ) : (
            <Power size={12} strokeWidth={1.8} />
          )}
          {active ? "Tor Ağını Kapat" : "Tor Ağını Başlat"}
        </button>
      </div>

      {/* Tor yoksa indirme düğmesi **hemen** butonun altında görünür. */}
      {!active && missing && (
        <button
          type="button"
          onClick={onDownload}
          data-tor-download
          className="mt-2 flex h-7 w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-2.5 text-[calc(11px*var(--cn-text))] font-semibold text-white transition hover:bg-violet-700"
        >
          <Download size={12} strokeWidth={1.9} />
          ⬇ Tor İndir
        </button>
      )}
    </div>
  );
}
