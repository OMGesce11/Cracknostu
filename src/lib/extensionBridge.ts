/**
 * Chrome Web Store ↔ GreasyFork köprüsü.
 *
 * Cracknostu `.crx` çalıştıramaz; ama kullanıcının Chrome Web Store'da
 * gezdiği eklentinin **aynı işi yapan açık kaynak userscript'i** GreasyFork
 * üzerinde neredeyse her zaman vardır. Bu dosya o köprüyü kurar:
 *
 *  1. **Sayfayı tanır** (`bridgeTarget`): Chrome Web Store eklenti sayfası,
 *     GreasyFork script sayfası veya doğrudan `.user.js` adresi.
 *  2. **Kimliği çözer** (`chromeStoreTarget`): CWS eklenti kimliği (`a…p`, 32
 *     karakter) → bilinen eşdeğer adı ve arama sorgusu; bilinmeyen eklentilerde
 *     adres içindeki okunabilir slug kullanılır.
 *  3. **En iyi sonucu seçer** (`pickBestHit`): GreasyFork sonuçları arasından
 *     ad/kurulum sayısına göre puanlama yapar; alakasız sonucu kurmaz.
 *  4. **Hazır kartlar** (`POPULAR_CARDS`): en çok aranan eklentilerin tek tıkla
 *     kurulabilir karşılıkları.
 *
 * Dosya saf fonksiyonlardan oluşur (ağ yok) → Node testleriyle doğrulanabilir.
 */
import { greasyforkScriptId, installUrlFromInput, nameFromInstallUrl } from "./store";

/** Chrome Web Store eklenti kimliği: 32 karakter, yalnızca a–p. */
export const EXTENSION_ID_PATTERN = /^[a-p]{32}$/;

/** Chrome Web Store adresleri (yeni ve eski alan adı). */
const STORE_URL = /^https?:\/\/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)\//i;

/** Bilinen Chrome eklentileri → GreasyFork arama karşılığı. */
export type KnownExtension = {
  /** Chrome Web Store kimliği. */
  id: string;
  name: string;
  /** GreasyFork'ta aranacak metin. */
  query: string;
};

export const KNOWN_EXTENSIONS: KnownExtension[] = [
  { id: "cjpalhdlnbpafiamejdnhcphjbkeiagm", name: "uBlock Origin", query: "uBlock" },
  { id: "eimadpbcbfnmbkopoojfekhnkhdbieeh", name: "Dark Reader", query: "Dark Reader" },
  { id: "mnjggcdmjocbbbhaepdhchncahnbgone", name: "SponsorBlock", query: "SponsorBlock" },
  { id: "gebbhagfogifgggkldgodflihdfflgdh", name: "Return YouTube Dislike", query: "Return YouTube Dislike" },
  { id: "aapbdbdomjkkjkaonfhkkikfgjllcleb", name: "Google Translate", query: "Google Translate" },
  { id: "nffaoalbilbmmfgbnbgppjihopabppdk", name: "Video Speed Controller", query: "Video Speed Controller" },
];

/** Tek tıkla kurulabilir hazır kart. */
export type PopularCard = {
  id: string;
  name: string;
  /** GreasyFork araması. */
  query: string;
  description: string;
  /** Raf etiketi (Gizlilik / Görünüm / Video / Araçlar). */
  tag: string;
  /** Varsa Chrome Web Store karşılığı. */
  chromeId?: string;
};

/** Eklenti Merkezi'ndeki “popüler eklentiler” kartları. */
export const POPULAR_CARDS: PopularCard[] = [
  {
    id: "ublock",
    name: "uBlock Reklam Engelleyici",
    query: "uBlock",
    description: "Reklam ve izleyicileri engeller",
    tag: "Gizlilik",
    chromeId: "cjpalhdlnbpafiamejdnhcphjbkeiagm",
  },
  {
    id: "dark-reader",
    name: "Dark Reader",
    query: "Dark Reader",
    description: "Her siteye akıllı gece modu",
    tag: "Görünüm",
    chromeId: "eimadpbcbfnmbkopoojfekhnkhdbieeh",
  },
  {
    id: "sponsorblock",
    name: "SponsorBlock",
    query: "SponsorBlock",
    description: "YouTube sponsor bölümlerini atlar",
    tag: "Video",
    chromeId: "mnjggcdmjocbbbhaepdhchncahnbgone",
  },
  {
    id: "ryd",
    name: "Return YouTube Dislike",
    query: "Return YouTube Dislike",
    description: "YouTube beğenmeme sayısını geri getirir",
    tag: "Video",
    chromeId: "gebbhagfogifgggkldgodflihdfflgdh",
  },
  {
    id: "translate",
    name: "Sayfa Çevirici",
    query: "Google Translate",
    description: "Sayfayı tek tıkla Türkçeye çevirir",
    tag: "Araçlar",
    chromeId: "aapbdbdomjkkjkaonfhkkikfgjllcleb",
  },
  {
    id: "video-speed",
    name: "Video Hızlandırıcı",
    query: "Video Speed Controller",
    description: "Tüm videoları hızlandırır",
    tag: "Video",
    chromeId: "nffaoalbilbmmfgbnbgppjihopabppdk",
  },
  {
    id: "dark-scrollbar",
    name: "Karanlık Kaydırma Çubuğu",
    query: "dark scrollbar",
    description: "Kaydırma çubuğunu koyu temaya çevirir",
    tag: "Görünüm",
  },
  {
    id: "enhancer-youtube",
    name: "Enhancer for YouTube",
    query: "Enhancer for YouTube",
    description: "Oynatıcı ve sayfa düzenini zenginleştirir",
    tag: "Video",
  },
];

/** Açık bir betik sayfasından gelen doğrudan kurulum hedefi. */
export type UserscriptTarget = {
  kind: "userscript";
  /** Kurulacak betiğin görünen adı. */
  name: string;
  /** Doğrudan `.user.js` adresi. */
  installUrl: string;
  /** “Bu sayfadaki eklenti” satırında gösterilen kaynak. */
  label: string;
};

/** Chrome Web Store eklentisi: eşdeğeri GreasyFork'ta aranır. */
export type ChromeStoreTarget = {
  kind: "chromestore";
  /** Eklentinin adı (biliniyorsa gerçek ad, değilse slug). */
  name: string;
  /** GreasyFork'ta aranacak sorgu. */
  query: string;
  /** Chrome Web Store kimliği veya slug. */
  id: string;
  label: string;
};

/** Sayfadan algılanan kurulum hedefi. */
export type BridgeTarget = UserscriptTarget | ChromeStoreTarget;

/** `ublock-origin` → `ublock origin` (okunabilir ad). */
export function humanizeSlug(slug: string): string {
  const clean = decodeURIComponent(slug ?? "")
    .replace(/\.(crx|user\.js|js)$/i, "")
    .replace(/[-_+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Adresteki Chrome eklenti kimliğini bulur. */
export function chromeExtensionId(url: string): string | null {
  const match = url.trim().match(/\/([a-p]{32})(?:[/?#]|$)/i);
  return match ? match[1].toLowerCase() : null;
}

/** Bilinen eşdeğeri bulur (kimlik → kayıt). */
export function knownExtension(id: string): KnownExtension | null {
  return KNOWN_EXTENSIONS.find((item) => item.id === id) ?? null;
}

/**
 * Chrome Web Store eklenti adresini kurulum hedefine çevirir.
 *
 * Mağaza ana sayfası, koleksiyon ve arama sayfalarında `null` döner —
 * orada kurulacak tek bir eklenti yoktur.
 */
export function chromeStoreTarget(url: string): ChromeStoreTarget | null {
  if (!STORE_URL.test(url.trim())) return null;

  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  // Yeni alan adı: /detail/<slug>/<id>
  // Eski alan adı: /webstore/detail/<slug>/<id> → "detail" indeksi kayar.
  const detailIndex = segments.indexOf("detail");
  if (detailIndex === -1) return null;

  const id = chromeExtensionId(url);
  const slugSegment = segments[detailIndex + 1];
  const slug = slugSegment && !EXTENSION_ID_PATTERN.test(slugSegment) ? slugSegment : "";
  if (!id && !slug) return null;

  const known = id ? knownExtension(id) : null;
  const guess = humanizeSlug(slug);
  const name = known?.name ?? (guess || (id ? id.slice(0, 8) : "Chrome eklentisi"));
  const query = known?.query ?? (guess || name);

  return {
    kind: "chromestore",
    id: id ?? slug,
    name,
    query,
    label: `Chrome Web Store · ${name}`,
  };
}

/**
 * Açık sayfadan kurulum hedefi çıkarır.
 *
 * GreasyFork/OpenUserJS/GitHub/.js adresleri doğrudan kurulabilir;
 * Chrome Web Store'da ise eşdeğer userscript aranır.
 */
export function bridgeTarget(url: string): BridgeTarget | null {
  const text = (url ?? "").trim();
  if (!text) return null;

  const installUrl = installUrlFromInput(text);
  if (installUrl) {
    const greasyfork = greasyforkScriptId(text);
    const name = nameFromInstallUrl(installUrl);
    return {
      kind: "userscript",
      name,
      installUrl,
      label: greasyfork ? `GreasyFork · ${name}` : `Betik · ${name}`,
    };
  }

  return chromeStoreTarget(text);
}

/** Panodaki metin bir Chrome Web Store adresi mi? (yapıştırma yolu) */
export function chromeStoreInput(input: string): ChromeStoreTarget | null {
  const text = (input ?? "").trim();
  if (!text) return null;
  if (!STORE_URL.test(text)) return null;
  return chromeStoreTarget(text);
}

type ScorableHit = { name: string; installs: number; description?: string };

/**
 * GreasyFork sonuçları arasından hedefe en yakın betiği seçer.
 *
 * Puanlama: ad benzerliği (sorgu birebir geçerse +24, her ortak kelime +9),
 * açıklamada geçen kelimeler (+3), kurulum sayısı (log10 × 4, en çok +16).
 * Yeterli puan yoksa `null` — **alakasız bir betik kurulmaz**.
 */
export function pickBestHit<T extends ScorableHit>(hits: T[], target: { name: string; query: string }): T | null {
  if (!hits || hits.length === 0) return null;

  const query = target.query.trim().toLowerCase();
  const tokens = `${target.name} ${target.query}`
    .toLowerCase()
    .split(/[^a-z0-9ğüşıöç]+/)
    .filter((token) => token.length >= 3);

  let best: T | null = null;
  let bestScore = 0;

  for (const hit of hits) {
    const name = (hit.name ?? "").toLowerCase();
    const description = (hit.description ?? "").toLowerCase();
    let score = 0;
    // Ad eşleşmesi **zorunlu**: yalnızca çok kurulmuş olması yetmez, aksi
    // hâlde “Kedi videoları” gibi alakasız bir betik kurulurdu.
    let named = false;

    if (query && name.includes(query)) {
      score += 24;
      named = true;
    }
    for (const token of tokens) {
      if (name.includes(token)) {
        score += 9;
        named = true;
      } else if (description.includes(token)) {
        score += 3;
      }
    }
    score += Math.min(16, Math.log10(Math.max(1, hit.installs || 1)) * 4);

    if (named && score > bestScore) {
      bestScore = score;
      best = hit;
    }
  }

  return best;
}

/** Paneldeki düğme metni. */
export function bridgeActionLabel(target: BridgeTarget): string {
  return target.kind === "userscript"
    ? "Bu Sayfadaki Betiği Cracknostu'ya Kur"
    : "Bu Sayfadaki Eklentiyi Cracknostu'ya Kur";
}

/** Kısa açıklama satırı (panelde eklentinin altında). */
export function bridgeDetail(target: BridgeTarget): string {
  return target.kind === "userscript"
    ? "Betik doğrudan kurulur ve etkinleştirilir"
    : `GreasyFork'ta “${target.query}” karşılığı aranıp kurulacak`;
}

/* ------------------------------------------------------------------ *
 * Sayfa üstü “Eklenti Köprüsü” şeridi
 * ------------------------------------------------------------------ */

/** Şeridin başlığı (⚡ simgesiyle). */
export const BRIDGE_STRIP_TITLE = "Cracknostu Eklenti Köprüsü";

/** Şeritte gösterilecek metinler. */
export type BridgeStrip = {
  /** Şeridin kimliği: aynı hedef için iki kez gösterilmez. */
  key: string;
  title: string;
  /** Eklentinin adı (şeritte kalın gösterilir). */
  name: string;
  detail: string;
  action: string;
};

/**
 * Şerit kimliği.
 *
 * Kurulum hedefi değiştiğinde (başka bir eklenti sayfası) şerit yeniden
 * görünür; aynı sayfada kapatılan şerit bir daha açılmaz.
 */
export function bridgeKey(target: BridgeTarget | null): string {
  if (!target) return "";
  return target.kind === "chromestore" ? `store:${target.id}` : `script:${target.installUrl}`;
}

/**
 * Şerit metinlerini üretir.
 *
 * Chrome Web Store eklentisi → açık kaynak (GreasyFork) karşılığı aranır.
 * GreasyFork/`.user.js` sayfası → betik doğrudan kurulur.
 */
export function bridgeStrip(target: BridgeTarget): BridgeStrip {
  const name = target.name.trim() || "Bu eklenti";
  return {
    key: bridgeKey(target),
    title: BRIDGE_STRIP_TITLE,
    name,
    detail:
      target.kind === "chromestore"
        ? `“${name}” eklentisinin açık kaynak sürümünü tek tıkla kur`
        : `“${name}” betiğini doğrudan Cracknostu'ya kur`,
    action: target.kind === "chromestore" ? "Açık kaynak sürümünü kur" : "Betiği kur",
  };
}
