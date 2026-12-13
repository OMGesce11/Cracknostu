import { CircleAlert, Globe2, Loader2, RefreshCw, Vault, X, Zap } from "lucide-react";

import { retryLabel, probeSummary, type ProbeResult, type RecoveryOptionId, type RecoveryOffer } from "../lib/turbo";
import { cn } from "../lib/utils";

/**
 * **Cracknostu Akıllı Kurtarma Ekranı** (kural 2).
 *
 * Sayfa açılamadığında (DNS hatası, 10 sn zaman aşımı, 502/503/504,
 * `ERR_CONNECTION_TIMED_OUT`) tarayıcının ham hata sayfası yerine bu ekran
 * çizilir. Üç seçenek **sabit sırayla** sunulur:
 *
 *   1. Çevrimdışı Kasadan Aç
 *   2. Web Arşivinden (Wayback Machine) Getir
 *   3. Akıllı Otomatik Yeniden Deneme  → 3 saniyede bir yoklar
 *
 * Kasa kaydı yoksa 1. seçenek nedeniyle birlikte pasifleşir; 2 ve 3 her
 * koşulda kullanılabilir.
 */
export type RecoveryScreenProps = {
  offer: RecoveryOffer;
  /** Otomatik deneme sayısı (Rust `recovering` olayından). */
  attempt: number;
  /** Bir seçenek işleniyor mu? */
  busy?: boolean;
  /** Son bağlantı kontrolü (panelde "Bağlantıyı sına" sonucu). */
  probe?: ProbeResult | null;
  /** Masaüstü (Tauri) mi? Önizlemede seçenekler bilgilendirir. */
  desktop?: boolean;
  onOption: (id: RecoveryOptionId) => void;
  onProbe: () => void;
  onDismiss: () => void;
};

const ICONS: Record<RecoveryOptionId, typeof Vault> = {
  vault: Vault,
  archive: Globe2,
  retry: RefreshCw,
};

export function RecoveryScreen({
  offer,
  attempt,
  busy = false,
  probe = null,
  desktop = true,
  onOption,
  onProbe,
  onDismiss,
}: RecoveryScreenProps) {
  const { failure, options, vault } = offer;
  const host = hostOfUrl(offer.url);

  return (
    <div
      data-recovery-screen
      role="dialog"
      aria-modal="true"
      aria-label="Cracknostu Akıllı Kurtarma Ekranı"
      className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-panel/95 p-4 backdrop-blur-sm animate-fade scroll-quiet"
    >
      <div className="w-full max-w-[520px] rounded-2xl bg-surface p-5 shadow-lift ring-1 ring-ink/10 animate-pop">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent/15 text-[14px] text-accent">
            <Zap size={14} strokeWidth={1.5} aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-[calc(13.5px*var(--cn-text))] font-semibold text-ink">
              Cracknostu Akıllı Kurtarma Ekranı
            </h2>
            <p className="mt-0.5 truncate text-[calc(11.5px*var(--cn-text))] text-inkmuted">
              {host} yanıt vermiyor · <span className="font-medium text-inkmuted/90">{failure.code}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Kurtarma ekranını kapat"
            title="Kapat"
            className="ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            <X size={13} strokeWidth={1.6} />
          </button>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-xl bg-ink/4 px-3 py-2">
          <CircleAlert size={13} strokeWidth={1.6} className="mt-0.5 shrink-0 text-accent" />
          <div className="min-w-0">
            <p className="text-[calc(11.5px*var(--cn-text))] font-medium text-ink">{failure.title}</p>
            <p className="mt-0.5 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted">
              {failure.detail}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-2">
          {options.map((option) => {
            const Icon = ICONS[option.id];
            const disabled = !option.available || busy;
            return (
              <div
                key={option.id}
                data-recovery-option={option.id}
                className={cn(
                  "flex items-start gap-2.5 rounded-xl px-3 py-2.5 ring-1 transition",
                  option.auto && !disabled
                    ? "bg-accent/8 ring-accent/35"
                    : "bg-ink/3 ring-ink/8",
                )}
              >
                <Icon size={14} strokeWidth={1.6} className="mt-0.5 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <p className="text-[calc(11.8px*var(--cn-text))] font-medium text-ink">
                    {option.title}
                    {option.auto && !disabled && (
                      <span className="ml-1.5 rounded-md bg-accent/15 px-1.5 py-0.5 text-[calc(9px*var(--cn-text))] font-semibold uppercase tracking-[0.06em] text-accent">
                        otomatik
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/85">
                    {option.available ? option.description : option.hint}
                  </p>
                  {option.id === "vault" && vault && option.available && (
                    <p className="mt-1 truncate text-[calc(10px*var(--cn-text))] text-inkmuted/70">
                      Kasa: {vault.title || vault.id} · {vault.savedAt}
                    </p>
                  )}
                  {option.id === "retry" && attempt > 0 && (
                    <p data-recovery-retry className="mt-1 text-[calc(10px*var(--cn-text))] text-accent">
                      {retryLabel(attempt)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onOption(option.id)}
                  className="mt-0.5 shrink-0 rounded-lg bg-accent px-3 py-1 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Aç
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/8 pt-3">
          <button
            type="button"
            onClick={onProbe}
            disabled={busy}
            data-recovery-probe
            className="inline-flex items-center gap-1.5 rounded-lg bg-ink/6 px-2.5 py-1 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/10 hover:text-ink disabled:opacity-50"
          >
            {busy ? (
              <Loader2 size={11} strokeWidth={1.8} className="animate-spin" />
            ) : (
              <RefreshCw size={11} strokeWidth={1.8} />
            )}
            Bağlantıyı sına
          </button>
          <span className="min-w-0 flex-1 truncate text-[calc(10px*var(--cn-text))] text-inkmuted/75">
            {probe ? probeSummary(probe) : "Sunucu 3 saniyede bir yoklanır; geldiğinde sayfa kendiliğinden açılır."}
          </span>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg px-2.5 py-1 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            Yine de bekleyeyim
          </button>
        </div>

        {!desktop && (
          <p className="mt-2 text-[calc(10px*var(--cn-text))] leading-relaxed text-inkmuted/70">
            Tarayıcı önizlemesinde kasa/arşiv açma ve otomatik deneme devre dışıdır; masaüstü
            uygulamasında üç seçenek de çalışır.
          </p>
        )}
      </div>
    </div>
  );
}

function hostOfUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
