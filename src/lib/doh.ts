/**
 * Şifreli DNS (DoH) ayarları.
 *
 * Varsayılan **`system` = DoH kapalı**dır: işletim sisteminin çözümleyicisi
 * kullanılır. WebView ağ yığını uygulama düzeyinde DoH zorlamasına izin
 * vermez; bu yüzden seçim kaydedilir, `dohProbe()` ile **gerçek** bir DoH
 * sorgusu gönderilerek uç nokta doğrulanır ve arayüzde hangi çözümleyicinin
 * kullanılacağı dürüstçe gösterilir.
 *
 * Önemli: Hiçbir seçim WebKit/WebView komut satırı bayrağı, ortam değişkeni
 * veya ağ yığını yaması üretmez. DoH seçimi bağlantıyı kilitleyemez; yalnızca
 * kaydedilir ve sonda ile sınanır.
 */

export type DohId = "system" | "cloudflare" | "quad9" | "google" | "custom";

export type DohConfig = {
  id: DohId;
  /** `custom` seçiliyken kullanılan adres. */
  custom: string;
};

export const DOH_PRESETS: {
  id: DohId;
  label: string;
  detail: string;
  url: string;
}[] = [
  {
    id: "system",
    label: "Sistem Varsayılanı (Kapalı)",
    detail: "DoH kapalı · işletim sisteminin çözümleyicisi (önerilen)",
    url: "",
  },
  {
    id: "cloudflare",
    label: "Cloudflare",
    detail: "1.1.1.1 · gizlilik odaklı, hızlı",
    url: "https://cloudflare-dns.com/dns-query",
  },
  {
    id: "quad9",
    label: "Quad9",
    detail: "9.9.9.9 · zararlı alan adlarını engeller",
    url: "https://dns.quad9.net/dns-query",
  },
  {
    id: "google",
    label: "Google",
    detail: "8.8.8.8 · JSON API",
    url: "https://dns.google/resolve",
  },
  { id: "custom", label: "Özel DNS", detail: "Kendi DoH sunucunuz", url: "" },
];

export const DEFAULT_DOH: DohConfig = { id: "system", custom: "" };

const IDS: DohId[] = ["system", "cloudflare", "quad9", "google", "custom"];

/** Bozuk/eski kaydı güvenli varsayılana tamamlar. */
export function normalizeDoh(input: unknown): DohConfig {
  const raw = (input ?? {}) as Partial<DohConfig>;
  const id = IDS.includes(raw.id as DohId) ? (raw.id as DohId) : "system";
  const custom = typeof raw.custom === "string" ? raw.custom.trim().slice(0, 300) : "";
  return { id, custom };
}

/** Özel DoH adresini doğrular. */
export function validateCustomDoh(value: string): { ok: boolean; message: string } {
  const clean = (value ?? "").trim();
  if (!clean) return { ok: false, message: "Adres boş" };
  if (!/^https:\/\//i.test(clean)) return { ok: false, message: "Adres https:// ile başlamalı" };
  if (!/\/dns-query\b|\/resolve\b/i.test(clean)) {
    return { ok: false, message: "Yol /dns-query veya /resolve olmalı" };
  }
  try {
    const parsed = new URL(clean);
    if (!parsed.hostname.includes(".")) return { ok: false, message: "Sunucu adı geçersiz" };
  } catch {
    return { ok: false, message: "Adres ayrıştırılamadı" };
  }
  return { ok: true, message: "Adres geçerli" };
}

/** Seçime göre gerçek uç nokta (sistem varsayılanı → boş). */
export function dohEndpoint(config: DohConfig): string {
  if (config.id === "custom") {
    return validateCustomDoh(config.custom).ok ? config.custom.trim() : "";
  }
  return DOH_PRESETS.find((preset) => preset.id === config.id)?.url ?? "";
}

/** Arayüzde gösterilecek kısa etiket. */
export function dohLabel(config: DohConfig): string {
  if (config.id === "custom") {
    if (!config.custom.trim()) return "Özel DNS (adres yok)";
    try {
      return new URL(config.custom).hostname;
    } catch {
      return "Özel DNS";
    }
  }
  return DOH_PRESETS.find((preset) => preset.id === config.id)?.label ?? "Sistem Varsayılanı (Kapalı)";
}
