/**
 * Akıllı Hızlandırma ve Bağlantı Kurtarma Motoru — **saf mantık**.
 *
 * Bu dosya React/Tauri'den bağımsızdır: ayar normalleştirme, hata sınıflandırma,
 * kurtarma seçenekleri, arşiv adresi, engelleme kuralları, yükleme ilerlemesi ve
 * biçimlendirme burada yaşar. Rust tarafı aynı sözleşmeyi uygular
 * (`src-tauri/src/turbo.rs`), sayfa tarafı ise `src-tauri/scripts/turbo.js`.
 *
 *  4 kural:
 *   1. Turbo: izleyici/reklam/ağır kaynak engeli + yerel statik önbellek
 *   2. Kurtarma: DNS / zaman aşımı / 5xx → 3 seçenekli akıllı kurtarma ekranı
 *   3. 4 sn'den uzun yüklemede ilerleme çubuğu + "Hızlı Okuma Modu"
 *   4. Ayarlar → Performans ve Ağ
 */

/* ------------------------------------------------------------------ */
/* Sabitler                                                            */
/* ------------------------------------------------------------------ */

import { normalizeSleepAfter, sleepAfterLabel } from "./memory.ts";

/** Bu süreden uzun süren yüklemede ilerleme çubuğu ve hızlı okuma düğmesi. */
export const SLOW_LOAD_MS = 4_000;

/** Sunucu bu süre içinde yanıt vermezse zaman aşımı sayılır. */
export const RECOVERY_TIMEOUT_MS = 10_000;

/** Akıllı yeniden deneme: arka planda hafif bağlantı kontrolü aralığı. */
export const RETRY_INTERVAL_MS = 3_000;

/** Bu boyuttan büyük tek bir kaynak "ağır" sayılır ve engellenir. */
export const HEAVY_RESOURCE_BYTES = 1_500_000;

/** Önbellekte bir statik bileşenin yaşam süresi (7 gün). */
export const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Yerel önbellek anahtarına eklenen ön ek. */
export const CACHE_PREFIX = "__cn_turbo__:";

// Akıllı RAM Tasarrufu eşikleri `memory.ts` içinde yaşar (saf mantık).
export { SLEEP_AFTER_MS, sleepAfterLabel } from "./memory.ts";

/* ------------------------------------------------------------------ */
/* Ayarlar                                                             */
/* ------------------------------------------------------------------ */

export type TurboSettings = {
  /** Turbo Hızlandırma Modu (kural 1). */
  enabled: boolean;
  /** Otomatik Kurtarma: kasa kopyasını/denemeyi kendiliğinden başlat (kural 2). */
  autoRecover: boolean;
  /** Ağır reklam çerçeveleri ve büyük kaynaklar istek aşamasında engellenir. */
  blockHeavy: boolean;
  /** Statik bileşenler yerel önbellekte tutulur. */
  cacheAssets: boolean;
  /** Zaman aşımı eşiği (ms) — varsayılan 10 saniye. */
  timeoutMs: number;
  /** Yeniden deneme aralığı (ms) — varsayılan 3 saniye. */
  retryMs: number;
  /**
   * **Akıllı RAM Tasarrufu**: uzun süre kullanılmayan arka plan sekmelerini
   * uyut (sayfa webview'i boşaltılır, başlık/simge/adres korunur).
   */
  sleepTabs: boolean;
  /** Uyku eşiği (ms) — varsayılan 5 dakika. */
  sleepAfterMs: number;
};

export const DEFAULT_TURBO: TurboSettings = {
  enabled: true,
  autoRecover: true,
  blockHeavy: true,
  cacheAssets: true,
  timeoutMs: RECOVERY_TIMEOUT_MS,
  retryMs: RETRY_INTERVAL_MS,
  sleepTabs: true,
  sleepAfterMs: 5 * 60 * 1000,
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Bozuk/eski kayıtları güvenli aralığa çeker. */
export function normalizeTurbo(input: unknown): TurboSettings {
  const raw = (input ?? {}) as Partial<TurboSettings>;
  const bool = (value: unknown, fallback: boolean) =>
    typeof value === "boolean" ? value : fallback;

  const timeout =
    typeof raw.timeoutMs === "number" && Number.isFinite(raw.timeoutMs)
      ? Math.round(clamp(raw.timeoutMs, 3_000, 60_000))
      : DEFAULT_TURBO.timeoutMs;
  const retry =
    typeof raw.retryMs === "number" && Number.isFinite(raw.retryMs)
      ? Math.round(clamp(raw.retryMs, 1_000, 30_000))
      : DEFAULT_TURBO.retryMs;

  return {
    enabled: bool(raw.enabled, DEFAULT_TURBO.enabled),
    autoRecover: bool(raw.autoRecover, DEFAULT_TURBO.autoRecover),
    blockHeavy: bool(raw.blockHeavy, DEFAULT_TURBO.blockHeavy),
    cacheAssets: bool(raw.cacheAssets, DEFAULT_TURBO.cacheAssets),
    timeoutMs: timeout,
    retryMs: retry,
    sleepTabs: bool(raw.sleepTabs, DEFAULT_TURBO.sleepTabs),
    sleepAfterMs: normalizeSleepAfter(raw.sleepAfterMs ?? DEFAULT_TURBO.sleepAfterMs),
  };
}

/** Ayarların tek satırlık özeti (panel başlığında gösterilir). */
export function turboSummary(settings: TurboSettings): string {
  if (!settings.enabled) return "Turbo kapalı · kurtarma ekranı yine çalışır";
  const parts = ["Turbo açık", `${Math.round(settings.timeoutMs / 1000)} sn zaman aşımı`];
  if (settings.blockHeavy) parts.push("ağır kaynak engeli");
  if (settings.cacheAssets) parts.push("yerel önbellek");
  if (settings.autoRecover) parts.push(`otomatik kurtarma (${Math.round(settings.retryMs / 1000)} sn)`);
  if (settings.sleepTabs) parts.push(`RAM tasarrufu (${sleepAfterLabel(settings.sleepAfterMs)})`);
  return parts.join(" · ");
}

/* ------------------------------------------------------------------ */
/* Hata sınıflandırma (kural 2)                                        */
/* ------------------------------------------------------------------ */

export type FailureKind =
  | "dns"
  | "timeout"
  | "connection"
  | "tls"
  | "server"
  | "offline"
  | "unknown";

export type Failure = {
  kind: FailureKind;
  /** Chromium/WebView hata kodu ya da `HTTP_504` gibi bir etiket. */
  code: string;
  /** Kurtarma ekranındaki büyük başlık. */
  title: string;
  /** Kullanıcıya ne olduğunu anlatan tek cümle. */
  detail: string;
  /** Varsa HTTP durum kodu (5xx). */
  httpStatus: number | null;
  /** Otomatik yeniden deneme anlamlı mı? */
  retryable: boolean;
};

const SERVER_COPY: Record<number, string> = {
  500: "Sunucu iç hatası verdi (500).",
  502: "Ağ geçidi hatalı yanıt verdi (502 Bad Gateway).",
  503: "Sunucu şu anda hizmet veremiyor (503 Service Unavailable).",
  504: "Ağ geçidi zamanında yanıt alamadı (504 Gateway Timeout).",
  520: "Sunucu bilinmeyen bir hata döndürdü (520).",
  521: "Sunucu çevrimdışı görünüyor (521).",
  522: "Bağlantı zaman aşımına uğradı (522).",
  523: "Kaynak sunucuya ulaşılamıyor (523).",
  524: "Sunucu zamanında yanıt vermedi (524).",
};

/** `net::ERR_X`, `ERR_X`, `HTTP_503`, `503` gibi girdileri tek biçime indirir. */
export function normalizeErrorCode(input: unknown): string {
  const text = String(input ?? "").trim();
  if (!text) return "";
  const http = text.match(/\b(\d{3})\b/);
  if (http && Number(http[1]) >= 400 && Number(http[1]) <= 599) {
    return `HTTP_${http[1]}`;
  }
  const code = text.replace(/^net::/i, "").replace(/[:.]$/, "").toUpperCase();
  return code;
}

/**
 * Hata kodunu sınıflandırır. Bilinmeyen kodda `unknown` döner ama yine de
 * `retryable: true` olur: çoğu geçici ağ hatası yeniden denemeyle düzelir.
 */
export function classifyFailure(input: unknown): Failure {
  const code = normalizeErrorCode(input);

  if (code.startsWith("HTTP_")) {
    const status = Number(code.slice(5));
    return {
      kind: "server",
      code,
      title: "Sunucu yanıt veremiyor",
      detail: SERVER_COPY[status] ?? `Sunucu ${status} durum kodu döndürdü.`,
      httpStatus: status,
      retryable: true,
    };
  }

  if (/NAME_NOT_RESOLVED|NAME_RESOLUTION|DNS|SERVFAIL|NXDOMAIN|EAI_AGAIN|ENOTFOUND/.test(code)) {
    return {
      kind: "dns",
      code: code || "ERR_NAME_NOT_RESOLVED",
      title: "Alan adı çözümlenemedi",
      detail: "DNS sunucusu bu adresi tanımadı. Site kapanmış ya da adres yanlış yazılmış olabilir.",
      httpStatus: null,
      retryable: true,
    };
  }

  if (/TIMED_OUT|TIMEOUT|ETIMEDOUT|444/.test(code) || code === "ERR_EMPTY_RESPONSE") {
    return {
      kind: "timeout",
      code: code || "ERR_CONNECTION_TIMED_OUT",
      title: "Bağlantı zaman aşımına uğradı",
      detail: "Sunucu 10 saniye içinde yanıt vermedi. Bağlantı geri geldiğinde sayfa otomatik açılacak.",
      httpStatus: null,
      retryable: true,
    };
  }

  if (/CERT|SSL|TLS|HSTS/.test(code)) {
    return {
      kind: "tls",
      code: code || "ERR_CERT_AUTHORITY_INVALID",
      title: "Güvenli bağlantı kurulamadı",
      detail: "Sertifika doğrulanamadı. Saat ayarın ya da sitenin sertifikası bozuk olabilir.",
      httpStatus: null,
      retryable: false,
    };
  }

  if (/INTERNET_DISCONNECTED|NETWORK_CHANGED|OFFLINE|NETWORK_ACCESS_DENIED/.test(code)) {
    return {
      kind: "offline",
      code: code || "ERR_INTERNET_DISCONNECTED",
      title: "İnternet bağlantısı yok",
      detail: "Cihaz çevrimdışı görünüyor. Bağlantı gelince kurtarma kendiliğinden tekrar dener.",
      httpStatus: null,
      retryable: true,
    };
  }

  if (/CONNECTION_REFUSED|CONNECTION_RESET|CONNECTION_CLOSED|CONNECTION_ABORTED|ADDRESS_UNREACHABLE/.test(code)) {
    return {
      kind: "connection",
      code,
      title: "Sunucuya ulaşılamıyor",
      detail: "Sunucu bağlantıyı reddetti ya da kesti. Site geçici olarak kapalı olabilir.",
      httpStatus: null,
      retryable: true,
    };
  }

  return {
    kind: "unknown",
    code: code || "ERR_FAILED",
    title: "Sayfa açılamadı",
    detail: "Beklenmeyen bir bağlantı hatası oluştu. Arşiv kopyasını ya da kasa kaydını deneyebilirsin.",
    httpStatus: null,
    retryable: true,
  };
}

/* ------------------------------------------------------------------ */
/* Kurtarma seçenekleri                                                */
/* ------------------------------------------------------------------ */

export type RecoveryOptionId = "vault" | "archive" | "retry";

export type RecoveryOption = {
  id: RecoveryOptionId;
  /** 1 · 2 · 3 sıra etiketi. */
  index: number;
  title: string;
  description: string;
  available: boolean;
  /** Devre dışıysa nedeni. */
  hint: string;
  /** Otomatik kurtarma açıkken bu seçenek kendiliğinden başlar mı? */
  auto: boolean;
};

export type RecoveryOffer = {
  url: string;
  failure: Failure;
  options: RecoveryOption[];
  /** Kasa eşleşmesi (varsa). */
  vault: { id: string; title: string; savedAt: string } | null;
  archiveUrl: string | null;
  /** Otomatik başlatılacak seçenek (yoksa null). */
  auto: RecoveryOptionId | null;
};

/** Web Arşivi (Wayback Machine) en son çalışan kopya adresi. */
export function archiveUrl(url: string, timestamp = ""): string | null {
  const raw = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  if (isArchiveUrl(raw)) return raw;
  const suffix = timestamp ? `${timestamp}/` : "";
  return `https://web.archive.org/web/${suffix}${raw}`;
}

/** Zaten bir arşiv adresi mi? (arşiv içinde arşiv açılmasın) */
export function isArchiveUrl(url: string): boolean {
  return /^https?:\/\/([a-z0-9-]+\.)*archive\.org\//i.test(String(url ?? ""));
}

/**
 * Üç otomatik kurtarma seçeneğini üretir.
 *
 * Sıra sabittir: **1. Çevrimdışı Kasa → 2. Web Arşivi → 3. Akıllı Yeniden Deneme**.
 */
export function recoveryOptions(input: {
  url: string;
  hasVault: boolean;
  autoRecover: boolean;
}): RecoveryOption[] {
  const hasUrl = /^https?:\/\//i.test(String(input.url ?? ""));
  const archive = hasUrl && !isArchiveUrl(input.url);

  return [
    {
      id: "vault",
      index: 1,
      title: "1. Çevrimdışı Kasadan Aç",
      description: "Bu sitenin diskteki yerel kopyası anında açılır; ağ gerekmez.",
      available: input.hasVault,
      hint: input.hasVault ? "" : "Bu site için kasa kaydı yok. Sayfayı açıkken “Kasa’ya kaydet” ile ekleyebilirsin.",
      auto: input.hasVault && input.autoRecover,
    },
    {
      id: "archive",
      index: 2,
      title: "2. Web Arşivinden (Wayback Machine) Getir",
      description: "Wayback Machine’deki en son çalışan kopya yüklenir.",
      available: archive,
      hint: archive ? "" : "Arşiv yalnızca http/https adresler için kullanılabilir.",
      auto: false,
    },
    {
      id: "retry",
      index: 3,
      title: "3. Akıllı Otomatik Yeniden Deneme",
      description: `Sunucu ${Math.round(RETRY_INTERVAL_MS / 1000)} saniyede bir yoklanır; kendine geldiği an sayfa açılır.`,
      available: hasUrl,
      hint: hasUrl ? "" : "Yeniden denemek için geçerli bir adres gerekli.",
      auto: input.autoRecover && !input.hasVault,
    },
  ];
}

/** Kurtarma ekranının tam modelini kurar (React ve testler aynı yolu kullanır). */
export function buildRecoveryOffer(input: {
  url: string;
  code: unknown;
  hasVault: boolean;
  autoRecover: boolean;
  vault?: RecoveryOffer["vault"];
}): RecoveryOffer {
  const failure = classifyFailure(input.code);
  const options = recoveryOptions({
    url: input.url,
    hasVault: input.hasVault,
    autoRecover: input.autoRecover,
  });

  return {
    url: input.url,
    failure,
    options,
    vault: input.hasVault ? input.vault ?? null : null,
    archiveUrl: archiveUrl(input.url),
    auto: options.find((option) => option.auto)?.id ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* Yükleme ilerlemesi (kural 3)                                        */
/* ------------------------------------------------------------------ */

/** Sayfa 4 saniyeyi geçtiyse hızlı okuma şeridi görünür. */
export function isSlowLoading(startedAt: number | null, now = Date.now()): boolean {
  if (!startedAt) return false;
  return now - startedAt >= SLOW_LOAD_MS;
}

/**
 * İlerleme çubuğu değeri (0–96). Gerçek ağ ilerlemesi WebView'den
 * okunamadığı için asimptotik bir eğri kullanılır: hızlı başlar, %96'da durur,
 * sayfa yüklenince React 100'e tamamlar.
 */
export function loadProgress(startedAt: number | null, now = Date.now()): number {
  if (!startedAt) return 0;
  const elapsed = Math.max(0, now - startedAt);
  const value = 96 * (1 - Math.exp(-elapsed / 5_200));
  return Math.min(96, Math.round(value));
}

/** Yükleme bittiğinde çubuk kısa süre %100'de kalır. */
export function finishProgress(): number {
  return 100;
}

/* ------------------------------------------------------------------ */
/* Turbo: istek engelleme + önbellek (kural 1)                         */
/* ------------------------------------------------------------------ */

/**
 * Aşırı ağır reklam çerçeveleri, izleyiciler ve gereksiz takipçi betikleri.
 * Liste `turbo.js` içindeki gömülü listeyle **aynı** olmak zorunda değildir;
 * arayüz bu listeyi yalnızca kullanıcıya örnek göstermek için kullanır.
 */
export const HEAVY_HOSTS: string[] = [
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adservice.google.com",
  "amazon-adsystem.com",
  "adnxs.com",
  "adsrvr.org",
  "rubiconproject.com",
  "pubmatic.com",
  "openx.net",
  "criteo.com",
  "criteo.net",
  "taboola.com",
  "outbrain.com",
  "zedo.com",
  "adform.net",
  "smartadserver.com",
  "moatads.com",
  "media.net",
  "propellerads.com",
  "popads.net",
  "revcontent.com",
  "mgid.com",
  "adroll.com",
  "gumgum.com",
  "sizmek.com",
  "google-analytics.com",
  "googletagmanager.com",
  "scorecardresearch.com",
  "quantserve.com",
  "hotjar.com",
  "hotjar.io",
  "mixpanel.com",
  "segment.com",
  "segment.io",
  "amplitude.com",
  "fullstory.com",
  "mouseflow.com",
  "crazyegg.com",
  "clarity.ms",
  "connect.facebook.net",
  "analytics.tiktok.com",
  "analytics.twitter.com",
  "bat.bing.com",
  "intercom.io",
  "logrocket.io",
  "logrocket.com",
  "smartlook.com",
  "mc.yandex.ru",
  "demdex.net",
  "omtrdc.net",
  "2o7.net",
  "bluekai.com",
  "exelator.com",
  "tapad.com",
];

/** Reklam çerçevesi olduğu açık olan yol desenleri. */
const HEAVY_PATHS = [
  /\/ads?\//i,
  /\/adserver\//i,
  /\/advert/i,
  /\/banners?\//i,
  /\/prebid/i,
  /\/gpt\.js/i,
  /\/analytics\.js/i,
  /\/gtag\/js/i,
  /\/collect\?/i,
  /\/beacon\?/i,
  /\/pixel\?/i,
  /\/track(ing)?\?/i,
];

function hostOf(url: string): string {
  try {
    return new URL(url, "https://placeholder.invalid").hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Alan adı listeye uyuyorsa eşleşen alan adını döndürür. */
export function heavyHostFor(url: string): string | null {
  const host = hostOf(url);
  if (!host) return null;
  for (const domain of HEAVY_HOSTS) {
    if (host === domain || host.endsWith(`.${domain}`)) return domain;
  }
  return null;
}

/** İstek daha yola çıkmadan engellenmeli mi? */
export function shouldBlockRequest(url: string, options: { blockHeavy: boolean }): boolean {
  if (!options.blockHeavy) return false;
  if (!/^https?:\/\//i.test(String(url ?? ""))) return false;
  if (heavyHostFor(url)) return true;
  try {
    const parsed = new URL(url, "https://placeholder.invalid");
    return HEAVY_PATHS.some((pattern) => pattern.test(`${parsed.pathname}${parsed.search}`));
  } catch {
    return false;
  }
}

/** Statik bileşen mi? (önbelleğe alınabilir) */
export function isCacheableAsset(url: string): boolean {
  const raw = String(url ?? "");
  if (!/^https?:\/\//i.test(raw)) return false;
  if (shouldBlockRequest(raw, { blockHeavy: true })) return false;
  return /\.(?:css|js|mjs|woff2?|ttf|otf|eot|png|jpe?g|gif|webp|avif|svg|ico)(?:[?#].*)?$/i.test(raw);
}

/** Yerel önbellek anahtarı. */
export function cacheKey(url: string): string {
  return `${CACHE_PREFIX}${url}`;
}

/** Önbellek kaydı hâlâ geçerli mi? */
export function isCacheFresh(savedAt: number, now = Date.now(), ttl = CACHE_TTL_MS): boolean {
  if (!Number.isFinite(savedAt) || savedAt <= 0) return false;
  return now - savedAt < ttl;
}

/* ------------------------------------------------------------------ */
/* Sayaçlar                                                            */
/* ------------------------------------------------------------------ */

export type TurboStats = {
  /** Engellenen istek sayısı (reklam/izleyici + ağır). */
  blocked: number;
  /** Yalnızca "ağır kaynak" olarak engellenenler. */
  heavyBlocked: number;
  /** Önbellekten karşılanan istek sayısı. */
  cacheHits: number;
  /** Kazanılan tahmini bayt. */
  savedBytes: number;
  /** Sayfa metin modunda mı? */
  textMode: boolean;
  /** Ölçümün yapıldığı alan adı. */
  site: string;
  /** Turbo bu sayfada etkin mi? */
  enabled: boolean;
};

export function emptyStats(): TurboStats {
  return {
    blocked: 0,
    heavyBlocked: 0,
    cacheHits: 0,
    savedBytes: 0,
    textMode: false,
    site: "",
    enabled: false,
  };
}

/** Rust/sayfa tarafından gelen ham sayacı güvenli biçime çeker. */
export function normalizeStats(input: unknown): TurboStats {
  const raw = (input ?? {}) as Partial<TurboStats>;
  const num = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;

  return {
    blocked: num(raw.blocked),
    heavyBlocked: num(raw.heavyBlocked),
    cacheHits: num(raw.cacheHits),
    savedBytes: num(raw.savedBytes),
    textMode: raw.textMode === true,
    site: typeof raw.site === "string" ? raw.site : "",
    enabled: raw.enabled === true,
  };
}

export function formatBytes(bytes: number): string {
  const value = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function statsSummary(stats: TurboStats): string {
  if (!stats.enabled) return "Turbo bu sayfada etkin değil";
  const parts = [`${stats.blocked} engel`];
  if (stats.cacheHits > 0) parts.push(`${stats.cacheHits} önbellek isabeti`);
  if (stats.savedBytes > 0) parts.push(`${formatBytes(stats.savedBytes)} kazanç`);
  return parts.join(" · ");
}

/* ------------------------------------------------------------------ */
/* Bağlantı kontrolü                                                   */
/* ------------------------------------------------------------------ */

export type ProbeResult = {
  online: boolean;
  host: string;
  port: number;
  latencyMs: number;
  at: number;
  message: string;
};

/** Bağlantı kontrolü sonucunu tek satıra indirir. */
export function probeSummary(probe: ProbeResult | null): string {
  if (!probe) return "Henüz sınanmadı";
  if (!probe.online) return `${probe.host || "sunucu"} yanıt vermiyor · yeniden denenecek`;
  const latency = probe.latencyMs > 0 ? ` · ${probe.latencyMs} ms` : "";
  return `${probe.host} yanıt veriyor${latency}`;
}

/** Yeniden deneme sayaç metni (“2. deneme · 3 sn aralıkla”). */
export function retryLabel(attempt: number, retryMs = RETRY_INTERVAL_MS): string {
  const safe = Number.isFinite(attempt) && attempt > 0 ? Math.round(attempt) : 0;
  return `${Math.max(1, safe)}. deneme · ${Math.round(retryMs / 1000)} sn aralıkla`;
}

/** Turbo olayı (Rust → arayüz). */
export type TurboEventKind = "slow" | "failed" | "recovering" | "recovered" | "blocked" | "cached";

export type TurboEvent = {
  label: string;
  kind: TurboEventKind;
  url: string;
  code: string;
  message: string;
  attempt: number;
  latencyMs: number;
  at: number;
};

/** Bilinmeyen/eksik olay yükünü güvenli biçime çeker. */
export function normalizeTurboEvent(input: unknown): TurboEvent {
  const raw = (input ?? {}) as Partial<TurboEvent>;
  const kinds: TurboEventKind[] = ["slow", "failed", "recovering", "recovered", "blocked", "cached"];
  return {
    label: typeof raw.label === "string" ? raw.label : "",
    kind: kinds.includes(raw.kind as TurboEventKind) ? (raw.kind as TurboEventKind) : "slow",
    url: typeof raw.url === "string" ? raw.url : "",
    code: typeof raw.code === "string" ? raw.code : "",
    message: typeof raw.message === "string" ? raw.message : "",
    attempt: typeof raw.attempt === "number" ? raw.attempt : 0,
    latencyMs: typeof raw.latencyMs === "number" ? raw.latencyMs : 0,
    at: typeof raw.at === "number" ? raw.at : Date.now(),
  };
}
