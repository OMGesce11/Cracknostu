/**
 * Video arka planı: yükleme durumu, biçim desteği ve hata metinleri.
 *
 * Bir `.mp4`/`.webm` seçildiğinde video **anında** oynamaya başlamaz: dosya
 * diskten (`asset://`) ya da IndexedDB'den okunur, ilk kare çözülür. Bu sırada
 * arayüz boş/donuk görünmesin diye cam efektli bir “hazırlanıyor” katmanı
 * gösterilir ve `onLoadedData` ile kapanır.
 *
 * Bu dosya saf fonksiyonlardan oluşur (DOM yok) → Node testleriyle doğrulanır.
 */

/** Yükleme katmanının en fazla görüneceği süre (ms). Aşılırsa uyarı gösterilir. */
export const VIDEO_LOAD_TIMEOUT = 12000;

/** Video uzantısı → MIME eşlemesi. */
const VIDEO_MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  ogg: "video/ogg",
  mov: "video/quicktime",
};

/** Katman başlığı. */
export const VIDEO_LOADER_TITLE = "⏳ Video Arka Planı Yükleniyor...";

/** Katman alt satırı. */
export const VIDEO_LOADER_HINT = "Dosya hazırlanıyor; sayfa donmaz.";

/** Dosya adı ya da adresten uzantıyı çıkarır (`klip.MP4?x=1` → `mp4`). */
export function videoExtension(source: string): string {
  const clean = (source ?? "").trim().split(/[?#]/)[0];
  const match = clean.match(/\.([a-z0-9]{2,5})$/i);
  return match ? match[1].toLowerCase() : "";
}

/** Uzantıdan MIME türü; bilinmiyorsa boş metin. */
export function videoMimeFor(source: string): string {
  return VIDEO_MIME[videoExtension(source)] ?? "";
}

/**
 * Biçimin oynatılabilir olup olmadığını söyler.
 *
 * * `mimeHint` — dosya adında uzantı yoksa (ör. `klip` + `video/mp4`) kullanılır.
 * * `probe` — tarayıcıda `document.createElement("video").canPlayType` geçilir;
 *   verilmezse (SSR/test) destekli varsayılır.
 *
 * Uzantı ve MIME birlikte bilinmiyorsa **engellenmez**: biçim hakkında bilgi
 * yokken seçimi reddetmek yanlış olur; gerçek hata `onError` ile yakalanır.
 */
export function isVideoSupported(
  source: string,
  probe?: (mime: string) => string,
  mimeHint = "",
): boolean {
  const hint = /^video\//i.test((mimeHint ?? "").trim())
    ? (mimeHint ?? "").trim().toLowerCase().split(";")[0].trim()
    : "";
  const mime = videoMimeFor(source) || hint;
  if (!mime) return true;
  if (!probe) return true;
  try {
    return probe(mime) !== "";
  } catch {
    return true;
  }
}

/** Biçim desteklenmiyorsa gösterilen uyarı. */
export function unsupportedVideoMessage(name: string): string {
  const label = (name ?? "").trim() || "Bu dosya";
  return `${label} bu cihazda oynatılamıyor. MP4 (H.264) veya WebM seç; GIF ve fotoğraflar da desteklenir.`;
}

/** Yükleme katmanındaki dosya adı satırı. */
export function videoLoaderName(name: string): string {
  const label = (name ?? "").trim();
  return label || "Video";
}

export type VideoFailure = "timeout" | "decode" | "missing";

/** Yükleme başarısız olduğunda gösterilen net uyarı (donma yerine). */
export function videoFailureMessage(name: string, reason: VideoFailure): string {
  const label = (name ?? "").trim() || "Video";
  if (reason === "timeout") {
    return `${label} zamanında yüklenemedi. Dosya çok büyük ya da ağ yavaş olabilir; yeniden dene.`;
  }
  if (reason === "missing") {
    return `${label} bulunamadı. Dosya taşınmış ya da silinmiş olabilir; yeniden seç.`;
  }
  return `${label} açılamadı: bu video biçimi desteklenmiyor olabilir. MP4 (H.264) veya WebM dene.`;
}

/** Arka plan türü video mu? */
export function isVideoKind(kind: string): boolean {
  return kind === "video";
}
