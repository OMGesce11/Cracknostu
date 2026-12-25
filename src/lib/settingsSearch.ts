/**
 * Ayarlar sayfası modeli — kategoriler, ayar kayıtları ve **canlı arama**.
 *
 * Chrome/Brave "Ayarlarda arayın" davranışı: yazılan her karakter, ayar
 * başlıkları + açıklamaları + anahtar kelimeleri içinde aranır; eşleşen
 * satırlar kalır, eşleşmeyen kategoriler gizlenir ve eşleşen parça
 * **vurgulanır** (`highlightParts`).
 *
 * Bu modül saf tutulur (React yok): sayfa ve testler aynı listeyi kullanır,
 * böylece arayüzde görünen her ayarın aramada bulunabildiği doğrulanabilir.
 */

export type SettingsSectionId =
  | "start"
  | "appearance"
  | "shields"
  | "privacy"
  | "search"
  | "extensions"
  | "vault"
  | "downloads"
  | "system"
  | "reset"
  | "about";

export const SETTINGS_SECTIONS: {
  id: SettingsSectionId;
  label: string;
  /** Lucide simge adı (sayfa tarafından çözülür). */
  icon: string;
  hint: string;
}[] = [
  { id: "start", label: "Başlayın", icon: "rocket", hint: "Arama motoru ve giriş ekranı" },
  { id: "appearance", label: "Görünüm & Kişiselleştirme", icon: "palette", hint: "157 seçenek, temalar" },
  { id: "shields", label: "Kalkanlar", icon: "shield", hint: "İzleyici ve çerez engeli" },
  { id: "privacy", label: "Gizlilik & Gizli Dil", icon: "lock", hint: "Mühür, AES-256-GCM, DoH" },
  { id: "search", label: "Arama Motoru", icon: "search", hint: "Google, DuckDuckGo, Bing, Brave, Ecosia ve diğerleri" },
  { id: "extensions", label: "Uzantılar", icon: "puzzle", hint: "Kurulum, raptiye, .crx" },
  { id: "vault", label: "Şifreler & Çevrimdışı Kasa", icon: "key", hint: "Kayıtlar ve kasa" },
  { id: "downloads", label: "İndirilenler", icon: "download", hint: "Dosyalar ve kayıtlar" },
  { id: "system", label: "Sistem & Performans", icon: "gauge", hint: "RAM modu, Turbo, ağ" },
  { id: "reset", label: "Ayarları Sıfırla", icon: "rotate", hint: "Görünüm ve tercihleri sıfırla" },
  { id: "about", label: "Cracknostu Hakkında", icon: "info", hint: "Sürüm, motor ve güncellemeler" },
];

export type SettingsEntry = {
  /** Satırın DOM kimliği: `data-setting="…"`. */
  id: string;
  section: SettingsSectionId;
  title: string;
  description: string;
  /** Aranabilir ek kelimeler (Türkçe + İngilizce). */
  keywords?: string[];
};

/**
 * Sayfadaki **tüm** ayar satırları. Yeni bir satır eklenirse buraya da
 * eklenmeli; testte sayfa ile liste karşılaştırılır.
 */
export const SETTINGS_ENTRIES: SettingsEntry[] = [
  // Başlayın
  {
    id: "engine",
    section: "start",
    title: "Arama motoru",
    description: "Adres çubuğuna yazılan kelimelerin aranacağı motor.",
    keywords: ["google", "duckduckgo", "bing", "arama", "search engine"],
  },
  {
    id: "language",
    section: "start",
    title: "Arayüz dili",
    description: "25 dünya dilinden birini seç; arayüz anında değişir ve bu cihazda saklanır.",
    keywords: ["dil", "language", "i18n", "çeviri", "translation", "locale"],
  },
  {
    id: "home-shortcuts",
    section: "start",
    title: "Ana sayfada kısayollar",
    description: "Sık kullanılan siteleri giriş ekranında göster.",
    keywords: ["ana sayfa", "home", "kısayol", "shortcuts"],
  },
  {
    id: "home-clock",
    section: "start",
    title: "Ana sayfada saat",
    description: "Giriş ekranındaki canlı saati göster.",
    keywords: ["saat", "clock", "zaman"],
  },
  {
    id: "home-search",
    section: "start",
    title: "Ana sayfada arama kutusu",
    description: "Giriş ekranında büyük arama alanı.",
    keywords: ["arama kutusu", "search box", "giriş"],
  },
  {
    id: "tab-bar",
    section: "start",
    title: "Sekme şeridi konumu",
    description: "Sekmeleri üstte, altta, solda veya sağda göster.",
    keywords: ["sekme", "tab bar", "yerleşim", "layout"],
  },
  {
    id: "sidebar",
    section: "start",
    title: "Kenar çubuğu",
    description: "Kenar çubuğunu solda, sağda, otomatik veya gizli tut.",
    keywords: ["kenar çubuğu", "sidebar", "gizle"],
  },

  // Görünüm
  {
    id: "appearance-studio",
    section: "appearance",
    title: "Tema ve kişiselleştirme stüdyosu",
    description: "26 tema paketi, 20 font, arka plan, imleç ve animasyon: 157 seçenek.",
    keywords: ["tema", "theme", "renk", "font", "arka plan", "imleç", "animasyon"],
  },
  {
    id: "toolbar-position",
    section: "appearance",
    title: "Araç çubuğu konumu",
    description: "Adres çubuğunu üstte veya altta göster.",
    keywords: ["araç çubuğu", "toolbar", "adres"],
  },
  {
    id: "merge-windows",
    section: "appearance",
    title: "Pencereleri birleştir",
    description: "Ayrı pencerelerdeki sekmeleri tek pencerede topla.",
    keywords: ["pencere", "birleştir", "merge windows"],
  },

  // Kalkanlar
  {
    id: "block-trackers",
    section: "shields",
    title: "İzleyici ve reklam engelleme",
    description: "Bilinen izleme alan adlarına yapılan istekleri engelle.",
    keywords: ["izleyici", "reklam", "tracker", "adblock", "kalkan"],
  },
  {
    id: "block-cookies",
    section: "shields",
    title: "Üçüncü taraf çerezler",
    description: "Siteler arası takibi azaltmak için üçüncü taraf çerezleri engelle.",
    keywords: ["çerez", "cookie", "takip", "tracking"],
  },
  {
    id: "shield-sites",
    section: "shields",
    title: "Site bazlı kalkan kuralları",
    description: "Site kalkanını duraklat, element zapper kurallarını yönet.",
    keywords: ["kalkan", "site", "zapper", "duraklat"],
  },

  // Gizlilik
  {
    id: "seal",
    section: "privacy",
    title: "Gizli dil şifrelemesi (mühür)",
    description: "AES-256-GCM, cihaza bağlı anahtar, ana parola ve kilitleme.",
    keywords: ["şifre", "mühür", "aes", "gcm", "ana parola", "kilitle", "seal"],
  },
  {
    id: "doh",
    section: "privacy",
    title: "Şifreli DNS (DoH)",
    description: "DNS sorgularını şifreli sunucu üzerinden yap.",
    keywords: ["dns", "doh", "cloudflare", "şifreli"],
  },
  {
    id: "search-hints",
    section: "privacy",
    title: "Arama önerileri gönderme",
    description: "Açıkken yazdığınız hiçbir karakter arama motoruna iletilmez.",
    keywords: ["öneri", "suggest", "gizlilik", "telemetri"],
  },
  {
    id: "clear-data",
    section: "privacy",
    title: "Tarama verilerini temizle",
    description: "Geçmiş, çerez, önbellek ve kasa kayıtlarını seçerek sil.",
    keywords: ["temizle", "clear", "geçmiş", "çerez", "önbellek"],
  },

  // Arama motoru
  {
    id: "search-engine",
    section: "search",
    title: "Varsayılan arama motoru",
    description: "Google, DuckDuckGo, Bing, Brave, Ecosia ve diğerleri.",
    keywords: ["arama motoru", "engine", "google", "duckduckgo", "bing", "brave", "ecosia", "startpage", "qwant", "yahoo", "yandex", "mojeek"],
  },
  {
    id: "search-engine-home",
    section: "search",
    title: "Arama motoru ana sayfası",
    description: "Yeni sekmede açılan başlangıç adresi.",
    keywords: ["ana sayfa", "home", "başlangıç"],
  },

  // Uzantılar
  {
    id: "extensions-list",
    section: "extensions",
    title: "Kurulu uzantılar",
    description: "Chrome uzantıları, raptiye, aç/kapat, kaldır.",
    keywords: ["uzantı", "eklenti", "extension", "crx", "raptiye", "pin"],
  },
  {
    id: "extensions-load",
    section: "extensions",
    title: "Uzantı yükle",
    description: "Mağaza bağlantısı, .crx dosyası veya açılmış klasör.",
    keywords: ["yükle", "load", "crx", "klasör", "mağaza", "store"],
  },

  // Kasa
  {
    id: "passwords",
    section: "vault",
    title: "Kayıtlı şifreler",
    description: "Şifreli yerel kasada tutulan giriş bilgileri.",
    keywords: ["şifre", "password", "kasa", "giriş"],
  },
  {
    id: "vault-pages",
    section: "vault",
    title: "Çevrimdışı kasa",
    description: "Kaydedilen sayfaları çevrimdışı aç.",
    keywords: ["kasa", "vault", "çevrimdışı", "offline", "arşiv"],
  },

  // İndirilenler
  {
    id: "downloads-list",
    section: "downloads",
    title: "İndirme geçmişi",
    description: "İndirilen dosyaları görüntüle ve temizle.",
    keywords: ["indirme", "download", "dosya", "geçmiş"],
  },
  {
    id: "downloads-save",
    section: "downloads",
    title: "Sayfayı kasaya kaydet",
    description: "Açık sayfayı çevrimdışı kasa kaydı olarak sakla.",
    keywords: ["kaydet", "save", "pdf", "kasa"],
  },

  // Sistem
  {
    id: "memory-mode",
    section: "system",
    title: "RAM modu",
    description: "Tasarruf, dengeli veya maksimum hız; arka plan uyku eşiği.",
    keywords: ["ram", "bellek", "memory", "tasarruf", "performans", "uyku"],
  },
  {
    id: "turbo",
    section: "system",
    title: "Turbo ve otomatik kurtarma",
    description: "Ağ hızlandırma, ağır varlıkları engelleme, bağlantı kurtarma.",
    keywords: ["turbo", "hız", "ağ", "kurtarma", "önbellek"],
  },
  {
    id: "turbo-probe",
    section: "system",
    title: "Bağlantıyı sına",
    description: "Gecikme ve hız ölçümü yap.",
    keywords: ["test", "hız testi", "gecikme", "ping"],
  },

  // Sıfırla
  {
    id: "reset-appearance",
    section: "reset",
    title: "Görünümü varsayılana sıfırla",
    description: "Tema, renk ve tipografi ayarlarını geri al.",
    keywords: ["sıfırla", "reset", "görünüm", "tema"],
  },
  {
    id: "reset-all",
    section: "reset",
    title: "Tüm ayarları sıfırla",
    description: "Tercihleri fabrika değerlerine döndür (sekmeler kapanmaz).",
    keywords: ["sıfırla", "reset", "fabrika", "tümü"],
  },

  // Hakkında
  {
    id: "about-updates",
    section: "about",
    title: "Güncellemeleri Denetle",
    description: "GitHub Releases üzerinden yeni sürümü veya yenilenen paketi denetle ve indir.",
    keywords: ["güncelleme", "güncellemeler", "update", "sürüm", "indir", "apk", "hakkında"],
  },
  {
    id: "about-version",
    section: "about",
    title: "Cracknostu sürümü",
    description: "Uygulama, Chromium motoru ve Electron sürümleri.",
    keywords: ["sürüm", "version", "chromium", "electron", "hakkında", "about"],
  },
  {
    id: "about-links",
    section: "about",
    title: "Dahili sayfalar",
    description: "cracknostu:// adreslerinin tam listesi ve klavye kısayolları.",
    keywords: ["adres", "internal", "kısayol", "shortcut", "cracknostu://"],
  },
];

/** Sorguyu sadeleştirir (küçük harf, kırpılmış, tek boşluk). */
export function normalizeQuery(query: string): string {
  return String(query || "")
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/\s+/g, " ");
}

function haystack(entry: SettingsEntry): string {
  return [entry.title, entry.description, ...(entry.keywords ?? [])]
    .join(" ")
    .toLocaleLowerCase("tr-TR");
}

export type SettingsSearchResult = {
  query: string;
  /** Sorgu boşsa `null` (tümü görünür). */
  matches: Set<string> | null;
  /** Eşleşen ayar sayısı. */
  count: number;
  /** Gösterilecek kategoriler (sıra korunur). */
  sections: SettingsSectionId[];
  /** Kategoriye göre eşleşen ayar kimlikleri. */
  bySection: Map<SettingsSectionId, string[]>;
};

/**
 * Ayar araması.
 *
 * Her kelime ayrı ayrı aranır ve **hepsi** eşleşmelidir (VE mantığı), böylece
 * "ram modu" gibi çok kelimeli aramalar daralır.
 */
export function searchSettings(query: string): SettingsSearchResult {
  const normalized = normalizeQuery(query);
  const bySection = new Map<SettingsSectionId, string[]>();

  if (!normalized) {
    for (const section of SETTINGS_SECTIONS) {
      bySection.set(
        section.id,
        SETTINGS_ENTRIES.filter((entry) => entry.section === section.id).map((entry) => entry.id),
      );
    }
    return {
      query: "",
      matches: null,
      count: SETTINGS_ENTRIES.length,
      sections: SETTINGS_SECTIONS.map((section) => section.id),
      bySection,
    };
  }

  const terms = normalized.split(" ");
  const matches = new Set<string>();

  for (const entry of SETTINGS_ENTRIES) {
    const text = haystack(entry);
    if (terms.every((term) => text.includes(term))) {
      matches.add(entry.id);
      const list = bySection.get(entry.section) ?? [];
      list.push(entry.id);
      bySection.set(entry.section, list);
    }
  }

  return {
    query: normalized,
    matches,
    count: matches.size,
    sections: SETTINGS_SECTIONS.filter((section) => (bySection.get(section.id) ?? []).length > 0).map(
      (section) => section.id,
    ),
    bySection,
  };
}

export type HighlightPart = { text: string; match: boolean };

/**
 * Metni sorguya göre parçalara ayırır (`<mark>` için).
 *
 * Türkçe küçük/büyük harf eşlemesi (`İ`/`i`) `toLocaleLowerCase("tr-TR")` ile
 * yapılır; parçalar **orijinal** metinden kesilir, böylece büyük harfler korunur.
 */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const source = String(text ?? "");
  const normalized = normalizeQuery(query);
  if (!source || !normalized) return source ? [{ text: source, match: false }] : [];

  const hay = source.toLocaleLowerCase("tr-TR");
  const terms = Array.from(new Set(normalized.split(" ").filter(Boolean))).sort(
    (a, b) => b.length - a.length,
  );

  const ranges: [number, number][] = [];
  for (const term of terms) {
    let from = 0;
    while (from <= hay.length - term.length) {
      const at = hay.indexOf(term, from);
      if (at === -1) break;
      ranges.push([at, at + term.length]);
      from = at + term.length;
    }
  }
  if (ranges.length === 0) return [{ text: source, match: false }];

  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }

  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) parts.push({ text: source.slice(cursor, start), match: false });
    parts.push({ text: source.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < source.length) parts.push({ text: source.slice(cursor), match: false });
  return parts;
}

/** Kategori etiketi. */
export function sectionLabel(id: SettingsSectionId): string {
  return SETTINGS_SECTIONS.find((section) => section.id === id)?.label ?? id;
}
