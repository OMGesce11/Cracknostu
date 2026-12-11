/**
 * Standart tarayıcı klavye kısayolları — **arayüz tarafı**.
 *
 * Aynı tablo iki yerde çalışır:
 *
 *  1. **Arayüz odaktayken** — React `keydown` olayı bu modülle eyleme çevrilir.
 *  2. **Sayfa odaktayken** — tuş olayı sayfada doğar, Electron ana süreci
 *     (`electron/lib/shortcuts.cjs`, aynı eşleme) `before-input-event` ile
 *     yakalar ve arayüze `shortcut` olayı olarak yollar.
 *
 * Böylece `Ctrl+T`, `Ctrl+W`, `Ctrl+Tab`, `Ctrl+1…9`, `Ctrl+L`, `Ctrl+R`,
 * `Alt+←/→`, `Ctrl+F`, `Ctrl+H`, `Ctrl+J`, `Ctrl+D`, yakınlaştırma ve `F11`
 * **her iki odak durumunda** da çalışır. Eylem kimlikleri iki tarafta aynıdır.
 */

export type ShortcutAction =
  | "new-tab"
  | "close-tab"
  | "reopen-tab"
  | "next-tab"
  | "prev-tab"
  | "tab-1"
  | "tab-2"
  | "tab-3"
  | "tab-4"
  | "tab-5"
  | "tab-6"
  | "tab-7"
  | "tab-8"
  | "tab-last"
  | "focus-address"
  | "reload"
  | "hard-reload"
  | "back"
  | "forward"
  | "find"
  | "history"
  | "downloads"
  | "bookmark"
  | "bookmarks-bar"
  | "zoom-in"
  | "zoom-out"
  | "zoom-reset"
  | "fullscreen"
  /** Alt+Shift+N: bağımsız, izole Tor özel penceresi. */
  | "tor-window";

/** Belgelenmiş kısayol tablosu (Ayarlar → Hakkında’da listelenir). */
export const SHORTCUTS: { keys: string; label: string; action: ShortcutAction }[] = [
  { keys: "Ctrl+T", label: "Yeni sekme", action: "new-tab" },
  { keys: "Ctrl+W", label: "Sekmeyi kapat", action: "close-tab" },
  { keys: "Ctrl+Shift+T", label: "Son kapatılan sekmeyi aç", action: "reopen-tab" },
  { keys: "Ctrl+Tab", label: "Sonraki sekme", action: "next-tab" },
  { keys: "Ctrl+Shift+Tab", label: "Önceki sekme", action: "prev-tab" },
  { keys: "Ctrl+1…8", label: "Sıradaki sekmeye git", action: "tab-1" },
  { keys: "Ctrl+9", label: "Son sekmeye git", action: "tab-last" },
  { keys: "Ctrl+L / Alt+D", label: "Adres çubuğuna odaklan", action: "focus-address" },
  { keys: "Ctrl+R / F5", label: "Yenile", action: "reload" },
  { keys: "Ctrl+Shift+R", label: "Önbelleksiz yenile", action: "hard-reload" },
  { keys: "Alt+←", label: "Geri", action: "back" },
  { keys: "Alt+→", label: "İleri", action: "forward" },
  { keys: "Ctrl+F", label: "Sayfada bul", action: "find" },
  { keys: "Ctrl+H", label: "Geçmiş (cracknostu://history)", action: "history" },
  { keys: "Ctrl+J", label: "İndirilenler (cracknostu://downloads)", action: "downloads" },
  { keys: "Ctrl+D", label: "Yer imlerine ekle / kaldır", action: "bookmark" },
  { keys: "Ctrl+Shift+B", label: "Yer imleri çubuğu", action: "bookmarks-bar" },
  { keys: "Ctrl++", label: "Yakınlaştır", action: "zoom-in" },
  { keys: "Ctrl+-", label: "Uzaklaştır", action: "zoom-out" },
  { keys: "Ctrl+0", label: "Yakınlaştırmayı sıfırla", action: "zoom-reset" },
  { keys: "F11", label: "Tam ekran", action: "fullscreen" },
  { keys: "Alt+Shift+N", label: "Tor ile yeni özel pencere", action: "tor-window" },
];

type KeyLike = {
  key?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  type?: string;
};

/**
 * Tuş olayını eyleme çevirir (Electron tarafıyla **birebir** aynı tablo).
 *
 * @param event React `KeyboardEvent` / `window` `KeyboardEvent`.
 * @param platform `darwin` için `metaKey` de Ctrl sayılır.
 */
export function shortcutAction(
  event: KeyLike,
  platform: string = typeof navigator === "undefined" ? "linux" : navigator.platform,
): ShortcutAction | null {
  if (!event || typeof event.key !== "string") return null;
  if (event.type && event.type !== "keydown" && event.type !== "keyDown") return null;

  const mac = /mac/i.test(platform);
  const ctrl = Boolean(event.ctrlKey || (mac && event.metaKey));
  const shift = Boolean(event.shiftKey);
  const alt = Boolean(event.altKey);
  const key = event.key.toLowerCase();

  if (key === "f11" && !ctrl && !alt) return "fullscreen";
  if (key === "f5") return shift ? "hard-reload" : "reload";

  if (alt && key === "arrowleft") return "back";
  if (alt && key === "arrowright") return "forward";
  if (alt && !ctrl && key === "d") return "focus-address";
  // Brave tarzı: Alt+Shift+N → bağımsız Tor özel penceresi.
  if (alt && shift && !ctrl && key === "n") return "tor-window";

  if (!ctrl) return null;

  if (key === "tab") return shift ? "prev-tab" : "next-tab";
  if (key === "+" || key === "=") return "zoom-in";
  if (key === "-" || key === "_") return "zoom-out";
  if (key === "0") return "zoom-reset";

  if (/^[1-9]$/.test(key)) return key === "9" ? "tab-last" : (`tab-${key}` as ShortcutAction);

  if (shift) {
    if (key === "t") return "reopen-tab";
    if (key === "r") return "hard-reload";
    if (key === "b") return "bookmarks-bar";
  }

  switch (key) {
    case "t":
      return "new-tab";
    case "w":
      return "close-tab";
    case "l":
      return "focus-address";
    case "r":
      return "reload";
    case "f":
      return "find";
    case "h":
      return "history";
    case "j":
      return "downloads";
    case "d":
      return "bookmark";
    default:
      return null;
  }
}

/** Sekme numarası eyleminden 0 tabanlı dizin (9 → `null` = son sekme). */
export function tabIndexForAction(action: ShortcutAction): number | null {
  const match = /^tab-([1-8])$/.exec(action);
  return match ? Number(match[1]) - 1 : null;
}

/** Sonraki/önceki sekme hedefi (döngüsel). */
export function cycleIndex(current: number, total: number, direction: 1 | -1): number {
  if (total <= 0) return 0;
  return (current + direction + total) % total;
}

/**
 * Uygulamaya özel (standart olmayan) kısayollar — tabloda yer almaz.
 * Arayüz bunları standart eşlemeden **önce** işler.
 */
export function customShortcut(event: KeyLike): string | null {
  const ctrl = Boolean(event.ctrlKey || event.metaKey);
  const shift = Boolean(event.shiftKey);
  const key = String(event.key || "").toLowerCase();
  if (!ctrl) return null;
  if (shift && key === "x") return "zapper";
  if (shift && key === "p") return "editor";
  if (shift && key === "d") return "pdf";
  if (shift && key === "e") return "split";
  if (shift && key === "delete") return "clear";
  if (shift && key === "n") return "private-window";
  if (key === "b") return "bookmarks";
  if (key === "n") return "new-window";
  if (key === "p") return "print";
  return null;
}
