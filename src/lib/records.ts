/**
 * Kitaplık (yer işaretleri, geçmiş, indirilenler, şifreler) yardımcıları.
 *
 * Hepsi saf fonksiyondur: kayıtlar Rust tarafında şifreli tutulur, burada
 * yalnızca çözülmüş JSON'un biçimlendirilmesi/gruplanması yapılır ve Node
 * testleriyle doğrulanır.
 */

export type SealedLike = { code: string; at: string; data: string };

export type BookmarkData = { url: string; title: string; created?: string };
export type HistoryData = { url: string; host?: string; title?: string; at?: string };
export type PasswordData = { site: string; username: string; secret: string; created?: string };
export type DownloadData = { name: string; path?: string; size?: number; at?: string; url?: string };

/** Adresten alan adını çıkarır (`www.` atılır). */
export function hostOf(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

/** `http(s)://` ile başlayan geçerli bir adres mi? */
export function isValidUrl(value: string): boolean {
  const clean = value.trim();
  if (!/^https?:\/\//i.test(clean)) return false;
  try {
    const parsed = new URL(clean);
    return Boolean(parsed.hostname) && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

/** Kaydı güvenle JSON'a çevirir. */
export function parseData<T>(raw: string): T | null {
  try {
    const value = JSON.parse(raw) as T;
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

/** Geçmiş kaydının gösterilecek başlığı. */
export function visitTitle(entry: HistoryData): string {
  const title = entry.title?.trim();
  if (title) return title;
  const host = entry.host?.trim() || hostOf(entry.url);
  return host || entry.url;
}

/** ISO tarihi okunabilir saate çevirir (geçersizse boş). */
export function clockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** "şimdi", "5 dk", "3 sa", "2 g" biçiminde kısa fark. */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "";
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 60) return "şimdi";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} dk`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} sa`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} g`;
  const months = Math.round(days / 30);
  return `${months} ay`;
}

const DAY_MS = 86_400_000;

function dayStart(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Gün etiketi: Bugün / Dün / 12 Aralık. */
export function dayLabel(iso: string, now: number = Date.now()): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "Bilinmeyen";
  const today = dayStart(now);
  const day = dayStart(time);
  if (day === today) return "Bugün";
  if (day === today - DAY_MS) return "Dün";
  return new Date(time).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
}

export type DayGroup<T> = { label: string; items: T[] };

/** Kayıtları güne göre gruplar (girdi yeniden eskiye sıralı olmalı). */
export function groupByDay<T extends { at: string }>(
  items: T[],
  now: number = Date.now(),
): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const item of items) {
    const label = dayLabel(item.at, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

/**
 * Aynı adresi aynı gün içinde tekilleştirir (en yeni kayıt kalır).
 * Geçmiş listesi böylece arka arkaya yenilemelerle şişmez.
 */
export function dedupeVisits<T extends { at: string; url: string }>(
  items: T[],
  now: number = Date.now(),
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = `${item.url}@${dayStart(new Date(item.at).getTime() || now)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Basit metin araması (başlık, adres, kullanıcı adı…). */
export function filterRecords<T>(items: T[], query: string, fields: (item: T) => string[]): T[] {
  const needle = query.trim().toLocaleLowerCase("tr");
  if (!needle) return items;
  return items.filter((item) =>
    fields(item).some((value) => (value ?? "").toLocaleLowerCase("tr").includes(needle)),
  );
}

/** Şifreyi arayüzde maskeler (son 2 karakter görünür). */
export function maskSecret(secret: string): string {
  const clean = secret ?? "";
  if (clean.length <= 2) return "•".repeat(Math.max(3, clean.length));
  return "•".repeat(Math.min(12, clean.length - 2)) + clean.slice(-2);
}

/** Yakınlaştırma adımları (0,5× – 3×). */
export const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;

/** Yakınlaştırmayı geçerli aralığa çeker. */
export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(3, Math.max(0.5, Math.round(value * 100) / 100));
}

/** Bir sonraki/önceki adıma geçer. */
export function nextZoom(current: number, direction: 1 | -1): number {
  const value = clampZoom(current);
  if (direction > 0) {
    return ZOOM_STEPS.find((step) => step > value + 0.001) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  }
  const lower = [...ZOOM_STEPS].reverse().find((step) => step < value - 0.001);
  return lower ?? ZOOM_STEPS[0];
}

/** Yüzde gösterimi: 1 → "%100". */
export function zoomLabel(scale: number): string {
  return `%${Math.round(clampZoom(scale) * 100)}`;
}

/** Dosya boyutu (1,4 MB gibi). */
export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = size;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1).replace(".", ",")} ${units[index]}`;
}
