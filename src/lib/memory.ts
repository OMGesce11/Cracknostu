/**
 * Akıllı RAM Tasarrufu — **saf mantık**.
 *
 * Arka plan sekmesi uzun süre kullanılmadığında sayfa webview'i kapatılır
 * ("hafif uyku"): RAM ve donanım çözücüleri serbest kalır, sekmenin başlığı,
 * simgesi ve adresi arayüzde kalır. Sekmeye dönüldüğü an sayfa yeniden
 * oluşturulur ve kaydırma konumu geri yüklenir (`tab_hibernate` komutu).
 *
 * Bu dosya React/Tauri'den bağımsızdır: eşik, uygunluk kararı ve biçimlendirme
 * burada yaşar; arayüz yalnızca kararı uygular.
 */

/** Varsayılan uyku eşiği: 5 dakika (kullanıcı isteğiyle sabit varsayılan). */
export const SLEEP_AFTER_MS = 5 * 60 * 1000;

/** Uygunluk taraması bu aralıkla yapılır (alt webview'e yük bindirmez). */
export const SLEEP_SWEEP_MS = 30 * 1000;

/** Ayarın alt sınırı: 1 dakika. */
export const SLEEP_MIN_MS = 60 * 1000;

/** Ayarın üst sınırı: 30 dakika. */
export const SLEEP_MAX_MS = 30 * 60 * 1000;

/** Bir sekmenin uyku kararı için gereken bilgiler. */
export type SleepContext = {
  /** Sekmenin adresi (`null` = ana sayfa). */
  url: string | null;
  /** Sayfa hâlâ yükleniyor mu? */
  loading: boolean;
  /** Zaten uyuyor mu? */
  sleeping: boolean;
  /** Etkin (odaklı) sekme mi? */
  active: boolean;
  /** Bölünmüş görünümde görünüyor mu? */
  visible: boolean;
  /** Kaç ms'dir arka planda? */
  backgroundFor: number;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * Adres uyutulabilir mi?
 *
 * Yalnızca gerçek web sayfaları (`http`/`https`) uyutulur: ana sayfa,
 * çevrimdışı kasa (`vault://…`) ve hata sayfaları uyutulmaz.
 */
export function isSleepableUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const value = String(url).trim().toLowerCase();
  return value.startsWith("http://") || value.startsWith("https://");
}

/**
 * Sekme şimdi uyutulmalı mı?
 *
 * Sekiz koşul birlikte sağlanmalı: uyutulabilir adres, yükleme bitmiş, henüz
 * uyumuyor, etkin/görünür değil ve arka planda eşiği aşmış olmalı.
 */
export function shouldHibernate(
  context: SleepContext,
  sleepAfterMs: number = SLEEP_AFTER_MS,
): boolean {
  if (!isSleepableUrl(context.url)) return false;
  if (context.loading || context.sleeping) return false;
  if (context.active || context.visible) return false;
  const threshold = normalizeSleepAfter(sleepAfterMs);
  return context.backgroundFor >= threshold;
}

/** Ayar değerini güvenli aralığa çeker (1 dk – 30 dk). */
export function normalizeSleepAfter(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return SLEEP_AFTER_MS;
  return Math.round(clamp(number, SLEEP_MIN_MS, SLEEP_MAX_MS));
}

/** Arayüzde gösterilen kısa etiket: "5 dakika". */
export function sleepAfterLabel(ms: number): string {
  const minutes = Math.max(1, Math.round(normalizeSleepAfter(ms) / 60_000));
  return `${minutes} dakika`;
}

/**
 * Sekmenin arka planda geçirdiği süre (ms).
 *
 * `since` yoksa (sekme daha yeni arka plana geçti) `now` yazılır ve süre 0
 * sayılır: uyku hiçbir zaman "anında" tetiklenmez.
 */
export function backgroundFor(since: number | undefined, now: number): number {
  if (!since || !Number.isFinite(since)) return 0;
  return Math.max(0, now - since);
}

/** Seçilen gerçek süreç bellek eşiği; 0 kapalı anlamına gelir. */
export const TAB_RAM_LIMITS = [0, 256, 512, 1024, 2048] as const;
export function normalizeTabRamLimit(value: unknown): number {
  const number = Number(value);
  return (TAB_RAM_LIMITS as readonly number[]).includes(number) ? number : 0;
}

/** Sekme ayarı açıkça 0 ise genel sınırı da devre dışı bırakır. */
export function effectiveTabRamLimit(globalLimit: number, overrides: Record<string, number>, id: string): number {
  return normalizeTabRamLimit(overrides[id] ?? globalLimit);
}

/** Etkin/görünür/oynayan sekmeler hiçbir zaman zorla uyutulmaz. */
export function exceedsTabRamLimit(
  limit: number,
  tab: { url: string | null; loading: boolean; sleeping: boolean; active: boolean; visible: boolean },
  metric: { memoryMB: number; audible: boolean; sleeping: boolean; visible: boolean },
): boolean {
  return normalizeTabRamLimit(limit) > 0 && isSleepableUrl(tab.url) && !tab.loading && !tab.sleeping &&
    !tab.active && !tab.visible && !metric.visible && !metric.sleeping && !metric.audible &&
    Number.isFinite(metric.memoryMB) && metric.memoryMB > limit;
}

/** Oldest background tabs are preferred when renderer processes are shared. */
export function prioritizeRamMetrics<T extends { label: string }>(metrics: T[], backgroundSince: Record<string, number>): T[] {
  return [...metrics].sort((a, b) => (backgroundSince[a.label] || Number.MAX_SAFE_INTEGER) - (backgroundSince[b.label] || Number.MAX_SAFE_INTEGER));
}
