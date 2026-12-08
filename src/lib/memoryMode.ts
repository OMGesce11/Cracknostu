/**
 * **RAM Modu** köprüsü (Ayarlar → Performans).
 *
 * Chromium arka ucunda üç mod vardır; her biri hem Chromium başlatma
 * bayraklarını (JS yığın sınırı, eşzamanlı işleyici sayısı, boştaki telemetri)
 * hem de arka plan sekmelerinin **otomatik uyku eşiğini** belirler:
 *
 * | Mod | Uyku eşiği | JS yığını | İşleyici sınırı |
 * | --- | --- | --- | --- |
 * | `tasarruf` | 2 dk | 512 MB | 4 |
 * | `dengeli` | 5 dk | 1 GB | 6 |
 * | `hiz` | 15 dk | 2 GB | 10 |
 *
 * Bayraklar süreç başlarken uygulanır; mod değişince uyku eşiği **anında**,
 * bayraklar bir sonraki açılışta geçerli olur (arayüz bunu yazar).
 */
import { callCommand, isTauriRuntime } from "./bridge";

export type MemoryModeId = "tasarruf" | "dengeli" | "hiz";

export type MemoryModeOption = {
  id: MemoryModeId;
  label: string;
  sleepAfterMs: number;
  heapMb: number;
};

export type MemoryModeState = {
  mode: MemoryModeId;
  label: string;
  options: MemoryModeOption[];
  sleepAfterMs: number;
  heapMb: number;
  rendererLimit: number;
  /** Mod değişti; bayraklar için yeniden başlatma gerekir. */
  restartRequired: boolean;
};

/** Arayüzde gösterilen açıklamalar (saf metin, test edilir). */
export const MEMORY_MODE_INFO: Record<MemoryModeId, { label: string; hint: string }> = {
  tasarruf: {
    label: "Tasarruf Modu",
    hint: "En düşük RAM: arka plan sekmeleri 2 dakikada uyur, JS yığını 512 MB ile sınırlanır. 4 GB ve altı makineler için.",
  },
  dengeli: {
    label: "Dengeli",
    hint: "Varsayılan denge: 5 dakikalık uyku eşiği, 1 GB JS yığını. Günlük kullanım için.",
  },
  hiz: {
    label: "Maksimum Hız",
    hint: "En yüksek akıcılık: uyku 15 dakikaya çıkar, arka plan zamanlayıcıları kısılmaz. 16 GB ve üstü makineler için.",
  },
};

/** Mod kimliğini güvenli kümeye çeker. */
export function normalizeMemoryMode(value: unknown): MemoryModeId {
  const text = String(value ?? "").trim().toLowerCase();
  return text === "tasarruf" || text === "dengeli" || text === "hiz" ? text : "dengeli";
}

/** Uyku eşiğinin kısa etiketi: "5 dk". */
export function sleepLabel(ms: number): string {
  const minutes = Math.max(1, Math.round(Number(ms) / 60_000));
  return `${minutes} dk`;
}

/** Motorun RAM modu durumu; masaüstü dışında `null`. */
export async function readMemoryMode(): Promise<MemoryModeState | null> {
  if (!isTauriRuntime) return null;
  try {
    return await callCommand<MemoryModeState>("memory_mode");
  } catch {
    return null;
  }
}

/** RAM modunu değiştirir; güncel durumu döndürür. */
export async function writeMemoryMode(mode: MemoryModeId): Promise<MemoryModeState | null> {
  if (!isTauriRuntime) return null;
  try {
    return await callCommand<MemoryModeState>("memory_set", { mode: normalizeMemoryMode(mode) });
  } catch {
    return null;
  }
}
