/**
 * Adres çubuğu ve gezinti geçmişi — **yalnızca ana çerçeve**.
 *
 * Chrome/Brave gibi davranmak için üç kural:
 *
 * 1. **Ana pencere takip edilir.** Sayfa betiği (`location.js`) iframe'lerde
 *    hiç çalışmaz; Rust `on_navigation` geri çağrımı adres yayınlamaz
 *    (çerçeve bilgisi taşımadığı için reklam iframe'leri adresi ele
 *    geçiriyordu). Adres yalnızca ana belge yüklemesinden ve ana çerçevenin
 *    `window.location.href` değerinden gelir.
 * 2. **Anlık güncelleme.** `pushState` / `replaceState` / `popstate` /
 *    `hashchange` / `yt-navigate-finish` sayfa içinde yakalanır; buradaki saf
 *    fonksiyonlar hangi durumun uygulanacağını belirler.
 * 3. **Gerçek geçmiş.** Geri/İleri adresi yeniden yüklemez; webview'in kendi
 *    geçmişinde gezinir, adres buradaki yardımcılarla eşitlenir.
 */

/** Sayfanın bildirdiği gezinme türü. */
export type LocationMode = "load" | "push" | "replace" | "pop";

/** Sayfa betiğinin döndürdüğü ham anlık görüntü. */
export type RawLocation = {
  href?: unknown;
  mode?: unknown;
  seq?: unknown;
  index?: unknown;
  length?: unknown;
  doc?: unknown;
};

/** Doğrulanmış adres anlık görüntüsü. */
export type PageLocation = {
  href: string;
  mode: LocationMode;
  seq: number;
  index: number;
  length: number;
  /** Belge kimliği (yeni belge yüklenince değişir). */
  doc: string;
};

/** Adres çubuğunda gösterilebilir mi? (kasa/ana sayfa ayrı ele alınır) */
export function isTrackableUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const value = String(url).trim().toLowerCase();
  if (!value) return false;
  if (value === "about:blank") return false;
  return value.startsWith("http://") || value.startsWith("https://");
}

const MODES: LocationMode[] = ["load", "push", "replace", "pop"];

function asMode(value: unknown): LocationMode {
  const text = typeof value === "string" ? value.toLowerCase() : "";
  return (MODES as string[]).includes(text) ? (text as LocationMode) : "load";
}

function asInt(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

/**
 * Ham yükü doğrular. Bozuk/eksik yük `null` döner: adres çubuğu eski
 * değerinde kalır (hiçbir zaman boş adres gösterilmez).
 */
export function normalizeLocation(raw: RawLocation | null | undefined): PageLocation | null {
  if (!raw || typeof raw !== "object") return null;

  const href = typeof raw.href === "string" ? raw.href.trim() : "";
  if (!href || !isTrackableUrl(href)) return null;

  return {
    href,
    mode: asMode(raw.mode),
    seq: asInt(raw.seq, 0),
    index: asInt(raw.index, -1),
    length: asInt(raw.length, -1),
    doc: typeof raw.doc === "string" ? raw.doc : "",
  };
}

/** Gelen gezinme türünün arayüzde hangi eylemle uygulanacağı. */
export function locationAction(mode: LocationMode): "page-url" | "replace-url" | "sync-url" {
  if (mode === "replace") return "replace-url";
  if (mode === "pop") return "sync-url";
  // `load` ve `push`: yeni belge ya da yeni geçmiş girdisi.
  return "page-url";
}

/**
 * Geri/ileri sonrası imleci bulur.
 *
 * Sayfa kendi yığınını tutar ama sekmeler arası belge değişiminde bu yığın
 * sıfırlanır; bu yüzden adres, mevcut imlecin **en yakın** komşusundan
 * dışa doğru aranır. Bulunamazsa `-1` (çağıran yeni girdi ekler).
 */
export function resolvePopIndex(history: string[], index: number, href: string): number {
  if (!href) return -1;
  if (index >= 0 && index < history.length && history[index] === href) return index;
  for (let distance = 1; distance < history.length; distance += 1) {
    const back = index - distance;
    if (back >= 0 && history[back] === href) return back;
    const forward = index + distance;
    if (forward < history.length && history[forward] === href) return forward;
  }
  return -1;
}

/**
 * Adres çubuğunun güncellenip güncellenmeyeceğine karar verir.
 *
 * Kullanıcı adres çubuğuna yazıyorsa (taslak adresten farklıysa) yazdığı
 * metin **ezilmez** — Chrome'da da böyledir.
 */
export function shouldReplaceDraft(draft: string, currentUrl: string | null): boolean {
  if (!draft) return true;
  if (!currentUrl) return true;
  return draft === currentUrl;
}

/**
 * Gezinme bildiriminin adres çubuğunu etkileyip etkilemeyeceği.
 *
 * Aynı adres tekrar bildirilirse (ör. `yt-navigate-finish` + `pushState`)
 * gereksiz durum güncellemesi yapılmaz.
 */
export function isSameDocument(previous: string | null | undefined, next: string): boolean {
  if (!previous || !next) return false;
  if (previous === next) return true;
  // Yalnızca sonundaki `/` farkı aynı belgedir.
  const trim = (value: string) => (value.endsWith("/") ? value.slice(0, -1) : value);
  return trim(previous) === trim(next);
}

/**
 * Adres anlık görüntüsü **yeni** mi?
 *
 * Belge kimliği değiştiyse (sayfa yenilendi) her zaman yenidir. Aynı belgede
 * yalnızca `seq` ilerlediğinde yenidir; böylece adres çubuğuna yeni bir adres
 * yazıldığında eski belgenin gecikmiş okuması adresi geri almaz.
 */
export function isFreshSnapshot(
  previous: { doc: string; seq: number } | undefined,
  next: { doc: string; seq: number },
): boolean {
  if (!previous) return true;
  if (previous.doc !== next.doc) return true;
  return next.seq > previous.seq;
}

/** Arayüzün başlattığı geri/ileri isteğinin geçerlilik süresi (ms). */
export const HISTORY_REQUEST_TTL = 4_000;

/**
 * Başlatılan geri/ileri isteği.
 *
 * `steps`: kaç adım istendi (hızlı çift tıklama iki adımdır). Belge değiştiren
 * geri/ileri gezintilerinde adres `on_page_load` ile gelir; bu sayaç olmadan
 * o adres **yeni** bir geçmiş girdisi sanılıp geçmiş şişerdi.
 */
export type HistoryRequest = { at: number; steps: number };

/** Yeni istek ekler; süresi dolmuş eski istek sayılmaz. */
export function addHistoryRequest(
  previous: HistoryRequest | undefined,
  now: number,
  steps = 1,
): HistoryRequest {
  const fresh = previous && now - previous.at < HISTORY_REQUEST_TTL ? previous.steps : 0;
  return { at: now, steps: fresh + steps };
}

/** İstek hâlâ geçerli mi? */
export function hasHistoryRequest(request: HistoryRequest | undefined, now: number): boolean {
  if (!request) return false;
  return now - request.at < HISTORY_REQUEST_TTL && request.steps > 0;
}

/** Bir adım tüketir; adım kalmadıysa `undefined`. */
export function consumeHistoryRequest(
  request: HistoryRequest | undefined,
  now: number,
): HistoryRequest | undefined {
  if (!request || !hasHistoryRequest(request, now)) return undefined;
  const steps = request.steps - 1;
  return steps > 0 ? { at: request.at, steps } : undefined;
}
