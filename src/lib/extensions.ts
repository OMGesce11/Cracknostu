/**
 * Eklenti köprüsü (Rust ↔ arayüz).
 *
 * Eklenti listesi ve özel betikler `app_data_dir/extensions/` altında Rust
 * tarafında tutulur; arayüz yalnızca komutları çağırır. Tarayıcı önizlemesinde
 * (Tauri yok) tüm çağrılar sessizce boş liste döner.
 */
import { callCommand, isTauriRuntime } from "./bridge";

export type ExtensionItem = {
  id: string;
  name: string;
  description: string;
  /** `builtin` | `userscript` */
  kind: string;
  enabled: boolean;
  /** Mağaza rafı (hazır eklentilerde `Gizlilik`, `Görünüm`, `Video`, `Araçlar`). */
  category?: string;
  /** Alan adları; `*` hepsi demektir. */
  matches: string[];
  /** Hazır eklentilerde "Cracknostu", özel betiklerde URL/dosya adı. */
  origin: string;
  updatedAt: string;
};

/** Eklenti mağazası arama sonucu (GreasyFork). */
export type ScriptHit = {
  /** GreasyFork script kimliği. */
  id: string;
  name: string;
  author: string;
  /** Toplam kurulum sayısı (0 → bilinmiyor). */
  installs: number;
  /** Tanıtım sayfası. */
  url: string;
  /** Doğrudan kurulabilir `.user.js` adresi. */
  codeUrl: string;
  description: string;
};

export type AddExtensionInput = {
  name: string;
  matches: string[];
  code: string;
  origin: string;
};

function warn(scope: string, error: unknown) {
  console.warn(`[cracknostu] ${scope}`, error);
}

/** Kayıtlı eklentiler (hazır + özel). */
export async function listExtensions(): Promise<ExtensionItem[]> {
  if (!isTauriRuntime) return [];
  try {
    return await callCommand<ExtensionItem[]>("extensions_list");
  } catch (error) {
    warn("extensions_list", error);
    return [];
  }
}

/** Bir eklentiyi açar/kapatır; güncel listeyi döndürür. */
export async function toggleExtension(id: string, enabled: boolean): Promise<ExtensionItem[]> {
  if (!isTauriRuntime) return [];
  try {
    return await callCommand<ExtensionItem[]>("extensions_toggle", { id, enabled });
  } catch (error) {
    warn("extensions_toggle", error);
    return [];
  }
}

/** Özel bir betiği kaydeder. */
export async function addExtension(input: AddExtensionInput): Promise<ExtensionItem[]> {
  if (!isTauriRuntime) return [];
  return callCommand<ExtensionItem[]>("extensions_add", {
    name: input.name,
    matches: input.matches,
    code: input.code,
    origin: input.origin,
  });
}

/** Özel betiği siler. */
export async function removeExtension(id: string): Promise<ExtensionItem[]> {
  if (!isTauriRuntime) return [];
  return callCommand<ExtensionItem[]>("extensions_remove", { id });
}

/**
 * Etkin eklentileri açık sayfaya hemen uygular.
 *
 * Önce kapatılan eklentilerin geri alma kancaları çalışır, sonra açık olanlar
 * yeniden enjekte edilir; böylece yenileme beklemeden sonuç görülür.
 */
export async function applyExtensions(label: string, url: string): Promise<void> {
  if (!isTauriRuntime || !url) return;
  try {
    await callCommand<void>("extensions_apply", { label, url });
  } catch (error) {
    warn("extensions_apply", error);
  }
}

/** Uzaktaki `.user.js` dosyasını indirir (CORS engeli olmadan, Rust üzerinden). */
export async function fetchUserscript(url: string): Promise<string> {
  if (!isTauriRuntime) {
    throw new Error("Betik indirme yalnızca masaüstü uygulamasında çalışır");
  }
  return callCommand<string>("extensions_fetch", { url });
}

/**
 * Eklenti mağazasında (GreasyFork) userscript arar.
 *
 * Ağ erişimi Rust üzerinden yapılır: WebView'da CORS engeli yok sayılamaz ve
 * sayfa HTML'i ayrıştırmak için Rust tarafı daha güvenilirdir. Hata durumunda
 * fırlatır; arayüz "mağazaya ulaşılamadı" mesajını gösterir.
 */
export async function searchExtensions(query: string, limit = 8): Promise<ScriptHit[]> {
  const clean = query.trim();
  if (!clean) return [];
  if (!isTauriRuntime) {
    throw new Error("Mağaza araması yalnızca masaüstü uygulamasında çalışır");
  }
  return callCommand<ScriptHit[]>("extensions_search", { query: clean, limit });
}
