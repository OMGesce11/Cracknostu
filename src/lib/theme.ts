/**
 * Canlı tema.
 *
 * Kullanıcı yalnızca üç rengi seçer: arka plan, kutu (yüzey) ve vurgu.
 * Kalan tüm tonlar (içerik zemini, rozet, çizgi, ikincil metin, gölge) bu üç
 * renkten türetilir; böylece palet her zaman kendi içinde tutarlı kalır.
 */

export type ThemeColors = {
  background: string;
  surface: string;
  accent: string;
};

export const DEFAULT_THEME: ThemeColors = {
  background: "#9EC5EC",
  surface: "#DDF0FF",
  accent: "#1F5EA8",
};

export type ThemePreset = {
  id: string;
  label: string;
  colors: ThemeColors;
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "sky",
    label: "Gök mavisi",
    colors: DEFAULT_THEME,
  },
  {
    id: "sea",
    label: "Deniz",
    colors: { background: "#8FC4C4", surface: "#DFF4F2", accent: "#146C6C" },
  },
  {
    id: "slate",
    label: "Gece",
    colors: { background: "#24344A", surface: "#33475F", accent: "#7FB2E8" },
  },
  {
    id: "sand",
    label: "Kum",
    colors: { background: "#E4CBA6", surface: "#F7EDDC", accent: "#8A5A22" },
  },
  {
    id: "lilac",
    label: "Lila",
    colors: { background: "#C3B8E8", surface: "#EDE8FB", accent: "#5B3FA8" },
  },
];

type Rgb = { r: number; g: number; b: number };

function parseHex(hex: string): Rgb {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  return {
    r: Number.parseInt(full.slice(0, 2), 16) || 0,
    g: Number.parseInt(full.slice(2, 4), 16) || 0,
    b: Number.parseInt(full.slice(4, 6), 16) || 0,
  };
}

function toHex({ r, g, b }: Rgb): string {
  const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** İki rengi `t` oranında karıştırır (0 = a, 1 = b). */
export function mix(a: string, b: string, t: number): string {
  const left = parseHex(a);
  const right = parseHex(b);
  return toHex({
    r: left.r + (right.r - left.r) * t,
    g: left.g + (right.g - left.g) * t,
    b: left.b + (right.b - left.b) * t,
  });
}

function luminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  const channel = (value: number) => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function isDark(hex: string): boolean {
  return luminance(hex) < 0.4;
}

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export type ThemeVars = {
  canvas: string;
  content: string;
  surface: string;
  panel: string;
  badge: string;
  line: string;
  ink: string;
  inkmuted: string;
  accent: string;
  accentSoft: string;
  navy: string;
};

const HEX_PATTERN = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Kayıtlı temayı doğrular; eksik/bozuk alanlar varsayılana döner. */
export function normalizeTheme(input: unknown): ThemeColors {
  const raw = (input ?? {}) as Partial<ThemeColors>;
  const pick = (value: unknown, fallback: string) =>
    typeof value === "string" && HEX_PATTERN.test(value.trim()) ? value.trim() : fallback;

  return {
    background: pick(raw.background, DEFAULT_THEME.background),
    surface: pick(raw.surface, DEFAULT_THEME.surface),
    accent: pick(raw.accent, DEFAULT_THEME.accent),
  };
}

/** Seçilen üç renkten tüm arayüz tonlarını üretir. */
export function deriveTheme(theme: ThemeColors): ThemeVars {
  const background = theme.background || DEFAULT_THEME.background;
  const surface = theme.surface || DEFAULT_THEME.surface;
  const accent = theme.accent || DEFAULT_THEME.accent;
  const dark = isDark(background);

  const ink = dark ? "#EDF4FF" : "#0F2942";
  const inkmuted = dark ? mix(ink, background, 0.42) : "#2C5075";

  return {
    canvas: background,
    content: mix(background, dark ? "#000000" : "#FFFFFF", dark ? 0.06 : 0.14),
    surface,
    panel: surface,
    badge: mix(background, surface, 0.55),
    line: mix(background, ink, 0.22),
    ink,
    inkmuted,
    accent,
    accentSoft: mix(accent, surface, 0.78),
    navy: mix(background, "#000000", dark ? 0.35 : 0.78),
  };
}

/** Temayı CSS değişkenleri olarak köke yazar; tüm arayüz anında güncellenir. */
export function applyTheme(theme: ThemeColors): ThemeVars {
  const vars = deriveTheme(theme);
  if (typeof document === "undefined") return vars;

  const root = document.documentElement;
  root.style.setProperty("--color-canvas", vars.canvas);
  root.style.setProperty("--color-content", vars.content);
  root.style.setProperty("--color-surface", vars.surface);
  root.style.setProperty("--color-panel", vars.panel);
  root.style.setProperty("--color-badge", vars.badge);
  root.style.setProperty("--color-line", vars.line);
  root.style.setProperty("--color-ink", vars.ink);
  root.style.setProperty("--color-inkmuted", vars.inkmuted);
  root.style.setProperty("--color-accent", vars.accent);
  root.style.setProperty("--color-accent-soft", vars.accentSoft);
  root.style.setProperty("--color-navy", vars.navy);
  root.style.setProperty("--tw-ring-offset-color", vars.canvas);
  root.style.colorScheme = isDark(vars.canvas) ? "dark" : "light";

  const soft = isDark(vars.canvas) ? rgba(vars.content, 0.5) : rgba(vars.content, 0.7);
  document.body.style.backgroundColor = vars.canvas;
  document.body.style.backgroundImage = [
    `radial-gradient(1150px 640px at 10% -12%, ${soft}, transparent 62%)`,
    `radial-gradient(900px 560px at 94% -10%, ${rgba(vars.badge, 0.4)}, transparent 60%)`,
    `radial-gradient(900px 620px at 100% 112%, ${rgba(vars.accent, 0.14)}, transparent 62%)`,
    `linear-gradient(180deg, ${vars.canvas} 0%, ${mix(vars.canvas, "#000000", isDark(vars.canvas) ? 0.12 : 0.05)} 100%)`,
  ].join(", ");

  return vars;
}
