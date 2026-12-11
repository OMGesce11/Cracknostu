/**
 * Cihaza özgü şifreli kasa köprüsü.
 *
 * Diskte yalnızca 64+ karakterlik kodlar durur (`secure/*.json`); kayıtlar
 * AES-256-GCM ile, her yazımda **tek kullanımlık nonce** kullanılarak
 * şifrelenir. Çözme yalnızca bu cihazın anahtarlığına mühürlenmiş anahtarla
 * mümkündür — arayüz hiçbir zaman anahtarı görmez.
 */
import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "./bridge";

export type SealStatus = {
  /** Anahtar kullanılabilir mi? (kasa kilitliyse false) */
  ready: boolean;
  source: "keyring" | "file" | string;
  /** Cihaz parmak izi (12 karakter). */
  fingerprint: string;
  createdAt: string;
  /** Cihaza özgü «gizli dil» sözlüğü. */
  dictionary: string[];
  master: boolean;
  locked: boolean;
  counts: Record<string, number>;
};

export type SealedRecord = {
  /** Diskte duran 64+ karakterlik kod. */
  code: string;
  at: string;
  /** Çözülmüş JSON metni. */
  data: string;
};

export type SealTest = {
  ok: boolean;
  steps: string[];
  codeLengths: number[];
  unique: boolean;
  roundtrip: boolean;
  lockGuard: boolean;
};

export type DohProbe = {
  ok: boolean;
  status: number;
  ms: number;
  endpoint: string;
  message: string;
};

export type Collection = "history" | "bookmarks" | "passwords" | "downloads" | "notes";

function warn(scope: string, error: unknown) {
  console.warn(`[cracknostu] ${scope}`, error);
}

/** Mühür durumu; masaüstü dışında `null`. */
export async function sealStatus(): Promise<SealStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<SealStatus>("seal_status");
  } catch (error) {
    warn("seal_status", error);
    return null;
  }
}

/** Motorun kendini sınaması (64+ karakter, benzersizlik, gidiş-dönüş). */
export async function sealSelfTest(): Promise<SealTest | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<SealTest>("seal_self_test");
  } catch (error) {
    warn("seal_self_test", error);
    return null;
  }
}

/** Kaydı şifreleyip koleksiyona ekler; kodu döndürür. */
export async function sealPut(
  collection: Collection,
  data: unknown,
): Promise<SealedRecord | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<SealedRecord>("seal_put", {
      collection,
      data: JSON.stringify(data),
    });
  } catch (error) {
    warn("seal_put", error);
    return null;
  }
}

/** Koleksiyonun çözülmüş kayıtları (yeniden eskiye). */
export async function sealList(collection: Collection): Promise<SealedRecord[]> {
  if (!isTauriRuntime) return [];
  try {
    return await invoke<SealedRecord[]>("seal_list", { collection });
  } catch (error) {
    warn("seal_list", error);
    return [];
  }
}

export async function sealDelete(collection: Collection, code: string): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    await invoke("seal_delete", { collection, code });
    return true;
  } catch (error) {
    warn("seal_delete", error);
    return false;
  }
}

/** Koleksiyonu boşaltır; silinen kayıt sayısını döndürür. */
export async function sealClear(collection: Collection): Promise<number> {
  if (!isTauriRuntime) return 0;
  try {
    return await invoke<number>("seal_clear", { collection });
  } catch (error) {
    warn("seal_clear", error);
    return 0;
  }
}

export async function sealMasterSet(password: string): Promise<SealStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<SealStatus>("seal_master_set", { password });
  } catch (error) {
    warn("seal_master_set", error);
    throw error;
  }
}

export async function sealMasterUnlock(password: string): Promise<SealStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<SealStatus>("seal_master_unlock", { password });
  } catch (error) {
    warn("seal_master_unlock", error);
    throw error;
  }
}

export async function sealMasterClear(password: string): Promise<SealStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<SealStatus>("seal_master_clear", { password });
  } catch (error) {
    warn("seal_master_clear", error);
    throw error;
  }
}

export async function sealLock(): Promise<SealStatus | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<SealStatus>("seal_lock");
  } catch (error) {
    warn("seal_lock", error);
    return null;
  }
}

/** DoH uç noktasına gerçek DNS sorgusu gönderir. */
export async function dohProbe(server: string, host = "example.com"): Promise<DohProbe | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<DohProbe>("doh_probe", { server, host });
  } catch (error) {
    warn("doh_probe", error);
    throw error;
  }
}

/* ---------------- sayfa içi araçlar ---------------- */

export type FindResult = { matches: number; index: number; active: boolean };

export async function pageFind(label: string, query: string): Promise<FindResult | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<FindResult>("page_find", { label, query });
  } catch (error) {
    warn("page_find", error);
    return null;
  }
}

export async function pageFindStep(label: string, backward: boolean): Promise<FindResult | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<FindResult>("page_find_step", { label, backward });
  } catch (error) {
    warn("page_find_step", error);
    return null;
  }
}

export async function pageFindStop(label: string): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("page_find_stop", { label });
  } catch (error) {
    warn("page_find_stop", error);
  }
}

export async function pageZoom(label: string, scale: number): Promise<number | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<number>("page_zoom", { label, scale });
  } catch (error) {
    warn("page_zoom", error);
    return null;
  }
}

export async function windowFullscreen(label: string, on: boolean): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    return await invoke<boolean>("window_fullscreen", { label, on });
  } catch (error) {
    warn("window_fullscreen", error);
    return false;
  }
}

export async function appQuit(): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await invoke("app_quit");
  } catch (error) {
    warn("app_quit", error);
  }
}

/** Pencerenin sekmelerindeki çerez/önbellek verisini siler. */
export async function browserDataClear(): Promise<number> {
  if (!isTauriRuntime) return 0;
  try {
    // Çağıran webview'in penceresindeki tüm sekmeler temizlenir.
    return await invoke<number>("browser_data_clear");
  } catch (error) {
    warn("browser_data_clear", error);
    return 0;
  }
}


/**
 * Yeni pencere.
 *
 * `torWindow` doğruysa Brave tarzı **bağımsız, izole Tor penceresi** açılır:
 * kendi bellekteki oturumu, SOCKS5 proxy'si ve Tor teması vardır.
 */
export async function windowNew(privateWindow = false, torWindow = false): Promise<string | null> {
  if (!isTauriRuntime) return null;
  try {
    return await invoke<string>("window_new", { private: privateWindow, tor: torWindow });
  } catch (error) {
    warn("window_new", error);
    return null;
  }
}
