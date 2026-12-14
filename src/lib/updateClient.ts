import {
  evaluateUpdate,
  SKIPPED_UPDATES_KEY,
  UPDATE_DELAY_MS,
  type DownloadedUpdate,
  type InstalledBuild,
  type UpdateCandidate,
  type UpdateProgress,
  type UpdateTransport,
} from "./updates.ts";

export type UpdateState = {
  status: "idle" | "checking" | "current" | "available" | "downloading" | "downloaded" | "error" | "unsupported";
  candidate: UpdateCandidate | null;
  progress: UpdateProgress | null;
  downloaded: DownloadedUpdate | null;
  noticeOpen: boolean;
  message: string;
  checkedAt: number | null;
};
export type UpdateStorage = Pick<Storage, "getItem" | "setItem">;
export type UpdateClient = ReturnType<typeof createUpdateClient>;
export type UpdatesApi = UpdateClient & { state: UpdateState; enabled: boolean };

/** Test edilebilir tek durum makinesi; React/StrictMode indirmeyi yineleyemez. */
export function createUpdateClient(options: {
  installed: InstalledBuild;
  transport: UpdateTransport;
  enabled: boolean;
  storage?: UpdateStorage;
  now?: () => number;
  schedule?: (callback: () => void, ms: number) => unknown;
  unschedule?: (id: unknown) => void;
}) {
  let state: UpdateState = {
    status: "idle", candidate: null, progress: null, downloaded: null,
    noticeOpen: false, message: "", checkedAt: null,
  };
  const listeners = new Set<() => void>();
  const now = options.now ?? Date.now;
  const schedule = options.schedule ?? ((callback, ms) => setTimeout(callback, ms));
  const unschedule = options.unschedule ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  let timer: unknown = null;
  let started = false;
  let checkedAutomatically = false;
  let checking: Promise<void> | null = null;
  let downloading: Promise<void> | null = null;
  let manualRequested = false;
  let opening = false;
  let skipped = new Set<string>();
  try {
    const stored: unknown = JSON.parse(options.storage?.getItem(SKIPPED_UPDATES_KEY) || "[]");
    if (Array.isArray(stored)) skipped = new Set(stored.filter((value): value is string => typeof value === "string" && value.length <= 1000).slice(-20));
  } catch { /* Bozuk/engelli depolama kontrolü engellemez. */ }

  function publish(patch: Partial<UpdateState>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  async function check(manual = true): Promise<void> {
    if (!options.enabled) {
      publish({ status: "unsupported", message: "Güncelleme denetimi yalnızca kurulu Electron/Android uygulamasında çalışır." });
      return;
    }
    if (downloading || opening) return;
    manualRequested ||= manual;
    if (checking) return checking;
    if (timer !== null) { unschedule(timer); timer = null; }
    checkedAutomatically = true; // Elle erken denetleme ikinci bir açılış isteği oluşturmasın.
    publish({ status: "checking", message: "GitHub Releases denetleniyor…" });
    checking = Promise.resolve().then(async () => {
      try {
        const result = await options.transport.check(manual);
        const candidate = evaluateUpdate(result, options.installed);
        const show = Boolean(candidate && (manualRequested || (result.primary && !skipped.has(candidate.fingerprint))));
        publish({
          status: result.platform === "unsupported" ? "unsupported" : candidate ? "available" : "current",
          candidate, noticeOpen: show, progress: null, downloaded: null, checkedAt: now(),
          message: result.platform === "unsupported"
            ? "Bu işletim sistemi/mimari için otomatik paket sunulmuyor."
            : candidate ? candidate.sameVersion ? `Aynı sürümün daha yeni paketi yayınlandı: v${candidate.version.replace(/^[vV]/, "")}` : `Yeni sürüm bulundu: v${candidate.version.replace(/^[vV]/, "")}`
            : `Cracknostu güncel (v${options.installed.version.replace(/^[vV]/, "")})`,
        });
      } catch (error) {
        // Açılışta ağ/rate-limit hatası bildirim açmaz; ayrıntı Hakkında'da görünür.
        const detail = error instanceof Error ? error.message : typeof error === "string" ? error : String(error);
        publish({
          status: "error", noticeOpen: false,
          message: `Güncellemeler denetlenemedi: ${detail}`,
        });
      } finally { checking = null; manualRequested = false; }
    });
    return checking;
  }

  async function open(): Promise<void> {
    if (!state.downloaded || opening) return;
    opening = true;
    try {
      const result = await options.transport.open();
      publish({ message: result === "permission-required"
        ? "Android ayarlarında bu kaynaktan kuruluma izin verin; ardından Dosyayı Aç düğmesine yeniden basın."
        : result === "installer"
          ? "Android yükleyicisi açıldı. Kurulumu sistem ekranında onaylayın."
          : "Doğrulanmış paket klasörde gösterildi. Kurulumu dosyadan başlatabilirsiniz." });
    } catch {
      publish({ message: "Paket indirildi ve doğrulandı; dosya açılamadı. Dosyayı Aç ile yeniden deneyin." });
    } finally { opening = false; }
  }

  async function download(): Promise<void> {
    if (downloading) return downloading;
    const candidate = state.candidate;
    if (!candidate || checking || state.downloaded) return;
    publish({ status: "downloading", noticeOpen: true, progress: null, message: "Paket indiriliyor…" });
    downloading = Promise.resolve().then(async () => {
      try {
        const downloaded = await options.transport.download(candidate.asset.id, (progress) => {
          if (progress.assetId !== candidate.asset.id || !Number.isFinite(progress.received) || progress.received < 0) return;
          const received = Math.max(state.progress?.received ?? 0, Math.min(candidate.asset.size, progress.received));
          publish({ progress: { ...progress, received, total: candidate.asset.size },
            message: progress.phase === "verifying" ? "SHA-256 bütünlüğü doğrulanıyor…" : "Paket indiriliyor…" });
        });
        if (!downloaded || downloaded.name !== candidate.asset.name || downloaded.size !== candidate.asset.size ||
            typeof downloaded.path !== "string" || !downloaded.path || !/^[a-f0-9]{64}$/.test(downloaded.sha256)) {
          throw new Error("İndirilen paket seçilen yayınla eşleşmiyor");
        }
        publish({ status: "downloaded", downloaded, message: "İndirme tamamlandı; SHA-256 doğrulandı." });
        await open();
      } catch {
        publish({ status: "error", message: "Paket indirilemedi veya bütünlük doğrulaması başarısız. İndirmeyi yeniden deneyin." });
      } finally { downloading = null; }
    });
    return downloading;
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start() {
      if (!options.enabled || started || checkedAutomatically) return;
      started = true;
      timer = schedule(() => { timer = null; checkedAutomatically = true; void check(false); }, UPDATE_DELAY_MS);
    },
    stop() {
      if (timer !== null) unschedule(timer);
      timer = null;
      started = false;
      // Kullanıcı onaylı indirme bileşen yeniden bağlanınca iptal edilmez.
    },
    check, download, open,
    dismiss() { publish({ noticeOpen: false }); },
    show() { if (state.candidate || state.downloaded) publish({ noticeOpen: true }); },
    skip() {
      if (!state.candidate || downloading) return;
      skipped.add(state.candidate.fingerprint);
      skipped = new Set([...skipped].slice(-20));
      let persistent = Boolean(options.storage);
      try { options.storage?.setItem(SKIPPED_UPDATES_KEY, JSON.stringify([...skipped])); }
      catch { persistent = false; }
      publish({ noticeOpen: false, message: persistent ? "Bu paket atlandı. Elle denetleme seçimi geçersiz kılar." : "Bu paket bu oturum için atlandı; kalıcı depolama kullanılamıyor." });
    },
  };
}
