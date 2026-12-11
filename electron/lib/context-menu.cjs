"use strict";

/**
 * Sağ tık menüsü — **tüm web sayfaları** için ortak, modern bağlam menüsü.
 *
 * Chromium'un varsayılan (İngilizce, kırpılmış) menüsü yerine Chrome/Brave
 * düzeninde Türkçe bir menü kurulur:
 *
 * ```
 *  ┌─ bağlantı ──────────────────┐   ┌─ görsel ────────────────────┐
 *  │ Bağlantıyı Yeni Sekmede Aç  │   │ Resmi Yeni Sekmede Aç       │
 *  │ Bağlantı Adresini Kopyala   │   │ Resmi Farklı Kaydet         │
 *  └─────────────────────────────┘   │ Resim Adresini Kopyala      │
 *  ┌─ seçili metin ──────────────┐   └─────────────────────────────┘
 *  │ Kopyala                     │
 *  │ Seçili Arama Motorunda Ara  │   ┌─ genel ─────────────────────┐
 *  │ Gizli Dil ile Şifrele       │   │ Geri / İleri / Yenile       │
 *  └─────────────────────────────┘   │ Sayfayı Farklı Kaydet       │
 *                                    │ Çevrimdışı Kasa'ya Kaydet   │
 *                                    │ Canlı Web Stüdyosu'nda …    │
 *                                    │ Sayfa Kaynağını Görüntüle   │
 *                                    │ Öğeyi İncele                │
 *                                    └─────────────────────────────┘
 * ```
 *
 * Modül **saf** bir şablon üreticisi (`buildMenuTemplate`) ile Electron
 * bağlayıcısını (`installContextMenu`) ayırır; saf kısım düz Node testleriyle
 * doğrulanır (Electron çalıştırmadan etiket/sıra kontrolü).
 */

/** Menü öğesi kimlikleri → kullanıcıya görünen **birebir** Türkçe etiketler. */
const LABELS = {
  "open-link": "Bağlantıyı Yeni Sekmede Aç",
  "copy-link": "Bağlantı Adresini Kopyala",
  "open-image": "Resmi Yeni Sekmede Aç",
  "save-image": "Resmi Farklı Kaydet",
  "copy-image": "Resim Adresini Kopyala",
  "copy-text": "Kopyala",
  "search-text": "Seçili Arama Motorunda Ara",
  "seal-text": "Gizli Dil ile Şifrele",
  back: "Geri",
  forward: "İleri",
  reload: "Yenile",
  "save-page": "Sayfayı Farklı Kaydet",
  "vault-save": "Çevrimdışı Kasa'ya Kaydet",
  editor: "Canlı Web Stüdyosu'nda Düzenle",
  "view-source": "Sayfa Kaynağını Görüntüle",
  inspect: "Öğeyi İncele",
};

/** Genel bölüm sırası (bağlantı/metin/görsel bölümlerinden sonra gelir). */
const GENERAL_ORDER = [
  "back",
  "forward",
  "reload",
  "|",
  "save-page",
  "vault-save",
  "editor",
  "|",
  "view-source",
  "inspect",
];

/** Seçili metin bölümü. */
const TEXT_ORDER = ["copy-text", "search-text", "seal-text"];

/** Bağlantı bölümü. */
const LINK_ORDER = ["open-link", "copy-link"];

/** Görsel bölümü. */
const IMAGE_ORDER = ["open-image", "save-image", "copy-image"];

/** Boş metin/URL temizliği. */
function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

function item(id, enabled = true) {
  return { id, label: LABELS[id], enabled: Boolean(enabled) };
}

/**
 * `ContextMenuParams` → menü şablonu (kimlik + etiket + etkinlik).
 *
 * `menuItems` **saf** veri döndürür: `{ id, label, enabled }` ya da
 * `{ type: "separator" }`. Electron `Menu` nesnesi burada üretilmez.
 *
 * @param {object} params `webContents.on('context-menu')` parametreleri.
 * @param {{ canGoBack?: boolean, canGoForward?: boolean, hasVault?: boolean }} [state]
 */
function buildMenuTemplate(params = {}, state = {}) {
  const link = text(params.linkURL);
  const image = text(params.srcURL);
  const selection = text(params.selectionText);

  const sections = [];
  if (link) sections.push(LINK_ORDER.map((id) => item(id)));
  if (image) sections.push(IMAGE_ORDER.map((id) => item(id)));
  if (selection) sections.push(TEXT_ORDER.map((id) => item(id)));

  const general = GENERAL_ORDER.map((id) => {
    if (id === "|") return { type: "separator" };
    if (id === "back") return item(id, state.canGoBack !== false);
    if (id === "forward") return item(id, state.canGoForward !== false);
    return item(id, true);
  });
  sections.push(general);

  // Bölümler arasına ayırıcı; art arda gelen ayırıcılar tekilleştirilir.
  const template = [];
  for (const section of sections) {
    if (template.length) template.push({ type: "separator" });
    for (const entry of section) {
      if (entry.type === "separator" && template[template.length - 1]?.type === "separator") continue;
      template.push(entry);
    }
  }
  while (template.length && template[template.length - 1].type === "separator") template.pop();
  return template;
}

/**
 * Şablona gerçek `click` işleyicilerini ekler.
 *
 * @param {object} params
 * @param {Record<string, (params: object) => void>} actions
 * @param {object} [state]
 * @returns {{ id?: string, label?: string, enabled?: boolean, type?: string, click?: () => void }[]}
 */
function buildClickableTemplate(params = {}, actions = {}, state = {}) {
  return buildMenuTemplate(params, state).map((entry) => {
    if (entry.type === "separator") return { type: "separator" };
    const run = actions[entry.id];
    const clickable = entry.enabled && typeof run === "function";
    return {
      id: entry.id,
      label: entry.label,
      enabled: clickable,
      ...(clickable ? { click: () => run(params) } : {}),
    };
  });
}

/**
 * Menüyü bir `webContents`'e bağlar.
 *
 * @param {Electron.WebContents} contents Sekmenin `webContents`'i.
 * @param {object} options
 * @param {Record<string, Function>} options.actions Menü kimliği → işleyici.
 * @param {() => object} [options.state] Geri/ileri etkinliği için canlı durum.
 * @param {(params: object) => Electron.MenuItem[]} [options.extra] Uzantı
 *   menüleri (`chrome.contextMenus`).
 * @param {Electron.BrowserWindow|Electron.BaseWindow} [options.window] Menünün
 *   açılacağı pencere.
 * @param {object} options.menu `electron.Menu` (testlerde sahte).
 * @returns {() => void} Dinleyiciyi kaldırır.
 */
function installContextMenu(contents, { actions = {}, state = () => ({}), extra = null, window = null, menu }) {
  if (!contents || typeof contents.on !== "function" || !menu) return () => {};
  const onMenu = (_event, params) => {
    try {
      const live = typeof state === "function" ? state() || {} : state;
      const template = buildClickableTemplate(params, actions, live);
      if (typeof extra === "function") {
        let additional = [];
        try {
          additional = extra(params) || [];
        } catch {
          additional = [];
        }
        if (additional.length) {
          if (template.length && template[template.length - 1]?.type !== "separator") {
            template.push({ type: "separator" });
          }
          template.push(...additional);
        }
      }
      if (!template.some((entry) => entry.label)) return;
      const built = menu.buildFromTemplate(template);
      built.popup({ window: window || undefined });
    } catch (error) {
      console.warn("Sağ tık menüsü açılamadı:", error?.message || error);
    }
  };
  contents.on("context-menu", onMenu);
  return () => {
    try {
      contents.removeListener("context-menu", onMenu);
    } catch {
      /* sekme kapanmış olabilir */
    }
  };
}

module.exports = {
  LABELS,
  buildMenuTemplate,
  buildClickableTemplate,
  installContextMenu,
};
