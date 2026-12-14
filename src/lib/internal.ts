/**
 * Dahili adres çubuğu sayfaları — `cracknostu://` ve `chrome://` uyumlu.
 *
 * Chrome/Brave alışkanlığı korunur: kullanıcı `chrome://settings` yazdığında
 * da `cracknostu://settings` yazdığında da **aynı** tam sayfa ekran açılır.
 * Sayfalar gerçek bir ağ isteği yapmaz; arayüz içinde React ile çizilir
 * (`src/components/InternalPages.tsx`), adres çubuğunda ise kanonik
 * `cracknostu://…` adresi görünür.
 *
 * Desteklenen adresler:
 *
 * | Adres | Ekran |
 * | --- | --- |
 * | `cracknostu://settings` | Tam sayfa modern Ayarlar |
 * | `cracknostu://extensions` | Uzantılar yönetim ekranı |
 * | `cracknostu://history` | Geçmiş |
 * | `cracknostu://downloads` | İndirilenler |
 * | `cracknostu://vault` | Çevrimdışı Site Kasası |
 * | `cracknostu://newtab` | Yeni Sekme |
 * | `cracknostu://version` | Sürüm bilgileri |
 *
 * `chrome://…` yazımı, sonundaki `/`, büyük/küçük harf, `settings/privacy`
 * gibi alt yollar ve `cracknostu:settings` (çift eğik çizgisiz) kabul edilir.
 */

export type InternalPageId =
  | "media"
  | "settings"
  | "cursors"
  | "extensions"
  | "history"
  | "downloads"
  | "vault"
  | "newtab"
  | "version";

export type InternalPage = {
  id: InternalPageId;
  /** Adres çubuğunda gösterilen kanonik adres. */
  url: string;
  title: string;
  /** Arama ve öneri listesinde görünen tek satır açıklama. */
  description: string;
  /** Adres çubuğu önerilerinde eşleşen ek kelimeler. */
  keywords: string[];
  /** `chrome://` alt yolları (ör. `settings/privacy`). */
  aliases: string[];
};

export const INTERNAL_SCHEME = "cracknostu://";

export const INTERNAL_PAGES: InternalPage[] = [
  {
    id: "media",
    url: "cracknostu://media",
    title: "Medya Oynatıcı",
    description: "Yerel ses ve video oynatıcı ve dosya dönüştürücü",
    keywords: ["medya", "ses", "video", "media", "player", "dönüştür"],
    aliases: ["media", "player"],
  },
  {
    id: "settings",
    url: "cracknostu://settings",
    title: "Ayarlar",
    description: "Görünüm, kalkanlar, gizlilik, arama motoru, sistem",
    keywords: ["ayar", "settings", "tercih", "preferences", "yapılandırma", "config"],
    aliases: ["settings", "preferences", "ayarlar", "settings/privacy", "settings/appearance"],
  },
  {
    id: "extensions",
    url: "cracknostu://extensions",
    title: "Uzantılar",
    description: "Kurulu uzantılar, raptiyeler, .crx kurulumu",
    keywords: ["uzantı", "eklenti", "extension", "crx", "eklentiler", "userscript"],
    aliases: ["extensions", "uzantilar", "eklentiler"],
  },
  {
    id: "history",
    url: "cracknostu://history",
    title: "Geçmiş",
    description: "Ziyaret ettiğin sayfalar (şifreli yerel kayıt)",
    keywords: ["geçmiş", "history", "ziyaret", "dün", "bugün"],
    aliases: ["history", "gecmis"],
  },
  {
    id: "downloads",
    url: "cracknostu://downloads",
    title: "İndirilenler",
    description: "İndirilen dosyalar ve kaydedilen kitaplar",
    keywords: ["indirilen", "downloads", "dosya", "pdf", "kayıt"],
    aliases: ["downloads", "indirilenler"],
  },
  {
    id: "vault",
    url: "cracknostu://vault",
    title: "Çevrimdışı Kasa",
    description: "Çevrimdışı saklanan sayfalar ve kitaplık",
    keywords: ["kasa", "vault", "çevrimdışı", "offline", "arşiv"],
    aliases: ["vault", "kasa", "offline"],
  },
  {
    id: "newtab",
    url: "cracknostu://newtab",
    title: "Yeni Sekme",
    description: "Arama, kısayollar ve canlı arka plan",
    keywords: ["yeni sekme", "newtab", "new tab", "ana sayfa", "home"],
    aliases: ["newtab", "new-tab", "home", "blank"],
  },
  {
    id: "version",
    url: "cracknostu://version",
    title: "Sürüm",
    description: "Cracknostu ve Chromium motor sürümleri",
    keywords: ["sürüm", "version", "about", "hakkında", "chromium", "motor"],
    aliases: ["version", "surum", "about", "gpu", "chrome"],
  },
  { id: "cursors", url: "cracknostu://cursors", title: "İmleç Mağazası", description: "İmleç paketleri", keywords: ["imleç", "cursor", "mağaza"], aliases: ["cursors", "cursor"] },
];

const BY_ID = new Map(INTERNAL_PAGES.map((page) => [page.id, page]));

/**
 * Bir yol parçasını sayfaya çözer.
 *
 * @example
 *  pageForPath("settings/privacy") → settings
 *  pageForPath("chrome://version")  → version
 */
function pageForPath(path: string): InternalPage | null {
  const clean = String(path)
    .trim()
    .toLowerCase()
    // Şema **önce** atılır; yoksa `chrome://settings` içindeki `//` yol sanılır.
    .replace(/^(cracknostu|chrome|about):(\/\/)?/, "")
    .replace(/^\/+/, "")
    .replace(/[/?#].*$/, "")
    .replace(/\/+$/, "");
  if (!clean) return null;
  const direct = BY_ID.get(clean as InternalPageId);
  if (direct) return direct;
  return (
    INTERNAL_PAGES.find((page) =>
      page.aliases.some((alias) => alias === clean || alias.startsWith(`${clean}/`)),
    ) ?? null
  );
}

const SCHEME_RE = /^(cracknostu|chrome|about):/i;

/** Girdi bir dahili adres mi? (`cracknostu://…`, `chrome://…`, `cracknostu:…`) */
export function isInternalInput(input: string): boolean {
  const value = String(input || "").trim();
  return SCHEME_RE.test(value) && pageForPath(value) !== null;
}

/**
 * Girdiyi dahili sayfaya çözer; değilse `null`.
 *
 * Alt yollar (`settings/privacy`) ve sorgu/çapa (`?q=`, `#x`) yok sayılır.
 */
export function pageForInput(input: string): InternalPage | null {
  const value = String(input || "").trim();
  if (!SCHEME_RE.test(value)) return null;
  return pageForPath(value);
}

/** Kanonik adresten sayfa (`cracknostu://settings`). */
export function pageForUrl(url: string): InternalPage | null {
  const value = String(url || "").trim();
  if (!value) return null;
  if (!SCHEME_RE.test(value)) return null;
  return pageForPath(value);
}

/** Adres bir dahili sayfa mı? (Sekme içeriği bu adresteyse React sayfası çizilir.) */
export function isInternalUrl(url: string): boolean {
  return pageForUrl(url) !== null;
}

/** Kimlikten kanonik adres. */
export function internalUrl(id: InternalPageId): string {
  return BY_ID.get(id)?.url ?? INTERNAL_PAGES[0].url;
}

/** Kimlikten sayfa tanımı. */
export function internalPage(id: InternalPageId): InternalPage {
  return BY_ID.get(id) ?? INTERNAL_PAGES[0];
}

const SHELL_PREFIXES = ["cracknostu://", "chrome://", "about:"];

/**
 * Adres çubuğu önerileri.
 *
 * - Boş girdi: **tüm** dahili sayfalar (adres çubuğu odaklanınca kısayol
 *   listesi gibi görünür — Chrome'daki `chrome://` davranışı).
 * - `cracknostu://ay` / `chrome://ext` gibi yarım yazımlar: eşleşen sayfalar.
 * - Düz metin (`ayar`): yalnız `cracknostu`/`chrome` öneki veya `://` varsa
 *   önerilir; sıradan aramaları bölmemek için.
 */
export function internalHints(input: string, limit = 7): InternalPage[] {
  const value = String(input || "").trim();
  const lower = value.toLowerCase();
  const looksInternal =
    !value ||
    lower === "c" ||
    lower === "ch" ||
    lower === "chr" ||
    SHELL_PREFIXES.some((prefix) => lower.startsWith(prefix)) ||
    lower.startsWith("cracknostu:") ||
    lower.startsWith("chrome:");
  if (!looksInternal) return [];

  if (!value) return INTERNAL_PAGES.slice(0, limit);

  const needle = lower
    .replace(/^(cracknostu|chrome|about):(\/*)/, "")
    .replace(/\/+$/, "")
    .trim();

  if (!needle) return INTERNAL_PAGES.slice(0, limit);

  const scored = INTERNAL_PAGES.map((page) => {
    const haystack = [page.id, page.title, page.url, ...page.keywords, ...page.aliases]
      .join(" ")
      .toLowerCase();
    let score = 0;
    if (page.id.startsWith(needle)) score += 6;
    if (page.aliases.some((alias) => alias.startsWith(needle))) score += 5;
    if (page.title.toLowerCase().includes(needle)) score += 3;
    if (haystack.includes(needle)) score += 2;
    return { page, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((entry) => entry.page);
}

/** Öneri listesinde gösterilecek kısa adres (`cracknostu://settings`). */
export function hintAddress(page: InternalPage): string {
  return page.url;
}
