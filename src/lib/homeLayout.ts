/**
 * Yeni sekme (ana sayfa) sahnesi: canlı arka plan + sürükle-bırak yerleşim.
 *
 * İki parçadan oluşur:
 *
 *  1. **Sahne öğeleri** (`HOME_STAGE_ITEMS`) — korsan logosu, dijital saat,
 *     arama çubuğu, kısayollar ve konsol yazısı. Her öğenin konumu sahne
 *     yüzdesiyle (`x`, `y` = 0–100) tutulur; böylece pencere boyutu değişse de
 *     öğe aynı oranda durur.
 *  2. **Arka plan** — yerel dosyadan (IndexedDB'de blob) veya URL'den gelen
 *     video / GIF / fotoğraf; bulanıklık ve karartma ayarlarıyla.
 *
 * Tüm fonksiyonlar saf: `localStorage`/DOM bilmez, bu yüzden Node testleriyle
 * doğrulanır. Kalıcılık `usePersistentJson` + `mediaStore` katmanındadır.
 */

export const HOME_STAGE_ITEMS = [
  { id: "logo", label: "Korsan Logosu" },
  { id: "clock", label: "Dijital Saat" },
  { id: "search", label: "Arama Çubuğu" },
  { id: "shortcuts", label: "Kısayollar" },
  { id: "console", label: "Konsol Yazısı" },
] as const;

export type HomeStageItemId = (typeof HOME_STAGE_ITEMS)[number]["id"];

export type StagePoint = { x: number; y: number };
export type HomeStageLayout = Record<HomeStageItemId, StagePoint>;

/** Öğelerin sahne kenarına yapışmasını engelleyen pay (yüzde). */
export const STAGE_MARGIN = 4;

/** Varsayılan yerleşim: dikey ortalanmış klasik sütun. */
export const DEFAULT_STAGE: HomeStageLayout = {
  logo: { x: 50, y: 22 },
  clock: { x: 50, y: 36 },
  search: { x: 50, y: 49 },
  shortcuts: { x: 50, y: 68 },
  console: { x: 50, y: 85 },
};

const clamp = (value: number, min = STAGE_MARGIN, max = 100 - STAGE_MARGIN) =>
  Math.min(max, Math.max(min, value));

function pickPoint(input: unknown, fallback: StagePoint): StagePoint {
  const raw = (input ?? {}) as Partial<StagePoint>;
  const x = typeof raw.x === "number" && Number.isFinite(raw.x) ? raw.x : fallback.x;
  const y = typeof raw.y === "number" && Number.isFinite(raw.y) ? raw.y : fallback.y;
  return { x: Math.round(clamp(x) * 10) / 10, y: Math.round(clamp(y) * 10) / 10 };
}

/** Bozuk/eski kaydı güvenli varsayılana tamamlar. */
export function normalizeStage(input: unknown): HomeStageLayout {
  const raw = (input ?? {}) as Partial<HomeStageLayout>;
  const out = {} as HomeStageLayout;
  for (const item of HOME_STAGE_ITEMS) {
    out[item.id] = pickPoint(raw[item.id], DEFAULT_STAGE[item.id]);
  }
  return out;
}

/** Bir öğeyi yüzde cinsinden taşır (sahne sınırları içinde kalır). */
export function moveStageItem(
  layout: HomeStageLayout,
  id: HomeStageItemId,
  x: number,
  y: number,
): HomeStageLayout {
  return { ...layout, [id]: pickPoint({ x, y }, layout[id] ?? DEFAULT_STAGE[id]) };
}

/** Varsayılan yerleşimin taze kopyası. */
export function resetStage(): HomeStageLayout {
  return normalizeStage(DEFAULT_STAGE);
}

/** Yerleşim varsayılanda mı? (Sıfırla düğmesini pasifleştirmek için.) */
export function isDefaultStage(layout: HomeStageLayout): boolean {
  return HOME_STAGE_ITEMS.every((item) => {
    const point = layout[item.id];
    const base = DEFAULT_STAGE[item.id];
    return Math.abs(point.x - base.x) < 0.05 && Math.abs(point.y - base.y) < 0.05;
  });
}

/* ------------------------------------------------------------------ *
 * Arka plan
 * ------------------------------------------------------------------ */

export type BackgroundKind = "none" | "video" | "image";
/**
 * `local`: IndexedDB'deki ham blob (tarayıcı önizlemesi),
 * `url`: uzak adres, `path`: diskteki dosya yolu (masaüstü, `asset://`).
 * Gömülü medya (base64/DataURL) **hiçbir zaman** kaynak olamaz.
 */
export type BackgroundSource = "none" | "local" | "url" | "path";

export type HomeBackground = {
  kind: BackgroundKind;
  /** `local`: IndexedDB'deki blob, `url`: uzak adres. */
  source: BackgroundSource;
  /** `source === "url"` iken adres. */
  url: string;
  /** `source === "path"` iken diskteki dosya yolu (base64 değil). */
  path: string;
  /** Seçilen dosyanın adı (arayüzde gösterilir). */
  name: string;
  /** Bulanıklık (px, 0–30). */
  blur: number;
  /** Karartma (0–0.85). */
  dim: number;
  /** Yeni dosya seçildiğinde artar; blob'un yeniden yüklenmesini tetikler. */
  revision: number;
};

export const DEFAULT_BACKGROUND: HomeBackground = {
  kind: "none",
  source: "none",
  url: "",
  path: "",
  name: "",
  blur: 0,
  dim: 0.25,
  revision: 0,
};

export const BACKGROUND_ACCEPT =
  "video/mp4,video/webm,image/gif,image/png,image/jpeg,image/webp,image/avif";

export const BLUR_RANGE = [0, 30] as const;
export const DIM_RANGE = [0, 0.85] as const;

export const clampBlur = (value: number) =>
  Math.min(BLUR_RANGE[1], Math.max(BLUR_RANGE[0], Math.round(value)));
export const clampDim = (value: number) =>
  Math.round(Math.min(DIM_RANGE[1], Math.max(DIM_RANGE[0], value)) * 100) / 100;

const VIDEO_EXT = /\.(mp4|webm|ogv|mov|m4v)$/i;
const IMAGE_EXT = /\.(gif|png|jpe?g|webp|avif|bmp|svg)$/i;

/** Dosya adı/MIME türünden arka plan türünü çıkarır; desteklenmiyorsa `null`. */
export function kindFromFile(name: string, type = ""): BackgroundKind | null {
  const mime = type.toLowerCase();
  if (mime.startsWith("video/")) return "video";
  if (mime === "image/gif" || mime.startsWith("image/")) return "image";
  const clean = name.split("?")[0];
  if (VIDEO_EXT.test(clean)) return "video";
  if (IMAGE_EXT.test(clean)) return "image";
  return null;
}

/** URL'den tür çıkarır (uzantı yoksa `image` varsayılır). */
export function kindFromUrl(url: string): BackgroundKind | null {
  const clean = url.trim();
  if (!/^https?:\/\//i.test(clean)) return null;
  const path = clean.split(/[?#]/)[0];
  if (VIDEO_EXT.test(path)) return "video";
  return "image";
}

/** Bozuk/eski kaydı güvenli varsayılana tamamlar. */
export function normalizeBackground(input: unknown): HomeBackground {
  const raw = (input ?? {}) as Partial<HomeBackground>;
  const kind: BackgroundKind =
    raw.kind === "video" || raw.kind === "image" ? raw.kind : "none";

  // Gömülü medya (data:) hiçbir koşulda kabul edilmez: eski sürümün base64
  // kaydı burada düşer, böylece açılışta megabaytlarca metin taşınmaz.
  const rawUrl = typeof raw.url === "string" ? raw.url.trim() : "";
  const url = /^https?:\/\//i.test(rawUrl) && !/^data:/i.test(rawUrl) ? rawUrl : "";

  const rawPath = typeof raw.path === "string" ? raw.path.trim() : "";
  const path =
    rawPath && rawPath.length <= 1024 && !/^data:/i.test(rawPath) && !/^https?:/i.test(rawPath)
      ? rawPath
      : "";

  const requested: BackgroundSource =
    raw.source === "local" || raw.source === "url" || raw.source === "path" ? raw.source : "none";

  // Tür ile kaynak tutarsızsa arka planı güvenli biçimde kapat.
  const valid =
    kind !== "none" &&
    ((requested === "url" && url) ||
      (requested === "path" && path) ||
      requested === "local");
  const source: BackgroundSource = valid ? requested : "none";

  return {
    kind: valid ? kind : "none",
    source,
    url: valid && source === "url" ? url : "",
    path: valid && source === "path" ? path : "",
    name: typeof raw.name === "string" ? raw.name.slice(0, 120) : "",
    blur: clampBlur(typeof raw.blur === "number" && Number.isFinite(raw.blur) ? raw.blur : 0),
    dim: clampDim(typeof raw.dim === "number" && Number.isFinite(raw.dim) ? raw.dim : DEFAULT_BACKGROUND.dim),
    revision:
      typeof raw.revision === "number" && Number.isFinite(raw.revision)
        ? Math.max(0, Math.round(raw.revision))
        : 0,
  };
}

/** Arka plan katmanının stil değerleri (test edilebilir). */
export function backgroundStyles(background: HomeBackground): {
  filter: string;
  overlay: string;
} {
  const blur = clampBlur(background.blur);
  return {
    filter: blur > 0 ? `blur(${blur}px)` : "none",
    overlay: `rgba(6, 18, 30, ${clampDim(background.dim)})`,
  };
}
