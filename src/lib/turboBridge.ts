/**
 * Akıllı Hızlandırma ve Bağlantı Kurtarma köprüsü (Tauri v2).
 *
 * Saf mantık `./turbo.ts` içinde; burada yalnızca Rust komutları ve olay
 * aboneliği var. Tarayıcı önizlemesinde (Tauri yok) tüm çağrılar sessizce
 * `null` döner, arayüz bozulmadan çalışır.
 */
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import { callCommand, isTauriRuntime } from "./bridge";
import {
  emptyStats,
  normalizeStats,
  normalizeTurbo,
  normalizeTurboEvent,
  type ProbeResult,
  type RecoveryOptionId,
  type TurboEvent,
  type TurboSettings,
  type TurboStats,
} from "./turbo";

/** Rust'ın yaydığı olay adı (`turbo-event`). */
export const TURBO_EVENT = "turbo-event";

/** Rust `turbo_recover` yanıtı. */
export type RecoveryWire = {
  url: string;
  /** Sunucudan gelen ham hata kodu (`ERR_…` / `HTTP_5xx`). */
  code: string;
  vault: { id: string; title: string; savedAt: string } | null;
  archiveUrl: string | null;
  /** Zaman aşımı sonrası yapılan TCP kontrolü (varsa). */
  probe: ProbeResult | null;
};

/** Ayarları Rust'tan okur (kayıt yoksa varsayılan). */
export async function turboReadSettings(): Promise<TurboSettings | null> {
  if (!isTauriRuntime) return null;
  try {
    const settings = await callCommand<TurboSettings>("turbo_settings");
    return normalizeTurbo(settings);
  } catch {
    return null;
  }
}

/** Ayarları Rust'a yazar; yeni (normalleştirilmiş) hâlini döndürür. */
export async function turboSaveSettings(settings: TurboSettings): Promise<TurboSettings | null> {
  if (!isTauriRuntime) return null;
  try {
    const saved = await callCommand<TurboSettings>("turbo_save_settings", { settings });
    return normalizeTurbo(saved);
  } catch {
    return null;
  }
}

/** Sekmenin Turbo sayaçlarını (engel, önbellek, metin modu) okur. */
export async function turboStats(label: string): Promise<TurboStats> {
  if (!isTauriRuntime) return emptyStats();
  try {
    const stats = await callCommand<TurboStats>("turbo_stats", { label });
    return normalizeStats(stats);
  } catch {
    return emptyStats();
  }
}

/** Sekmenin yerel önbelleğini temizler; silinen kayıt sayısını döndürür. */
export async function turboClearCache(label: string): Promise<number> {
  if (!isTauriRuntime) return 0;
  try {
    return await callCommand<number>("turbo_clear_cache", { label });
  } catch {
    return 0;
  }
}

/**
 * Kurtarma teklifini hazırlar: kasa kaydı var mı, arşiv adresi ne, sunucu
 * gerçekten kapalı mı? Rust tarafı hafif bir TCP kontrolü de yapar.
 */
export async function turboRecover(url: string): Promise<RecoveryWire | null> {
  if (!isTauriRuntime || !url) return null;
  try {
    const wire = await callCommand<RecoveryWire>("turbo_recover", { url });
    return {
      url: wire?.url || url,
      code: String(wire?.code ?? ""),
      vault: wire?.vault ?? null,
      archiveUrl: wire?.archiveUrl ?? null,
      probe: wire?.probe ?? null,
    };
  } catch {
    return null;
  }
}

/** Hafif bağlantı kontrolü (TCP el sıkışması, 1,5 sn zaman aşımı). */
export async function turboProbe(url: string): Promise<ProbeResult | null> {
  if (!isTauriRuntime || !url) return null;
  try {
    const probe = await callCommand<ProbeResult>("turbo_probe", { url });
    return probe ?? null;
  } catch {
    return null;
  }
}

/** Kurtarma seçeneklerinden birini uygular; hedef adresi döndürür. */
export async function turboRecoverOpen(
  label: string,
  url: string,
  option: RecoveryOptionId,
): Promise<string> {
  if (!isTauriRuntime) return "";
  try {
    return await callCommand<string>("turbo_recover_open", { label, url, option });
  } catch {
    return "";
  }
}

/** Arka planda 3 saniyede bir yoklamayı başlatır (sunucu gelince sayfa açılır). */
export async function turboRetryStart(label: string, url: string): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    await callCommand<void>("turbo_retry_start", { label, url });
    return true;
  } catch {
    return false;
  }
}

/** Arka plan yoklamasını durdurur. */
export async function turboRetryStop(label: string): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await callCommand<void>("turbo_retry_stop", { label });
  } catch {
    /* sessiz */
  }
}

/** Sayfayı "metin moduna" geçirir: ağır görseller/betikler durdurulur. */
export async function turboTextMode(label: string): Promise<boolean> {
  if (!isTauriRuntime) return false;
  try {
    return await callCommand<boolean>("turbo_text_mode", { label });
  } catch {
    return false;
  }
}

/** Ayarları açık sekmelerin sayfa betiklerine anında uygular. */
export async function turboApply(): Promise<void> {
  if (!isTauriRuntime) return;
  try {
    await callCommand<void>("turbo_apply");
  } catch {
    /* sessiz */
  }
}

/**
 * Turbo olaylarını dinler (`slow`, `failed`, `recovering`, `recovered`).
 * Tauri dışında hiçbir şey yapmayan bir kapatıcı döner.
 */
export function onTurboEvent(handler: (event: TurboEvent) => void): UnlistenFn {
  if (!isTauriRuntime) return () => {};
  let dispose: UnlistenFn | null = null;
  let cancelled = false;

  void listen<unknown>(TURBO_EVENT, (event) => {
    handler(normalizeTurboEvent(event.payload));
  })
    .then((unlisten) => {
      if (cancelled) unlisten();
      else dispose = unlisten;
    })
    .catch(() => {
      /* olay katmanı yok */
    });

  return () => {
    cancelled = true;
    dispose?.();
  };
}
