/**
 * Sürüm bilgisi — `cracknostu://version` ve Ayarlar → Hakkında.
 *
 * Arayüz paketlenmiş uygulamada `package.json`'ı okuyamaz (asar içinde ve
 * tarayıcı önizlemesinde yol yok). Bu yüzden sürüm **derleme zamanında**
 * sabitlenir; `scripts/test-internal.mjs` sabitin `package.json` sürümüyle
 * aynı olduğunu doğrular (sürüm atlanırsa test kırılır).
 */

export const APP_VERSION = "1.0.0";

export type VersionInfo = {
  app: string;
  chromium: string;
  electron: string;
  node: string;
  platform: string;
};

type ShellInfo = {
  kind?: string;
  platform?: string;
  versions?: { electron?: string; chrome?: string; node?: string };
};

/** Chromium sürümünü kullanıcı aracısından çıkarır (`Chrome/131.0.0.0`). */
export function chromiumFromUserAgent(userAgent: string): string {
  const match = /(?:Chrome|Chromium)\/([\d.]+)/i.exec(String(userAgent || ""));
  return match ? match[1] : "";
}

/**
 * Gerçek sürüm bilgisi.
 *
 * Electron kabuğunda `window.cracknostuShell.versions` kullanılır (preload
 * tarafından `process.versions`'tan doldurulur). Tauri/Android ve tarayıcı
 * önizlemesinde motor sürümü kullanıcı aracısından okunur.
 */
export function versionInfo(): VersionInfo {
  const shell =
    typeof window === "undefined"
      ? undefined
      : (window as unknown as { cracknostuShell?: ShellInfo }).cracknostuShell;
  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent;

  return {
    app: APP_VERSION,
    chromium: shell?.versions?.chrome || chromiumFromUserAgent(userAgent),
    electron: shell?.versions?.electron || "",
    node: shell?.versions?.node || "",
    platform: shell?.platform || (typeof navigator === "undefined" ? "" : navigator.platform || ""),
  };
}
