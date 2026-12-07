/**
 * Ana sayfa arka planı: güvenli medya kaynağı ve donma koruması.
 *
 * **Kural: video/medya ASLA base64 / DataURL olarak `localStorage`'a yazılmaz.**
 * Gömülü medya metni her açılışta megabaytlarca `JSON.parse` demek olduğu için
 * tarayıcıyı donduruyordu. Yeni akış:
 *
 *  - **Masaüstü (Tauri):** `dialog` eklentisiyle seçilen dosyanın **yolu**
 *    saklanır (birkaç yüz bayt); `<video>` bu yolu `convertFileSrc` (`asset://`)
 *    üzerinden doğrudan diskten okur. Dosya hiç kopyalanmaz.
 *  - **Tarayıcı önizlemesi:** dosya `IndexedDB`'de **ham Blob** olarak durur ve
 *    `URL.createObjectURL` ile oynatılır (base64'e çevrilmez).
 *
 * **Kurtarma:** Saklanan kayıt 2 MB'tan büyükse ya da içinde `data:` medya
 * varsa uygulama açılırken anahtar silinir; eski sürümden kalan bozuk kayıt
 * yüzünden donan kullanıcı tarayıcıyı yine de açabilir.
 *
 * Dosya saf fonksiyonlardan oluşur (DOM/IndexedDB yok) → Node testleriyle
 * doğrulanabilir.
 */

/** Arka plan ayarının `localStorage` anahtarı (`usePersistentJson` ile aynı). */
export const BACKGROUND_SETTINGS_KEY = "cracknostu.home.background.v1";

/**
 * Saklanan arka plan JSON'unun üst sınırı.
 *
 * Normal bir kayıt (tür, yol, ad, bulanıklık) **1 KB'tan küçüktür**; 2 MB'ı
 * aşan bir değer ancak gömülü medya (DataURL) olabilir.
 */
export const MAX_INLINE_BYTES = 2 * 1024 * 1024;

/** Tarayıcı önizlemesinde IndexedDB'ye kopyalanabilecek en büyük dosya. */
export const MAX_BROWSER_MEDIA_BYTES = 200 * 1024 * 1024;

/** Masaüstü dosya seçicisinin izin verdiği uzantılar. */
export const MEDIA_EXTENSIONS = ["mp4", "webm", "ogv", "mov", "m4v", "gif", "png", "jpg", "jpeg", "webp", "avif"];

/** Gömülü medya (DataURL) işareti — `data:video/…`, `data:image/…`. */
const INLINE_MEDIA = /"data:(?:video|image|audio)\//i;

/** Herhangi bir `data:` adresi (medya türü belirtilmemiş olsa da). */
const ANY_DATA_URL = /^data:/i;

export type StoredBackgroundProblem = "size" | "data-url" | "unreadable" | null;

/** Saklanan metnin bozuk/şişmiş olup olmadığını söyler. */
export function inspectStoredBackground(raw: string | null | undefined): {
  bloated: boolean;
  problem: StoredBackgroundProblem;
} {
  if (raw === null || raw === undefined || raw === "") {
    return { bloated: false, problem: null };
  }
  // Boyut kontrolü en ucuz olandır: metni ayrıştırmadan önce yapılır.
  if (raw.length > MAX_INLINE_BYTES) return { bloated: true, problem: "size" };
  if (INLINE_MEDIA.test(raw) || raw.trimStart().startsWith("data:")) {
    return { bloated: true, problem: "data-url" };
  }
  return { bloated: false, problem: null };
}

/**
 * `usePersistentJson` için kabul filtresi.
 *
 * `false` dönerse kanca kaydı yok sayar ve `localStorage`'dan siler; ayrıca
 * sorun `takeRecoveryReport()` ile arayüze bildirilir.
 */
let lastProblem: StoredBackgroundProblem = null;

export function acceptsStoredBackground(raw: string): boolean {
  const report = inspectStoredBackground(raw);
  if (report.bloated) {
    lastProblem = report.problem;
    return false;
  }
  return true;
}

/** Kurtarma nedeni bir kez okunur (bildirim göstermek için). */
export function takeRecoveryReport(): StoredBackgroundProblem {
  const problem = lastProblem;
  lastProblem = null;
  return problem;
}

/** Testler/oturumlar arası sıfırlama. */
export function resetRecoveryReport(): void {
  lastProblem = null;
}

export type StorageLike = {
  getItem(key: string): string | null;
  removeItem(key: string): void;
};

/**
 * Kaydı okur; bozuksa **siler** ve `recovered: true` döner.
 *
 * Açılış yolunda `JSON.parse`'tan önce çalıştığı için tarayıcı donmaz.
 */
export function recoverBackgroundRaw(storage: StorageLike | null): {
  raw: string | null;
  recovered: boolean;
  problem: StoredBackgroundProblem;
} {
  if (!storage) return { raw: null, recovered: false, problem: null };
  try {
    const raw = storage.getItem(BACKGROUND_SETTINGS_KEY);
    const report = inspectStoredBackground(raw);
    if (report.bloated) {
      storage.removeItem(BACKGROUND_SETTINGS_KEY);
      return { raw: null, recovered: true, problem: report.problem };
    }
    return { raw, recovered: false, problem: null };
  } catch {
    return { raw: null, recovered: false, problem: "unreadable" };
  }
}

/** Metin mutlak bir dosya yolu mu? (`/home/a.mp4`, `C:\video\a.mp4`) */
export function isFilePath(value: string): boolean {
  const text = (value ?? "").trim();
  if (!text || text.length > 1024) return false;
  if (ANY_DATA_URL.test(text) || /^https?:/i.test(text)) return false;
  return /^\//.test(text) || /^[a-zA-Z]:[\\/]/.test(text) || /^\\\\/.test(text);
}

/** Adres gömülü medya mı? (base64/DataURL) */
export function isInlineMedia(value: string): boolean {
  return ANY_DATA_URL.test((value ?? "").trim());
}

/** Arka plan kaydı gömülü medya taşıyor mu? */
export function backgroundCarriesInlineMedia(background: { url?: string; path?: string }): boolean {
  return isInlineMedia(background.url ?? "") || isInlineMedia(background.path ?? "");
}

type SourceInput = {
  source: "none" | "local" | "url" | "path";
  url: string;
  path: string;
};

/**
 * Oynatılacak adresi seçer.
 *
 * `assetUrl` yalnızca masaüstünde verilir (`convertFileSrc`); tarayıcıda
 * `IndexedDB` blob'unun nesne adresi (`blobUrl`) kullanılır.
 */
export function videoPlaybackSource(
  background: SourceInput,
  helpers: { assetUrl?: (path: string) => string | null; blobUrl?: string | null } = {},
): string | null {
  if (background.source === "url") {
    const url = (background.url ?? "").trim();
    if (!/^https?:\/\//i.test(url) || isInlineMedia(url)) return null;
    return url;
  }

  if (background.source === "path") {
    if (!isFilePath(background.path)) return null;
    if (!helpers.assetUrl) return null;
    try {
      return helpers.assetUrl(background.path) ?? null;
    } catch {
      return null;
    }
  }

  if (background.source === "local") {
    return helpers.blobUrl ?? null;
  }

  return null;
}

/** Kurtarma bildiriminin metni. */
export function describeRecovery(problem: StoredBackgroundProblem): string {
  if (problem === "size") {
    return "Bozuk arka plan kaydı temizlendi (2 MB üstü gömülü medya). Video artık dosyadan oynatılıyor.";
  }
  if (problem === "data-url") {
    return "Base64 olarak kaydedilmiş eski arka plan silindi. Video artık dosya yolundan oynatılıyor.";
  }
  if (problem === "unreadable") {
    return "Arka plan ayarı okunamadı; güvenli varsayılana dönüldü.";
  }
  return "";
}

/** Tarayıcı önizlemesinde dosya boyutu sınırı aşıldı mı? */
export function browserMediaTooLarge(size: number): boolean {
  return Number.isFinite(size) && size > MAX_BROWSER_MEDIA_BYTES;
}
