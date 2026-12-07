import { House, Lock } from "lucide-react";
import type { Tab } from "../hooks/useBrowser";
import { isTauriRuntime } from "../lib/bridge";
import { isMobileShell } from "../lib/platform";
import { cn, hostOf, isHttps } from "../lib/utils";
import { Favicon } from "./Favicon";

type WebStageProps = {
  tab: Tab;
  onHome: () => void;
  /** Bölünmüş panelde daha küçük görünüm. */
  compact?: boolean;
};

/**
 * Sayfa katmanı.
 *
 * Tauri'de gerçek sayfa, bu alanın üzerine yerleştirilen alt webview'de açılır;
 * bu bileşen yalnızca yüklenme anında ve tarayıcı önizlemesinde görünür.
 * Bu yüzden kart/çerçeve yerine çok sade bir yer tutucu çizilir.
 */
export function WebStage({ tab, onHome, compact = false }: WebStageProps) {
  const url = tab.url ?? "";
  const host = hostOf(url) || "Yeni Sekme";

  // Mobilde alt webview yok: sayfa arayüzün içinde çerçeveyle gösterilir.
  if (isMobileShell && url) {
    return (
      <div className="relative h-full w-full overflow-hidden bg-content" data-mobile-stage>
        <iframe
          key={url}
          src={url}
          title={host}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
          className="h-full w-full border-0 bg-surface"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-full flex-col items-center justify-center gap-3 px-6 text-center",
        compact ? "gap-2" : "gap-3.5",
      )}
    >
      <Favicon url={url} size={compact ? 28 : 36} />
      <div className="min-w-0">
        <p
          className={cn(
            "truncate font-medium text-ink",
            compact ? "text-[calc(13px*var(--cn-text))]" : "text-[calc(15px*var(--cn-text))]",
          )}
        >
          {host}
        </p>
        <p
          className={cn(
            "mx-auto mt-1 flex max-w-[320px] items-center justify-center gap-1.5 truncate text-inkmuted/80",
            compact ? "text-[calc(10.5px*var(--cn-text))]" : "text-[calc(11.5px*var(--cn-text))]",
          )}
        >
          {isHttps(url) && <Lock size={10} strokeWidth={1.5} className="shrink-0" />}
          <span className="truncate">{url.replace(/^https?:\/\//, "")}</span>
        </p>
      </div>

      {!isTauriRuntime && (
        <p className="text-[calc(10.5px*var(--cn-text))] text-inkmuted/55">Sayfa masaüstü penceresinde açılır</p>
      )}

      <button
        type="button"
        onClick={onHome}
        className="mt-1 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[calc(11.5px*var(--cn-text))] font-medium text-inkmuted transition-colors hover:bg-ink/7 hover:text-ink"
      >
        <House size={13} strokeWidth={1.5} />
        Ana sayfa
      </button>
    </div>
  );
}
