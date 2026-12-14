/**
 * Tauri v2 köprüsü.
 *
 * Uygulama `tauri dev` içinde çalışırken gerçek alt webview'ler (child webview)
 * kullanılır. Tarayıcı önizlemesinde (düz `vite dev`) bu katman sessizce
 * devre dışı kalır, böylece arayüz bozulmadan çalışmaya devam eder.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const isTauriRuntime: boolean =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>);

export const MAIN_WINDOW_LABEL = "main";
export const TAB_EVENT = "tab-event";
export const MERGE_EVENT = "merge-tabs";

export type TabBridgeEvent = {
  label: string;
  /**
   * "navigate" | "loading" | "loaded" | "title" | "blocked" | "shield" | "new-window"
   *
   * `navigate` artık **yalnızca ana belge** yüklemesinde gelir (`on_page_load`);
   * iframe/alt çerçeve gezinmeleri adres çubuğuna hiç yansımaz.
   */
  kind: string;
  url: string;
  title: string;
  active?: boolean;
};

export type PaneLayout = {
  /** Sekme webview etiketi. */
  label: string;
  /** Pane içinde yüklenecek adres. */
  url: string | null;
  /** true ise adrese yeniden gidilir. */
  navigate: boolean;
  /** Pane'in pencere içi konumu (mantıksal px). */
  x: number;
  y: number;
  width: number;
  height: number;
};

export type TabSyncRequest = {
  /** Aynı anda görünen paneller (bölünmüş ekran). Boşsa tümü gizlenir. */
  panes: PaneLayout[];
  /** Modal/panel açıkken alt webview'ler gizlenir. */
  visible: boolean;
  /** Klavye odağı verilecek panel etiketi. */
  focus: string | null;
  /**
   * İçerik alanının üst kenarı (araç çubuğu + sekme şeridi + şeritlerin alt
   * kenarı). Rust tarafı bu değerin üstüne **hiçbir** alt webview yerleştirmez;
   * böylece araç çubuğu hiçbir durumda örtülmez.
   */
  topInset?: number;
  /** Canlı sayfaları gizlemeden saydam arayüz katmanını üste alır. */
  overlay?: boolean;
  /** Kasa, ana sayfa veya ayarlarda gerçek medya molası. */
  suspendMedia?: boolean;
  /** Aktif sekme: uzantıların chrome.tabs.query({active:true}) karşılığı. */
  active?: string;
};

export type WindowBoot = {
  label: string;
  /** Ayrı pencereye taşınan sekmenin başlangıç adresi. */
  initialUrl: string | null;
  detached: boolean;
  /** Gizli/özel pencere mi? (geçmişe yazılmaz) */
  private: boolean;
  /** Brave tarzı izole Tor özel penceresi mi? */
  torWindow: boolean;
  /** Tor özel penceresinin SOCKS5 portu (yoksa null). */
  torPort: number | null;
  /** Tor tespiti başarılı mı? */
  torActive: boolean;
};

function warn(scope: string, error: unknown) {
  console.warn(`[cracknostu] ${scope}`, error);
}

/**
 * Rust komutunu çağırır. Masaüstü dışında (vite önizlemesi) açık bir hata
 * fırlatır; çağıran taraf bunu kullanıcıya bilgi olarak gösterir.
 */
export async function callCommand<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!isTauriRuntime) {
    throw new Error("Bu özellik yalnızca masaüstü uygulamasında kullanılabilir");
  }
  return invoke<T>(command, args);
}

/** Bir olayı dinler; masaüstü dışında sessizce boş bir temizleyici döner. */
export function onEvent<T>(name: string, handler: (payload: T) => void): () => void {
  if (!isTauriRuntime) return () => {};
  let unlisten: UnlistenFn | null = null;
  let disposed = false;

  void listen<T>(name, (event) => handler(event.payload))
    .then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    })
    .catch((error) => warn(`listen:${name}`, error));

  return () => {
    disposed = true;
    unlisten?.();
  };
}

/** Görünen panelleri senkronize eder: oluşturur, boyutlandırır, gösterir/gizler. */
export async function syncTab(request: TabSyncRequest): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("tab_sync", { request });
  } catch (error) {
    warn("tab_sync", error);
  }
}

/**
 * Ortak Tarayıcı Oturumu için **canlı kare** (oda sahibinin aktif sekmesi).
 *
 * Kare ana süreçte `capturePage()` ile alınır (ekran izni gerekmez) ve WebRTC
 * veri kanalından JPEG data URL olarak konuklara gönderilir.
 */
export async function captureTabFrame(
  label: string,
  options: { maxWidth?: number; quality?: number } = {},
): Promise<string | null> {
  if (!isTauriRuntime || !label) return null;
  try {
    return await invoke<string | null>("tab_frame", {
      label,
      maxWidth: options.maxWidth ?? 960,
      quality: options.quality ?? 55,
    });
  } catch (error) {
    warn("tab_frame", error);
    return null;
  }
}

/** Bu pencerenin kimliğini ve (varsa) başlangıç sekmesini döndürür. */
export async function windowBoot(): Promise<WindowBoot | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<WindowBoot>("window_boot");
  } catch (error) {
    warn("window_boot", error);
    return null;
  }
}

/** Açık sekmelerin adreslerini Rust'a bildirir (pencere birleştirme için). */
export async function reportWindowTabs(urls: string[]): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("window_report_tabs", { urls });
  } catch (error) {
    warn("window_report_tabs", error);
  }
}

/** Sekmeyi ayrı bir Tauri penceresinde açar. */
export async function detachTabToWindow(url: string, title: string): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    await invoke("window_detach", { url, title });
    return true;
  } catch (error) {
    warn("window_detach", error);
    return false;
  }
}

/** Ayrı pencerelerdeki tüm sekmeleri ana pencereye toplar. */
export async function mergeAllWindows(): Promise<string[]> {
  if (!isTauriRuntime) return [];
  try {
    return await invoke<string[]>("window_merge_all");
  } catch (error) {
    warn("window_merge_all", error);
    return [];
  }
}

/** Ana pencereye taşınan sekme adreslerini dinler. */
export function onMergeTabs(handler: (urls: string[]) => void): () => void {
  return onEvent<{ urls: string[] }>(MERGE_EVENT, (payload) => handler(payload.urls ?? []));
}

/* ------------------------------------------------------------------ *
 * Sekme ölçümü, sürükle-bırak ve pencereye geri ekleme
 * ------------------------------------------------------------------ */

/** Tek sekmenin **gerçek** bellek/ses ölçümü (hover kartı). */
export type TabMetrics = {
  label: string;
  url: string;
  title: string;
  pid: number | null;
  /** Chromium süreç çalışma kümesi (MB). Ölçülemezse 0. */
  memoryMB: number;
  audible: boolean;
  muted: boolean;
  sleeping: boolean;
  visible: boolean;
  /** `tasarruf` | `normal` | `uyarı` | `yüksek` */
  level: string;
};

/** İndirilen imleç dosyası (ana süreç `will-download` → data URL). */
export type CursorDownload = {
  name: string;
  /** `data:image/…;base64,…` — doğrudan `cursor` CSS'ine yazılabilir. */
  dataUrl: string;
  source: string;
  /** Galeri sitesindeki "⚡ Cracknostu İmleci Yap" akışı: anında uygula. */
  auto?: boolean;
};

/**
 * Seçili imleci **açık web sayfalarına** uygular.
 *
 * `null` gönderildiğinde daha önce eklenen imleç stilleri kaldırılır. Electron
 * `insertCSS` kullanır; sayfanın CSP'si engellemez.
 */
export async function applyPageCursor(css: string | null, roles?: Record<string, string | undefined>, animations?: Record<string, { frames: string[]; delays: number[] } | undefined>): Promise<number> {
  if (!isTauriRuntime) return 0;
  try {
    return await invoke<number>("page_cursor", { css, roles, animations });
  } catch (error) {
    warn("page_cursor", error);
    return 0;
  }
}

/** İmleç galerisini uygulama içi yeni sekmede açar. */
export async function openCursorStore(url = "https://www.cursors-4u.com/"): Promise<string | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<string | null>("cursor_store", { url });
  } catch (error) {
    warn("cursor_store", error);
    return null;
  }
}

/** Son indirilen imleç; yeni indirme yoksa `null`. */
export async function lastCursorDownload(): Promise<CursorDownload | null> {
  if (!isTauriRuntime) return null;
  try {
    const value = await invoke<CursorDownload | null>("cursor_download_last");
    if (!value || typeof value.name !== "string" || typeof value.dataUrl !== "string") return null;
    if (!/^data:image\/(?:png|svg\+xml|gif|x-icon|vnd\.microsoft\.icon);base64,/i.test(value.dataUrl)) return null;
    return {
      name: value.name.slice(0, 160),
      dataUrl: value.dataUrl,
      source: String(value.source || ""),
      auto: value.auto === true,
    };
  } catch (error) {
    warn("cursor_download_last", error);
    return null;
  }
}

/** Yeni imleç indirmesini dinler; masaüstü dışında sessiz temizleyici döner. */
export function onCursorDownload(handler: (item: CursorDownload) => void): () => void {
  return onEvent<CursorDownload>("cursor-download", (item) => {
    if (!item || typeof item.name !== "string" || typeof item.dataUrl !== "string") return;
    if (!/^data:image\/(?:png|svg\+xml|gif|x-icon|vnd\.microsoft\.icon);base64,/i.test(item.dataUrl)) return;
    handler({
      name: item.name.slice(0, 160),
      dataUrl: item.dataUrl,
      source: String(item.source || ""),
      auto: item.auto === true,
    });
  });
}

/** Açık sekmelerin ölçümü (etiket → ölçüm). Masaüstü dışında boş dizi. */
/** Native sekme hover kartına gönderilen veri (ayrı şeffaf pencere çizer). */
export type TabCardData = {
  title: string;
  host: string;
  url: string;
  pid: number | null;
  sleeping: boolean;
  muted: boolean;
  audible: boolean;
  memoryMB: number;
  memoryText: string;
  level: string;
  barPercent: number;
};

/**
 * Hover kartını **ayrı, şeffaf, odak çalmayan** BrowserWindow'da gösterir.
 *
 * Sayfanın `WebContentsView`'i gizlenmez; kart kendi penceresinde çizildiği
 * için YouTube/video arkasında kararma veya titreme olmaz. Koordinatlar
 * arayüzün istemci pikselidir; ana süreç pencere konumunu ekler.
 */
export async function showTabCard(x: number, y: number, data: TabCardData): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    return await invoke<boolean>("tab_card_show", { x, y, data });
  } catch (error) {
    warn("tab_card_show", error);
    return false;
  }
}

/** Hover kartı penceresini gizler (pencere yok edilmez; titreme olmaz). */
export async function hideTabCard(): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    return await invoke<boolean>("tab_card_hide");
  } catch (error) {
    warn("tab_card_hide", error);
    return false;
  }
}

export async function tabMetrics(label?: string): Promise<TabMetrics[]> {
  if (!isTauriRuntime) return [];
  try {
    return await invoke<TabMetrics[]>("tab_metrics", label ? { label } : undefined);
  } catch (error) {
    warn("tab_metrics", error);
    return [];
  }
}

export type TabDropResult = {
  ok: boolean;
  attached: boolean;
  detached: boolean;
  target?: string;
  reason?: string;
};

/**
 * Sürüklenen sekmeyi bırakma noktasına göre taşır.
 *
 * `clientX/clientY` kabuk istemci koordinatıdır; ana süreç bunları ekran
 * koordinatına çevirir. Başka bir pencerenin üzerindeyse o pencereye
 * `attach-tab` olayı gider, değilse yeni bağımsız pencere açılır.
 */
export async function dropTabAt(input: {
  url: string;
  title: string;
  clientX: number;
  clientY: number;
}): Promise<TabDropResult> {
  if (!isTauriRuntime) return { ok: false, attached: false, detached: false };
  try {
    return await invoke<TabDropResult>("window_tab_drop", input);
  } catch (error) {
    warn("window_tab_drop", error);
    return { ok: false, attached: false, detached: false };
  }
}

export const ATTACH_TAB_EVENT = "attach-tab";

export type AttachTabPayload = { url: string; title: string; source?: string };

/** Başka pencereden sürüklenip bırakılan sekmeyi bu pencereye ekler. */
export function onAttachTab(handler: (payload: AttachTabPayload) => void): () => void {
  return onEvent<AttachTabPayload>(ATTACH_TAB_EVENT, (payload) => handler(payload));
}

/* ------------------------------------------------------------------ *
 * Tor ağı
 * ------------------------------------------------------------------ */

export type TorStatus = {
  /** `idle` | `starting` | `active` | `missing` */
  status: string;
  active: boolean;
  port: number | null;
  message: string;
  localBinary: boolean;
  startedAt: number | null;
  downloadUrl: string;
  ports: number[];
};

/** Tor'un anlık durumu (rozet + Ayarlar → Gizlilik). */
/**
 * Tor penceresi açıkken Tor sonradan başlatıldıysa SOCKS5 proxy'sini bağlar.
 *
 * Yeni pencerede Tor yoksa indirme bağlantısı gösterilir; kullanıcı Tor
 * Browser'ı başlattığında bu çağrı pencere oturumunu Tor'a geçirir.
 */
export async function connectTorWindow(): Promise<{
  status: string;
  active: boolean;
  port: number | null;
  message: string;
  downloadUrl: string;
} | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke("window_tor_connect");
  } catch (error) {
    warn("window_tor_connect", error);
    return null;
  }
}

export async function torStatus(): Promise<TorStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<TorStatus>("tor_status");
  } catch (error) {
    warn("tor_status", error);
    return null;
  }
}

/** Tor ağını başlatır; açık SOCKS5 portu bulur veya Tor'u çalıştırır. */
export async function torStart(): Promise<TorStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<TorStatus>("tor_start");
  } catch (error) {
    warn("tor_start", error);
    return null;
  }
}

/** Tor'u kapatır (doğrudan bağlantıya döner). */
export async function torStop(): Promise<TorStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<TorStatus>("tor_stop");
  } catch (error) {
    warn("tor_stop", error);
    return null;
  }
}

/** Resmî Tor indirme sayfasını açar. */
export async function openTorDownload(): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    return await invoke<boolean>("tor_download");
  } catch (error) {
    warn("tor_download", error);
    return false;
  }
}

export const TOR_STATUS_EVENT = "tor-status";

/** Tor durum değişimini dinler (rozet anında güncellenir). */
export function onTorStatus(handler: (status: TorStatus) => void): () => void {
  return onEvent<TorStatus>(TOR_STATUS_EVENT, handler);
}

/** yt-dlp arka ucunun durumu (Ayarlar → Performans bilgisi). */
export type YtdlpStatus = {
  available: boolean;
  source: string;
  binary: string | null;
  ffmpeg: boolean;
  downloadsDir: string;
  qualities: { id: string; label: string; kind: string }[];
};

export async function ytdlpStatus(): Promise<YtdlpStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<YtdlpStatus>("ytdlp_status");
  } catch (error) {
    warn("ytdlp_status", error);
    return null;
  }
}

/**
 * HTML5 tam ekran (video) olayı.
 *
 * Sayfa `requestFullscreen()` çağırdığında Chromium `enter-html-full-screen`
 * yayar; ana süreç pencereyi tam ekrana alır ve bu olayı arayüze gönderir.
 * Arayüz bu sırada tüm çubukları gizler (Chrome'daki gibi kenarlıksız video).
 * `ESC` ile çıkıldığında `leave-html-full-screen` → `fullscreen: false` gelir.
 */
export const HTML_FULLSCREEN_EVENT = "html-fullscreen-change";

export type HtmlFullscreenEvent = {
  /** Tam ekrana giren sekmenin etiketi. */
  label: string;
  /** `true`: girildi, `false`: çıkıldı. */
  fullscreen: boolean;
};

/** HTML5 tam ekran değişimini dinler. */
export function onHtmlFullscreen(handler: (event: HtmlFullscreenEvent) => void): () => void {
  return onEvent<HtmlFullscreenEvent>(HTML_FULLSCREEN_EVENT, handler);
}

/**
 * Sağ tık menüsünden gelen arayüz eylemleri.
 *
 * Ana süreç menüyü kendisi çizer (geri/ileri/yenile, kopyala, kasaya kaydet,
 * DevTools…). Yalnızca **arayüz durumuna** dokunan üç eylem olay olarak
 * gönderilir:
 *
 *  • `search`      → seçili metni seçili arama motorunda **yeni sekmede** ara,
 *  • `editor`      → Canlı Web Stüdyosu'nu bu sekme için aç,
 *  • `sealed`      → seçili metin mühürlendi (kod panoda),
 *  • `seal-error`  → mühürleme başarısız,
 *  • `notice`      → kısa bilgi/hata metni.
 */
export type ContextActionPayload = {
  /** Menünün açıldığı sekmenin etiketi. */
  label?: string;
  action: "search" | "editor" | "sealed" | "seal-error" | "notice";
  text?: string;
  code?: string;
  message?: string;
};

/** Sağ tık menüsü eylemlerini dinler. */
export function onContextAction(handler: (payload: ContextActionPayload) => void): () => void {
  return onEvent<ContextActionPayload>("context-action", (payload) => {
    if (payload && typeof payload.action === "string") handler(payload);
  });
}

/** Sekmenin alt webview'ini kapatır. */
export async function closeTabWebview(label: string): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("tab_close", { label });
  } catch (error) {
    warn("tab_close", error);
  }
}

/** Sekmeyi yeniler. */
export async function reloadTabWebview(label: string, hard = false): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    // `hard` yalnızca gerçek `true` olabilir: olay nesnesi gibi değerler
    // IPC'de serileştirilemez ve komut sessizce düşerdi.
    await invoke("tab_reload", { label, hard: hard === true });
  } catch (error) {
    warn("tab_reload", error);
  }
}

/**
 * Sekmenin **kendi** geçmişinde geri/ileri gider.
 *
 * Adres yeniden yüklenmez; webview'in yerel geçmişi kullanılır (SPA girdileri
 * dâhil). `true` dönerse gezinme başlatıldı, `false` ise arayüz kendi yerel
 * yığınına düşer.
 */
export async function tabHistory(label: string, direction: "back" | "forward"): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    return await invoke<boolean>("tab_history", { label, direction });
  } catch (error) {
    warn("tab_history", error);
    return false;
  }
}

/**
 * Arka plan sekmesini **hafif uykuya** alır (Akıllı RAM Tasarrufu).
 *
 * Sayfanın alt webview'i kapatılır (RAM ve donanım çözücüleri serbest kalır),
 * kaydırma konumu Rust tarafında saklanır. `true` dönerse sekme uyudu;
 * `false` ise uyutulmadı (ses/video oynuyor ya da webview yok).
 */
export async function hibernateTab(label: string): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    return await invoke<boolean>("tab_hibernate", { label });
  } catch (error) {
    warn("tab_hibernate", error);
    return false;
  }
}

/** Tüm sekme webview'lerini kapatır (ör. pencere kapanırken). */
export async function closeAllTabWebviews(): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("tabs_close_all");
  } catch (error) {
    warn("tabs_close_all", error);
  }
}

/** Alt webview'lerden gelen gezinme/yükleme/başlık olaylarını dinler. */
export function onTabEvent(handler: (event: TabBridgeEvent) => void): () => void {
  return onEvent<TabBridgeEvent>(TAB_EVENT, handler);
}

/* ------------------------------------------------------------------ *
 * Element zapper (kalıcı kutu silici)
 * ------------------------------------------------------------------ */

export type ZapRule = {
  selector: string;
  label: string;
  savedAt: string;
};

export type ZapperState = {
  armed: boolean;
  /** Kuralların ait olduğu alan adı. */
  site: string;
  rules: ZapRule[];
  /** Son yoklamada kaydedilenler. */
  saved: ZapRule[];
};

/** Zapper'ı açar; o anki alan adının kurallarını da döndürür. */
export async function zapperArm(label: string): Promise<ZapperState | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<ZapperState>("zapper_arm", { label });
  } catch (error) {
    warn("zapper_arm", error);
    return null;
  }
}

/** Seçim modundan çıkar. */
export async function zapperDisarm(label: string): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("zapper_disarm", { label });
  } catch (error) {
    warn("zapper_disarm", error);
  }
}

/** Sayfadaki seçimleri yoklar ve kalıcı kurallara ekler. */
export async function zapperPoll(label: string): Promise<ZapperState | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<ZapperState>("zapper_poll", { label });
  } catch (error) {
    warn("zapper_poll", error);
    return null;
  }
}

/** Bir alan adının kayıtlı kuralları. */
export async function zapperRules(site: string): Promise<ZapRule[]> {
  if (!isTauriRuntime) return [];
  try {
    return await invoke<ZapRule[]>("zapper_rules", { site });
  } catch (error) {
    warn("zapper_rules", error);
    return [];
  }
}

/** Tek bir kuralı geri alır. */
export async function zapperForget(site: string, selector: string): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    await invoke("zapper_forget", { site, selector });
    return true;
  } catch (error) {
    warn("zapper_forget", error);
    return false;
  }
}

/** Bir alan adının tüm kurallarını siler. */
export async function zapperClear(site: string): Promise<number> {
  if (!isTauriRuntime) return 0;
  try {
    return await invoke<number>("zapper_clear", { site });
  } catch (error) {
    warn("zapper_clear", error);
    return 0;
  }
}

/* ------------------------------------------------------------------ *
 * Temiz okuma / PDF
 * ------------------------------------------------------------------ */

export type ReaderBlock = {
  /** "h1" | "h2" | "h3" | "p" | "li" | "quote" | "code" | "caption" */
  kind: string;
  text: string;
};

export type ReaderArticle = {
  ok: boolean;
  title: string;
  site: string;
  byline: string;
  url: string;
  lang: string;
  blocks: ReaderBlock[];
  chars: number;
  readingMinutes: number;
};

/** Sekmenin ana içeriğini çıkarır (menü/reklam/yan sütun atılır). */
export async function readerExtract(label: string): Promise<ReaderArticle> {
  return callCommand<ReaderArticle>("reader_extract", { label });
}

/**
 * PDF'i İndirilenler klasörüne yazar; dosya yolunu döndürür.
 *
 * Baytlar base64 metin olarak taşınır (IPC'de dizi taşımak yavaş kalıyordu).
 */
export async function pdfSave(filename: string, base64: string): Promise<string> {
  return callCommand<string>("pdf_save", { filename, data: base64 });
}

/* ------------------------------------------------------------------ *
 * Canlı Web Sayfası Düzenleme Stüdyosu
 *
 * Varsayılan olarak kapalıdır: `editorOpen` çağrılmadıkça sayfaya araç
 * çubuğu kurulmaz. Kaydetme isteği sayfadaki düğmeden gelir; bu yüzden
 * arayüz açıkken durum düzenli aralıklarla yoklanır.
 * ------------------------------------------------------------------ */

export type EditorStatus = {
  /** Düzenleme modu bu sekmede açık mı? */
  active: boolean;
  /** Belgenin alan adı. */
  site: string;
  /** Bu sitede kayıtlı düzenleme var mı? */
  saved: boolean;
  savedAt: string;
  /** Sayfadaki kaydedilmemiş değişiklik sayısı. */
  changes: number;
  /** Sayfadaki “Kaydet” düğmesine basıldı mı? */
  saveRequested: boolean;
  /** Sayfadaki “Sıfırla” düğmesine basıldı mı? */
  resetRequested: boolean;
  /** Son işlemin sayfada gösterilen sonucu. */
  message: string;
};

/** Düzenleme stüdyosunu bu sekmede açar. */
export async function editorOpen(label: string): Promise<EditorStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<EditorStatus>("editor_open", { label });
  } catch (error) {
    warn("editor_open", error);
    return null;
  }
}

/** Düzenleme modunu kapatır (sayfadaki değişiklikler görünür kalır). */
export async function editorClose(label: string): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("editor_close", { label });
  } catch (error) {
    warn("editor_close", error);
  }
}

/** Sayfadaki durumu (değişiklik sayısı, kaydet isteği) döndürür. */
export async function editorStatus(label: string): Promise<EditorStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<EditorStatus>("editor_status", { label });
  } catch (error) {
    warn("editor_status", error);
    return null;
  }
}

/** Düzenlemeyi sayfadan alır ve alan adı bazında kaydeder. */
export async function editorSave(label: string): Promise<EditorStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<EditorStatus>("editor_save", { label });
  } catch (error) {
    warn("editor_save", error);
    return null;
  }
}

/** Sayfayı orijinaline döndürür ve kayıtlı belgeyi siler. */
export async function editorReset(label: string): Promise<EditorStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<EditorStatus>("editor_reset", { label });
  } catch (error) {
    warn("editor_reset", error);
    return null;
  }
}

/** Bir alan adının kayıtlı düzenlemesini sessizce siler. */
export async function editorForget(site: string): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    await invoke("editor_forget", { site });
    return true;
  } catch (error) {
    warn("editor_forget", error);
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * Ortak oturum: sayfa içi imleçler ve uzaktan kontrol
 * ------------------------------------------------------------------ */

/** Sayfaya çizilecek tek bir katılımcı imleci. */
export type PageCursor = {
  id: string;
  name: string;
  color: string;
  /** 0–1 oran. */
  x: number;
  y: number;
};

/**
 * İmleçleri görünen sayfa webview'lerine iter.
 *
 * Alt webview arayüzün üstünde çizildiği için imleçler **sayfanın içinde**
 * gösterilir (`scripts/cursors.js`). Rust tarafı veriyi doğrular/kırpar.
 */
export async function pushPageCursors(labels: string[], cursors: PageCursor[]): Promise<number> {
  if (!isTauriRuntime || labels.length === 0) return 0;
  try {
    return await invoke<number>("co_cursor_push", { labels, cursors });
  } catch (error) {
    warn("co_cursor_push", error);
    return 0;
  }
}

/** Native sekmede oluşan son imleç; yalnız açık oturumda yoklanır. */
export async function readPageCursor(label: string): Promise<{ x: number; y: number; at: number } | null> {
  if (!isTauriRuntime || !label) return null;
  try {
    const value = await invoke<{ x: number; y: number; at: number } | null>("co_cursor_read", { label });
    if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y) || !Number.isFinite(value.at)) return null;
    return { x: Math.max(0, Math.min(1, value.x)), y: Math.max(0, Math.min(1, value.y)), at: value.at };
  } catch { return null; }
}

/** Sayfadaki tüm imleçleri temizler. */
export async function clearPageCursors(labels: string[]): Promise<void> {
  if (!isTauriRuntime || labels.length === 0) return;
  try {
    await invoke("co_cursor_clear", { labels });
  } catch (error) {
    warn("co_cursor_clear", error);
  }
}

/** Uzaktan kontrol eylemi (`click` | `scroll` | `move`). */
export type PageAction = "click" | "scroll" | "move";

/**
 * Konuğun tıklama/kaydırma eylemini sayfaya iletir.
 *
 * Yalnızca oda sahibi "Ortak Kullanım" iznini açtığında çağrılır.
 */
export async function pageAction(
  label: string,
  action: PageAction,
  point: { x?: number; y?: number; dy?: number } = {},
): Promise<void> {
  if (!isTauriRuntime || !label) return;
  try {
    await invoke("co_page_action", {
      label,
      action,
      x: point.x ?? 0,
      y: point.y ?? 0,
      dy: point.dy ?? 0,
    });
  } catch (error) {
    warn("co_page_action", error);
  }
}
