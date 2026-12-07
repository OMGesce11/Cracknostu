/**
 * Arayüz kişiselleştirme merkezi (Ayarlar → Görünüm).
 *
 * Tek bir `AppearanceSettings` nesnesi **53 seçeneği** taşır:
 *
 *  - **20 hazır tema paketi** (`THEME_PACKS`) — her biri 4 çekirdek renkten
 *    tutarlı bir palet türetir,
 *  - **10 ayrı renk** (pencere, içerik, aktif/pasif sekme, adres çubuğu, metin,
 *    ikincil metin, vurgu, kenarlık, kaydırma çubuğu),
 *  - **9 tipografi** ayarı (yazı tipi, boyut, kalınlık, harf aralığı, satır
 *    yüksekliği, adres hizası, başlık ölçeği, harf dönüşümü, ikon çizgisi),
 *  - **14 şekil / boyut / efekt** ayarı (köşe yuvarlaklığı, kenar çubuğu
 *    genişliği, sekme ve adres çubuğu yüksekliği, buzlu cam, saydamlık,
 *    animasyon hızı, kenarlık kalınlığı, gölge, yoğunluk, ana sayfa genişliği,
 *    ikon boyu, odak halkası, kaydırma çubuğu kalınlığı).
 *
 * Tüm ayarlar CSS değişkenlerine yazılır (`applyAppearance`), böylece değişiklik
 * **anında** görünür — kaydet düğmesi yok. Değerler `localStorage`da
 * (`usePreferences` → `preferences.appearance`) saklanır.
 *
 * Renkler hiçbir yerde beyaz değildir: varsayılan orta gökyüzü mavisi korunur.
 */
import { DEFAULT_THEME, mix, isDark } from "./theme.ts";

export type AppearanceColors = {
  /** Pencere/masaüstü zemini. */
  colorWindow: string;
  /** İçerik alanı. */
  colorContent: string;
  /** Aktif sekme. */
  colorActiveTab: string;
  /** Pasif sekme metni. */
  colorInactiveTab: string;
  /** Adres çubuğu. */
  colorAddressBar: string;
  /** Ana metin. */
  colorText: string;
  /** İkincil metin. */
  colorTextMuted: string;
  /** Vurgu rengi. */
  colorAccent: string;
  /** Kenarlık çizgisi. */
  colorBorder: string;
  /** Kaydırma çubuğu. */
  colorScrollbar: string;
};

export type AppearanceTypography = {
  fontFamily: FontId;
  /** Arayüz yazı boyutu (px). */
  fontSize: number;
  /** Gövde yazı kalınlığı (300–600). */
  fontWeight: number;
  /** Harf aralığı (em). */
  letterSpacing: number;
  /** Satır yüksekliği (çarpan). */
  lineHeight: number;
  /** Adres çubuğu yazı hizası. */
  addressAlign: "left" | "center";
  /** Başlık ölçeği (0.9–1.3). */
  headingScale: number;
  /** Sekme etiketlerinin harf dönüşümü. */
  textTransform: "none" | "uppercase" | "lowercase";
  /** Lucide ikon çizgi kalınlığı. */
  iconStroke: number;
};

export type AppearanceShape = {
  /** Köşe yuvarlaklığı (0–24 px). */
  radius: number;
  /** Kenar çubuğu genişliği (180–320 px). */
  sidebarWidth: number;
  /** Sekme yüksekliği (26–46 px). */
  tabHeight: number;
  /** Adres çubuğu yüksekliği (32–48 px). */
  addressBarHeight: number;
  /** Buzlu cam bulanıklığı (0–30 px). */
  blur: number;
  /** Yüzey saydamlığı (0.45–1). */
  surfaceOpacity: number;
  /** Animasyon hız çarpanı (0.5–2; büyük = yavaş). */
  animationSpeed: number;
  /** Kenarlık kalınlığı (0–2 px). */
  borderWidth: number;
  /** Gölge şiddeti (0–1). */
  shadowStrength: number;
  /** Yerleşim yoğunluğu. */
  density: "compact" | "comfortable";
  /** Ana sayfa içerik genişliği (520–860 px). */
  homeMaxWidth: number;
  /** Araç çubuğu ikon boyu (14–20 px). */
  iconSize: number;
  /** Odak halkası kalınlığı (0–3 px). */
  focusRing: number;
  /** Kaydırma çubuğu kalınlığı (4–12 px). */
  scrollbarWidth: number;
};

export type AppearanceSettings = AppearanceColors &
  AppearanceTypography &
  AppearanceShape & {
    /** Seçili tema paketinin kimliği. */
    themeId: string;
  };

export type FontId = "inter" | "mono" | "pixel" | "georgia" | "system" | "grotesk";

export const FONT_OPTIONS: { value: FontId; label: string; stack: string }[] = [
  {
    value: "inter",
    label: "Inter",
    stack: '"Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif',
  },
  { value: "mono", label: "JetBrains Mono", stack: '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace' },
  { value: "pixel", label: "Silkscreen (piksel)", stack: '"Silkscreen", "Press Start 2P", ui-monospace, monospace' },
  { value: "georgia", label: "Georgia", stack: 'Georgia, "Times New Roman", serif' },
  { value: "grotesk", label: "Grotesk", stack: '"Space Grotesk", "Helvetica Neue", Arial, sans-serif' },
  { value: "system", label: "System UI", stack: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
];

export function fontStack(id: FontId): string {
  return FONT_OPTIONS.find((option) => option.value === id)?.stack ?? FONT_OPTIONS[0].stack;
}

/* ------------------------------------------------------------------ *
 * Tema paketleri (20)
 * ------------------------------------------------------------------ */

type PackBase = {
  id: string;
  label: string;
  window: string;
  content: string;
  accent: string;
  text: string;
};

/**
 * 20 hazır tema. Her paket yalnızca dört çekirdek renk verir; sekme, adres
 * çubuğu, kenarlık gibi tonlar `packColors()` ile türetilir. Böylece her palet
 * kendi içinde tutarlı kalır.
 */
export const THEME_PACKS: PackBase[] = [
  { id: "sky", label: "Orta Gökyüzü", window: DEFAULT_THEME.background, content: "#B6D5F4", accent: DEFAULT_THEME.accent, text: "#0F2942" },
  { id: "ocean", label: "Okyanus Derinliği", window: "#1D4358", content: "#285A72", accent: "#5FD0D8", text: "#E6F6FA" },
  { id: "midnight", label: "Gece Yarısı", window: "#1B2233", content: "#26304A", accent: "#8FA8FF", text: "#E7ECFA" },
  { id: "forest", label: "Orman Yeşili", window: "#2C4A38", content: "#3A5F49", accent: "#93D8A6", text: "#EAF6EE" },
  { id: "sunset", label: "Gün Batımı", window: "#7A3F52", content: "#95566A", accent: "#FFB199", text: "#FDEDE8" },
  { id: "lavender", label: "Lavanta", window: "#C3B8E8", content: "#D8CFF2", accent: "#5B3FA8", text: "#2A2350" },
  { id: "terminal", label: "Retro Terminal", window: "#0E1A12", content: "#14251A", accent: "#5CE08A", text: "#C6F5D4" },
  { id: "graphite", label: "Minimal Gri", window: "#D3D7DC", content: "#E2E6EA", accent: "#4C5966", text: "#232A31" },
  { id: "gold", label: "Altın Kum", window: "#D9BE8A", content: "#EBD7B4", accent: "#8A5A22", text: "#3B2A16" },
  { id: "sakura", label: "Kiraz Çiçeği", window: "#E8BFCB", content: "#F4D6DE", accent: "#A63F60", text: "#3D1F29" },
  { id: "mint", label: "Nane", window: "#B9DED2", content: "#D6EFE7", accent: "#1F7A63", text: "#12362C" },
  { id: "copper", label: "Bakır", window: "#B0714E", content: "#C98B66", accent: "#FFD9B8", text: "#2C1509" },
  { id: "indigo", label: "Çivit", window: "#2B3A67", content: "#38497E", accent: "#9BB0FF", text: "#E9EDFF" },
  { id: "wine", label: "Bordo", window: "#4A1F2B", content: "#5E2A38", accent: "#E79AA7", text: "#FBEDF0" },
  { id: "glacier", label: "Buzul", window: "#AFCBDD", content: "#CBE0EC", accent: "#1E5E7A", text: "#12303D" },
  { id: "ember", label: "Kor", window: "#4A2A1E", content: "#5E3A2A", accent: "#FF9264", text: "#FCEBE2" },
  { id: "olive", label: "Zeytin", window: "#5A5B33", content: "#6E6F41", accent: "#D9DB8E", text: "#F6F7D8" },
  { id: "porcelain", label: "Porselen", window: "#BFD2DE", content: "#D7E4EC", accent: "#2F6B8F", text: "#16303F" },
  { id: "cyber", label: "Neon Gece", window: "#131327", content: "#1C1C38", accent: "#6EF2E0", text: "#DDF7F3" },
  { id: "sepia", label: "Eski Kâğıt", window: "#CBB894", content: "#E0D3B9", accent: "#7A5326", text: "#332514" },
];

/** Tema paketinden 10 rengi türetir. */
export function packColors(pack: PackBase): AppearanceColors {
  const { window, content, accent, text } = pack;
  return {
    colorWindow: window,
    colorContent: content,
    colorActiveTab: mix(content, accent, 0.12),
    colorInactiveTab: mix(text, window, 0.42),
    colorAddressBar: mix(content, window, 0.28),
    colorText: text,
    colorTextMuted: mix(text, window, 0.45),
    colorAccent: accent,
    colorBorder: mix(window, text, 0.24),
    colorScrollbar: mix(accent, window, 0.45),
  };
}

export function themePack(id: string): PackBase {
  return THEME_PACKS.find((pack) => pack.id === id) ?? THEME_PACKS[0];
}

/* ------------------------------------------------------------------ *
 * Varsayılanlar
 * ------------------------------------------------------------------ */

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  themeId: "sky",
  ...packColors(THEME_PACKS[0]),
  fontFamily: "inter",
  fontSize: 13.5,
  fontWeight: 400,
  letterSpacing: 0,
  lineHeight: 1.45,
  addressAlign: "left",
  headingScale: 1,
  textTransform: "none",
  iconStroke: 1.5,
  radius: 16,
  sidebarWidth: 214,
  tabHeight: 32,
  addressBarHeight: 40,
  blur: 0,
  surfaceOpacity: 1,
  animationSpeed: 1,
  borderWidth: 1,
  shadowStrength: 1,
  density: "comfortable",
  homeMaxWidth: 640,
  iconSize: 16,
  focusRing: 2,
  scrollbarWidth: 8,
};

/** Sayısal aralıklar: normalizasyonda ve arayüzde kaydırıcı sınırı olarak kullanılır. */
export const RANGES = {
  fontSize: [12, 18],
  fontWeight: [300, 600],
  letterSpacing: [-0.03, 0.08],
  lineHeight: [1.2, 1.8],
  headingScale: [0.9, 1.3],
  iconStroke: [1, 2.5],
  radius: [0, 24],
  sidebarWidth: [180, 320],
  tabHeight: [26, 46],
  addressBarHeight: [32, 48],
  blur: [0, 30],
  surfaceOpacity: [0.45, 1],
  animationSpeed: [0.4, 2],
  borderWidth: [0, 2],
  shadowStrength: [0, 1],
  homeMaxWidth: [520, 860],
  iconSize: [14, 20],
  focusRing: [0, 3],
  scrollbarWidth: [4, 12],
} as const satisfies Record<string, readonly [number, number]>;

const HEX_PATTERN = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function pickColor(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_PATTERN.test(value.trim()) ? value.trim() : fallback;
}

function pickNumber(value: unknown, fallback: number, range: readonly [number, number]): number {
  const parsed = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  const [min, max] = range;
  return Math.round(Math.min(max, Math.max(min, parsed)) * 100) / 100;
}

/** Bozuk/eski kayıtları güvenli varsayılana tamamlar. */
export function normalizeAppearance(input: unknown): AppearanceSettings {
  const raw = (input ?? {}) as Partial<AppearanceSettings>;
  const base = DEFAULT_APPEARANCE;

  const fontFamily = FONT_OPTIONS.some((option) => option.value === raw.fontFamily)
    ? (raw.fontFamily as FontId)
    : base.fontFamily;

  const addressAlign: AppearanceTypography["addressAlign"] =
    raw.addressAlign === "center" ? "center" : "left";
  const textTransform: AppearanceTypography["textTransform"] =
    raw.textTransform === "uppercase" || raw.textTransform === "lowercase"
      ? raw.textTransform
      : "none";
  const density: AppearanceShape["density"] = raw.density === "compact" ? "compact" : "comfortable";

  return {
    themeId: THEME_PACKS.some((pack) => pack.id === raw.themeId) ? String(raw.themeId) : base.themeId,
    colorWindow: pickColor(raw.colorWindow, base.colorWindow),
    colorContent: pickColor(raw.colorContent, base.colorContent),
    colorActiveTab: pickColor(raw.colorActiveTab, base.colorActiveTab),
    colorInactiveTab: pickColor(raw.colorInactiveTab, base.colorInactiveTab),
    colorAddressBar: pickColor(raw.colorAddressBar, base.colorAddressBar),
    colorText: pickColor(raw.colorText, base.colorText),
    colorTextMuted: pickColor(raw.colorTextMuted, base.colorTextMuted),
    colorAccent: pickColor(raw.colorAccent, base.colorAccent),
    colorBorder: pickColor(raw.colorBorder, base.colorBorder),
    colorScrollbar: pickColor(raw.colorScrollbar, base.colorScrollbar),
    fontFamily,
    fontSize: pickNumber(raw.fontSize, base.fontSize, RANGES.fontSize),
    fontWeight: pickNumber(raw.fontWeight, base.fontWeight, RANGES.fontWeight),
    letterSpacing: pickNumber(raw.letterSpacing, base.letterSpacing, RANGES.letterSpacing),
    lineHeight: pickNumber(raw.lineHeight, base.lineHeight, RANGES.lineHeight),
    addressAlign,
    headingScale: pickNumber(raw.headingScale, base.headingScale, RANGES.headingScale),
    textTransform,
    iconStroke: pickNumber(raw.iconStroke, base.iconStroke, RANGES.iconStroke),
    radius: pickNumber(raw.radius, base.radius, RANGES.radius),
    sidebarWidth: pickNumber(raw.sidebarWidth, base.sidebarWidth, RANGES.sidebarWidth),
    tabHeight: pickNumber(raw.tabHeight, base.tabHeight, RANGES.tabHeight),
    addressBarHeight: pickNumber(raw.addressBarHeight, base.addressBarHeight, RANGES.addressBarHeight),
    blur: pickNumber(raw.blur, base.blur, RANGES.blur),
    surfaceOpacity: pickNumber(raw.surfaceOpacity, base.surfaceOpacity, RANGES.surfaceOpacity),
    animationSpeed: pickNumber(raw.animationSpeed, base.animationSpeed, RANGES.animationSpeed),
    borderWidth: pickNumber(raw.borderWidth, base.borderWidth, RANGES.borderWidth),
    shadowStrength: pickNumber(raw.shadowStrength, base.shadowStrength, RANGES.shadowStrength),
    density,
    homeMaxWidth: pickNumber(raw.homeMaxWidth, base.homeMaxWidth, RANGES.homeMaxWidth),
    iconSize: pickNumber(raw.iconSize, base.iconSize, RANGES.iconSize),
    focusRing: pickNumber(raw.focusRing, base.focusRing, RANGES.focusRing),
    scrollbarWidth: pickNumber(raw.scrollbarWidth, base.scrollbarWidth, RANGES.scrollbarWidth),
  };
}

/** Bir tema paketi seçildiğinde renkleri pakete göre yeniler. */
export function withPack(settings: AppearanceSettings, id: string): AppearanceSettings {
  return { ...settings, themeId: id, ...packColors(themePack(id)) };
}

/* ------------------------------------------------------------------ *
 * CSS'e uygulama
 * ------------------------------------------------------------------ */

function rgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) || 0;
  const g = Number.parseInt(full.slice(2, 4), 16) || 0;
  const b = Number.parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/** Ayarların yazdığı CSS değişkenleri (test ve teşhis için). */
export function appearanceVars(settings: AppearanceSettings): Record<string, string> {
  const dark = isDark(settings.colorContent);
  const surfaceSolid = mix(settings.colorContent, "#FFFFFF", dark ? 0.12 : 0.42);
  const surface = rgba(surfaceSolid, settings.surfaceOpacity);
  const radius = settings.radius;

  return {
    // Renkler
    "--color-canvas": settings.colorWindow,
    "--color-content": settings.colorContent,
    "--color-surface": surface,
    "--color-panel": surface,
    "--color-line": settings.colorBorder,
    "--color-ink": settings.colorText,
    "--color-inkmuted": settings.colorTextMuted,
    "--color-accent": settings.colorAccent,
    "--color-accent-soft": mix(settings.colorAccent, surfaceSolid, 0.78),
    "--color-badge": mix(settings.colorWindow, surfaceSolid, 0.55),
    "--color-navy": mix(settings.colorWindow, "#000000", 0.78),
    "--color-tab-active": settings.colorActiveTab,
    "--color-tab-inactive": settings.colorInactiveTab,
    "--color-address": settings.colorAddressBar,
    "--color-scrollbar": settings.colorScrollbar,
    "--tw-ring-offset-color": settings.colorWindow,

    // Tipografi
    "--cn-font": fontStack(settings.fontFamily),
    "--cn-text": String(Math.round((settings.fontSize / 13.5) * 1000) / 1000),
    "--cn-weight": String(settings.fontWeight),
    "--cn-tracking": `${settings.letterSpacing}em`,
    "--cn-leading": String(settings.lineHeight),
    "--cn-heading": String(settings.headingScale),
    "--cn-transform": settings.textTransform,
    "--cn-stroke": String(settings.iconStroke),
    "--cn-address-align": settings.addressAlign,
    "--cn-font-size": `${settings.fontSize}px`,

    // Şekil / efekt
    "--radius-sm": `${Math.max(0, radius - 12)}px`,
    "--radius-md": `${Math.max(0, radius - 8)}px`,
    "--radius-lg": `${Math.max(0, radius - 4)}px`,
    "--radius-xl": `${radius}px`,
    "--radius-2xl": `${radius + 2}px`,
    "--radius-3xl": `${radius + 6}px`,
    "--radius-4xl": `${radius + 8}px`,
    "--cn-sidebar-w": `${settings.sidebarWidth}px`,
    "--cn-tab-h": `${settings.tabHeight}px`,
    "--cn-address-h": `${settings.addressBarHeight}px`,
    "--cn-blur": `${settings.blur}px`,
    "--cn-anim": String(settings.animationSpeed),
    "--cn-border": `${settings.borderWidth}px`,
    "--cn-shadow": String(settings.shadowStrength),
    "--cn-home-max": `${settings.homeMaxWidth}px`,
    "--cn-icon": `${settings.iconSize}px`,
    "--cn-ring": `${settings.focusRing}px`,
    "--cn-scrollbar": `${settings.scrollbarWidth}px`,
    "--cn-density": settings.density === "compact" ? "0.72" : "1",
    "--shadow-soft": `0 20px 44px -30px rgba(11, 32, 51, ${(0.55 * settings.shadowStrength).toFixed(2)})`,
    "--shadow-lift": `0 30px 64px -34px rgba(11, 32, 51, ${(0.6 * settings.shadowStrength).toFixed(2)})`,
  };
}

/** Ayarları köke yazar; arayüz tek karede güncellenir. */
export function applyAppearance(settings: AppearanceSettings): Record<string, string> {
  const vars = appearanceVars(settings);

  if (typeof document === "undefined") return vars;

  const root = document.documentElement;
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }

  root.style.colorScheme = isDark(settings.colorContent) ? "dark" : "light";
  root.dataset.density = settings.density;

  const soft = rgba(settings.colorContent, isDark(settings.colorWindow) ? 0.45 : 0.6);
  document.body.style.backgroundColor = settings.colorWindow;
  document.body.style.backgroundImage = [
    `radial-gradient(1150px 640px at 10% -12%, ${soft}, transparent 62%)`,
    `radial-gradient(900px 560px at 94% -10%, ${rgba(settings.colorAccent, 0.16)}, transparent 60%)`,
    `linear-gradient(180deg, ${settings.colorWindow} 0%, ${mix(settings.colorWindow, "#000000", isDark(settings.colorWindow) ? 0.14 : 0.06)} 100%)`,
  ].join(", ");

  return vars;
}

/* ------------------------------------------------------------------ *
 * Seçenek sayısı (panelin başlığında gösterilir)
 * ------------------------------------------------------------------ */

export const APPEARANCE_OPTION_COUNT =
  THEME_PACKS.length + // 20 tema
  10 + // renk
  9 + // tipografi
  14; // şekil / efekt

/** Panelde listelenen seçenek kimlikleri — testte sayı doğrulaması için. */
export const APPEARANCE_OPTIONS: string[] = [
  ...THEME_PACKS.map((pack) => `theme:${pack.id}`),
  "color:window",
  "color:content",
  "color:activeTab",
  "color:inactiveTab",
  "color:addressBar",
  "color:text",
  "color:textMuted",
  "color:accent",
  "color:border",
  "color:scrollbar",
  "type:fontFamily",
  "type:fontSize",
  "type:fontWeight",
  "type:letterSpacing",
  "type:lineHeight",
  "type:addressAlign",
  "type:headingScale",
  "type:textTransform",
  "type:iconStroke",
  "shape:radius",
  "shape:sidebarWidth",
  "shape:tabHeight",
  "shape:addressBarHeight",
  "shape:blur",
  "shape:surfaceOpacity",
  "shape:animationSpeed",
  "shape:borderWidth",
  "shape:shadowStrength",
  "shape:density",
  "shape:homeMaxWidth",
  "shape:iconSize",
  "shape:focusRing",
  "shape:scrollbarWidth",
];
