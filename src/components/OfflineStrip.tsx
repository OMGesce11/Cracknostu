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
    <div className="mx-2 mb-2 flex h-8 items-center gap-2 overflow-hidden rounded-xl border border-white/70 bg-[linear-gradient(90deg,rgba(37,99,235,0.13),rgba(37,99,235,0.03))] px-2.5 backdrop-blur-md">
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/80 text-accent">
        <Zap size={11} strokeWidth={2.6} />
      </span>
      <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-accent">
        Çevrimdışı Kasa Modu
      </span>
      <span className="h-3 w-px shrink-0 bg-accent/20" />
      <span className="flex min-w-0 items-center gap-1.5 truncate text-[11px] font-medium text-inkmuted">
        <HardDriveDownload size={11} className="shrink-0 text-accent/70" />
        <span className="truncate">{title}</span>
      </span>

      {liveUrl && (
        <button
          type="button"
          onClick={onOpenLive}
          title="Sayfanın güncel hâlini yeni sekmede aç"
          className="ml-auto flex shrink-0 items-center gap-1.5 rounded-lg bg-white/75 px-2 py-1 text-[10.5px] font-semibold text-ink transition hover:bg-white hover:text-accent active:scale-95"
        >
          <ExternalLink size={10.5} />
          Canlı site
        </button>
      )}
    </div>
  );
}
