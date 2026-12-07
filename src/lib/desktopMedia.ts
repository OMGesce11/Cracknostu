/**
 * Masaüstü (Tauri) medya köprüsü.
 *
 * Arka plan videosu için **dosya yolu** alır ve `asset://` adresine çevirir:
 * dosya hiç kopyalanmaz, base64'e çevrilmez, `localStorage` şişmez.
 *
 * Tauri paketleri **dinamik** olarak içe alınır; böylece tarayıcı önizlemesinde
 * ve Node testlerinde bu modül yüklenirken hiçbir IPC kodu çalışmaz.
 */

/** Çalışma zamanı masaüstü kabuğu mu? (Tauri enjekte eder) */
export function isDesktopShell(): boolean {
  if (typeof window === "undefined") return false;
  const holder = window as unknown as Record<string, unknown>;
  return Boolean(holder.isTauri) || "__TAURI_INTERNALS__" in holder;
}

/** Seçiciden dönen yolun son parçası (dosya adı). */
export function fileNameFromPath(path: string): string {
  const clean = (path ?? "").trim();
  if (!clean) return "";
  const parts = clean.split(/[\\/]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : clean;
}

export type PickOutcome =
  | { status: "picked"; path: string; name: string }
  | { status: "cancelled" }
  | { status: "unavailable" };

/**
 * Yerel dosya seçiciyi açar; yalnızca **yolu** döner.
 *
 * `filters` uzantı listesi `MEDIA_EXTENSIONS` ile aynıdır. Seçilen yol Tauri
 * tarafından `asset://` kapsamına otomatik eklenir; yine de uygulama yeniden
 * açıldığında yol `allowBackgroundPath` ile yeniden izinlenir.
 */
export async function pickBackgroundPath(): Promise<PickOutcome> {
  if (!isDesktopShell()) return { status: "unavailable" };
  try {
    const dialog = await import("@tauri-apps/plugin-dialog");
    const picked = await dialog.open({
      title: "Arka plan videosu seç",
      multiple: false,
      directory: false,
      filters: [
        {
          name: "Video / GIF / Fotoğraf",
          extensions: ["mp4", "webm", "ogv", "mov", "m4v", "gif", "png", "jpg", "jpeg", "webp", "avif"],
        },
      ],
    });
    if (typeof picked !== "string" || !picked.trim()) return { status: "cancelled" };
    return { status: "picked", path: picked, name: fileNameFromPath(picked) };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * Saklanan yolu `asset://` kapsamına yeniden ekler.
 *
 * Kapsam değişiklikleri Tauri'de kalıcı değildir; yeniden başlatmada video
 * oynasın diye açılışta çağrılır. Rust komutu yolu doğrular (uzantı + dosya
 * gerçekten var mı) ve hata metnini Türkçe döner.
 */
export async function allowBackgroundPath(path: string): Promise<boolean> {
  if (!isDesktopShell() || !path) return false;
  try {
    const core = await import("@tauri-apps/api/core");
    await core.invoke("background_asset_allow", { path });
    return true;
  } catch {
    return false;
  }
}

/** Diskteki yolu webview'in oynatabileceği `asset://` adresine çevirir. */
export async function assetUrlForPath(path: string): Promise<string | null> {
  if (!isDesktopShell() || !path) return null;
  try {
    const core = await import("@tauri-apps/api/core");
    return core.convertFileSrc(path);
  } catch {
    return null;
  }
}

/** Yolu kapsama ekleyip oynatma adresini döner (tek adım). */
export async function playbackUrlForPath(path: string): Promise<string | null> {
  const allowed = await allowBackgroundPath(path);
  if (!allowed) return null;
  return assetUrlForPath(path);
}
