/**
 * Kalıcı Arkadaş Listesi (yalnızca yerel cihazda saklanır).
 *
 * Kullanıcı arkadaşının `CRK-XXXX-XXXX` kimlik kodunu ve takma adını
 * girerek kalıcı listeye ekler; ardından tek tıkla sesli arama,
 * ortak tarayıcı daveti veya doğrudan P2P dosya gönderimi başlatabilir.
 */

export type Friend = {
  id: string;
  code: string;
  name: string;
  addedAt: number;
};

const STORAGE_KEY = "cracknostu.friends.v1";

/** `CRK-XXXX-XXXX` biçimindeki arkadaş kodunu doğrular ve normalize eder. */
export function normalizeFriendCode(raw: string): string | null {
  const clean = String(raw ?? "").trim().toUpperCase();
  if (!/^CRK-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(clean)) return null;
  return clean;
}

export function loadFriends(): Friend[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Friend =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.code === "string" &&
        typeof item.name === "string",
    );
  } catch {
    return [];
  }
}

export function saveFriends(list: Friend[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* depolama doluysa sessizce geç */
  }
}

export function addFriend(
  list: Friend[],
  rawCode: string,
  rawName: string,
): { ok: boolean; list: Friend[]; error?: string } {
  const code = normalizeFriendCode(rawCode);
  if (!code) {
    return { ok: false, list, error: "Geçerli bir CRK-XXXX-XXXX kodu girin." };
  }
  if (list.some((item) => item.code === code)) {
    return { ok: false, list, error: "Bu arkadaş zaten listenizde." };
  }
  const name = String(rawName ?? "").trim().slice(0, 32) || code;
  const next: Friend[] = [
    {
      id: `fr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      code,
      name,
      addedAt: Date.now(),
    },
    ...list,
  ];
  saveFriends(next);
  return { ok: true, list: next };
}

export function removeFriend(list: Friend[], id: string): Friend[] {
  const next = list.filter((item) => item.id !== id);
  saveFriends(next);
  return next;
}
