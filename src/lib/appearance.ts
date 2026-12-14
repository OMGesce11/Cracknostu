import { cursorRoleRules, normalizeCursorRoles, normalizeCursorAnimations, type CursorRoles, type CursorAnimations } from "./cursorRoles.ts";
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

/* ------------------------------------------------------------------ *
 * Arka plan, imleç ve hareket (yeni gruplar)
 * ------------------------------------------------------------------ */

/** Arka plan katmanı türü. */
export type BackgroundKind = "gradient" | "pattern" | "video" | "solid";
/** Doku katmanı. */
export type TextureId = "none" | "noise" | "paper" | "canvas" | "grain" | "frost";
/** Desen katmanı. */
export type PatternId = "none" | "dots" | "lines" | "pixel" | "grid" | "cross";
/** Sayfa geçiş animasyonu. */
export type PageTransition =
  | "none"
  | "fade"
  | "slide-up"
  | "slide-left"
  | "zoom-in"
  | "zoom-out"
  | "blur-in"
  | "flip"
  | "rise"
  | "swing"
  | "drop"
  | "unfold";
/**
 * İmleç biçimi kimliği.
 *
 * Sekiz hazır değerle sınırlı değildir: `CURSOR_OPTIONS` galerisindeki tüm
 * kimlikler (35+ kategori) ve kullanıcı yüklemesi geçerlidir.
 */
export type CursorStyle = string;

/** Galerideki tek bir imleç: CSS değeri + görsel önizleme. */
export type CursorOption = {
  id: string;
  label: string;
  category: string;
  /** `cursor` özelliğine yazılan güvenli değer. */
  css: string;
  /** Galeri kartındaki görsel (data URL veya boş). */
  preview: string;
};
/** Sekme biçimi. */
export type TabStyle = "rounded" | "square" | "pill";
/** Sekme şeridi konumu (yerleşimle senkron). */
export type TabPosition = "top" | "bottom" | "left" | "right";
/** Metin gölgesi / parlaklık. */
export type TextShadowStyle = "none" | "soft" | "glow" | "hard";

export type AppearanceBackground = {
  backgroundKind: BackgroundKind;
  /** `BACKGROUND_GRADIENTS` kimliği. */
  backgroundGradient: string;
  /** Degrade açısı (0–360°). */
  backgroundAngle: number;
  /** `.mp4` / `.webm` adresi veya kasa yolu. */
  backgroundVideo: string;
  /** Video/görsel yerleşimi. */
  backgroundFit: "cover" | "contain" | "tile";
  backgroundPattern: PatternId;
  /** Desen ölçeği (8–48 px). */
  backgroundPatternScale: number;
  /** Desen saydamlığı (0–1). */
  backgroundPatternOpacity: number;
  /** Desen rengi. */
  backgroundPatternColor: string;
  backgroundTexture: TextureId;
  /** Doku saydamlığı (0–0.6). */
  backgroundTextureOpacity: number;
  /** Karartma (0–0.85). */
  backgroundDim: number;
  /** Arka plan bulanıklığı (0–20 px). */
  backgroundBlur: number;
  /** Parlaklık (60–130 %). */
  backgroundBrightness: number;
  /** Doygunluk (0–160 %). */
  backgroundSaturation: number;
};

export type AppearanceMotion = {
  pageTransition: PageTransition;
  /** Geçiş süresi (0.15–1.2 s). */
  transitionSpeed: number;
  /** Sekme şeridi konumu. */
  tabPosition: TabPosition;
  tabStyle: TabStyle;
  textShadow: TextShadowStyle;
  /** Parlama şiddeti (0–1). */
  glowStrength: number;
  glowColor: string;
  /** Kullanıcı CSS'i (boş = kapalı). */
  customCss: string;
};

export type AppearanceCursor = {
  cursorStyle: CursorStyle;
  /** İmleç boyu (10–40 px). */
  cursorSize: number;
  /** Özel imleç adresi (`url(...)`), boşsa kullanılmaz. */
  cursorUrl: string;
  /** Kullanıcının yüklediği imleç dosyası (data URL, .cur/.png/.svg/.gif). */
  cursorFile: string;
  /** Yüklenen dosyanın görünen adı. */
  cursorName: string;
  /** Role-specific embedded cursor images, empty for legacy single cursor mode. */
  cursorRoles: CursorRoles;
  cursorAnimations: CursorAnimations;
};

/**
 * **Gelişmiş kişiselleştirme (ince ayar)**: ölçü, yüzey, tipografi, etkileşim
 * ve arka plan filtreleri. Her alan bir CSS değişkenine (`--cn-…`) yazılır;
 * `ADVANCED_SPECS` tek kaynaktır (aralık, varsayılan, etiket).
 *
 * Toplam kişiselleştirme sayısı bu grupla **100'ün üzerine** çıkar; hepsi
 * gerçekten arayüzü değiştirir, süs değildir.
 */
export type AppearanceAdvanced = {
  /* Buton, kart, giriş ve panel şekilleri */
  buttonRadius: number;
  buttonHeight: number;
  buttonPadding: number;
  cardRadius: number;
  inputRadius: number;
  panelRadius: number;
  tabRadius: number;
  tabGap: number;
  tabPadding: number;
  toolbarGap: number;
  sidebarRadius: number;
  /* Yüzey ve gölge */
  dividerOpacity: number;
  borderOpacity: number;
  surfaceSaturation: number;
  hoverLift: number;
  activeScale: number;
  popoverShadowBlur: number;
  popoverShadowOpacity: number;
  panelBlur: number;
  menuBlur: number;
  sidebarOpacity: number;
  tabbarOpacity: number;
  toolbarOpacity: number;
  /* Tipografi */
  headingWeight: number;
  headingTracking: number;
  paragraphSpacing: number;
  listSpacing: number;
  /* Etkileşim */
  selectionOpacity: number;
  linkUnderline: boolean;
  scrollbarRadius: number;
  scrollbarOpacity: number;
  cursorTrail: number;
  cursorBlinkRate: number;
  transitionEasing: string;
  glowSpread: number;
  /* Arka plan filtreleri */
  vignette: number;
  noiseOpacity: number;
  /* Kabuk arka plan görselleri (kenar çubuğu + sekme çubuğu) */
  chromeSidebarImage: string;
  chromeSidebarFit: string;
  chromeSidebarOpacity: number;
  chromeTabbarImage: string;
  chromeTabbarFit: string;
  chromeTabbarOpacity: number;
  chromeTabbarDim: number;
};


/* ------------------------------------------------------------------ *
 * Gelişmiş seçenek kayıt defteri (tek kaynak)
 * ------------------------------------------------------------------ */

/** Görsel yerleşim kipleri (kenar çubuğu/sekme çubuğu görseli). */
export const IMAGE_FITS: { id: string; label: string; size: string; repeat: string }[] = [
  { id: "cover", label: "Kapla", size: "cover", repeat: "no-repeat" },
  { id: "contain", label: "Sığdır", size: "contain", repeat: "no-repeat" },
  { id: "tile", label: "Döşe", size: "auto", repeat: "repeat" },
  { id: "stretch", label: "Yatay ger", size: "100% 100%", repeat: "no-repeat" },
];

/** Geçiş eğrileri. */
export const EASING_OPTIONS: { id: string; label: string; css: string }[] = [
  { id: "ease-out", label: "Yumuşak çıkış", css: "ease-out" },
  { id: "ease-in-out", label: "Dengeli", css: "ease-in-out" },
  { id: "linear", label: "Doğrusal", css: "linear" },
  { id: "spring", label: "Yay", css: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
  { id: "snap", label: "Keskin", css: "cubic-bezier(0.2, 0.9, 0.1, 1)" },
];

export type AdvancedSpec =
  | { kind: "number"; min: number; max: number; step: number; unit?: string; default: number; label: string; tab: AppearanceTabId }
  | { kind: "boolean"; default: boolean; label: string; tab: AppearanceTabId }
  | { kind: "enum"; options: { id: string; label: string }[]; default: string; label: string; tab: AppearanceTabId }
  | { kind: "text"; default: string; max: number; label: string; tab: AppearanceTabId; placeholder?: string };

const num = (
  label: string,
  min: number,
  max: number,
  step: number,
  value: number,
  tab: AppearanceTabId,
  unit?: string,
): AdvancedSpec => ({ kind: "number", label, min, max, step, default: value, tab, unit });

const fit = (label: string, value: string, tab: AppearanceTabId): AdvancedSpec => ({
  kind: "enum",
  label,
  options: IMAGE_FITS.map((item) => ({ id: item.id, label: item.label })),
  default: value,
  tab,
});

/**
 * 45 gelişmiş seçeneğin tamamı: aralık, varsayılan ve sekme bilgisi.
 * Arayüz bu kayıttan üretilir; testler eksiksizliği buradan doğrular.
 */
export const ADVANCED_SPECS: Record<keyof AppearanceAdvanced, AdvancedSpec> = {
  buttonRadius: num("Buton köşeleri", 0, 26, 1, 8, "ui", "px"),
  buttonHeight: num("Buton yüksekliği", 28, 48, 1, 36, "ui", "px"),
  buttonPadding: num("Buton iç boşluğu", 4, 20, 1, 10, "ui", "px"),
  cardRadius: num("Kart köşeleri", 0, 30, 1, 16, "ui", "px"),
  inputRadius: num("Giriş köşeleri", 0, 26, 1, 12, "ui", "px"),
  panelRadius: num("Panel köşeleri", 0, 30, 1, 16, "ui", "px"),
  tabRadius: num("Sekme köşeleri", 0, 26, 1, 10, "ui", "px"),
  tabGap: num("Sekme aralığı", 0, 12, 1, 4, "ui", "px"),
  tabPadding: num("Sekme iç boşluğu", 4, 18, 1, 10, "ui", "px"),
  toolbarGap: num("Araç çubuğu aralığı", 0, 18, 1, 4, "ui", "px"),
  sidebarRadius: num("Kenar çubuğu köşeleri", 0, 30, 1, 16, "ui", "px"),

  dividerOpacity: num("Ayırıcı saydamlığı", 0, 1, 0.05, 1, "ui"),
  borderOpacity: num("Kenarlık saydamlığı", 0.1, 1, 0.05, 1, "ui"),
  surfaceSaturation: num("Yüzey doygunluğu", 0, 200, 5, 100, "ui", "%"),
  hoverLift: num("Fare kalkışı", 0, 8, 1, 2, "ui", "px"),
  activeScale: num("Basılı küçülme", 0.92, 1, 0.01, 0.99, "ui"),
  popoverShadowBlur: num("Popover gölge bulanıklığı", 0, 80, 2, 34, "ui", "px"),
  popoverShadowOpacity: num("Popover gölge yoğunluğu", 0, 1, 0.05, 0.55, "ui"),
  panelBlur: num("Panel cam bulanıklığı", 0, 40, 1, 0, "ui", "px"),
  menuBlur: num("Menü cam bulanıklığı", 0, 40, 1, 0, "ui", "px"),
  sidebarOpacity: num("Kenar çubuğu saydamlığı", 0.3, 1, 0.05, 1, "ui"),
  tabbarOpacity: num("Sekme çubuğu saydamlığı", 0.3, 1, 0.05, 1, "ui"),
  toolbarOpacity: num("Araç çubuğu saydamlığı", 0.3, 1, 0.05, 1, "ui"),

  headingWeight: num("Başlık kalınlığı", 400, 800, 50, 500, "type"),
  headingTracking: num("Başlık harf aralığı", -0.06, 0.12, 0.005, -0.03, "type", "em"),
  paragraphSpacing: num("Paragraf aralığı", 0.6, 2.2, 0.1, 1, "type", "×"),
  listSpacing: num("Liste aralığı", 0, 1.4, 0.1, 0.4, "type", "×"),

  selectionOpacity: num("Seçim vurgusu", 0, 1, 0.05, 0.18, "ui"),
  linkUnderline: { kind: "boolean", label: "Bağlantı alt çizgisi", default: false, tab: "ui" },
  scrollbarRadius: num("Kaydırma köşeleri", 0, 999, 1, 999, "ui", "px"),
  scrollbarOpacity: num("Kaydırma yoğunluğu", 0.2, 1, 0.05, 0.55, "ui"),
  cursorTrail: num("İmleç izi", 0, 8, 1, 0, "ui", "px"),
  cursorBlinkRate: num("İmleç yanıp sönme", 0.5, 3, 0.1, 1.6, "ui", "s"),
  transitionEasing: {
    kind: "enum",
    label: "Geçiş eğrisi",
    options: EASING_OPTIONS.map((item) => ({ id: item.id, label: item.label })),
    default: "ease-out",
    tab: "ui",
  },
  glowSpread: num("Parlama yayılımı", 0, 40, 1, 12, "ui", "px"),

  vignette: num("Köşe karartması", 0, 0.85, 0.05, 0, "background"),
  noiseOpacity: num("Film greni", 0, 0.4, 0.02, 0, "background"),

  chromeSidebarImage: {
    kind: "text",
    label: "Kenar çubuğu görseli (URL veya dosya)",
    default: "",
    max: 400000,
    tab: "background",
    placeholder: "https://…/foto.jpg",
  },
  chromeSidebarFit: fit("Kenar çubuğu yerleşimi", "cover", "background"),
  chromeSidebarOpacity: num("Kenar çubuğu görsel saydamlığı", 0, 1, 0.05, 1, "background"),
  chromeTabbarImage: {
    kind: "text",
    label: "Sekme çubuğu görseli (URL veya dosya)",
    default: "",
    max: 400000,
    tab: "background",
    placeholder: "https://…/bant.gif",
  },
  chromeTabbarFit: fit("Sekme çubuğu yerleşimi", "cover", "background"),
  chromeTabbarOpacity: num("Sekme çubuğu görsel saydamlığı", 0, 1, 0.05, 1, "background"),
  chromeTabbarDim: num("Sekme çubuğu karartması", 0, 0.8, 0.05, 0, "background"),
};

/** Gelişmiş varsayılanlar (kayıttan türetilir). */
export const ADVANCED_DEFAULTS: AppearanceAdvanced = Object.fromEntries(
  Object.entries(ADVANCED_SPECS).map(([id, spec]) => [id, spec.default]),
) as AppearanceAdvanced;

/** Kimlik → CSS değişkeni (`buttonRadius` → `--cn-button-radius`). */
export function advancedVarName(id: string): string {
  return `--cn-${id.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

/** Görsel adresini güvenli `url(...)` değerine çevirir. */
function imageValue(raw: unknown): string {
  const text = String(raw ?? "").trim();
  if (!text) return "none";
  // Tırnak ve parantezler CSS'i bozmasın.
  return `url("${text.replace(/["\]/g, "").replace(/[()]/g, "%28").slice(0, 2000)}")`;
}

/** Gelişmiş ayarları CSS değişkenlerine çevirir. */
export function advancedVars(settings: AppearanceAdvanced): Record<string, string> {
  const out: Record<string, string> = {};
  const read = (id: string, fallback: unknown) =>
    (settings as unknown as Record<string, unknown>)[id] ?? fallback;

  for (const [id, spec] of Object.entries(ADVANCED_SPECS)) {
    const value = read(id, spec.default);
    const variable = advancedVarName(id);
    if (spec.kind === "number") out[variable] = `${value}${spec.unit ?? ""}`;
    else if (spec.kind === "boolean") out[variable] = value ? "underline" : "none";
    else if (spec.kind === "enum") {
      // Geçiş eğrisi kimliği doğrudan CSS eğrisine çevrilir.
      if (id === "transitionEasing") {
        out[variable] = EASING_OPTIONS.find((item) => item.id === value)?.css ?? "ease-out";
      } else {
        out[variable] = String(value ?? spec.default);
      }
    } else if (id.endsWith("Image")) {
      out[variable] = imageValue(value);
    } else out[variable] = String(value ?? "");
  }

  // Görsel yerleşimi: boyut + tekrar (kenar çubuğu ve sekme çubuğu ayrı).
  for (const [field, prefix] of [
    ["chromeSidebarFit", "sidebar"],
    ["chromeTabbarFit", "tabbar"],
  ] as const) {
    const selected = IMAGE_FITS.find((item) => item.id === read(field, "cover")) ?? IMAGE_FITS[0];
    out[`--cn-chrome-${prefix}-image-size`] = selected.size;
    out[`--cn-chrome-${prefix}-image-repeat`] = selected.repeat;
  }
  return out;
}

/** Bozuk kayıtları güvenli varsayılana tamamlar. */
export function normalizeAdvanced(input: unknown): AppearanceAdvanced {
  const raw = (input ?? {}) as Record<string, unknown>;
  const out = { ...ADVANCED_DEFAULTS } as AppearanceAdvanced;
  const target = out as unknown as Record<string, unknown>;

  for (const [id, spec] of Object.entries(ADVANCED_SPECS)) {
    const value = raw[id];
    if (spec.kind === "number") {
      target[id] = pickNumber(value, spec.default, [spec.min, spec.max]);
    } else if (spec.kind === "boolean") {
      target[id] = typeof value === "boolean" ? value : spec.default;
    } else if (spec.kind === "enum") {
      const allowed = spec.options.map((option) => option.id);
      target[id] = typeof value === "string" && allowed.includes(value) ? value : spec.default;
    } else {
      target[id] = typeof value === "string" ? value.slice(0, spec.max) : spec.default;
    }
  }
  return out;
}

export type AppearanceSettings = AppearanceColors &
  AppearanceTypography &
  AppearanceShape &
  AppearanceBackground &
  AppearanceMotion &
  AppearanceCursor &
  AppearanceAdvanced & {
    /** Seçili tema paketinin kimliği. */
    themeId: string;
  };

export type FontId =
  | "inter"
  | "mono"
  | "pixel"
  | "georgia"
  | "grotesk"
  | "system"
  | "helvetica"
  | "arial"
  | "verdana"
  | "tahoma"
  | "trebuchet"
  | "palatino"
  | "garamond"
  | "courier"
  | "consolas"
  | "optima"
  | "futura"
  | "impact"
  | "comic"
  | "times";

/**
 * **20 yazı tipi ailesi.** Paketlenmiş aileler (Inter, JetBrains Mono,
 * Silkscreen, Space Grotesk, Comic Neue) uygulamayla birlikte gelir; diğerleri
 * platform yığınlarıdır. Hiçbir aile ağdan istenmez: çevrimdışı kasada da
 * birebir aynı görünür.
 */
export const FONT_OPTIONS: { value: FontId; label: string; stack: string }[] = [
  {
    value: "inter",
    label: "Inter",
    stack: '"Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif',
  },
  {
    value: "mono",
    label: "JetBrains Mono",
    stack: '"JetBrains Mono", "JetBrains Mono Variable", ui-monospace, "SF Mono", Menlo, monospace',
  },
  {
    value: "pixel",
    label: "Silkscreen (piksel)",
    stack: '"Silkscreen", "Press Start 2P", ui-monospace, monospace',
  },
  { value: "georgia", label: "Georgia", stack: 'Georgia, "Times New Roman", serif' },
  {
    value: "grotesk",
    label: "Grotesk",
    stack: '"Space Grotesk", "Space Grotesk Variable", "Helvetica Neue", Arial, sans-serif',
  },
  { value: "system", label: "System UI", stack: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { value: "helvetica", label: "Helvetica", stack: '"Helvetica Neue", Helvetica, Arial, sans-serif' },
  { value: "arial", label: "Arial", stack: 'Arial, "Liberation Sans", sans-serif' },
  { value: "verdana", label: "Verdana", stack: 'Verdana, Geneva, sans-serif' },
  { value: "tahoma", label: "Tahoma", stack: 'Tahoma, Verdana, sans-serif' },
  { value: "trebuchet", label: "Trebuchet", stack: '"Trebuchet MS", "Lucida Grande", sans-serif' },
  {
    value: "palatino",
    label: "Palatino",
    stack: '"Palatino Linotype", "Book Antiqua", Palatino, "URW Palladio L", "DejaVu Serif", serif',
  },
  {
    value: "garamond",
    label: "Garamond",
    stack: 'Garamond, "EB Garamond", "URW Garamond", "Times New Roman", serif',
  },
  { value: "courier", label: "Courier", stack: '"Courier New", Courier, "DejaVu Sans Mono", monospace' },
  {
    value: "consolas",
    label: "Consolas",
    stack: 'Consolas, "Cascadia Mono", "SF Mono", "DejaVu Sans Mono", monospace',
  },
  { value: "optima", label: "Optima", stack: 'Optima, Candara, "URW Classico", "Segoe UI", sans-serif' },
  {
    value: "futura",
    label: "Futura",
    stack: 'Futura, "Century Gothic", "Avenir Next", "URW Gothic", "DejaVu Sans", sans-serif',
  },
  { value: "impact", label: "Impact", stack: 'Impact, "Haettenschweiler", "Arial Black", sans-serif' },
  { value: "comic", label: "Comic", stack: '"Comic Sans MS", "Comic Neue", "URW Comic", cursive' },
  { value: "times", label: "Times", stack: '"Times New Roman", Times, "Liberation Serif", serif' },
];

export function fontStack(id: FontId): string {
  return FONT_OPTIONS.find((option) => option.value === id)?.stack ?? FONT_OPTIONS[0].stack;
}

/**
 * Ayar arayüzü ve içerik yüzeyleri için iki ayrı değişken. Aynı aileden
 * türetilirler; arayüz tarafında sistem yedeği korunur ki ikon/ölçü etiketleri
 * daralmasın, içerik tarafında ise seçilen aile birinci sırada kalır.
 */
export function fontStacks(id: FontId): { ui: string; content: string } {
  const stack = fontStack(id);
  return { ui: stack, content: stack };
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
  { id: "pastel", label: "Pastel", window: "#E4DDF3", content: "#F2ECFA", accent: "#8A6BC4", text: "#2E2645" },
  { id: "white", label: "Minimalist Beyaz", window: "#F2F5F8", content: "#FFFFFF", accent: "#4C6E8A", text: "#1B2833" },
  { id: "coffee", label: "Kahve", window: "#4A3527", content: "#5C4334", accent: "#D8B08C", text: "#F6EAE0" },
  { id: "cyberpunk", label: "Siberpunk", window: "#160F2B", content: "#221641", accent: "#FF3DCE", text: "#EAE2FF" },
  { id: "coral", label: "Mercan", window: "#D96C63", content: "#EC8B82", accent: "#FFE3D3", text: "#3A1512" },
  { id: "steel", label: "Çelik", window: "#5B6770", content: "#73808A", accent: "#BFD3DE", text: "#F1F6F9" },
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
 * Hazır arka plan, imleç ve geçiş katalogları
 * ------------------------------------------------------------------ */

export const BACKGROUND_GRADIENTS: { id: string; label: string; stops: [string, string, string] }[] = [
  { id: "sky", label: "Gökyüzü", stops: ["#9ec5ec", "#cfe4f7", "#7fa8d4"] },
  { id: "dusk", label: "Alacakaranlık", stops: ["#f6b6a0", "#c8a2d6", "#5b5b9c"] },
  { id: "aurora", label: "Kuzey Işıkları", stops: ["#7ef7c8", "#57b9e8", "#2b3a7a"] },
  { id: "candy", label: "Şeker", stops: ["#ffd6e8", "#ffe9c7", "#c9d8ff"] },
  { id: "ember", label: "Kor", stops: ["#ffce9e", "#ff8a5c", "#7a2a1f"] },
  { id: "deep", label: "Derin Deniz", stops: ["#8ff0ff", "#2a7f9e", "#0b2540"] },
  { id: "moss", label: "Yosun", stops: ["#d7f0a8", "#8fc86a", "#2f5136"] },
  { id: "mono", label: "Gri Geçiş", stops: ["#f2f4f6", "#cfd6dc", "#8b97a2"] },
  { id: "peach", label: "Şeftali", stops: ["#ffd9c0", "#ffb39b", "#c46a62"] },
  { id: "violet", label: "Menekşe", stops: ["#e6d6ff", "#b79bff", "#5a3f9e"] },
  { id: "lime", label: "Limon", stops: ["#f7f8b0", "#d5e86a", "#7d8a24"] },
  { id: "rose", label: "Gül", stops: ["#ffe1e6", "#ffb0c0", "#9c3f57"] },
];

/**
 * İmleç çizimi: SVG'yi data URL'ye çevirir. `encodeURIComponent` sayesinde
 * `#`, `<` ve `"` CSS `url("…")` içinde güvenli kalır.
 */
const cursorArt = (body: string, size = 24, hot = "2 2") => {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'>${body}</svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return { preview: url, css: `url("${url}") ${hot}, auto` };
};

/** Klasik sekiz imleç (eski kayıtlar bozulmadan korunur). */
const CLASSIC_CURSORS: CursorOption[] = [
  { id: "default", label: "Varsayılan", category: "Klasik", css: "auto", preview: "" },
  { id: "pointer", label: "El", category: "Klasik", css: "pointer", preview: "" },
  {
    id: "dot",
    label: "Nokta",
    category: "Klasik",
    ...cursorArt("<circle cx='12' cy='12' r='3' fill='#ffffff' stroke='#111111' stroke-width='1.5'/>", 24, "12 12"),
  },
  {
    id: "ring",
    label: "Halka",
    category: "Klasik",
    ...cursorArt("<circle cx='12' cy='12' r='7' fill='none' stroke='#ffffff' stroke-width='2'/><circle cx='12' cy='12' r='1.5' fill='#111111'/>", 24, "12 12"),
  },
  {
    id: "crosshair",
    label: "Artı",
    category: "Klasik",
    ...cursorArt("<path d='M12 2v7M12 15v7M2 12h7M15 12h7' stroke='#ffffff' stroke-width='2'/><circle cx='12' cy='12' r='1.5' fill='#111111'/>", 24, "12 12"),
  },
  {
    id: "pixel",
    label: "Piksel",
    category: "Klasik",
    ...cursorArt("<path d='M2 2h4v4h4v4h4v4H6V6H2z' fill='#ffffff' stroke='#111111' stroke-width='1'/>", 24),
  },
  {
    id: "triangle",
    label: "Üçgen",
    category: "Klasik",
    ...cursorArt("<path d='M3 2 L21 2 L12 21 Z' fill='#ffffff' stroke='#111111' stroke-width='1.2'/>", 24),
  },
  {
    id: "glow",
    label: "Işıltı",
    category: "Klasik",
    ...cursorArt("<circle cx='12' cy='12' r='6' fill='none' stroke='#ffffff' stroke-width='2'/><circle cx='12' cy='12' r='2' fill='#111111'/>", 24, "12 12"),
  },
];

const NEON_CURSORS: CursorOption[] = [
  ["neon-siber", "Siber Yeşil", "#39ff14"],
  ["neon-mor", "Neon Mor", "#c084fc"],
  ["neon-pembe", "Neon Pembe", "#ff4fd8"],
  ["neon-mavi", "Buz Mavisi", "#38bdf8"],
  ["neon-turuncu", "Turuncu Hat", "#fb923c"],
].map(([id, label, color]) => ({
  id,
  label,
  category: "Neon Siber",
  ...cursorArt(
    `<path d='M12 2v7M12 15v7M2 12h7M15 12h7' stroke='${color}' stroke-width='2.4'/><circle cx='12' cy='12' r='2' fill='none' stroke='${color}' stroke-width='1.4'/><circle cx='12' cy='12' r='.8' fill='${color}'/>`,
    24,
    "12 12",
  ),
}));

const PIRATE_CURSORS: CursorOption[] = [
  {
    id: "pirate-sword",
    label: "Korsan Kılıcı",
    category: "Korsan",
    ...cursorArt("<path d='M4 20 L19 5 L21 7 L6 22 Z' fill='#f8fafc' stroke='#78350f' stroke-width='1.2'/><path d='M3 17 L8 22' stroke='#b45309' stroke-width='2.4'/>"),
  },
  {
    id: "pirate-hook",
    label: "Kanca",
    category: "Korsan",
    ...cursorArt("<path d='M5 21V8a5 5 0 0 1 10 0v3a3 3 0 0 0 5 0' fill='none' stroke='#e2e8f0' stroke-width='2.6' stroke-linecap='round'/><path d='M18 8l3 3-3 3' fill='none' stroke='#e2e8f0' stroke-width='2'/>"),
  },
  {
    id: "pirate-skull",
    label: "Kurukafa",
    category: "Korsan",
    ...cursorArt("<path d='M7 10a5 5 0 0 1 10 0v4l-2 2v3h-2v-2h-2v2H9v-3l-2-2z' fill='#f8fafc' stroke='#0f172a' stroke-width='1.2'/><circle cx='10' cy='11' r='1.2' fill='#0f172a'/><circle cx='14' cy='11' r='1.2' fill='#0f172a'/>"),
  },
  {
    id: "pirate-compass",
    label: "Pusula",
    category: "Korsan",
    ...cursorArt("<circle cx='12' cy='12' r='8' fill='#0f172a' stroke='#f59e0b' stroke-width='1.6'/><path d='M12 5l2 7-2 7-2-7z' fill='#f8fafc'/><circle cx='12' cy='12' r='1.3' fill='#f59e0b'/>", 24, "12 12"),
  },
];

const GAME_CURSORS: CursorOption[] = [
  ["game-classic", "Klasik Nişangâh", "<circle cx='12' cy='12' r='8' fill='none' stroke='#22d3ee' stroke-width='1.5'/><path d='M12 1v5M12 18v5M1 12h5M18 12h5' stroke='#22d3ee' stroke-width='1.5'/>"],
  ["game-dot", "Kırmızı Nokta", "<circle cx='12' cy='12' r='6' fill='none' stroke='#ef4444' stroke-width='1.6'/><circle cx='12' cy='12' r='2.3' fill='#ef4444'/>"],
  ["game-chevron", "Hedef Ok", "<path d='M4 4l16 8-7 2-2 7z' fill='#f8fafc' stroke='#0f172a' stroke-width='1.2'/>"],
  ["game-brackets", "Köşe Kilit", "<path d='M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5' fill='none' stroke='#a3e635' stroke-width='2'/><circle cx='12' cy='12' r='2' fill='#a3e635'/>"],
  ["game-diamond", "Elmas Hedef", "<path d='M12 3l6 9-6 9-6-9z' fill='none' stroke='#f472b6' stroke-width='1.8'/><circle cx='12' cy='12' r='1.8' fill='#f472b6'/>"],
].map(([id, label, body]) => ({ id, label, category: "Oyun Nişangâhı", ...cursorArt(body, 24, "12 12") }));

const RETRO_CURSORS: CursorOption[] = [
  ["retro-arrow", "Piksel Ok", "#fef08a", "<path d='M2 2h4v4h4v4h4v4H6V6H2z' fill='%COLOR%' stroke='#111827' stroke-width='1'/>"],
  ["retro-hand", "Piksel El", "#fca5a5", "<path d='M8 21V9h3V6h3v3h3v3h2v6a3 3 0 0 1-3 3z' fill='%COLOR%' stroke='#111827' stroke-width='1'/>"],
  ["retro-star", "Piksel Yıldız", "#fde047", "<path d='M12 2l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z' fill='%COLOR%' stroke='#111827' stroke-width='1'/>"],
  ["retro-heart", "Piksel Kalp", "#fb7185", "<path d='M12 21L3 12a5 5 0 0 1 9-3 5 5 0 0 1 9 3z' fill='%COLOR%' stroke='#111827' stroke-width='1'/>"],
  ["retro-skull", "Piksel Kurukafa", "#e5e7eb", "<path d='M6 9a6 6 0 0 1 12 0v5l-2 2v3h-2v-2h-4v2H8v-3l-2-2z' fill='%COLOR%' stroke='#111827' stroke-width='1'/><rect x='9' y='10' width='2' height='2' fill='#111827'/><rect x='13' y='10' width='2' height='2' fill='#111827'/>"],
].map(([id, label, color, body]) => ({ id, label, category: "Retro Piksel", ...cursorArt(String(body).replace(/%COLOR%/g, String(color)), 24) }));

const GLASS_CURSORS: CursorOption[] = [
  ["glass-ring", "Cam Halka", "<circle cx='12' cy='12' r='8' fill='rgba(255,255,255,.18)' stroke='#f8fafc' stroke-width='1.6'/><circle cx='12' cy='12' r='2' fill='#f8fafc'/>"],
  ["glass-diamond", "Cam Elmas", "<path d='M12 3l7 9-7 9-7-9z' fill='rgba(255,255,255,.18)' stroke='#f8fafc' stroke-width='1.6'/>"],
  ["glass-dot", "Cam Nokta", "<circle cx='12' cy='12' r='4' fill='rgba(255,255,255,.25)' stroke='#f8fafc' stroke-width='1.4'/><circle cx='12' cy='12' r='1' fill='#f8fafc'/>"],
  ["glass-cross", "Cam Artı", "<path d='M12 3v18M3 12h18' stroke='rgba(255,255,255,.55)' stroke-width='5'/><path d='M12 3v18M3 12h18' stroke='#f8fafc' stroke-width='1.4'/>"],
].map(([id, label, body]) => ({ id, label, category: "Minimalist Cam", ...cursorArt(body, 24, "12 12") }));

const GLITTER_CURSORS: CursorOption[] = [
  ["glitter-star", "Işıltılı Yıldız", "<path d='M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z' fill='#fef9c3' stroke='#f59e0b' stroke-width='1'/>"],
  ["glitter-spark", "Kıvılcım", "<path d='M12 2v20M4 8l16 8M20 8L4 16' stroke='#fef08a' stroke-width='1.8' stroke-linecap='round'/><circle cx='12' cy='12' r='2' fill='#ffffff'/>"],
  ["glitter-trail", "İz Bırakan", "<circle cx='7' cy='5' r='1.3' fill='#f0abfc'/><circle cx='12' cy='9' r='1.6' fill='#f0abfc'/><circle cx='15' cy='14' r='1.9' fill='#f0abfc'/><circle cx='19' cy='19' r='2.2' fill='#f0abfc'/>"],
  ["glitter-heart", "Işıltılı Kalp", "<path d='M12 21L3 12a5 5 0 0 1 9-3 5 5 0 0 1 9 3z' fill='#f9a8d4' stroke='#fdf2f8' stroke-width='1'/><circle cx='8' cy='9' r='1' fill='#ffffff'/>"],
].map(([id, label, body]) => ({ id, label, category: "Işıltılı İz", ...cursorArt(body, 24, "12 12") }));

const CUTE_CURSORS: CursorOption[] = [
  ["cute-paw", "Kedi Patisi", "<circle cx='8' cy='8' r='2.2' fill='#fbcfe8'/><circle cx='16' cy='8' r='2.2' fill='#fbcfe8'/><circle cx='5' cy='13' r='2' fill='#fbcfe8'/><circle cx='19' cy='13' r='2' fill='#fbcfe8'/><path d='M12 12c-4 0-6 3-6 5a6 6 0 0 0 12 0c0-2-2-5-6-5z' fill='#f472b6'/>"],
  ["cute-cat", "Kedi Yüzü", "<path d='M4 9l2-6 4 4h4l4-4 2 6v7a6 6 0 0 1-12 0z' fill='#fbcfe8' stroke='#9d174d' stroke-width='1'/><circle cx='9' cy='12' r='1.2' fill='#9d174d'/><circle cx='15' cy='12' r='1.2' fill='#9d174d'/><path d='M10 16h4' stroke='#9d174d' stroke-width='1.2'/>"],
  ["cute-fish", "Balık", "<path d='M3 12s4-6 10-6 8 6 8 6-4 6-8 6S3 12 3 12z' fill='#7dd3fc' stroke='#0369a1' stroke-width='1'/><circle cx='8' cy='11' r='1.2' fill='#0369a1'/><path d='M18 12l4-3v6z' fill='#38bdf8'/>"],
  ["cute-heart", "Sevimli Kalp", "<path d='M12 21L3 12a5 5 0 0 1 9-3 5 5 0 0 1 9 3z' fill='#fb7185' stroke='#9f1239' stroke-width='1'/><circle cx='8' cy='9' r='1.4' fill='#ffe4e6'/>"],
].map(([id, label, body]) => ({ id, label, category: "Kedi / Sevimli", ...cursorArt(body, 24, "12 12") }));

const LASER_CURSORS: CursorOption[] = [
  ["laser-kirmizi", "Lazer Kırmızı", "#ef4444"],
  ["laser-mavi", "Lazer Mavi", "#3b82f6"],
  ["laser-yesil", "Lazer Yeşil", "#22c55e"],
  ["laser-mor", "Lazer Mor", "#a855f7"],
].map(([id, label, color]) => ({
  id,
  label,
  category: "Lazer Kılıcı",
  ...cursorArt(
    `<path d='M2 20L20 2' stroke='${color}' stroke-width='6' stroke-linecap='round' opacity='.25'/><path d='M2 20L20 2' stroke='#f8fafc' stroke-width='2.2' stroke-linecap='round'/><circle cx='2' cy='20' r='1.5' fill='${color}'/>`,
    24,
  ),
}));

/** 35'ten fazla hazır imleç; kategoriler arayüzde filtrelenir. */
export const CURSOR_OPTIONS: CursorOption[] = [
  ...CLASSIC_CURSORS,
  ...NEON_CURSORS,
  ...PIRATE_CURSORS,
  ...GAME_CURSORS,
  ...RETRO_CURSORS,
  ...GLASS_CURSORS,
  ...GLITTER_CURSORS,
  ...CUTE_CURSORS,
  ...LASER_CURSORS,
];

/** Galeri filtreleri (ilk sekme tümünü gösterir). */
export const CURSOR_CATEGORIES: string[] = [
  "Tümü",
  ...Array.from(new Set(CURSOR_OPTIONS.map((item) => item.category))),
];

export const PAGE_TRANSITIONS: { id: PageTransition; label: string; frames: string }[] = [
  { id: "none", label: "Yok", frames: "none" },
  { id: "fade", label: "Soluklaş", frames: "opacity 0→1" },
  { id: "slide-up", label: "Yukarı kay", frames: "translateY(14px)→0" },
  { id: "slide-left", label: "Soldan kay", frames: "translateX(-16px)→0" },
  { id: "zoom-in", label: "Yaklaş", frames: "scale(.94)→1" },
  { id: "zoom-out", label: "Uzaklaş", frames: "scale(1.05)→1" },
  { id: "blur-in", label: "Bulanıklaş", frames: "blur(8px)→0" },
  { id: "flip", label: "Çevir", frames: "rotateX(12deg)→0" },
  { id: "rise", label: "Yükselt", frames: "translateY(38px)→0" },
  { id: "swing", label: "Salın", frames: "rotate(-2deg)→0" },
  { id: "drop", label: "Düşür", frames: "translateY(-24px)→0" },
  { id: "unfold", label: "Aç", frames: "scaleY(.86)→1" },
];

export const PATTERN_OPTIONS: { id: PatternId; label: string; css: string }[] = [
  { id: "none", label: "Yok", css: "none" },
  { id: "dots", label: "Noktalar", css: "radial-gradient(currentColor 1.2px, transparent 1.3px)" },
  { id: "lines", label: "Çizgiler", css: "repeating-linear-gradient(45deg, currentColor 0 1px, transparent 1px 100%)" },
  { id: "pixel", label: "Piksel", css: "conic-gradient(currentColor 25%, transparent 0 50%, currentColor 0 75%, transparent 0)" },
  { id: "grid", label: "Izgara", css: "linear-gradient(currentColor 1px, transparent 1px), linear-gradient(90deg, currentColor 1px, transparent 1px)" },
  { id: "cross", label: "Artı", css: "linear-gradient(currentColor 1px, transparent 1px), linear-gradient(90deg, currentColor 1px, transparent 1px)" },
];

export const TEXTURE_OPTIONS: { id: TextureId; label: string; css: string }[] = [
  { id: "none", label: "Yok", css: "none" },
  { id: "noise", label: "Gren", css: "grayscale(1) contrast(180%)" },
  { id: "paper", label: "Kâğıt", css: "sepia(.25)" },
  { id: "canvas", label: "Tuval", css: "contrast(90%) brightness(104%)" },
  { id: "grain", label: "Film", css: "saturate(.6) contrast(115%)" },
  { id: "frost", label: "Kırağı", css: "brightness(112%) saturate(.85)" },
];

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
  backgroundKind: "gradient",
  backgroundGradient: "sky",
  backgroundAngle: 160,
  backgroundVideo: "",
  backgroundFit: "cover",
  backgroundPattern: "none",
  backgroundPatternScale: 18,
  backgroundPatternOpacity: 0.35,
  backgroundPatternColor: "#0F2942",
  backgroundTexture: "none",
  backgroundTextureOpacity: 0.2,
  backgroundDim: 0,
  backgroundBlur: 0,
  backgroundBrightness: 100,
  backgroundSaturation: 100,
  pageTransition: "fade",
  transitionSpeed: 0.32,
  tabPosition: "top",
  tabStyle: "rounded",
  textShadow: "none",
  glowStrength: 0.4,
  glowColor: "#4C8DFF",
  customCss: "",
  cursorStyle: "default",
  cursorSize: 18,
  cursorUrl: "",
  cursorFile: "",
  cursorName: "",
  cursorRoles: {},
  cursorAnimations: {},
  ...ADVANCED_DEFAULTS,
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
  backgroundAngle: [0, 360],
  backgroundPatternScale: [8, 48],
  backgroundPatternOpacity: [0, 1],
  backgroundTextureOpacity: [0, 0.6],
  backgroundDim: [0, 0.85],
  backgroundBlur: [0, 20],
  backgroundBrightness: [60, 130],
  backgroundSaturation: [0, 160],
  transitionSpeed: [0.15, 1.2],
  glowStrength: [0, 1],
  cursorSize: [10, 40],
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

/** Yüklenen imleç: yalnız gömülü (base64) görsel kabul edilir. */
export const MAX_CURSOR_FILE_CHARS = 1_500_000;
const CURSOR_DATA_URL = /^data:image\/(?:png|svg\+xml|gif|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/=\s]+$/i;

function isCursorDataUrl(value: unknown): boolean {
  return (
    typeof value === "string" &&
    value.length <= MAX_CURSOR_FILE_CHARS &&
    CURSOR_DATA_URL.test(value)
  );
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

  const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback;
  const text = (value: unknown, fallback: string, maxLength: number): string =>
    typeof value === "string" ? value.slice(0, maxLength) : fallback;
  const cursorFile = isCursorDataUrl(raw.cursorFile) ? String(raw.cursorFile) : "";
  const cursorRoles = normalizeCursorRoles(raw.cursorRoles);
  // A single uploaded cursor uses the existing global cursorFile representation;
  // its optional default animation is anchored to that same file.
  const animationRoles = !Object.keys(cursorRoles).length && cursorFile ? { default: cursorFile } : cursorRoles;

  return {
    ...normalizeAdvanced(raw),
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
    backgroundKind: oneOf<BackgroundKind>(
      raw.backgroundKind,
      ["gradient", "pattern", "video", "solid"],
      base.backgroundKind,
    ),
    backgroundGradient: BACKGROUND_GRADIENTS.some((item) => item.id === raw.backgroundGradient)
      ? String(raw.backgroundGradient)
      : base.backgroundGradient,
    backgroundAngle: pickNumber(raw.backgroundAngle, base.backgroundAngle, RANGES.backgroundAngle),
    backgroundVideo: text(raw.backgroundVideo, base.backgroundVideo, 2048),
    backgroundFit: oneOf<AppearanceBackground["backgroundFit"]>(
      raw.backgroundFit,
      ["cover", "contain", "tile"],
      base.backgroundFit,
    ),
    backgroundPattern: oneOf<PatternId>(
      raw.backgroundPattern,
      ["none", "dots", "lines", "pixel", "grid", "cross"],
      base.backgroundPattern,
    ),
    backgroundPatternScale: pickNumber(
      raw.backgroundPatternScale,
      base.backgroundPatternScale,
      RANGES.backgroundPatternScale,
    ),
    backgroundPatternOpacity: pickNumber(
      raw.backgroundPatternOpacity,
      base.backgroundPatternOpacity,
      RANGES.backgroundPatternOpacity,
    ),
    backgroundPatternColor: pickColor(raw.backgroundPatternColor, base.backgroundPatternColor),
    backgroundTexture: oneOf<TextureId>(
      raw.backgroundTexture,
      ["none", "noise", "paper", "canvas", "grain", "frost"],
      base.backgroundTexture,
    ),
    backgroundTextureOpacity: pickNumber(
      raw.backgroundTextureOpacity,
      base.backgroundTextureOpacity,
      RANGES.backgroundTextureOpacity,
    ),
    backgroundDim: pickNumber(raw.backgroundDim, base.backgroundDim, RANGES.backgroundDim),
    backgroundBlur: pickNumber(raw.backgroundBlur, base.backgroundBlur, RANGES.backgroundBlur),
    backgroundBrightness: pickNumber(
      raw.backgroundBrightness,
      base.backgroundBrightness,
      RANGES.backgroundBrightness,
    ),
    backgroundSaturation: pickNumber(
      raw.backgroundSaturation,
      base.backgroundSaturation,
      RANGES.backgroundSaturation,
    ),
    pageTransition: oneOf<PageTransition>(
      raw.pageTransition,
      ["none", "fade", "slide-up", "slide-left", "zoom-in", "zoom-out", "blur-in", "flip", "rise", "swing", "drop", "unfold"],
      base.pageTransition,
    ),
    transitionSpeed: pickNumber(raw.transitionSpeed, base.transitionSpeed, RANGES.transitionSpeed),
    tabPosition: oneOf<TabPosition>(
      raw.tabPosition,
      ["top", "bottom", "left", "right"],
      base.tabPosition,
    ),
    tabStyle: oneOf<TabStyle>(raw.tabStyle, ["rounded", "square", "pill"], base.tabStyle),
    textShadow: oneOf<TextShadowStyle>(
      raw.textShadow,
      ["none", "soft", "glow", "hard"],
      base.textShadow,
    ),
    glowStrength: pickNumber(raw.glowStrength, base.glowStrength, RANGES.glowStrength),
    glowColor: pickColor(raw.glowColor, base.glowColor),
    customCss: text(raw.customCss, base.customCss, 8000),
    cursorStyle: CURSOR_OPTIONS.some((item) => item.id === raw.cursorStyle)
      ? String(raw.cursorStyle)
      : base.cursorStyle,
    cursorSize: pickNumber(raw.cursorSize, base.cursorSize, RANGES.cursorSize),
    cursorUrl: text(raw.cursorUrl, base.cursorUrl, 2048),
    cursorFile,
    cursorName: text(raw.cursorName, base.cursorName, 120),
    cursorRoles,
    cursorAnimations: normalizeCursorAnimations(raw.cursorAnimations, animationRoles),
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

    // Tipografi — kök değişkenler `!important` kurallarıyla anında uygulanır
    "--cn-font": fontStack(settings.fontFamily),
    "--font-ui": fontStacks(settings.fontFamily).ui,
    "--font-content": fontStacks(settings.fontFamily).content,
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
    // Arka plan / doku
    "--cn-bg-angle": `${settings.backgroundAngle}deg`,
    "--cn-bg-pattern-size": `${settings.backgroundPatternScale}px`,
    "--cn-bg-pattern-opacity": String(settings.backgroundPatternOpacity),
    // Gelişmiş ince ayarlar (45 seçenek) — hepsi CSS değişkeni.
    ...advancedVars(settings),
    "--cn-bg-pattern-color": settings.backgroundPatternColor,
    "--cn-bg-texture-opacity": String(settings.backgroundTextureOpacity),
    "--cn-bg-dim": String(settings.backgroundDim),
    "--cn-bg-blur": `${settings.backgroundBlur}px`,
    "--cn-bg-brightness": `${settings.backgroundBrightness}%`,
    "--cn-bg-saturation": `${settings.backgroundSaturation}%`,
    "--cn-bg-kind": settings.backgroundKind,
    // Hareket / imleç
    "--cn-page-anim": settings.pageTransition,
    "--cn-transition": `${settings.transitionSpeed}s`,
    "--cn-tabpos": settings.tabPosition,
    "--cn-tab-style": settings.tabStyle,
    "--cn-glow": String(settings.glowStrength),
    "--cn-glow-color": settings.glowColor,
    "--cn-cursor-size": `${settings.cursorSize}px`,
    "--shadow-soft": `0 20px 44px -30px rgba(11, 32, 51, ${(0.55 * settings.shadowStrength).toFixed(2)})`,
    "--shadow-lift": `0 30px 64px -34px rgba(11, 32, 51, ${(0.6 * settings.shadowStrength).toFixed(2)})`,
  };
}

/** Seçili degrade duraklarını okur. */
export function gradientStops(id: string): [string, string, string] {
  return BACKGROUND_GRADIENTS.find((item) => item.id === id)?.stops ?? BACKGROUND_GRADIENTS[0].stops;
}

/** Arka plan katmanının CSS'i (gövde zemini). */
export function backgroundLayer(settings: AppearanceSettings): { color: string; image: string } {
  const kind = settings.backgroundKind;
  const stops = gradientStops(settings.backgroundGradient);
  const gradient = `linear-gradient(${settings.backgroundAngle}deg, ${stops[0]} 0%, ${stops[1]} 52%, ${stops[2]} 100%)`;
  const pattern = PATTERN_OPTIONS.find((item) => item.id === settings.backgroundPattern)?.css ?? "none";
  const patternLayer =
    settings.backgroundPattern === "none"
      ? []
      : [
          `linear-gradient(${rgba(settings.backgroundPatternColor, settings.backgroundPatternOpacity)}, ${rgba(settings.backgroundPatternColor, settings.backgroundPatternOpacity)})`,
          pattern.replace(/currentColor/g, settings.backgroundPatternColor),
        ];

  if (kind === "solid") return { color: settings.colorWindow, image: "none" };
  if (kind === "video") return { color: "#0b1520", image: "none" };
  if (kind === "pattern") {
    return { color: settings.colorWindow, image: patternLayer.join(", ") || "none" };
  }
  return { color: settings.colorWindow, image: [gradient, ...patternLayer].join(", ") };
}

/**
 * Galeri SVG imleçlerinin çizim boyunu `cursorSize` ile ölçekler. Tarayıcılar
 * `cursor` görsellerini yeniden boyutlandırmadığı için ölçü SVG'nin kendi
 * `width/height` değerine yazılır; yüklenen raster dosyalar özgün boyutunda kalır.
 */
function sizedCursorCss(css: string, size: number): string {
  const match = css.match(/^url\("(data:image\/svg\+xml[^"]+)"\)(.*)$/);
  if (!match) return css;
  const comma = match[1].indexOf(",");
  if (comma < 0) return css;
  try {
    const svg = decodeURIComponent(match[1].slice(comma + 1));
    const scaled = svg.replace(/width='\d+' height='\d+'/, `width='${size}' height='${size}'`);
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(scaled)}")${match[2]}`;
  } catch {
    return css;
  }
}

/** İmleç CSS'i: yüklenen dosya → özel adres → galeri sırasıyla kazanır. */
export function cursorCss(settings: AppearanceSettings): string {
  const safeUrl = (value: string) => value.trim().replace(/["\r\n]/g, "").slice(0, MAX_CURSOR_FILE_CHARS);
  if (settings.cursorFile && isCursorDataUrl(settings.cursorFile)) {
    return `url("${safeUrl(settings.cursorFile)}") 2 2, auto`;
  }
  if (settings.cursorUrl.trim()) return `url("${safeUrl(settings.cursorUrl)}") 2 2, auto`;
  const option = CURSOR_OPTIONS.find((item) => item.id === settings.cursorStyle);
  return option ? sizedCursorCss(option.css, settings.cursorSize) : "auto";
}

/** Metin gölgesi / parlama CSS'i. */
export function textShadowCss(settings: AppearanceSettings): string {
  const glow = rgba(settings.glowColor, settings.glowStrength * 0.6);
  switch (settings.textShadow) {
    case "soft":
      return "0 1px 2px rgba(11, 32, 51, 0.18)";
    case "hard":
      return "1px 1px 0 rgba(11, 32, 51, 0.35)";
    case "glow":
      return `0 0 8px ${glow}, 0 0 18px ${glow}`;
    default:
      return "none";
  }
}

/**
 * Geçiş ana kareleri. `applyAppearance` bunları tek bir `<style>` etiketine
 * yazar; sayfa geçişleri `main[data-page-anim]` üzerinde çalışır.
 */
export const TRANSITION_KEYFRAMES = PAGE_TRANSITIONS.filter((item) => item.id !== "none")
  .map((item) => `@keyframes cn-${item.id}-in { ${item.id === "blur-in" ? "from { opacity: 0; filter: blur(10px); }" : `from { opacity: 0; transform: ${
    ({
      fade: "none",
      "slide-up": "translateY(14px)",
      "slide-left": "translateX(-16px)",
      "zoom-in": "scale(.94)",
      "zoom-out": "scale(1.05)",
      flip: "rotateX(12deg)",
      rise: "translateY(38px)",
      swing: "rotate(-2deg)",
      drop: "translateY(-24px)",
      unfold: "scaleY(.86)",
    } as Record<string, string>)[item.id] ?? "none"
  }; }`} to { opacity: 1; transform: none; filter: none; } }`)
  .join("\n");

/** Kişiselleştirmeyi tamamlayan ek CSS (imleç, geçiş, özel CSS). */
export function appearanceExtraCss(settings: AppearanceSettings): string {
  const cursor = cursorCss(settings);
  const lines = [
    // Varsayılan "auto" iken hiçbir öğeyi zorlamayız; özel/galeri imleci
    // seçiliyse bağlantılar ve butonlar dâhil tüm arayüz aynı imleci kullanır.
    cursorRoleRules(settings.cursorRoles) || (cursor === "auto"
      ? `html, body { cursor: auto; }`
      : `html, body, *, a, button, input, textarea, select, [role="button"] { cursor: ${cursor} !important; }`),
    `main[data-page-anim="${settings.pageTransition}"] { animation: cn-${settings.pageTransition}-in var(--cn-transition) ease-out both; }`,
    `body { text-shadow: ${textShadowCss(settings)}; }`,
    // Sekme biçimi
    `[data-tab-style="square"] [data-tab] { border-radius: 2px !important; }`,
    `[data-tab-style="pill"] [data-tab] { border-radius: 999px !important; }`,
    // Sekme şeridi konumu (yerleşim `layout.tabBar` ile senkron)
    `[data-tabpos="bottom"] [data-tab-bar] { flex-direction: row; }`,
    `[data-tabpos="left"] [data-tab-bar], [data-tabpos="right"] [data-tab-bar] { flex-direction: column; align-items: stretch; }`,
    // Geçiş hızı tüm geçişlere uygulanır
    `[data-glass] { --cn-transition: ${settings.transitionSpeed}s; }`,
    TRANSITION_KEYFRAMES,
    // Gelişmiş ince ayarlar (hepsi CSS değişkenlerinden okunur).
    `button, [role="button"] { border-radius: var(--cn-button-radius, 8px); padding-left: max(var(--cn-button-padding, 10px), 0.5rem); padding-right: max(var(--cn-button-padding, 10px), 0.5rem); }`,
    `[data-address-bar], input, textarea, select { border-radius: var(--cn-input-radius, 12px); }`,
    `[data-tab] { border-radius: var(--cn-tab-radius, 10px); padding-left: var(--cn-tab-padding, 10px); padding-right: var(--cn-tab-padding, 10px); }`,
    `[data-tab-bar] { gap: var(--cn-tab-gap, 4px); }`,
    `[data-toolbar] [data-toolbar-icons] { gap: var(--cn-toolbar-gap, 4px); }`,
    `[data-glass] { border-radius: var(--cn-panel-radius, 16px); }`,
    `[data-sidebar-shell] { border-radius: var(--cn-sidebar-radius, 16px); overflow: hidden; opacity: var(--cn-sidebar-opacity, 1); }`,
    `[data-tab-bar] { opacity: var(--cn-tabbar-opacity, 1); }`,
    `[data-toolbar] { opacity: var(--cn-toolbar-opacity, 1); }`,
    `button:hover:not(:disabled) { transform: translateY(calc(-1 * var(--cn-hover-lift, 2px))); }`,
    `button:active:not(:disabled) { transform: scale(var(--cn-active-scale, 0.99)); }`,
    `[data-main-menu], [data-cobrowse-panel], [data-mobile-sheet] > div { box-shadow: 0 calc(var(--cn-popover-shadow-blur, 34px) * 0.5) var(--cn-popover-shadow-blur, 34px) rgba(11, 32, 51, var(--cn-popover-shadow-opacity, 0.55)); }`,
    `main[data-glass] { backdrop-filter: blur(calc(var(--cn-blur, 0px) + var(--cn-panel-blur, 0px))); -webkit-backdrop-filter: blur(calc(var(--cn-blur, 0px) + var(--cn-panel-blur, 0px))); }`,
    `[data-main-menu] { backdrop-filter: blur(var(--cn-menu-blur, 0px)); -webkit-backdrop-filter: blur(var(--cn-menu-blur, 0px)); }`,
    `[data-heading], h1, h2, h3 { font-weight: var(--cn-heading-weight, 500); letter-spacing: var(--cn-heading-tracking, -0.03em); }`,
    `p { margin-block: calc((var(--cn-paragraph-spacing, 1) - 1) * 0.5em); }`,
    `[data-participant], li { padding-block: calc((var(--cn-list-spacing, 0.4) - 0.4) * 0.25rem); }`,
    `::selection { background: var(--color-accent); opacity: var(--cn-selection-opacity, 0.18); }`,
    `a { text-decoration: var(--cn-link-underline, none); text-underline-offset: 2px; }`,
    `[data-tab-bar]::-webkit-scrollbar-thumb, .scroll-quiet::-webkit-scrollbar-thumb { border-radius: var(--cn-scrollbar-radius, 999px); }`,
    `main[data-page-anim] { animation-timing-function: var(--cn-transition-easing, ease-out); }`,
    `html { --cn-glow: var(--cn-glow-spread, 12px); --cn-cursor-blink: var(--cn-cursor-blink-rate, 1.6s); }`,
    ...[
      settings.vignette > 0
        ? `body::after { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; background: radial-gradient(120% 90% at 50% 50%, transparent 55%, rgba(4, 14, 26, ${settings.vignette}) 100%); }`
        : "",
      settings.noiseOpacity > 0
        ? `body::before { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: ${settings.noiseOpacity}; background-image: repeating-conic-gradient(#0b2033 0% 25%, #6f8ba6 0% 50%); background-size: 3px 3px; mix-blend-mode: overlay; }`
        : "",
    ].filter(Boolean),
  ];
  if (settings.customCss.trim()) lines.push(`/* kullanıcı CSS */\n${settings.customCss.trim()}`);
  return lines.join("\n");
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
  root.dataset.tabpos = settings.tabPosition;
  root.dataset.tabStyle = settings.tabStyle;
  root.dataset.bgKind = settings.backgroundKind;

  const soft = rgba(settings.colorContent, isDark(settings.colorWindow) ? 0.45 : 0.6);
  const layer = backgroundLayer(settings);
  const fallback = [
    `radial-gradient(1150px 640px at 10% -12%, ${soft}, transparent 62%)`,
    `radial-gradient(900px 560px at 94% -10%, ${rgba(settings.colorAccent, 0.16)}, transparent 60%)`,
    `linear-gradient(180deg, ${settings.colorWindow} 0%, ${mix(settings.colorWindow, "#000000", isDark(settings.colorWindow) ? 0.14 : 0.06)} 100%)`,
  ].join(", ");

  document.body.style.backgroundColor = layer.color;
  document.body.style.backgroundImage = layer.image === "none" ? fallback : layer.image;

  applyBackgroundMedia(settings);
  applyExtraStyle(settings);

  return vars;
}

/** Video arka plan katmanını yönetir (`<video id="cn-bg-video">`). */
function applyBackgroundMedia(settings: AppearanceSettings): void {
  const video = settings.backgroundKind === "video" ? settings.backgroundVideo.trim() : "";
  const existing = document.getElementById("cn-bg-video") as HTMLVideoElement | null;

  if (!video) {
    existing?.remove();
    return;
  }

  const element = existing ?? document.createElement("video");
  if (!existing) {
    element.id = "cn-bg-video";
    element.muted = true;
    element.loop = true;
    element.autoplay = true;
    element.playsInline = true;
    element.setAttribute("aria-hidden", "true");
    element.style.position = "fixed";
    element.style.inset = "0";
    element.style.zIndex = "-1";
    element.style.pointerEvents = "none";
    document.body.prepend(element);
  }

  element.style.objectFit = settings.backgroundFit === "contain" ? "contain" : "cover";
  element.style.filter = [
    `blur(${settings.backgroundBlur}px)`,
    `brightness(${settings.backgroundBrightness}%)`,
    `saturate(${settings.backgroundSaturation}%)`,
  ].join(" ");
  element.style.opacity = String(1 - settings.backgroundDim);

  if (element.getAttribute("src") !== video) {
    element.setAttribute("src", video);
    const playback = element.play();
    if (playback && typeof playback.catch === "function") playback.catch(() => {});
  }
}

/** İmleç / geçiş / özel CSS'i tek bir `<style>` etiketine yazar. */
function applyExtraStyle(settings: AppearanceSettings): void {
  const id = "cn-appearance-extra";
  let style = document.getElementById(id) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = id;
    document.head.appendChild(style);
  }
  style.textContent = appearanceExtraCss(settings);
}

/* ------------------------------------------------------------------ *
 * Seçenek sayısı (panelin başlığında gösterilir)
 * ------------------------------------------------------------------ */

/** Stüdyo sekmeleri. */
export type AppearanceTabId = "themes" | "type" | "background" | "ui";

export type AppearanceOption = {
  id: string;
  label: string;
  tab: AppearanceTabId;
};

export const APPEARANCE_TABS: { id: AppearanceTabId; label: string; icon: string; hint: string }[] = [
  { id: "themes", label: "Hazır Temalar", icon: "🎨", hint: "paketler · renkler" },
  { id: "type", label: "Tipografi ve Yazı Düzeni", icon: "🅰", hint: "20 font · aralık" },
  { id: "background", label: "Arka Plan ve Doku", icon: "🌄", hint: "video · degrade · desen" },
  { id: "ui", label: "Arayüz, İmleç ve Animasyon", icon: "🧭", hint: "sekme · imleç · hareket" },
];

const TYPE_SLIDERS: { id: string; label: string }[] = [
  { id: "fontSize", label: "Yazı boyutu" },
  { id: "fontWeight", label: "Yazı kalınlığı" },
  { id: "letterSpacing", label: "Harf aralığı" },
  { id: "lineHeight", label: "Satır yüksekliği" },
  { id: "headingScale", label: "Başlık ölçeği" },
  { id: "iconStroke", label: "İkon çizgisi" },
  { id: "glowStrength", label: "Parlama şiddeti" },
];

const UI_SLIDERS: { id: string; label: string }[] = [
  { id: "radius", label: "Köşe yuvarlaklığı" },
  { id: "borderWidth", label: "Kenarlık kalınlığı" },
  { id: "shadowStrength", label: "Gölge şiddeti" },
  { id: "blur", label: "Buzlu cam" },
  { id: "surfaceOpacity", label: "Saydamlık" },
  { id: "sidebarWidth", label: "Kenar çubuğu" },
  { id: "tabHeight", label: "Sekme yüksekliği" },
  { id: "addressBarHeight", label: "Adres çubuğu" },
  { id: "homeMaxWidth", label: "Ana sayfa genişliği" },
  { id: "iconSize", label: "İkon boyu" },
  { id: "focusRing", label: "Odak halkası" },
  { id: "scrollbarWidth", label: "Kaydırma çubuğu" },
  { id: "animationSpeed", label: "Animasyon hızı" },
  { id: "transitionSpeed", label: "Geçiş süresi" },
  { id: "cursorSize", label: "İmleç boyu" },
];

/** **Tüm** seçeneklerin kimlikleri — sayaç ve testler buradan okur. */
export const APPEARANCE_CATALOGUE: AppearanceOption[] = [
  ...THEME_PACKS.map<AppearanceOption>((pack) => ({
    id: `theme:${pack.id}`,
    label: pack.label,
    tab: "themes",
  })),
  ...(
    [
      ["window", "Pencere"],
      ["content", "İçerik"],
      ["activeTab", "Aktif sekme"],
      ["inactiveTab", "Pasif sekme"],
      ["addressBar", "Adres çubuğu"],
      ["text", "Metin"],
      ["textMuted", "İkincil metin"],
      ["accent", "Vurgu"],
      ["border", "Kenarlık"],
      ["scrollbar", "Kaydırma"],
    ] as [string, string][]
  ).map<AppearanceOption>(([id, label]) => ({ id: `color:${id}`, label, tab: "themes" })),

  ...FONT_OPTIONS.map<AppearanceOption>((font) => ({
    id: `type:font:${font.value}`,
    label: font.label,
    tab: "type",
  })),
  ...TYPE_SLIDERS.map<AppearanceOption>((item) => ({ id: `type:${item.id}`, label: item.label, tab: "type" })),
  ...(
    [
      ["upper", "BÜYÜK"],
      ["lower", "küçük"],
      ["none", "Normal"],
    ] as [string, string][]
  ).map<AppearanceOption>(([id, label]) => ({ id: `type:case:${id}`, label, tab: "type" })),
  ...(
    [
      ["left", "Sol"],
      ["center", "Orta"],
    ] as [string, string][]
  ).map<AppearanceOption>(([id, label]) => ({ id: `type:align:${id}`, label, tab: "type" })),
  ...(
    [
      ["none", "Gölgesiz"],
      ["soft", "Yumuşak"],
      ["glow", "Parlama"],
      ["hard", "Sert"],
    ] as [string, string][]
  ).map<AppearanceOption>(([id, label]) => ({ id: `type:shadow:${id}`, label, tab: "type" })),

  ...(
    [
      ["gradient", "Degrade"],
      ["pattern", "Desen"],
      ["video", "Video"],
      ["solid", "Düz"],
    ] as [string, string][]
  ).map<AppearanceOption>(([id, label]) => ({ id: `bg:kind:${id}`, label, tab: "background" })),
  ...BACKGROUND_GRADIENTS.map<AppearanceOption>((item) => ({
    id: `bg:gradient:${item.id}`,
    label: item.label,
    tab: "background",
  })),
  { id: "bg:angle", label: "Degrade açısı", tab: "background" },
  { id: "bg:video", label: "Video adresi (.mp4/.webm)", tab: "background" },
  ...(
    [
      ["cover", "Kapla"],
      ["contain", "Sığdır"],
      ["tile", "Döşe"],
    ] as [string, string][]
  ).map<AppearanceOption>(([id, label]) => ({ id: `bg:fit:${id}`, label, tab: "background" })),
  ...PATTERN_OPTIONS.map<AppearanceOption>((item) => ({
    id: `bg:pattern:${item.id}`,
    label: item.label,
    tab: "background",
  })),
  { id: "bg:patternScale", label: "Desen ölçeği", tab: "background" },
  { id: "bg:patternOpacity", label: "Desen saydamlığı", tab: "background" },
  { id: "bg:patternColor", label: "Desen rengi", tab: "background" },
  ...TEXTURE_OPTIONS.map<AppearanceOption>((item) => ({
    id: `bg:texture:${item.id}`,
    label: item.label,
    tab: "background",
  })),
  { id: "bg:textureOpacity", label: "Doku saydamlığı", tab: "background" },
  { id: "bg:dim", label: "Karartma", tab: "background" },
  { id: "bg:blur", label: "Arka plan bulanıklığı", tab: "background" },
  { id: "bg:brightness", label: "Parlaklık", tab: "background" },
  { id: "bg:saturation", label: "Doygunluk", tab: "background" },

  ...(
    [
      ["top", "Üst"],
      ["bottom", "Alt"],
      ["left", "Sol"],
      ["right", "Sağ"],
    ] as [string, string][]
  ).map<AppearanceOption>(([id, label]) => ({ id: `ui:tabpos:${id}`, label, tab: "ui" })),
  ...(
    [
      ["rounded", "Yuvarlak"],
      ["square", "Kare"],
      ["pill", "Kapsül"],
    ] as [string, string][]
  ).map<AppearanceOption>(([id, label]) => ({ id: `ui:tabstyle:${id}`, label, tab: "ui" })),
  ...PAGE_TRANSITIONS.map<AppearanceOption>((item) => ({
    id: `ui:transition:${item.id}`,
    label: item.label,
    tab: "ui",
  })),
  ...CURSOR_OPTIONS.map<AppearanceOption>((item) => ({
    id: `ui:cursor:${item.id}`,
    label: item.label,
    tab: "ui",
  })),
  { id: "ui:cursorUrl", label: "Özel imleç adresi", tab: "ui" },
  ...UI_SLIDERS.map<AppearanceOption>((item) => ({ id: `ui:${item.id}`, label: item.label, tab: "ui" })),
  { id: "ui:customCss", label: "Özel CSS", tab: "ui" },

  // Gelişmiş ince ayarlar (45 seçenek) — kayıttan üretilir.
  ...Object.entries(ADVANCED_SPECS).map<AppearanceOption>(([id, spec]) => ({
    id: `adv:${id}`,
    label: spec.label,
    tab: spec.tab,
  })),
];

/** Sekme başına seçenek sayısı. */
export const APPEARANCE_TAB_COUNTS: Record<AppearanceTabId, number> = {
  themes: APPEARANCE_CATALOGUE.filter((option) => option.tab === "themes").length,
  type: APPEARANCE_CATALOGUE.filter((option) => option.tab === "type").length,
  background: APPEARANCE_CATALOGUE.filter((option) => option.tab === "background").length,
  ui: APPEARANCE_CATALOGUE.filter((option) => option.tab === "ui").length,
};

/** Panelin başlığındaki toplam (**100'ün üzerinde**). */
export const APPEARANCE_OPTION_COUNT = APPEARANCE_CATALOGUE.length;

/** Panelde listelenen seçenek kimlikleri — testte sayı doğrulaması için. */
export const APPEARANCE_OPTIONS: string[] = APPEARANCE_CATALOGUE.map((option) => option.id);
