/**
 * Çevrimdışı Kasa köprüsü.
 *
 * Kasaya kaydedilen sayfalar Rust tarafında `app_data_dir/vault/<id>/` altında
 * durur ve `vault://localhost/<id>/index.html` adresinden sunulur. Bu modül
 * arayüzün ihtiyaç duyduğu tüm komutları ve URL yardımcılarını toplar.
 */
import { callCommand, isTauriRuntime, onEvent } from "./bridge";

/** Rust'taki `VaultEntry` ile birebir eşleşir. */
export type VaultEntry = {
  id: string;
  url: string;
  title: string;
  host: string;
  savedAt: string;
  bytes: number;
  images: number;
  styles: number;
};

/** Yakalama sırasında gelen ilerleme bilgisi. */
export type VaultProgress = {
  label: string;
  running: boolean;
};

const VAULT_PROGRESS_EVENT = "vault-progress";

/** Adres bir çevrimdışı kasa sayfası mı? */
export function isVaultUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return (
    /^vault:\/\/[a-z0-9_-]+\.localhost\//i.test(url) ||
    /^https?:\/\/[a-z0-9_-]+\.(?:vault\.)?localhost\//i.test(url) ||
    url.startsWith("vault://localhost/") ||
    url.startsWith("http://vault.localhost/") ||
    url.startsWith("https://vault.localhost/")
  );
}

/** Kasa adresinden kayıt kimliğini çıkarır. */
export function vaultIdFromUrl(url: string | null | undefined): string | null {
  if (!isVaultUrl(url) || !url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host !== "localhost" && host !== "vault.localhost") {
      const label = host.split(".")[0];
      if (/^[A-Za-z0-9_-]+$/.test(label)) return label;
    }
  } catch {
    /* yol biçimine düşülür */
  }
  const rest = url.replace(/^[a-z]+:\/\/[^/]+\//i, "");
  const id = rest.split("/")[0];
  return id && /^[A-Za-z0-9_-]+$/.test(id) ? id : null;
}

/**
 * Tarayıcı önizlemesinde (masaüstü çalışma zamanı yokken) arayüzün nasıl
 * göründüğünü göstermek için kullanılan örnek kayıtlar. Masaüstü uygulamasında
 * her zaman diskteki gerçek kayıtlar okunur.
 */
const PREVIEW_ENTRIES: VaultEntry[] = [
  {
    id: "tr-wikipedia-org-1",
    url: "https://tr.wikipedia.org/wiki/Karadeniz",
    title: "Karadeniz — Vikipedi",
    host: "tr.wikipedia.org",
    savedAt: new Date(Date.now() - 3_600_000).toISOString(),
    bytes: 2_412_880,
    images: 14,
    styles: 3,
  },
  {
    id: "developer-mozilla-org-2",
    url: "https://developer.mozilla.org/tr/docs/Web/API/Fetch_API",
    title: "Fetch API — MDN Web Docs",
    host: "developer.mozilla.org",
    savedAt: new Date(Date.now() - 86_400_000).toISOString(),
    bytes: 1_048_311,
    images: 6,
    styles: 5,
  },
  {
    id: "www-bbc-com-turkce-3",
    url: "https://www.bbc.com/turkce",
    title: "BBC Türkçe — Haberler",
    host: "bbc.com",
    savedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    bytes: 4_882_004,
    images: 31,
    styles: 7,
  },
  {
    id: "arxiv-org-4",
    url: "https://arxiv.org/abs/2401.00001",
    title: "Açık erişimli makale — arXiv",
    host: "arxiv.org",
    savedAt: new Date(Date.now() - 8 * 86_400_000).toISOString(),
    bytes: 762_044,
    images: 2,
    styles: 2,
  },
];

/** Kayıtlı sayfaları listeler. */
export async function listVaultEntries(): Promise<VaultEntry[]> {
  if (!isTauriRuntime) return PREVIEW_ENTRIES;
  try {
    return await callCommand<VaultEntry[]>("vault_list");
  } catch {
    return [];
  }
}

/** Bir sayfayı kasaya kaydeder. */
export async function savePageToVault(
  label: string,
): Promise<{ entry: VaultEntry | null; error: string | null }> {
  try {
    const entry = await callCommand<VaultEntry>("vault_save", { label });
    return { entry, error: null };
  } catch (error) {
    return { entry: null, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Kaydı siler. */
export async function deleteVaultEntry(id: string): Promise<{ ok: boolean; error: string | null }> {
  if (!isTauriRuntime) return { ok: true, error: null };
  try {
    await callCommand<void>("vault_delete", { id });
    return { ok: true, error: null };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Kaydın açılabilir adresini (platforma göre) getirir. */
export async function vaultPageUrl(id: string): Promise<string | null> {
  // Önizlemede gerçek dosya sunucusu yok; adres biçimini göstermek için
  // aynı şemayla sentetik bir adres üretilir.
  if (!isTauriRuntime) return `vault://${id.toLowerCase()}.localhost/index.html`;
  try {
    return await callCommand<string>("vault_page_url", { id });
  } catch {
    return null;
  }
}

/** Kaydetme ilerlemesini dinler. */
export function onVaultProgress(handler: (progress: VaultProgress) => void): () => void {
  return onEvent<VaultProgress>(VAULT_PROGRESS_EVENT, handler);
}

/** Boyutu okunabilir hâle getirir. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  // Yuvarlama bir üst birime taşıyorsa (ör. 1023,9 KB) birim büyütülür.
  if (value >= 1023.5 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 10 || unit === 0 ? 0 : 1;
  return `${value.toFixed(digits).replace(".", ",")} ${units[unit]}`;
}

const savedAtFormatter = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** ISO zaman damgasını kısa Türkçe biçime çevirir. */
export function formatSavedAt(value: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return savedAtFormatter.format(date);
}
