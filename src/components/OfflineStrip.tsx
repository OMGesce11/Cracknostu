import { ExternalLink, HardDriveDownload, Zap } from "lucide-react";

type OfflineStripProps = {
  title: string;
  liveUrl: string;
  onOpenLive: () => void;
};

/**
 * Çevrimdışı kasa sayfası açıkken içerik alanının en üstünde görünen ince şerit.
 *
 * Yerel alt webview'ün üzerine binmemesi için araç çubuğu ile içerik alanı
 * arasında, normal akışta durur.
 */
export function OfflineStrip({ title, liveUrl, onOpenLive }: OfflineStripProps) {
  return (
    <div className="mx-2 mb-2 flex h-8 items-center gap-2 overflow-hidden rounded-xl border border-ink/10 bg-[linear-gradient(90deg,#c7e3fb_0%,#ddf0ff_62%,#cfe8fb_100%)] px-2.5">
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-badge/55 text-ink">
        <Zap size={11} strokeWidth={1.5} />
      </span>
      <span className="shrink-0 text-[calc(10.5px*var(--cn-text))] font-semibold uppercase tracking-[0.06em] text-accent">
        Çevrimdışı Kasa Modu
      </span>
      <span className="h-3 w-px shrink-0 bg-ink/15" />
      <span className="flex min-w-0 items-center gap-1.5 truncate text-[calc(11px*var(--cn-text))] font-medium text-inkmuted">
        <HardDriveDownload size={11} className="shrink-0 text-accent/70" />
        <span className="truncate">{title}</span>
      </span>

      {liveUrl && (
        <button
          type="button"
          onClick={onOpenLive}
          title="Sayfanın güncel hâlini yeni sekmede aç"
          className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg bg-surface px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-semibold text-ink ring-1 ring-ink/10 transition hover:bg-badge/45 hover:text-ink active:scale-95"
        >
          <ExternalLink size={10.5} />
          Canlı site
        </button>
      )}
    </div>
  );
}
