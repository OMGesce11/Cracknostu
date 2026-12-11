"use strict";

/**
 * Standart tarayıcı klavye kısayolları — **saf** eşleme tablosu.
 *
 * Kısayollar hem arayüz odaktayken (React `keydown`) hem de bir sayfa
 * (`WebContentsView`) odaktayken çalışır. İkinci durumda tuş olayı sayfada
 * doğar; `electron/lib/tabs.cjs` her sekmenin `before-input-event` olayını
 * dinler, eylemi bu modülle çözer ve arayüze `shortcut` olayı olarak yollar:
 *
 * ```
 *  sayfa odakta → before-input-event → shortcutAction(input) → "new-tab"
 *    → emit("shortcut", { action }) → arayüz eylemi çalıştırır
 * ```
 *
 * Tablo Chromium/Brave ile aynıdır. Sıra önemlidir: `Ctrl+Shift+T`,
 * `Ctrl+T`'den **önce** denenir.
 */

/** @typedef {{key: string, ctrl?: boolean, shift?: boolean, alt?: boolean}} KeyInput */

/**
 * Kısayol tablosu (belgelenmiş sıra).
 * @type {{action: string, keys: string, label: string}[]}
 */
const SHORTCUTS = [
  { action: "new-tab", keys: "Ctrl+T", label: "Yeni sekme" },
  { action: "close-tab", keys: "Ctrl+W", label: "Sekmeyi kapat" },
  { action: "reopen-tab", keys: "Ctrl+Shift+T", label: "Son kapatılan sekmeyi aç" },
  { action: "next-tab", keys: "Ctrl+Tab", label: "Sonraki sekme" },
  { action: "prev-tab", keys: "Ctrl+Shift+Tab", label: "Önceki sekme" },
  { action: "tab-1", keys: "Ctrl+1", label: "1. sekmeye git" },
  { action: "tab-2", keys: "Ctrl+2", label: "2. sekmeye git" },
  { action: "tab-3", keys: "Ctrl+3", label: "3. sekmeye git" },
  { action: "tab-4", keys: "Ctrl+4", label: "4. sekmeye git" },
  { action: "tab-5", keys: "Ctrl+5", label: "5. sekmeye git" },
  { action: "tab-6", keys: "Ctrl+6", label: "6. sekmeye git" },
  { action: "tab-7", keys: "Ctrl+7", label: "7. sekmeye git" },
  { action: "tab-8", keys: "Ctrl+8", label: "8. sekmeye git" },
  { action: "tab-last", keys: "Ctrl+9", label: "Son sekmeye git" },
  { action: "focus-address", keys: "Ctrl+L / Alt+D", label: "Adres çubuğuna odaklan" },
  { action: "reload", keys: "Ctrl+R / F5", label: "Yenile" },
  { action: "hard-reload", keys: "Ctrl+Shift+R", label: "Önbelleği atlayarak yenile" },
  { action: "back", keys: "Alt+Sol", label: "Geri" },
  { action: "forward", keys: "Alt+Sağ", label: "İleri" },
  { action: "find", keys: "Ctrl+F", label: "Sayfada bul" },
  { action: "history", keys: "Ctrl+H", label: "Geçmiş" },
  { action: "downloads", keys: "Ctrl+J", label: "İndirilenler" },
  { action: "bookmark", keys: "Ctrl+D", label: "Yer imlerine ekle / kaldır" },
  { action: "bookmarks-bar", keys: "Ctrl+Shift+B", label: "Yer imleri çubuğunu aç/kapat" },
  { action: "zoom-in", keys: "Ctrl++", label: "Yakınlaştır" },
  { action: "zoom-out", keys: "Ctrl+-", label: "Uzaklaştır" },
  { action: "zoom-reset", keys: "Ctrl+0", label: "Yakınlaştırmayı sıfırla" },
  { action: "fullscreen", keys: "F11", label: "Tam ekran" },
  { action: "tor-window", keys: "Alt+Shift+N", label: "Tor ile yeni özel pencere" },
];

/** Eylem kimlikleri (arayüz aynı adları kullanır). */
const ACTIONS = SHORTCUTS.map((entry) => entry.action);

/** Tablo kimliğinden etiket (arayüz kısayol rehberi için). */
function labelFor(action) {
  return SHORTCUTS.find((entry) => entry.action === action)?.label ?? action;
}

/**
 * Tuş girdisini eyleme çevirir.
 *
 * @param {KeyInput & {type?: string}} input `before-input-event` girdisi
 *   (`{ key, control, shift, alt, meta, type }`) ya da React `KeyboardEvent`.
 * @param {{platform?: string}} [options] `darwin` için `metaKey` de Ctrl sayılır.
 * @returns {string|null} eylem kimliği ya da `null`
 */
function shortcutAction(input, options = {}) {
  if (!input || typeof input.key !== "string") return null;
  // Tuş bırakma/yinelenen olaylar ayrı işlenmez (basış başına bir eylem).
  if (input.type && input.type !== "keyDown" && input.type !== "keydown") return null;

  const platform = options.platform || process.platform;
  const ctrl = Boolean(input.control || input.ctrlKey || (platform === "darwin" && input.meta));
  const shift = Boolean(input.shift || input.shiftKey);
  const alt = Boolean(input.alt || input.altKey);
  const raw = String(input.key);
  const key = raw.toLowerCase();
  /** Sayısal/düzen farklarını tek biçime indirir (Türkçe klavye dâhil). */
  const plusKey = key === "+" || key === "=";
  const minusKey = key === "-" || key === "_";

  if (key === "f11" && !ctrl && !alt) return "fullscreen";
  if (key === "f5") return shift ? "hard-reload" : "reload";

  if (alt && key === "arrowleft") return "back";
  if (alt && key === "arrowright") return "forward";
  if (alt && !ctrl && key === "d") return "focus-address";
  // Brave tarzı: Alt+Shift+N → bağımsız Tor özel penceresi.
  if (alt && shift && !ctrl && key === "n") return "tor-window";

  if (!ctrl) return null;

  if (key === "tab") return shift ? "prev-tab" : "next-tab";
  if (plusKey) return "zoom-in";
  if (minusKey) return "zoom-out";
  if (key === "0") return "zoom-reset";

  if (/^[1-9]$/.test(key)) return key === "9" ? "tab-last" : `tab-${key}`;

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

module.exports = { SHORTCUTS, ACTIONS, shortcutAction, labelFor };
