/**
 * Gizlilik kalkanı köprüsü.
 *
 * Sayaçlar sayfanın kendisinde tutulur (Rust tarafından enjekte edilen
 * `shield_guard.js`); bu modül yalnızca onları okur ve site bazlı açma/kapama
 * isteğini iletir.
 */
import { callCommand } from "./bridge";

export type ShieldHit = {
  host: string;
  count: number;
};

/** Rust'taki `ShieldSnapshot` ile eşleşir. */
export type ShieldSnapshot = {
  total: number;
  paused: boolean;
  site: string;
  rules: number;
  byCategory: Record<string, number>;
  hosts: ShieldHit[];
};

/** Kategori anahtarlarının Türkçe etiketleri. */
export const SHIELD_CATEGORY_LABELS: Record<string, string> = {
  reklam: "Reklam",
  izleyici: "İzleyici",
  zararli: "Zararlı",
};

const EMPTY: ShieldSnapshot = {
  total: 0,
  paused: false,
  site: "",
  rules: 0,
  byCategory: {},
  hosts: [],
};

/** Sekmenin kalkan sayaçlarını okur. */
export async function fetchShieldSnapshot(label: string): Promise<ShieldSnapshot | null> {
  try {
    const snapshot = await callCommand<ShieldSnapshot>("shield_status", { label });
    return { ...EMPTY, ...snapshot };
  } catch {
    return null;
  }
}

/** Kalkanı bu site için açar/kapatır. */
export async function toggleShield(
  label: string,
  enabled: boolean,
): Promise<ShieldSnapshot | null> {
  try {
    const snapshot = await callCommand<ShieldSnapshot>("shield_toggle", { label, enabled });
    return { ...EMPTY, ...snapshot };
  } catch {
    return null;
  }
}

/** Kategori sayaçlarını sıralı bir listeye çevirir. */
export function categoryBreakdown(snapshot: ShieldSnapshot | null) {
  if (!snapshot) return [];
  return Object.entries(snapshot.byCategory)
    .filter(([, count]) => count > 0)
    .sort((left, right) => right[1] - left[1])
    .map(([key, count]) => ({
      key,
      label: SHIELD_CATEGORY_LABELS[key] ?? key,
      count,
    }));
}
