/** Yerleşim (modular layout) tipleri ve varsayılanları. */

export type TabBarPosition = "top" | "bottom" | "left" | "right";
export type ToolbarPosition = "top" | "bottom";
export type SidebarPosition = "left" | "right" | "hidden";
export type HomeItemId = "clock" | "search" | "shortcuts";

export type HomeConfig = {
  clock: boolean;
  search: boolean;
  shortcuts: boolean;
  /** Ana sayfa öğelerinin dikey sırası. */
  order: HomeItemId[];
};

export type LayoutConfig = {
  tabBar: TabBarPosition;
  toolbar: ToolbarPosition;
  sidebar: SidebarPosition;
  home: HomeConfig;
};

export const HOME_ITEMS: { id: HomeItemId; label: string }[] = [
  { id: "clock", label: "Saat" },
  { id: "search", label: "Arama" },
  { id: "shortcuts", label: "Kısayollar" },
];

export const DEFAULT_LAYOUT: LayoutConfig = {
  tabBar: "top",
  toolbar: "top",
  sidebar: "left",
  home: {
    clock: true,
    search: true,
    shortcuts: true,
    order: ["clock", "search", "shortcuts"],
  },
};

export const TAB_BAR_OPTIONS: { value: TabBarPosition; label: string }[] = [
  { value: "top", label: "Üst" },
  { value: "bottom", label: "Alt" },
  { value: "left", label: "Sol" },
  { value: "right", label: "Sağ" },
];

export const TOOLBAR_OPTIONS: { value: ToolbarPosition; label: string }[] = [
  { value: "top", label: "Üst" },
  { value: "bottom", label: "Alt" },
];

export const SIDEBAR_OPTIONS: { value: SidebarPosition; label: string }[] = [
  { value: "left", label: "Sol" },
  { value: "right", label: "Sağ" },
  { value: "hidden", label: "Gizli" },
];

const TAB_BAR_VALUES: TabBarPosition[] = ["top", "bottom", "left", "right"];
const TOOLBAR_VALUES: ToolbarPosition[] = ["top", "bottom"];
const SIDEBAR_VALUES: SidebarPosition[] = ["left", "right", "hidden"];
const HOME_ORDER_VALUES: HomeItemId[] = ["clock", "search", "shortcuts"];

/** Bozuk/eski kayıtları güvenli varsayılana tamamlar. */
export function normalizeLayout(input: unknown): LayoutConfig {
  const raw = (input ?? {}) as Partial<LayoutConfig>;
  const home = (raw.home ?? {}) as Partial<HomeConfig>;

  const order = Array.isArray(home.order)
    ? home.order.filter((item): item is HomeItemId => HOME_ORDER_VALUES.includes(item))
    : [];
  for (const item of HOME_ORDER_VALUES) {
    if (!order.includes(item)) order.push(item);
  }

  return {
    tabBar: TAB_BAR_VALUES.includes(raw.tabBar as TabBarPosition)
      ? (raw.tabBar as TabBarPosition)
      : DEFAULT_LAYOUT.tabBar,
    toolbar: TOOLBAR_VALUES.includes(raw.toolbar as ToolbarPosition)
      ? (raw.toolbar as ToolbarPosition)
      : DEFAULT_LAYOUT.toolbar,
    sidebar: SIDEBAR_VALUES.includes(raw.sidebar as SidebarPosition)
      ? (raw.sidebar as SidebarPosition)
      : DEFAULT_LAYOUT.sidebar,
    home: {
      clock: home.clock !== false,
      search: home.search !== false,
      shortcuts: home.shortcuts !== false,
      order,
    },
  };
}

export function isVerticalTabBar(position: TabBarPosition): boolean {
  return position === "left" || position === "right";
}
