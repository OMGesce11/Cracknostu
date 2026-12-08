/**
 * Adres çubuğu yardımcıları — **saf fonksiyonlar**.
 *
 * Sayfaya hiçbir betik enjekte edilmez. Adres çubuğu yalnızca Rust tarafındaki
 * yerleşik gezinme olaylarından (`on_navigation`, `on_page_load`) beslenir;
 * buradaki yardımcılar gelen adresin gösterilebilir olup olmadığını ve arayüz
 * geçmişinin nasıl güncelleneceğini belirler.
 */

/** Adres çubuğunda gösterilebilir mi? (yalnızca http/https) */
export function isTrackableUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const value = String(url).trim().toLowerCase();
  if (!value) return false;
  if (value === "about:blank") return false;
  return value.startsWith("http://") || value.startsWith("https://");
}

/**
 * Gezinme bildiriminin adres çubuğunu etkileyip etkilemeyeceği.
 *
 * Aynı adres tekrar bildirilirse gereksiz durum güncellemesi yapılmaz.
 */
export function isSameDocument(previous: string | null | undefined, next: string): boolean {
  if (!previous || !next) return false;
  if (previous === next) return true;
  // Yalnızca sonundaki `/` farkı aynı belgedir.
  const trim = (value: string) => (value.endsWith("/") ? value.slice(0, -1) : value);
  return trim(previous) === trim(next);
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
  if (history.length === 0) return -1;

  const origin = Math.min(Math.max(index, 0), history.length - 1);
  for (let step = 1; step < history.length; step += 1) {
    // Önce geriye, sonra ileriye: eşit uzaklıkta geri/ileri düğmesi geriye
    // gider (tarayıcı davranışı).
    const before = origin - step;
    if (before >= 0 && history[before] === href) return before;
    const after = origin + step;
    if (after < history.length && history[after] === href) return after;
  }
  return -1;
}

/**
 * Adres çubuğundaki taslağın gelen adresle değiştirilip değiştirilmeyeceği.
 *
 * Kullanıcı yazmıyorsa (taslak boş ya da mevcut adresle aynıysa) adres çubuğu
 * sayfadan gelen adresle güncellenir; kullanıcı yazıyorsa yazdığı metin ezilmez.
 */
export function shouldReplaceDraft(draft: string, currentUrl: string | null): boolean {
  if (!draft) return true;
  if (!currentUrl) return true;
  return draft === currentUrl;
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
