/**
 * Chrome MV3 platform yardımcıları — davranış testi.
 *
 * Electron/Chromium süreci bu ortamda başlatılamadığı için gerçek pencere
 * açılmaz; ancak ana süreç ile ön yüklemenin paylaştığı URL, OAuth geri
 * dönüşü, yer imi ağacı ve offscreen yol doğrulaması doğrudan çalıştırılır.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const platform = require("../electron/lib/chrome-platform.cjs");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);
const id = "abcdefghijklmnopabcdefghijklmnop";
const other = "ponmlkjihgfedcbaponmlkjihgfedcba";

/* ---------------- Kimlik ---------------- */

check(
  "kimlik: chromiumapp.org geri dönüşü token'ı ayrıştırır",
  (() => {
    const result = platform.identityCallback(id, `https://${id}.chromiumapp.org/#access_token=tok123&expires_in=3600&state=s1`);
    return result?.token === "tok123" && result?.state === "s1" && result?.expiresIn === 3600;
  })(),
);
check(
  "kimlik: code/state sorgu parametrelerinden okunur",
  (() => {
    const result = platform.identityCallback(id, `https://${id}.chromiumapp.org/?code=c1&state=s2`);
    return result?.code === "c1" && result?.state === "s2";
  })(),
);
check(
  "kimlik: başka uzantının geri dönüşü reddedilir",
  platform.identityCallback(id, `https://${other}.chromiumapp.org/#access_token=x`) === null &&
    platform.identityCallback(id, "https://example.com/#access_token=x") === null &&
    platform.identityCallback("kisa", `https://${id}.chromiumapp.org/#access_token=x`) === null,
);
check(
  "kimlik: OAuth hata alanları korunur",
  (() => {
    const result = platform.identityCallback(id, `https://${id}.chromiumapp.org/#error=access_denied&error_description=red`);
    return result?.error === "access_denied" && result?.errorDescription === "red";
  })(),
);
check(
  "kimlik: auth URL'si response_type=token ve benzersiz kapsam taşır",
  (() => {
    const url = new URL(platform.buildAuthUrl({ extensionId: id, clientId: "client-1", scopes: ["a", "a", "b"], interactive: true }));
    return (
      url.origin === "https://accounts.google.com" &&
      url.searchParams.get("client_id") === "client-1" &&
      url.searchParams.get("response_type") === "token" &&
      url.searchParams.get("scope") === "a b" &&
      url.searchParams.get("redirect_uri") === `https://${id}.chromiumapp.org/` &&
      url.searchParams.get("prompt") === "select_account"
    );
  })(),
);
check(
  "kimlik: client_id yoksa anlaşılır hata",
  (() => {
    try {
      platform.buildAuthUrl({ extensionId: id, clientId: "" });
      return false;
    } catch (error) {
      return /client_id/.test(error.message);
    }
  })(),
);

/* ---------------- Yer imleri ---------------- */

const records = [
  { code: "b1", at: "2026-01-02T03:04:05.000Z", data: JSON.stringify({ url: "https://ornek.test/a", title: "Örnek A", parentId: "1" }) },
  { code: "b2", at: "2026-01-03T03:04:05.000Z", data: JSON.stringify({ url: "https://ornek.test/b", title: "Örnek B", parentId: "2" }) },
  { code: "b3", at: "2026-01-04T03:04:05.000Z", data: JSON.stringify({ url: "javascript:alert(1)", title: "Kotu", parentId: "1" }) },
  { code: "b4", at: "2026-01-05T03:04:05.000Z", data: "{bozuk" },
];

check("yer imleri: yalnız http(s) kayıtları ağaca girer", platform.flattenBookmarks(records).length === 2);
check(
  "yer imleri: kök ve iki alt kök Chrome sözleşmesine uyar",
  (() => {
    const [root] = platform.bookmarkTree(records);
    return root.id === "0" && root.children.map((item) => item.id).join(",") === "1,2" &&
      root.children[0].children.length === 1 && root.children[1].children.length === 1;
  })(),
);
check(
  "yer imleri: arama başlık ve URL'de duyarsız çalışır",
  platform.searchBookmarks(records, "örnek b").length === 1 &&
    platform.searchBookmarks(records, "ORNEK.TEST/A").length === 1 &&
    platform.searchBookmarks(records, "").length === 0,
);
check(
  "yer imleri: parentId 2 dışında güvenli varsayılan çubuk",
  platform.normalizeBookmarkInput({ url: "https://ornek.test/c", title: "C" }).parentId === "1" &&
    platform.normalizeBookmarkInput({ url: "https://ornek.test/c", parentId: "2" }).parentId === "2",
);
check(
  "yer imleri: javascript/file URL'leri reddedilir",
  (() => {
    try {
      platform.normalizeBookmarkInput({ url: "javascript:alert(1)" });
      return false;
    } catch {
      return true;
    }
  })(),
);
check(
  "yer imleri: kök kimlikleri silinemez olarak işaretli",
  platform.isBookmarkRoot("0") && platform.isBookmarkRoot("1") && platform.isBookmarkRoot("2") && !platform.isBookmarkRoot("b1"),
);

/* ---------------- Offscreen ---------------- */

check(
  "offscreen: aynı uzantının göreli yolu kabul edilir",
  platform.normalizeOffscreenUrl(id, "offscreen.html") === `chrome-extension://${id}/offscreen.html`,
);
check(
  "offscreen: .. ve başka uzantı reddedilir",
  platform.normalizeOffscreenUrl(id, "../gizli.html") === null &&
    platform.normalizeOffscreenUrl(id, "https://example.com/x.html") === null &&
    platform.normalizeOffscreenUrl(id, `chrome-extension://${other}/x.html`) === null &&
    platform.normalizeOffscreenUrl(id, "dosya/") === null,
);
check(
  "offscreen: mutlak aynı-uzantı adresi normalize edilir",
  platform.normalizeOffscreenUrl(id, `chrome-extension://${id}/a/b.html?x=1`) === `chrome-extension://${id}/a/b.html?x=1`,
);

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);
if (failed.length) {
  console.error(`\n${failed.length} kontrol başarısız`);
  process.exit(1);
}
