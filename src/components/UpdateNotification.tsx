import { CircleCheck, Download, FolderOpen, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useEffect } from "react";
import { useOverlayLayer } from "../lib/overlay";
import type { UpdatesApi } from "../lib/updateClient";
import { updateBytes, updatePercent } from "../lib/updates";

const primaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-[12px] font-semibold text-surface transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60";
const quietButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-ink/6 px-3 py-2 text-[12px] font-medium text-ink transition hover:bg-ink/10 disabled:opacity-50";

function UpdateDetails({ api }: { api: UpdatesApi }) {
  const { state } = api;
  const candidate = state.candidate;
  const complete = state.status === "downloaded";
  const busy = state.status === "downloading";
  const percent = updatePercent(state.progress, complete);
  return (
    <div className="flex min-w-0 flex-col gap-3" data-update-details>
      {candidate && (
        <div className="flex min-w-0 flex-col gap-1 rounded-xl bg-ink/5 px-3 py-2 text-[11px] text-inkmuted">
          <p className="font-semibold text-ink">{candidate.version}{candidate.sameVersion ? " · Yeni paket" : " · Yeni sürüm"}</p>
          <p className="break-all font-mono text-[10px]">{candidate.asset.name}</p>
          <p>{updateBytes(candidate.asset.size)} · {new Date(candidate.updatedAt).toLocaleDateString("tr-TR")}</p>
        </div>
      )}
      {(busy || complete) && (
        <div className="flex flex-col gap-1.5">
          <progress
            data-update-progress
            aria-label="Güncelleme indirme ilerlemesi"
            max={100}
            value={percent ?? undefined}
            className="h-2 w-full overflow-hidden rounded-full accent-accent"
          />
          <div className="flex justify-between gap-2 text-[11px] text-inkmuted">
            <span>{complete ? "SHA-256 doğrulandı" : state.progress?.phase === "verifying" ? "Bütünlük doğrulanıyor" : "İndiriliyor"}</span>
            <span>{percent === null ? "Hazırlanıyor…" : `%${percent}`}</span>
          </div>
        </div>
      )}
      <p role="status" aria-live="polite" className="break-words text-[11px] leading-relaxed text-inkmuted" data-update-message>
        {state.message}
      </p>
      {candidate?.asset.name.endsWith(".apk") && (
        <p className="text-[10px] leading-relaxed text-inkmuted/80">
          Android sistem onayı ister. Eski CI paketinin imzası farklıysa yerinde kurulum reddedilebilir; uygulamayı kaldırmak yerel verileri siler.
        </p>
      )}
      {state.downloaded && (
        <p className="select-text break-all rounded-lg bg-ink/4 px-2 py-1.5 font-mono text-[10px] text-inkmuted" data-update-path>
          {state.downloaded.path}
        </p>
      )}
    </div>
  );
}

function DownloadButton({ api }: { api: UpdatesApi }) {
  if (api.state.downloaded) return (
    <button type="button" onClick={() => void api.open()} className={primaryButton} data-update-open>
      <FolderOpen size={14} /> Dosyayı Aç
    </button>
  );
  if (!api.state.candidate) return null;
  return (
    <button
      type="button"
      onClick={() => void api.download()}
      disabled={api.state.status === "downloading" || api.state.status === "checking"}
      className={primaryButton}
      data-update-download
    >
      <Download size={14} /> {api.state.status === "downloading" ? "İndiriliyor…" : "Hemen İndir ve Güncelle"}
    </button>
  );
}

/** Sağ üstte, odak çalmayan; native sayfa katmanının arkasında kalmayan bildirim. */
export function UpdateNotification({ api, visible }: { api: UpdatesApi; visible: boolean }) {
  useOverlayLayer("update-notification", visible);
  useEffect(() => {
    if (!visible) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") api.dismiss(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [visible, api.dismiss]);
  if (!visible) return null;
  const busy = api.state.status === "downloading";
  const complete = api.state.status === "downloaded";
  return (
    <section
      role="region"
      aria-labelledby="update-notification-title"
      data-update-notification
      className="fixed right-3 top-[max(36px,env(safe-area-inset-top))] z-[65] flex max-h-[calc(100dvh-96px)] w-[min(420px,calc(100vw-24px))] flex-col gap-4 overflow-y-auto rounded-2xl bg-panel p-4 text-ink shadow-lift ring-1 ring-accent/25 animate-pop md:right-5 md:top-5"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 id="update-notification-title" className="text-[15px] font-semibold leading-snug">
            {complete ? <CircleCheck size={15} className="mr-1 inline" aria-hidden /> : <Download size={15} className="mr-1 inline" aria-hidden />}
            {complete ? "Güncelleme İndirildi" : "Yeni Güncelleme Var!"}
          </h2>
          <p className="mt-2 text-[12px] leading-relaxed text-inkmuted">
            Cracknostu'nun yeni sürümü yayınlandı. Şimdi indirmek ister misiniz?
          </p>
        </div>
        <button type="button" onClick={api.dismiss} aria-label="Güncelleme bildirimini kapat" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-inkmuted hover:bg-ink/8">
          <X size={16} />
        </button>
      </div>
      <UpdateDetails api={api} />
      <div className="flex flex-wrap gap-2">
        <DownloadButton api={api} />
        <button type="button" onClick={api.dismiss} className={quietButton} data-update-later>
          {busy ? "Arka Planda Sürdür" : "Daha Sonra"}
        </button>
      </div>
      {!busy && !complete && (
        <button type="button" onClick={api.skip} className="min-h-9 self-start text-[11px] text-inkmuted underline decoration-ink/25 underline-offset-4 hover:text-ink" data-update-skip>
          Bu sürümü atla
        </button>
      )}
      <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-inkmuted/80">
        <ShieldCheck size={12} className="mt-0.5 shrink-0" /> GitHub Releases · SHA-256 kontrolü · Kurulum için sistem onayı gerekir.
      </p>
    </section>
  );
}

/** Ayarlar → Cracknostu Hakkında. Manuel kontrol atlanan paketi de gösterir. */
export function UpdateSettings({ api }: { api?: UpdatesApi }) {
  const checking = api?.state.status === "checking";
  const busy = checking || api?.state.status === "downloading";
  return (
    <div className="flex min-w-0 flex-col gap-3" data-update-settings>
      <button
        type="button"
        onClick={() => void api?.check(true)}
        disabled={!api?.enabled || busy}
        className={`${quietButton} w-fit max-w-full`}
        data-update-check
      >
        <RefreshCw size={14} className={checking ? "animate-spin motion-reduce:animate-none" : ""} />
        {checking ? "Denetleniyor…" : "Güncellemeleri Denetle"}
      </button>
      {api?.enabled ? <>
        <UpdateDetails api={api} />
        <div className="flex flex-wrap gap-2">
          <DownloadButton api={api} />
          {api.state.status === "available" && !api.state.noticeOpen && (
            <button type="button" onClick={api.show} className={quietButton}>Bildirimi Göster</button>
          )}
        </div>
      </> : (
        <p className="text-[11px] leading-relaxed text-inkmuted">Güncelleme denetimi kurulu Electron/Android uygulamasında kullanılabilir; web önizlemesi istek göndermez.</p>
      )}
    </div>
  );
}
