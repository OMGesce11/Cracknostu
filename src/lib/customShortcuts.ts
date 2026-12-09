/**
 * Yeni Sekme → **özel kısayollar**.
 *
 * Hazır beş kısayolun (YouTube, GitHub, X, Wikipedia, Gmail) yanındaki
 * **+ Kısayol Ekle** düğmesiyle eklenen siteler burada tutulur. Kayıt
 * `localStorage`dadır (`usePersistentJson`), tüm fonksiyonlar saftır: DOM ve
 * depolama bilmez, bu yüzden Node testleriyle doğrulanır.
 *
 * Kurallar:
 *  • Yalnızca `http(s)` adresleri kabul edilir; şema yoksa `https://` eklenir.
 *  • Etiket boşsa alan adı kullanılır; en çok 24 karakter.
 *  • Liste en çok 24 kısayol taşır (depolama şişmesin).
 *  • Sağ tık / uzun basış ile **düzenle** ve **sil** yapılabilir.
 */

export type CustomShortcut = {
  id: string;
  label: string;
  url: string;
  domain: string;
};

export const MAX_CUSTOM_SHORTCUTS = 24;
export const MAX_LABEL_LENGTH = 24;
export const MAX_URL_LENGTH = 2048;

/** Adresten alan adı (favicon kaynağı). */
export function shortcutDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Kullanıcı girdisini geçerli bir `https://` adresine çevirir.
 * Geçersizse `null` döner (boşluk, `javascript:` vb. asla kabul edilmez).
 */
export function normalizeShortcutUrl(raw: string): string | null {
  const trimmed = String(raw ?? "").trim().slice(0, MAX_URL_LENGTH);
  if (!trimmed) return null;
  // Şema yoksa https:// eklenir; `www.` ile başlayanlar da adres sayılır.
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (!parsed.hostname.includes(".") && parsed.hostname !== "localhost") return null;
  return parsed.toString();
}

/** Rastgele kısayol kimliği (`cs-…`). */
export function makeShortcutId(): string {
  return `cs-${Math.random().toString(36).slice(2, 9)}`;
}

/** Bozuk kaydı güvenli listeye çevirir. */
export function normalizeCustomShortcuts(input: unknown): CustomShortcut[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: CustomShortcut[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<CustomShortcut>;
    const url = normalizeShortcutUrl(String(raw.url ?? ""));
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const domain = shortcutDomain(url);
    const label = String(raw.label ?? "").trim() || domain || "Kısayol";
    const id = String(raw.id ?? "").trim() || makeShortcutId();
    out.push({
      id: id.slice(0, 40),
      label: label.slice(0, MAX_LABEL_LENGTH),
      url,
      domain,
    });
    if (out.length >= MAX_CUSTOM_SHORTCUTS) break;
  }
  return out;
}

export type ShortcutResult = {
  ok: boolean;
  list: CustomShortcut[];
  error?: string;
};

/** Yeni kısayol ekler (aynı adres ikinci kez eklenmez). */
export function addCustomShortcut(
  list: CustomShortcut[],
  label: string,
  rawUrl: string,
  id: string = makeShortcutId(),
): ShortcutResult {
  if (list.length >= MAX_CUSTOM_SHORTCUTS) {
    return { ok: false, list, error: `En çok ${MAX_CUSTOM_SHORTCUTS} kısayol eklenebilir` };
  }
  const url = normalizeShortcutUrl(rawUrl);
  if (!url) return { ok: false, list, error: "Geçerli bir adres gir (https://…)" };
  if (list.some((item) => item.url === url)) {
    return { ok: false, list, error: "Bu site zaten kısayollarda" };
  }
  const domain = shortcutDomain(url);
  const text = String(label ?? "").trim().slice(0, MAX_LABEL_LENGTH) || domain || "Kısayol";
  return {
    ok: true,
    list: [...list, { id: id.slice(0, 40), label: text, url, domain }],
  };
}

/** Var olan kısayolu düzenler (etiket ve/veya adres). */
export function updateCustomShortcut(
  list: CustomShortcut[],
  id: string,
  patch: { label?: string; url?: string },
): ShortcutResult {
  const index = list.findIndex((item) => item.id === id);
  if (index === -1) return { ok: false, list, error: "Kısayol bulunamadı" };

  let url = list[index].url;
  if (patch.url !== undefined) {
    const next = normalizeShortcutUrl(patch.url);
    if (!next) return { ok: false, list, error: "Geçerli bir adres gir (https://…)" };
    if (list.some((item, position) => position !== index && item.url === next)) {
      return { ok: false, list, error: "Bu site zaten kısayollarda" };
    }
    url = next;
  }

  const label =
    patch.label !== undefined
      ? String(patch.label).trim().slice(0, MAX_LABEL_LENGTH) || shortcutDomain(url)
      : list[index].label;

  const next = [...list];
  next[index] = { id, label, url, domain: shortcutDomain(url) };
  return { ok: true, list: next };
}

/** Kısayolu siler. */
export function removeCustomShortcut(list: CustomShortcut[], id: string): CustomShortcut[] {
  return list.filter((item) => item.id !== id);
}

/** Hazır ve özel kısayolları tek listede birleştirir (gösterim sırası). */
export function combinedShortcuts<T extends { id: string; url: string }>(
  builtin: T[],
  custom: CustomShortcut[],
): { id: string; label: string; url: string; domain: string; custom: boolean }[] {
  // Adresler normalize edilerek karşılaştırılır: hazır kayıtlar `…youtube.com`
  // biçimindeyken özel kayıt `…youtube.com/` olabilir.
  const norm = (url: string) => normalizeShortcutUrl(url) ?? url;
  const seen = new Set(builtin.map((item) => norm(item.url)));
  return [
    ...builtin.map((item) => ({
      id: item.id,
      label: (item as unknown as { label: string }).label,
      url: item.url,
      domain: (item as unknown as { domain: string }).domain,
      custom: false,
    })),
    ...custom
      .filter((item) => !seen.has(norm(item.url)))
      .map((item) => ({ ...item, custom: true })),
  ];
}
