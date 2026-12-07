/**
 * Tauri v2 köprüsü.
 *
 * Uygulama `tauri dev` içinde çalışırken gerçek alt webview'ler (child webview)
 * kullanılır. Tarayıcı önizlemesinde (düz `vite dev`) bu katman sessizce
 * devre dışı kalır, böylece arayüz bozulmadan çalışmaya devam eder.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export const isTauriRuntime: boolean =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>);

export const MAIN_WINDOW_LABEL = "main";
export const TAB_EVENT = "tab-event";

export type TabBridgeEvent = {
  label: string;
  /** "navigate" | "loading" | "loaded" | "title" | "blocked" | "new-window" */
  kind: string;
  url: string;
  title: string;
};

export type TabLayout = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type TabSyncRequest = TabLayout & {
  /** Görünür olacak sekme webview etiketi (yoksa tümü gizlenir). */
  active: string | null;
  /** Yüklenecek adres. */
  url: string | null;
  /** true ise adrese yeniden gidilir (yeni gezinme). */
  navigate: boolean;
  /** Modal/panel açıkken alt webview gizlenir. */
  visible: boolean;
  /** Sayfaya klavye odağı verilsin mi. */
  focus: boolean;
};

function warn(scope: string, error: unknown) {
  console.warn(`[cracknostu] ${scope}`, error);
}

/**
 * Rust komutunu çağırır. Masaüstü dışında (vite önizlemesi) açık bir hata
 * fırlatır; çağıran taraf bunu kullanıcıya bilgi olarak gösterir.
 */
export async function callCommand<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!isTauriRuntime) {
    throw new Error("Bu özellik yalnızca masaüstü uygulamasında kullanılabilir");
  }
  return invoke<T>(command, args);
}

/** Bir olayı dinler; masaüstü dışında sessizce boş bir temizleyici döner. */
export function onEvent<T>(name: string, handler: (payload: T) => void): () => void {
  if (!isTauriRuntime) return () => {};
  let unlisten: UnlistenFn | null = null;
  let disposed = false;

  void listen<T>(name, (event) => handler(event.payload))
    .then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    })
    .catch((error) => warn(`listen:${name}`, error));

  return () => {
    disposed = true;
    unlisten?.();
  };
}

/** Aktif sekmeyi senkronize eder: oluşturur, boyutlandırır, gösterir/gizler. */
export async function syncTab(request: TabSyncRequest): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("tab_sync", request);
  } catch (error) {
    warn("tab_sync", error);
  }
}

/** Sekmenin alt webview'ini kapatır. */
export async function closeTabWebview(label: string): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("tab_close", { label });
  } catch (error) {
    warn("tab_close", error);
  }
}

/** Sekmeyi yeniler. */
export async function reloadTabWebview(label: string): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("tab_reload", { label });
  } catch (error) {
    warn("tab_reload", error);
  }
}

/** Tüm sekme webview'lerini kapatır (ör. pencere kapanırken). */
export async function closeAllTabWebviews(): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("tabs_close_all");
  } catch (error) {
    warn("tabs_close_all", error);
  }
}

/** Alt webview'lerden gelen gezinme/yükleme/başlık olaylarını dinler. */
export function onTabEvent(handler: (event: TabBridgeEvent) => void): () => void {
  return onEvent<TabBridgeEvent>(TAB_EVENT, handler);
}
