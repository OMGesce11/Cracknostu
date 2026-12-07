import { useEffect, useRef, useState } from "react";
import { useTabs } from "../store/tabs";
import { HomePage } from "./HomePage";
import { AlertCircle, ExternalLink } from "lucide-react";

export function BrowserView() {
  const { activeTab } = useTabs();
  const [reloadKey, setReloadKey] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      const ce = e as CustomEvent<{ tabId: string }>;
      if (ce.detail.tabId === activeTab.id) {
        setReloadKey((k) => k + 1);
        setBlocked(false);
      }
    };
    window.addEventListener("cracknostu:reload", handler as EventListener);
    return () => window.removeEventListener("cracknostu:reload", handler as EventListener);
  }, [activeTab.id]);

  // reset blocked when url changes
  useEffect(() => {
    setBlocked(false);
  }, [activeTab.url]);

  if (!activeTab.url) {
    return <HomePage />;
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white relative">
      {/* Tauri webview note */}
      {blocked && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 bg-amber-50 border border-amber-200 text-amber-900 rounded-full px-4 py-2 text-[12px] flex items-center gap-2 shadow-card">
          <AlertCircle className="w-4 h-4" />
          Bu site iframe’i engelliyor.
          <a
            href={activeTab.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-crack-accent hover:underline"
          >
            Yeni pencerede aç <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            onClick={() => setBlocked(false)}
            className="ml-2 px-2 py-1 rounded-full bg-white border border-amber-200 hover:bg-amber-100"
          >
            Kapat
          </button>
        </div>
      )}

      <iframe
        key={`${activeTab.id}-${activeTab.url}-${reloadKey}`}
        ref={iframeRef}
        src={activeTab.url}
        title={activeTab.title}
        className="flex-1 w-full h-full border-0 bg-white"
        allow="fullscreen; clipboard-read; clipboard-write; autoplay; encrypted-media"
        sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
        onLoad={() => {
          // best-effort title update from iframe if same-origin
          try {
            const docTitle = iframeRef.current?.contentDocument?.title;
            if (docTitle) {
              // parent can listen but we don't have direct access to tabs update here via context? we can dispatch
              // keeping simple: no cross-origin title fetch
            }
          } catch {
            // cross-origin blocked – expected
          }
        }}
        onError={() => setBlocked(true)}
      />

      {/* Fallback: some sites set X-Frame-Options DENY – iframe will be blank. Provide open externally. */}
      <div className="h-8 flex items-center justify-between px-3 bg-crack-card border-t border-crack-border text-[11px] text-crack-muted">
        <span className="truncate">{activeTab.url}</span>
        <div className="flex items-center gap-2 shrink-0 ml-3">
          <button
            onClick={() => setBlocked((v) => !v)}
            className="px-2 py-1 rounded-full border border-crack-border bg-white hover:bg-crack-bg transition-colors"
          >
            {blocked ? "Uyarıyı gizle" : "Engellendi mi?"}
          </button>
          <a
            href={activeTab.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-crack-accent text-white hover:bg-blue-700 transition-colors"
          >
            Dışarıda aç <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
}
