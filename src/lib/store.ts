/**
 * Eklenti mağazası yardımcıları.
 *
 * Panelin arama kutusuna yazılan **tek satır** girdi burada çözülür:
 *
 *  - boş → arama yok,
 *  - `https://…/x.user.js` → doğrudan kurulabilir adres,
 *  - GreasyFork **sayfa** adresi → kurulum adresine çevrilir
 *    (`/tr/scripts/1234-slug` → `/scripts/1234.user.js`),
 *  - OpenUserJS sayfası → `/install/<kullanıcı>/<ad>.user.js`,
 *  - GitHub blob adresi → `raw.githubusercontent.com` karşılığı,
 *  - düz metin → mağaza araması.
 *
 * Tauri motoru `.crx` (Chrome eklentisi) çalıştıramadığı için Chrome Web Store
 * yalnızca **bilgi/keşif** bağlantısıdır; kurulum akışı userscript'ler üzerinden
 * yürür. Bu dosya saf fonksiyonlardan oluşur (ağ yok), bu yüzden Node testleriyle
 * doğrulanabilir.
 */

/** GreasyFork'un Türkçe script dizini. */
export const GREASYFORK_HOME = "https://greasyfork.org/tr/scripts";
/** Chrome Web Store ana sayfası (keşif bağlantısı). */
export const CHROME_STORE_HOME = "https://chromewebstore.google.com/";
/** OpenUserJS ana sayfası. */
export const OPENUSERJS_HOME = "https://openuserjs.org/";

/** Arama kutusunun ipucu metni. */
export const STORE_SEARCH_PLACEHOLDER = "GreasyFork & Açık Eklenti Mağazasında Ara";

/** GreasyFork arama adresi (dizin sayfasında `?q=`). */
export function greasyforkSearchUrl(query: string): string {
  const clean = query.trim();
  if (!clean) return GREASYFORK_HOME;
  return `${GREASYFORK_HOME}?q=${encodeURIComponent(clean)}`;
}

/** Metin bir HTTP(S) adresi mi? */
export function isHttpUrl(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim());
}

/** Kurulabilir bir betik dosyası adresi mi? (`.user.js` / `.js`) */
export function isScriptFileUrl(url: string): boolean {
  if (!isHttpUrl(url)) return false;
  try {
    const path = new URL(url.trim()).pathname.toLowerCase();
    return path.endsWith(".user.js") || path.endsWith(".js");
  } catch {
    return false;
  }
}

/** GreasyFork script sayfasındaki sayısal kimliği bulur. */
export function greasyforkScriptId(url: string): string | null {
  const match = url.trim().match(/^https?:\/\/(?:www\.)?greasyfork\.org\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?scripts\/(\d+)(?:[-/?#]|$)/i);
  return match ? match[1] : null;
}

/** OpenUserJS script sayfasını kurulum adresine çevirir. */
export function openUserJsInstallUrl(url: string): string | null {
  const match = url
    .trim()
    .match(/^https?:\/\/(?:www\.)?openuserjs\.org\/scripts\/([^/]+)\/([^/?#]+)/i);
  if (!match) return null;
  return `${OPENUSERJS_HOME}install/${match[1]}/${match[2]}.user.js`;
}

/** GitHub blob adresini ham içerik adresine çevirir. */
export function githubRawUrl(url: string): string | null {
  const match = url
    .trim()
    .match(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i);
  if (!match) return null;
  return `https://raw.githubusercontent.com/${match[1]}/${match[2]}/${match[3]}/${match[4]}`;
}

/**
 * Kullanıcının yapıştırdığı adresi **kurulabilir** adrese çevirir.
 *
 * Sayfa adresi verilirse betiğin kaynak adresi döner; zaten betik dosyası
 * verildiyse aynen kullanılır. Metin adres değilse `null` (o zaman arama yapılır).
 */
export function installUrlFromInput(input: string): string | null {
  const text = input.trim();
  if (!isHttpUrl(text)) return null;

  // Sayfa adresleri önce kurulum adresine çevrilir: GitHub "blob" adresi de
  // `.user.js` ile bitse bile doğrudan çalıştırılamaz, ham içerik gerekir.
  const greasyfork = greasyforkScriptId(text);
  if (greasyfork) return `https://greasyfork.org/scripts/${greasyfork}.user.js`;

  const openUserJs = openUserJsInstallUrl(text);
  if (openUserJs) return openUserJs;

  const github = githubRawUrl(text);
  if (github) return github;

  if (isScriptFileUrl(text)) return text;

  return null;
}

/** Kurulum adresinden gösterilecek ad tahmini (`/scripts/1234-Ad.user.js` → `Ad`). */
export function nameFromInstallUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const file = decodeURIComponent(parsed.pathname.split("/").filter(Boolean).pop() ?? "");
    return file.replace(/\.user\.js$|\.js$/i, "").replace(/[-_]+/g, " ").trim() || parsed.hostname;
  } catch {
    return "Userscript";
  }
}

/** Kurulum sayısını kısa biçimde yazar (1234 → "1,2 bin", 1_500_000 → "1,5 Mn"). */
export function formatInstalls(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "yeni";
  if (value < 1000) return String(Math.round(value));
  const thousands = value / 1000;
  if (thousands < 1000) return `${thousands.toFixed(thousands < 10 ? 1 : 0).replace(".", ",")} bin`;
  const millions = thousands / 1000;
  return `${millions.toFixed(millions < 10 ? 1 : 0).replace(".", ",")} Mn`;
}

/** Mağaza sonuçlarını arayüzde gruplamak için tür etiketi. */
export function storeSourceLabel(url: string): string {
  if (/greasyfork\.org/i.test(url)) return "GreasyFork";
  if (/openuserjs\.org/i.test(url)) return "OpenUserJS";
  if (/github\.com|raw\.githubusercontent\.com/i.test(url)) return "GitHub";
  return "Açık kaynak";
}
