/**
 * Chrome uzantıları (.crx) — arayüz köprüsü.
 *
 * Electron ana süreci gerçek Chromium uzantılarını `userData/extensions/<ID>`
 * altında tutar (`electron/lib/crx.cjs`). Bu modül o kayıt defterini okur ve
 * panelden gelen eylemleri komutlara çevirir:
 *
 * ```
 *  crx_list            → CrxExtension[]
 *  crx_install {url}   → indir · CRX3 başlığını at · aç · yükle
 *  crx_install_file    → dosya seçici (.crx/.zip)
 *  crx_install_folder  → açılmış klasör seçici
 *  crx_toggle/pin/access/remove/popup/click/side_panel
 * ```
 *
 * Tıklama sırası Chrome ile aynıdır: `action.default_popup` → sağdaki canlı
 * `side_panel` → `browserAction.onClicked` (uzantı kendi sekmesini açar).
 *
 * Tauri (Android) kabuğunda `.crx` çalıştırılamaz; komutlar hata verir ve
 * panel "yalnızca masaüstü" durumunu gösterir. Tarayıcı önizlemesinde
 * (`vite dev`) liste sessizce boş döner.
 */

import { callCommand, onEvent } from "./bridge";

export type CrxAccess = "full" | "request";

export type CrxExtension = {
  id: string;
  name: string;
  version: string;
  path: string;
  enabled: boolean;
  pinned: boolean;
  access: CrxAccess;
  installedAt: string;
  manifestVersion: number | null;
  loaded: boolean;
  hasPopup: boolean;
  /** `side_panel.default_path` (Sider AI gibi yan panel uzantıları). */
  hasSidePanel: boolean;
  /** Yan panelin göreli yolu (`side_panel.default_path`). */
  sidePanel: string | null;
  /** `options_page` / `options_ui.page` var mı? */
  hasOptions: boolean;
  /** Seçenekler sayfasının göreli yolu. */
  options: string | null;
  /** Son servis çalışanı/uzantı hatası (konsol bilgisi). */
  error: string | null;
  /** `icons` girdisinden okunan simge (data URL). */
  icon: string | null;
  badgeText?: string;
  badgeColor?: string;
};

export type CrxProgress = {
  id: string;
  stage: "downloading" | "installing" | "done" | "error";
  label: string;
  name?: string;
};

/** Electron kabuğunda mıyız? (`.crx` kurulumu yalnızca burada gerçek) */
export function isCrxRuntime(): boolean {
  if (typeof window === "undefined") return false;
  const shell = (window as unknown as { cracknostuShell?: { kind?: string } }).cracknostuShell;
  return Boolean(shell && shell.kind === "electron");
}

/** Mağaza adresinden 32 karakterlik uzantı kimliğini çıkarır. */
export function extensionIdFromUrl(url: string): string | null {
  const match = String(url || "").match(/\/([a-p]{32})(?:[/?#]|$)/);
  return match ? match[1] : null;
}

const ID_PATTERN = /^[a-p]{32}$/;

function normalize(raw: unknown): CrxExtension[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const list: CrxExtension[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const id = String(record.id ?? "");
    if (!ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    list.push({
      id,
      name: String(record.name ?? id),
      version: String(record.version ?? "0"),
      path: String(record.path ?? ""),
      enabled: record.enabled !== false,
      pinned: record.pinned === true,
      access: record.access === "request" ? "request" : "full",
      installedAt: String(record.installedAt ?? ""),
      manifestVersion:
        typeof record.manifestVersion === "number" ? record.manifestVersion : null,
      loaded: record.loaded === true,
      hasPopup: record.hasPopup === true,
      hasSidePanel: record.hasSidePanel === true,
      sidePanel: typeof record.sidePanel === "string" && record.sidePanel ? record.sidePanel : null,
      hasOptions: record.hasOptions === true,
      options: typeof record.options === "string" && record.options ? record.options : null,
      error: typeof record.error === "string" && record.error ? record.error : null,
      icon: typeof record.icon === "string" && record.icon.startsWith("data:image/") ? record.icon : null,
      badgeText: typeof record.badgeText === "string" ? record.badgeText.slice(0, 16) : "",
      badgeColor: typeof record.badgeColor === "string" && /^(?:#[0-9a-f]{3,8}|rgba\([\d.,]+\))$/i.test(record.badgeColor) ? record.badgeColor : "#1f5ea8",
    });
  }
  return list;
}

/** Kurulu uzantıları okur; masaüstü değilsek boş liste. */
export async function listCrxExtensions(): Promise<CrxExtension[]> {
  if (!isCrxRuntime()) return [];
  try {
    return normalize(await callCommand<unknown>("crx_list"));
  } catch {
    return [];
  }
}

/** Mağaza sayfası adresini veya kimliği kurar (indir → yükle). */
export async function installCrxFromUrl(url: string): Promise<CrxExtension[]> {
  return normalize(await callCommand<unknown>("crx_install", { url }));
}

/** Dosya seçiciden `.crx`/`.zip` kurar. */
export async function installCrxFromFile(): Promise<CrxExtension[]> {
  return normalize(await callCommand<unknown>("crx_install_file"));
}

/** Açılmış klasörden (paketlenmemiş) kurar. */
export async function installCrxFromFolder(): Promise<CrxExtension[]> {
  return normalize(await callCommand<unknown>("crx_install_folder"));
}

export async function toggleCrxExtension(id: string, enabled: boolean): Promise<CrxExtension[]> {
  return normalize(await callCommand<unknown>("crx_toggle", { id, enabled }));
}

export async function pinCrxExtension(id: string, pinned: boolean): Promise<CrxExtension[]> {
  return normalize(await callCommand<unknown>("crx_pin", { id, pinned }));
}

export async function setCrxAccess(id: string, access: CrxAccess): Promise<CrxExtension[]> {
  return normalize(await callCommand<unknown>("crx_access", { id, access }));
}

export async function removeCrxExtension(id: string): Promise<CrxExtension[]> {
  return normalize(await callCommand<unknown>("crx_remove", { id }));
}

/** Popup çapası: araç çubuğundaki ikonun pencere içi CSS piksel dikdörtgeni. */
export type CrxPopupAnchor = { x: number; y: number; width: number; height: number };

/**
 * Uzantının kendi açılır penceresini (**`action.default_popup`**) açar.
 *
 * Chrome'daki gibi ikonun **hemen altında** konumlanır: `anchor`, ikonun
 * `getBoundingClientRect()` ölçüsüdür. Ana süreç pencereyi ekran
 * koordinatlarına çevirir, sağ kenarı ikonla hizalar ve odak kaybında kapatır.
 */
export async function openCrxPopup(
  id: string,
  anchor?: CrxPopupAnchor | null,
): Promise<string | null> {
  if (!isCrxRuntime()) return null;
  try {
    return await callCommand<string | null>("crx_popup", { id, anchor: anchor ?? null });
  } catch {
    return null;
  }
}

/** Uzantı ikonuna tıklamanın sonucu (Chrome sırası). */
export type CrxClickResult = {
  /** `popup` → açılır pencere, `side-panel` → sağ yan panel, `clicked` → onClicked. */
  kind: "popup" | "side-panel" | "options" | "clicked" | "none";
  /** Açılan yüzeyin adresi (`clicked` ise null). */
  url: string | null;
};

/**
 * Uzantı ikonuna tıklar.
 *
 * Ana süreç sırayı uygular: `default_popup` → `side_panel.default_path` →
 * `browserAction.onClicked`. `onClicked` uzantının kendi `chrome.tabs.create`
 * / `window.open` çağrısını tetikler; açılan adres **gerçek yeni sekmede**
 * görünür.
 */
export async function clickCrxExtension(
  id: string,
  anchor?: CrxPopupAnchor | null,
): Promise<CrxClickResult> {
  if (!isCrxRuntime()) return { kind: "none", url: null };
  try {
    const result = await callCommand<Partial<CrxClickResult>>("crx_click", {
      id,
      anchor: anchor ?? null,
    });
    const kind = result?.kind;
    if (kind === "popup" || kind === "side-panel" || kind === "options" || kind === "clicked") {
      return { kind, url: typeof result?.url === "string" ? result.url : null };
    }
    return { kind: "none", url: null };
  } catch {
    return { kind: "none", url: null };
  }
}

/** Uzantının seçenekler sayfasını yeni sekmede açar. */
export async function openCrxOptions(id: string): Promise<string | null> {
  if (!isCrxRuntime()) return null;
  try {
    return await callCommand<string | null>("crx_options", { id });
  } catch {
    return null;
  }
}

/** Uzantıyı yeniden yükler ve güncel listeyi döner. */
export async function reloadCrxExtension(id: string): Promise<CrxExtension[]> {
  return normalize(await callCommand<unknown>("crx_reload", { id }));
}

/** Yan paneli açar/kapatır; açılan adresi döner. */
export async function toggleCrxSidePanel(id: string): Promise<string | null> {
  if (!isCrxRuntime()) return null;
  try {
    return await callCommand<string | null>("crx_side_panel", { id });
  } catch {
    return null;
  }
}

/** Kurulum ilerlemesi (`cn:crx-progress`). */
export function onCrxProgress(handler: (progress: CrxProgress) => void): () => void {
  return onEvent<CrxProgress>("cn:crx-progress", (payload) => {
    if (payload && typeof payload.id === "string") handler(payload);
  });
}

/** Başka bir pencerede kurulum olduğunda liste tazelenir. */
export function onCrxChanged(handler: (payload: { id?: string }) => void): () => void {
  return onEvent<{ id?: string }>("crx-changed", (payload) => handler(payload ?? {}));
}

/** Panelleri iki başlığa ayırır: tam erişim / erişim isteği. */
export function splitCrxByAccess(list: CrxExtension[]): {
  full: CrxExtension[];
  request: CrxExtension[];
} {
  return {
    full: list.filter((item) => item.access !== "request"),
    request: list.filter((item) => item.access === "request"),
  };
}

/** Sabitlenmiş ve etkin uzantılar (araç çubuğu simgeleri). */
export function pinnedCrxExtensions(list: CrxExtension[]): CrxExtension[] {
  return list.filter((item) => item.pinned && item.enabled);
}

/** Simge yerine kullanılan tek harf (Chromium'un ilk harf kuralı). */
export function crxInitial(name: string): string {
  const first = Array.from(String(name || "?").trim())[0] ?? "?";
  return first.toLocaleUpperCase("tr-TR");
}
