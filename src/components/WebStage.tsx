import { Check, Copy, Globe, House, LoaderCircle, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import type { Tab } from "../hooks/useBrowser";
import { isTauriRuntime } from "../lib/bridge";
import { cn, hostOf, isHttps, monogramOf, tintOf } from "../lib/utils";

type WebStageProps = {
  tab: Tab;
  onHome: () => void;
};

/**
 * Sayfa görünümü katmanı.
 *
 * - Tauri penceresinde gerçek sayfa, bu alanın üzerine yerleştirilen
 *   yerel alt webview içinde açılır; bu kart yalnızca yüklenme anında ve
 *   bir panel açıkken (webview gizliyken) görünür.
 * - Tarayıcı önizlemesinde ise bilgilendirici bir kart gösterilir.
 */
export function WebStage({ tab, onHome }: WebStageProps) {
  const url = tab.url ?? "";
  const host = hostOf(url) || "Yeni Sekme";
  const secure = isHttps(url);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* pano izni yoksa sessiz geç */
    }
  };

  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="w-full max-w-[440px] rounded-3xl border border-line/70 bg-panel/85 p-7 text-center shadow-soft backdrop-blur-xl animate-pop">
        <div
          className="mx-auto grid h-14 w-14 place-items-center rounded-2xl text-[19px] font-bold text-white shadow-[0_18px_32px_-18px_rgba(15,23,42,0.75)]"
          style={{ background: tintOf(host) }}
        >
          {monogramOf(url)}
        </div>

        <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.2em] text-accent">
          {isTauriRuntime ? "Sayfa görünümü" : "Web görünümü"}
        </p>
        <h2 className="mt-1.5 truncate text-[17px] font-semibold tracking-[-0.01em] text-ink">
          {host}
        </h2>

        <div className="mt-4 flex items-center gap-2 rounded-xl border border-line/70 bg-white/70 px-3 py-2 text-left">
          {secure ? (
            <Lock size={12} className="shrink-0 text-emerald-600" />
          ) : (
            <Globe size={13} className="shrink-0 text-inkmuted" />
          )}
          <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-inkmuted">
            {url}
          </span>
          <button
            type="button"
            onClick={copy}
            aria-label="Adresi kopyala"
            title="Adresi kopyala"
            className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
          >
            {copied ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
          </button>
        </div>

        <div className="mt-5 flex items-start gap-2.5 rounded-2xl bg-accent/6 px-3.5 py-3 text-left">
          <LoaderCircle
            size={14}
            className={cn("mt-0.5 shrink-0 text-accent", tab.loading && "animate-spin")}
          />
          <p className="text-[11.5px] leading-relaxed text-inkmuted">
            {isTauriRuntime
              ? "Sayfa, Tauri alt webview'i içinde açılıyor. Bir panel açıldığında görünüm geçici olarak gizlenir."
              : "Gerçek sayfa görünümü yalnızca masaüstü (Tauri) penceresinde açılır. Bu ekran tarayıcı önizlemesidir."}
          </p>
        </div>

        <button
          type="button"
          onClick={onHome}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-[12px] font-semibold text-white shadow-glow transition hover:brightness-105 active:scale-[0.98]"
        >
          <House size={14} />
          Ana sayfaya dön
        </button>
      </div>
    </div>
  );
}
