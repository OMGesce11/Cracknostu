import { Film } from "lucide-react";
import {
  VIDEO_LOADER_HINT,
  VIDEO_LOADER_TITLE,
  videoLoaderName,
} from "../lib/videoBackground";

type VideoBackgroundLoaderProps = {
  /** Seçilen dosyanın/adresin adı (katmanda gösterilir). */
  name?: string;
  /** Katmanın hemen altında küçük bir uyarı (destek denetimi gibi). */
  note?: string | null;
};

/**
 * Video arka planı hazırlanırken gösterilen cam efektli katman.
 *
 * Video `asset://` (masaüstü) ya da Blob (önizleme) üzerinden okunurken ilk
 * kare hazır olana kadar görünür; `<video onLoadedData>` ile otomatik kapanır.
 * Kullanıcıyı kilitlemez (`pointer-events-none`), yalnızca durum bildirir.
 */
export function VideoBackgroundLoader({ name = "", note = null }: VideoBackgroundLoaderProps) {
  const label = videoLoaderName(name);

  return (
    <div
      data-video-loader
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="pointer-events-none absolute inset-0 z-30 grid place-items-center px-6 animate-fade"
    >
      <div className="w-[min(340px,86vw)] rounded-2xl border border-white/50 bg-panel/60 px-5 py-4 text-center shadow-lift backdrop-blur-xl ring-1 ring-ink/10">
        <div className="flex items-center justify-center gap-2 text-[calc(13px*var(--cn-text))] font-semibold text-ink">
          <span aria-hidden className="text-[calc(15px*var(--cn-text))]">
            🎬
          </span>
          <Film size={14} strokeWidth={1.5} className="text-accent" />
          <span>{VIDEO_LOADER_TITLE}</span>
        </div>

        <p className="mt-1 truncate text-[calc(11px*var(--cn-text))] text-inkmuted" title={label}>
          {label}
        </p>

        <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-ink/12">
          <span className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-accent animate-progress" />
        </div>

        <p className="mt-2 text-[calc(10.5px*var(--cn-text))] font-medium tracking-[0.02em] text-inkmuted/70">
          {VIDEO_LOADER_HINT}
        </p>

        {note && (
          <p className="mt-1.5 rounded-lg bg-[#f6e2e2] px-2 py-1 text-[calc(10px*var(--cn-text))] leading-snug text-[#7a1d24]">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}
