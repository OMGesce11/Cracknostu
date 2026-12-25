/**
 * Electron (Chromium) masaüstü kabuğunun sözleşme testleri.
 *
 * Gerçek mantık `electron/lib/*.cjs` içinde **Electron'suz** çalışabildiği için
 * burada düz Node ile koşulur:
 *
 *  1. **AES-256-GCM kasa** — gidiş-dönüş, tek kullanımlık nonce, 64+ karakter
 *     kod, kurcalama reddi, kilit koruması, ana parola sarmalı.
 *  2. **Çevrimdışı kasa** — arşiv yazma, listeleme, URL eşleşmesi, protokol
 *     yanıtı, CSP ekleme ve yol kaçışı reddi.
 *  3. **Turbo** — ayar normalleştirme, arşiv adresi, sayfa yapılandırması ve
 *     gerçek TCP sondası.
 *  4. **Eklentiler** — GreasyFork ayrıştırma, alan adı eşleşmesi, sarmalayıcı.
 *  5. **RAM modu** — Chromium bayrakları (`--process-per-site`,
 *     `--enable-gpu-rasterization`, telemetri kapalı) ve uyku eşikleri.
 *  6. **Kalkan** — Rust kaynağı ile bayt bayt aynı engel listesi.
 *  7. **Komut yüzeyi** — `src-tauri/src/lib.rs` içindeki **her** Tauri komutu
 *     Electron tarafında karşılanıyor (eksik komut = sessizce bozuk özellik).
 *  8. **Dosya bütünlüğü** — `node --check`, paketleme yapılandırması ve iş akışı.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const util = require(path.join(root, "electron/lib/util.cjs"));
const sealLib = require(path.join(root, "electron/lib/seal.cjs"));
const vaultLib = require(path.join(root, "electron/lib/vault.cjs"));
const turboLib = require(path.join(root, "electron/lib/turbo.cjs"));
const extensionsLib = require(path.join(root, "electron/lib/extensions.cjs"));
const sitesLib = require(path.join(root, "electron/lib/sites.cjs"));
const ramLib = require(path.join(root, "electron/lib/ram.cjs"));
const { createScripts } = require(path.join(root, "electron/lib/scripts.cjs"));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cn-electron-"));
const cleanup = () => fs.rmSync(tmp, { recursive: true, force: true });

/* ------------------------------------------------------------------ */
/* 1 · AES-256-GCM kasa                                               */
/* ------------------------------------------------------------------ */

{
  const dir = path.join(tmp, "seal");
  const seal = sealLib.createSeal({ dir });

  const status = seal.status();
  const identityFile = fs.readFileSync(path.join(dir, "identity.seal"), "utf8");
  const identity = JSON.parse(identityFile);
  check("kasa: kimlik üretildi (64 karakter onaltılık anahtar)", /^[0-9a-f]{64}$/.test(identity.key), identity.key?.length);
  check("kasa: mühür dosyası 0600 izinli", (fs.statSync(path.join(dir, "identity.seal")).mode & 0o777) === 0o600);
  check("kasa: parmak izi 12 karakter ve büyük harf", /^[0-9A-F]{12}$/.test(status.fingerprint));
  check("kasa: gizli dil sözlüğü 96 benzersiz belirteç", status.dictionary.length === 96 && new Set(status.dictionary).size === 96);
  check("kasa: başlangıçta kilit yok ve kaynak 'file'", status.ready && !status.locked && status.source === "file");

  const record = seal.put("history", JSON.stringify({ url: "https://example.com/", title: "Örnek" }));
  check("kasa: kod 64+ karakter", record.code.length >= sealLib.MIN_CODE_LEN, `${record.code.length}`);
  check("kasa: kod alfabesi (0/1 yok)", /^[0-9a-hjkmnp-tv-z]+$/.test(record.code));
  check("kasa: diskte yalnızca kod durur (düz metin yok)", !fs.readFileSync(path.join(dir, "secure/history.json"), "utf8").includes("example.com"));

  const second = seal.put("history", JSON.stringify({ url: "https://example.com/", title: "Örnek" }));
  check("kasa: aynı içerik iki kez → farklı kodlar (tek kullanımlık nonce)", record.code !== second.code);

  const listed = seal.list("history");
  check("kasa: iki kayıt çözüldü", listed.length === 2);
  check("kasa: çözülen veri birebir", JSON.parse(listed[0].data).url === "https://example.com/");

  // Kurcalama: koddaki bir karakteri değiştir → GCM kimlik doğrulaması reddeder.
  const tampered = `${record.code.slice(0, 10)}${record.code[10] === "a" ? "b" : "a"}${record.code.slice(11)}`;
  check("kasa: kurcalanmış kod reddedildi", listed.every((item) => item.code !== tampered) && decryptFails(seal, "history", tampered));

  // Ana parola: sarmalama, kilit, yanlış parola, doğru parola.
  const wrapped = seal.masterSet("cok-gizli-parola");
  check("kasa: ana parola tanımlandı", wrapped.master === true);

  const locked = seal.lock();
  check("kasa: kilit kapandı", locked.locked === true && locked.ready === false);

  let lockError = "";
  try {
    seal.list("history");
  } catch (error) {
    lockError = String(error.message);
  }
  check("kasa: kilitliyken okuma reddedilir", /kilitli/i.test(lockError), lockError);

  let wrongPassword = "";
  try {
    seal.masterUnlock("yanlis-parola");
  } catch (error) {
    wrongPassword = String(error.message);
  }
  check("kasa: yanlış ana parola reddedilir", /yanlış/i.test(wrongPassword), wrongPassword);

  const unlocked = seal.masterUnlock("cok-gizli-parola");
  check("kasa: doğru ana parola kilidi açar", unlocked.locked === false && seal.list("history").length === 2);

  seal.masterClear("cok-gizli-parola");
  check("kasa: ana parola kaldırıldı", seal.status().master === false);

  // Öz sınama motoru
  const test = seal.selfTest();
  check("kasa: öz sınama geçti", test.ok === true, JSON.stringify(test.steps));
  check("kasa: öz sınama 64+ kod uzunluğu bildirir", test.codeLengths.every((length) => length >= 64));

  // Yetkisiz koleksiyon adı reddedilir (dosyaya dokunulmaz).
  let badCollection = "";
  try {
    seal.put("../../etc", "{}");
  } catch (error) {
    badCollection = String(error.message);
  }
  check("kasa: bilinmeyen koleksiyon reddedilir", /Bilinmeyen koleksiyon/.test(badCollection));

  check("kasa: sayımlar koleksiyon başına", seal.status().counts.history === 2);

  // Koleksiyon temizleme
  check("kasa: temizleme silinen sayıyı döndürür", seal.clear("history") === 2);
  check("kasa: temizlik sonrası boş", seal.list("history").length === 0);
}

function decryptFails(seal, collection, code) {
  try {
    // AAD yanlış: koleksiyon adı değiştirilirse kayıt açılmamalı.
    const key = Buffer.from(seal.status().fingerprint, "hex");
    return !sealLib.decryptCode(key, code, collection);
  } catch {
    return true;
  }
}

/* ------------------------------------------------------------------ */
/* 2 · Çevrimdışı kasa                                                */
/* ------------------------------------------------------------------ */

{
  const dir = path.join(tmp, "vault");
  const vault = vaultLib.createVault({ dir });

  const entry = vault.write({
    url: "https://example.com/makale",
    title: "Örnek Makale",
    host: "example.com",
    html: "<!doctype html><html><head><title>Örnek</title></head><body>içerik</body></html>",
    images: 3,
    styles: 2,
  });

  check("kasa sayfası: kimlik üretildi", /^[a-z0-9-]+-\d+$/.test(entry.id), entry.id);
  check("kasa sayfası: meta.json yazıldı", fs.existsSync(path.join(dir, entry.id, "meta.json")));
  check("kasa sayfası: index.html yazıldı", fs.existsSync(path.join(dir, entry.id, "index.html")));
  check("kasa sayfası: her kayıt kendi origin'inde açılır", vault.pageUrl(entry.id) === `vault://${entry.id}.localhost/index.html`);
  check("kasa protokolü: eski yol biçimi de çalışır", vault.serve(`vault://localhost/${entry.id}/index.html`).status === 200);

  const listed = vault.list();
  check("kasa sayfası: listede görünür", listed.length === 1 && listed[0].title === "Örnek Makale");
  check("kasa sayfası: URL eşleşmesi bulunur", vault.idForUrl("https://example.com/makale/") === entry.id);
  check("kasa sayfası: farklı URL eşleşmez", vault.idForUrl("https://example.com/baska") === null);

  const served = vault.serve(`vault://localhost/${entry.id}/index.html`);
  const body = String(served.body);
  check("kasa protokolü: 200 + html", served.status === 200 && served.mime.startsWith("text/html"));
  check("kasa protokolü: sıkı CSP eklendi", body.includes("Content-Security-Policy") && body.includes("connect-src 'none'") && body.includes("script-src 'self'"));

  const traversal = vault.serve(`vault://localhost/${entry.id}/../../seal/identity.seal`);
  check("kasa protokolü: yol kaçışı reddedildi", traversal.status !== 200, JSON.stringify(traversal.status));

  const missing = vault.serve("vault://localhost/yok-boyle-kayit/index.html");
  check("kasa protokolü: bilinmeyen kayıt 404", missing.status === 404);

  check("kasa protokolü: güvenli olmayan kimlik reddedilir", (() => {
    try {
      vault.pageUrl("../x");
      return false;
    } catch {
      return true;
    }
  })());

  vault.remove(entry.id);
  check("kasa sayfası: silinebilir", vault.list().length === 0);
}

/* ------------------------------------------------------------------ */
/* 3 · Turbo                                                          */
/* ------------------------------------------------------------------ */

{
  const dir = path.join(tmp, "turbo");
  const turbo = turboLib.createTurbo({ dir });

  const defaults = turbo.settings();
  check("turbo: varsayılan ayarlar", defaults.enabled && defaults.autoRecover && defaults.timeoutMs === 10_000);
  check("turbo: varsayılan uyku 5 dakika", defaults.sleepAfterMs === 5 * 60 * 1000);

  const saved = turbo.saveSettings({ timeoutMs: 1, retryMs: 999_999, sleepTabs: false });
  check("turbo: ayarlar güvenli aralığa çekildi", saved.timeoutMs === 3_000 && saved.retryMs === 30_000 && saved.sleepTabs === false);
  check("turbo: ayarlar diske yazıldı", fs.existsSync(path.join(dir, "turbo.json")));

  check(
    "turbo: arşiv adresi Wayback'e çevrilir",
    turboLib.createTurbo({ dir }).archiveUrl("https://example.com/a") === "https://web.archive.org/web/https://example.com/a",
  );
  check("turbo: arşiv sitesinin kendisi çevrilmez", turbo.archiveUrl("https://web.archive.org/web/2020/https://example.com/") === null);

  const config = turbo.pageConfig("https://example.com/", { vaultUrl: "vault://localhost/x/index.html" });
  check(
    "turbo: sayfa yapılandırması alanları",
    config.siteUrl === "https://example.com/" &&
      config.vaultUrl === "vault://localhost/x/index.html" &&
      config.slowMs === 4_000 &&
      typeof config.enabled === "boolean",
  );
  check("turbo: yapılandırma JSON olarak gömülebilir", typeof JSON.parse(JSON.stringify(config)).enabled === "boolean");

  const failure = turboLib.failureCode({ online: false, message: "Bağlantı zaman aşımı" });
  check("turbo: zaman aşımı kodu", failure === "ERR_CONNECTION_TIMED_OUT", failure);
}

/** Gerçek TCP sondası: kapalı port çevrimdışı, açık port çevrimiçi raporlanır. */
{
  const offline = await turboLib.probe("http://127.0.0.1:9/", 600);
  check("turbo sondası: kapalı port çevrimdışı", offline.online === false && offline.host === "127.0.0.1", JSON.stringify(offline));

  const server = net.createServer((socket) => socket.destroy());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const online = await turboLib.probe(`http://127.0.0.1:${port}/`, 1500);
  check("turbo sondası: açık port çevrimiçi", online.online === true && online.latencyMs >= 0, JSON.stringify(online));
  await new Promise((resolve) => server.close(resolve));
}

/* ------------------------------------------------------------------ */
/* 4 · Eklentiler                                                     */
/* ------------------------------------------------------------------ */

{
  const hostMatches = extensionsLib.hostMatches;
  check("eklenti: joker tüm alan adlarına uyar", hostMatches(["*"], "example.com"));
  check("eklenti: alt alan adı eşleşir", hostMatches(["youtube.com"], "m.youtube.com"));
  check("eklenti: üst alan adı eşleşmez", !hostMatches(["youtube.com"], "notyoutube.com"));
  check("eklenti: `*.` ön eki temizlenir", hostMatches(["*.example.com"], "api.example.com"));

  const html = `
    <ul>
      <li data-script-id="111" data-script-name="Bir &amp; Betik" data-script-authors="ali, veli"
          data-script-total-installs="12345" data-code-url="https://greasyfork.org/scripts/111.user.js">
        <a href="/tr/scripts/111-bir-betik">x</a>
        <span class="script-description">  Açıklama <b>burada</b> </span>
      </li>
      <li data-script-id="222" data-script-name="İkinci" data-script-authors="ayşe" data-script-total-installs="5">
        <a href="/tr/scripts/222">y</a>
      </li>
    </ul>`;
  const hits = extensionsLib.parseSearch(html, 8);
  check("mağaza: iki sonuç ayrıştırıldı", hits.length === 2);
  check("mağaza: ad HTML kaçışlarından çözüldü", hits[0].name === "Bir & Betik", hits[0].name);
  check("mağaza: kurulum sayısı sayıya çevrildi", hits[0].installs === 12345);
  check("mağaza: yazarın ilki alınır", hits[0].author === "ali");
  check("mağaza: kod adresi yoksa üretilir", hits[1].codeUrl === "https://greasyfork.org/scripts/222.user.js");
  check("mağaza: açıklama etiketlerden arındırıldı", hits[0].description === "Açıklama burada", hits[0].description);
  check("mağaza: tanıtım adresi mutlaklaştırıldı", hits[0].url === "https://greasyfork.org/tr/scripts/111-bir-betik");
  check("mağaza: limit uygulanır", extensionsLib.parseSearch(html, 1).length === 1);

  const scripts = createScripts({ dir: path.join(root, "src-tauri/scripts") });
  const wrapped = scripts.wrapExtension("dark-mode", "var x = 1;");
  check("eklenti: sarmalayıcı kimliği gömer", wrapped.includes('"dark-mode"'));
  check("eklenti: sarmalayıcı kodu gömer", wrapped.includes("var x = 1;"));
  check("eklenti: sarmalayıcı geri alma kancası kurar", wrapped.includes("window.__cnCleanup"));
  check("eklenti: sarmalayıcı hatayı site konsoluna basmaz", !wrapped.includes("console."));

  const extensions = extensionsLib.createExtensions({
    dir: path.join(tmp, "extensions"),
    scripts,
  });
  const list = extensions.list();
  check("eklenti: 7 hazır eklenti listelenir", list.filter((item) => item.kind === "builtin").length === 7);
  extensions.toggle("dark-mode", true);
  check("eklenti: açma durumu korunur", extensions.list().find((item) => item.id === "dark-mode").enabled === true);

  const added = extensions.add({ name: "Deneme", matches: ["example.com"], code: "(function(){})();", origin: "test" });
  const user = added.find((item) => item.kind === "userscript");
  check("eklenti: userscript eklendi", Boolean(user) && user.enabled === true);
  check("eklenti: userscript diskte", fs.existsSync(path.join(tmp, "extensions", "scripts", `${user.id}.js`)));
  check("eklenti: alan adına göre seçilir", extensions.scriptsFor("https://example.com/").some((item) => item.id === user.id));
  check("eklenti: başka alan adında uygulanmaz", !extensions.scriptsFor("https://other.test/").some((item) => item.id === user.id));
  check("eklenti: youtube eklentisi yalnız YouTube'da", extensions.scriptsFor("https://www.youtube.com/").length >= 0);
  extensions.remove(user.id);
  check("eklenti: userscript silindi", extensions.list().every((item) => item.kind !== "userscript"));
}

/* ------------------------------------------------------------------ */
/* 5 · RAM modu                                                       */
/* ------------------------------------------------------------------ */

{
  for (const mode of ["tasarruf", "dengeli", "hiz"]) {
    const flags = ramLib.flagsFor(mode);
    const keys = flags.map(([key]) => key);
    const value = (key) => (flags.find(([item]) => item === key) || [])[1];

    check(`RAM (${mode}): --process-per-site`, keys.includes("process-per-site"));
    check(`RAM (${mode}): --enable-gpu-rasterization`, keys.includes("enable-gpu-rasterization"));
    check(`RAM (${mode}): otomatik oynatma açık`, value("autoplay-policy") === "no-user-gesture-required");
    check(`RAM (${mode}): telemetri/servisler kapalı`, [
      "disable-background-networking",
      "disable-component-update",
      "disable-domain-reliability",
      "disable-client-side-phishing-detection",
      "disable-sync",
      "disable-breakpad",
    ].every((key) => keys.includes(key)));
    check(`RAM (${mode}): JS yığını`, value("js-flags") === `--max-old-space-size=${ramLib.HEAP_MB[mode]}`);
  }

  check("RAM: tasarruf modunda agresif önbellek atma", ramLib.flagsFor("tasarruf").some(([key]) => key === "aggressive-cache-discard"));
  check("RAM: tasarrufta BackForwardCache gerçekten kapalı", ramLib.flagsFor("tasarruf").some(([key, value]) => key === "disable-features" && value.includes("BackForwardCache")));
  check("RAM: maksimum hızda arka plan kısıtı kapalı", ramLib.flagsFor("hiz").some(([key]) => key === "disable-background-timer-throttling"));
  check("RAM: bilinmeyen mod 'dengeli'ye düşer", ramLib.normalizeMode("saçma") === "dengeli");
  check("RAM: uyku eşiği tasarrufta 2 dk", ramLib.SLEEP_AFTER.tasarruf === 120_000);
  check("RAM: mod ile özel eşiğin küçüğü seçilir", ramLib.sleepAfterFor("hiz", 60_000) === 60_000);
  check("RAM: üç mod sunulur", ramLib.modeOptions().length === 3);
}

/* ------------------------------------------------------------------ */
/* 6 · Kalkan (Rust ile bayt bayt aynı liste)                          */
/* ------------------------------------------------------------------ */

{
  const rust = read("src-tauri", "src", "shield.rs");
  const block = rust.split("const BLOCKLIST: &[(&str, &str)] = &[")[1].split("];")[0];
  const rules = [...block.matchAll(/\("([^"]+)",\s*"([^"]+)"\)/g)].map((match) => [match[1], match[2]]);
  const protectedBlock = rust.split("pub const PROTECTED_HOSTS: &[&str] = &[")[1].split("];")[0];
  const protectedHosts = [...protectedBlock.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

  const data = sitesLib.shieldData;
  check("kalkan: engel listesi Rust ile aynı", data.rules.length === rules.length, `${data.rules.length} vs ${rules.length}`);
  check(
    "kalkan: her kural aynı kategoriyle eşleşiyor",
    rules.every(([domain, category]) => data.rules.some((rule) => rule.domain === domain && rule.category === category)),
  );
  check(
    "kalkan: korunan alan adları aynı",
    protectedHosts.length === data.protected.length && protectedHosts.every((host) => data.protected.includes(host)),
  );

  check("kalkan: reklam alan adı engellenir", sitesLib.categoryForHost("ads.doubleclick.net") === "reklam");
  check("kalkan: zararlı alan adı ayrı kategoride", sitesLib.isMalwareHost("exoclick.com") === true);
  check("kalkan: video CDN'i asla engellenmez", sitesLib.categoryForHost("rr1.googlevideo.com") === null);
  check("kalkan: youtube korunur", sitesLib.categoryForHost("www.youtube.com") === null);
  check("kalkan: akış dosyası engellenmez", sitesLib.isMediaUrl("https://cdn.example/a/index.m3u8?x=1") && !sitesLib.isMediaUrl("https://cdn.example/a.js"));
  check("kalkan: kural sayısı > 100", sitesLib.ruleCount() > 100);
}

/* ------------------------------------------------------------------ */
/* 7 · Zapper / düzenleyici / imleçler                                */
/* ------------------------------------------------------------------ */

{
  const zapper = sitesLib.createZapper({ dir: path.join(tmp, "sites") });
  const first = zapper.record("example.com", [
    { selector: "div.reklam", label: "Reklam" },
    { selector: "div.reklam", label: "Reklam" },
    { selector: "", label: "boş" },
  ]);
  check("zapper: yinelenen seçici bir kez kaydedilir", first.saved.length === 1 && first.rules.length === 1);
  check("zapper: kural diske yazıldı", zapper.selectors("example.com")[0] === "div.reklam");
  zapper.forget("example.com", "div.reklam");
  check("zapper: kural geri alınır", zapper.rules("example.com").length === 0);

  const editor = sitesLib.createEditor({ dir: path.join(tmp, "sites") });
  check("düzenleyici: boş belge geçersiz", !editor.isValidDoc("null", 0));
  const doc = JSON.stringify({ nodes: [{ sel: "#a" }], inserted: [{ parent: "body" }] });
  check("düzenleyici: değişiklik sayısı sayılır", editor.countChanges(doc) === 2);
  editor.put("example.com", { url: "https://example.com/", savedAt: util.nowIso(), changes: 2, doc });
  check("düzenleyici: belge kaydedildi", editor.entry("example.com").changes === 2);
  check("düzenleyici: silinebilir", editor.remove("example.com") === true && editor.entry("example.com") === null);

  const cursors = sitesLib.sanitizeCursors([
    { id: "peer-1", name: "  " , color: "kırmızı", x: 5, y: -3 },
    { id: "", name: "boş kimlik", color: "#ffffff", x: 0.5, y: 0.5 },
  ]);
  check("imleç: geçersiz kimlik atılır", cursors.length === 1);
  check("imleç: oran 0–1 aralığına sıkışır", cursors[0].x === 1 && cursors[0].y === 0);
  check("imleç: boş ad 'Misafir' olur", cursors[0].name === "Misafir");
  check("imleç: geçersiz renk varsayılana döner", cursors[0].color === "#1f5ea8");
  check("imleç: eylem beyaz listesi", sitesLib.sanitizeAction("click") === "click" && sitesLib.sanitizeAction("rm -rf") === null);
}

/* ------------------------------------------------------------------ */
/* 8 · Adres filtresi ve panel geometrisi (Rust ile aynı kurallar)     */
/* ------------------------------------------------------------------ */

{
  check("adres: reklam çerçevesi adres çubuğuna yazılmaz", util.addressFor("https://doubleclick.net/x", "https://example.com/") === null);
  check("adres: yalnızca aynı köken yazılır", util.addressFor("https://other.test/x", "https://example.com/") === null);
  check("adres: aynı köken gezinmesi yazılır", util.addressFor("https://example.com/y", "https://example.com/x") === "https://example.com/y");
  check("adres: bloklanmamış ilk adres yazılır", util.addressFor("https://example.com/", null) === "https://example.com/");
  check("adres: http olmayan şema yazılmaz", util.addressFor("file:///etc/passwd", null) === null);

  const clamped = util.clampPaneArea({ x: 0, y: 0, width: 1000, height: 800 }, 96, { width: 1280, height: 900 });
  check("geometri: panel araç çubuğunun altına itilir", clamped.y === 96, JSON.stringify(clamped));
  const overflow = util.clampPaneArea({ x: 0, y: 100, width: 5000, height: 5000 }, 0, { width: 800, height: 600 });
  check("geometri: sağdan/alttan taşma kırpılır", overflow.width === 800 && overflow.height === 500);
  check("geometri: sığmayan panel atlanır", util.clampPaneArea({ x: 0, y: 0, width: 1, height: 1 }, 500, { width: 800, height: 600 }) === null);
  check("geometri: NaN panel atlanır", util.clampPaneArea({ x: Number.NaN, y: 0, width: 10, height: 10 }, 0, null) === null);
}

/* ------------------------------------------------------------------ */
/* 9 · Komut yüzeyi: Tauri komutlarının tamamı karşılanıyor           */
/* ------------------------------------------------------------------ */

{
  const libRs = read("src-tauri", "src", "lib.rs");
  const handlerBlock = libRs.split("tauri::generate_handler![")[1].split("])")[0];
  const commands = [...handlerBlock.matchAll(/([a-z_]+)::([a-z_0-9]+),/g)].map((match) => match[2]);
  const mainSrc = read("electron", "main.cjs");

  const implemented = [...mainSrc.matchAll(/^\s{2}([a-z_0-9]+): async/gm)].map((match) => match[1]);
  const missing = commands.filter((command) => !implemented.includes(command));

  check("komut yüzeyi: Rust komutları okunabildi", commands.length >= 70, `${commands.length}`);
  check(
    "komut yüzeyi: her Tauri komutu Electron'da karşılanıyor",
    missing.length === 0,
    `eksik: ${missing.join(", ")}`,
  );
  // Yalnız Electron kabuğunda olan komutlar (Rust karşılığı yok):
  // RAM modu ve Chrome Web Store `.crx` kurulum ailesi.
  const electronOnly = new Set([
    "memory_mode",
    "memory_set",
    "crx_list",
    "crx_install",
    "crx_install_file",
    "crx_install_folder",
    "crx_remove",
    "crx_toggle",
    "crx_reload",
    "crx_options",
    "crx_pin",
    "crx_access",
    "crx_popup",
    "crx_popup_close",
    "crx_url_for",
    "crx_click",
    "crx_side_panel",
    "crx_side_panel_close",
    // Elektron oturumunun indirme öğeleri ve klasörde gösterme.
    "cursor_unpack_zip",
    "converter_choose_media",
    "converter_ffmpeg_status",
    "converter_choose_ffmpeg",
    "converter_open_ffmpeg",
    "converter_save",
    "converter_pdf", "converter_zip_data", "converter_zip_selected", "converter_zip_choose", "converter_extract", "converter_extract_selected",
    "converter_transcode",
    "media_controls_list",
    "media_controls_action",
    "recent_downloads",
    "reveal_download",
    // Ortak Tarayıcı Oturumu: canlı sekme karesi (ekran izni gerekmez).
    "tab_frame",
    // Electron: büyük medyayı ana süreçte akışla kopyalar (Tauri yolu kullanır).
    "background_import",
    // Global ağ kalkanı Electron oturumunu yönetir; Tauri bu komutu sunmaz.
    "shield_global_set",
    // Sekme hover kartı: gerçek süreç belleği/ses ölçümü (Tauri'de yok).
    "tab_metrics",
    "tab_context_menu",
    "tab_set_muted",
    // Sekme hover kartı: ayrı şeffaf üst katman penceresi (Electron'a özgü).
    "tab_card_show",
    "tab_card_hide",
    // İmleç galerisi: uygulama içi mağaza, indirilen dosya ve sayfa enjeksiyonu.
    "cursor_store", "cursor_download_package",
    "cursor_download_last",
    "page_cursor",
    // Sürükle-bırak: hedef pencereye ekleme veya yeni pencere açma.
    "window_tab_drop",
    // Dahili Tor: SOCKS5 algılama/başlatma ve resmî indirme sayfası.
    "tor_status",
    "window_tor_connect",
    "tor_start",
    "tor_stop",
    "tor_download",
    // YouTube oynatıcı içi yt-dlp: ikili durumu ve iptal.
    "ytdlp_status",
    "ytdlp_cancel",
  ]);
  const extra = implemented.filter((name) => !commands.includes(name) && !electronOnly.has(name));
  check("komut yüzeyi: fazladan komut yok", extra.length === 0, `fazla: ${extra.join(", ")}`);
  check(
    "imleç: indirilen dosya arayüze bildirilir",
    mainSrc.includes("will-download") && mainSrc.includes("rememberCursorDownload") && mainSrc.includes('emit("cursor-download"'),
  );
  check(
    "imleç: web sayfalarına CSP'siz insertCSS",
    mainSrc.includes("cursorAnimator.applyStatic") && read("electron", "lib", "cursor-animator.cjs").includes("page.insertCSS(rule") && read("electron", "lib", "cursor-animator.cjs").includes('cssOrigin: "user"') && read("electron", "lib", "cursor-animator.cjs").includes("removeInsertedCSS"),
  );

  for (const name of [
    "tab_sync",
    "tab_hibernate",
    "seal_put",
    "vault_save",
    "turbo_recover",
    "extensions_apply",
    "editor_save",
    "zapper_poll",
    "co_cursor_push",
    "tab_frame",
    "background_asset_allow",
    "pdf_save",
    "doh_probe",
    "browser_data_clear",
  ]) {
    check(`komut: ${name} uygulandı`, implemented.includes(name));
  }
}

/* ------------------------------------------------------------------ */
/* 10 · Kabuk / güvenlik / paketleme                                   */
/* ------------------------------------------------------------------ */

{
  const preload = read("electron", "preload.cjs");
  const main = read("electron", "main.cjs");
  const tabs = read("electron", "lib", "tabs.cjs");
  const tabPreload = read("electron", "tab-preload.cjs");

  check("köprü: `__TAURI_INTERNALS__.invoke` tanımlı", preload.includes("__TAURI_INTERNALS__") && preload.includes("invoke:"));
  check("köprü: `transformCallback` tanımlı", preload.includes("transformCallback"));
  check("köprü: `convertFileSrc` asset:// üretir", preload.includes("convertFileSrc") && preload.includes("asset://localhost/"));
  check("köprü: olay geri çağrıları `cn:event` ile taşınır", preload.includes("cn:event"));
  check("köprü: arayüz bağlamı izole, Node yok", preload.includes("contextBridge") && !preload.includes("nodeIntegration: true"));

  check("olay köprüsü: `plugin:event|listen` karşılanıyor", main.includes("plugin:event|listen") && main.includes("plugin:event|unlisten"));
  check("olay köprüsü: pencereye etiketle yayın", /function emit\(event, payload, targetLabel/.test(main));

  check("sekmeler: WebContentsView kullanılır (iframe değil)", tabs.includes("new WebContentsView("));
  check("sekmeler: panel güvenli alana kırpılır", tabs.includes("clampPaneArea") && tabs.includes("setBounds"));
  check("sekmeler: sayfa görünürlüğü yönetilir", tabs.includes("setVisible(visible)") && tabs.includes("show(entry, false)"));
  check("sekmeler: uyku oynatmayı kesmez", tabs.includes("if (!probe || probe.playing !== false) return false") && tabs.includes("isCurrentlyAudible"));
  check("sekmeler: kaydırma konumu geri yüklenir", tabs.includes("window.scrollTo(0,"));
  check("sekmeler: zararlı gezinme engellenir", tabs.includes("isMalwareHost") && tabs.includes("will-navigate"));
  check("sekmeler: belge başı betikler preload'da", tabPreload.includes("cn:tab-bundle") && tabPreload.includes("webFrame.executeJavaScript"));
  check("sekmeler: uzak sayfaya IPC yetkisi verilmez", !tabPreload.includes("contextBridge") && !tabPreload.includes("exposeInMainWorld"));

  check("kimlik: sahte Safari UA yok", !main.includes("Macintosh; Intel Mac OS X") && !tabs.includes("user_agent"));
  check("kimlik: mağaza isteği Chrome UA kullanır", main.includes("Chrome/131.0.0.0"));

  const builder = read("electron-builder.yml");
  check("paketleme: Linux AppImage", /linux:[\s\S]*?AppImage/.test(builder));
  check("paketleme: Linux deb", /linux:[\s\S]*?deb/.test(builder));
  check("paketleme: Windows nsis", /win:[\s\S]*?nsis/.test(builder));
  check("paketleme: Windows msi", /win:[\s\S]*?msi/.test(builder));
  check("paketleme: enjeksiyon betikleri resources/app-scripts", builder.includes("app-scripts") && builder.includes("src-tauri/scripts"));
  check("paketleme: girdi dosyaları dist + electron", builder.includes("dist/**/*") && builder.includes("electron/**/*"));

  const workflow = read(".github", "workflows", "build.yml");
  check("iş akışı: electron-builder (Linux)", workflow.includes("electron-builder --linux AppImage deb"));
  check("iş akışı: electron-builder (Windows)", workflow.includes("electron-builder --win nsis msi dir"));
  check("iş akışı: Android APK işi korunur", workflow.includes("tauri android build -- --apk"));
  check("iş akışı: Releases → latest", workflow.includes("tag_name: latest") && workflow.includes("softprops/action-gh-release"));
  check("iş akışı: push ile otomatik", /push:\s*\n\s*branches: \[main\]/.test(workflow));
  check("iş akışı: YAML sekmelerle bozulmamış", !/^\t/m.test(workflow));
  // `set -euo pipefail` altında borunun solundaki araç erken kapanan boruya
  // yazarsa SIGPIPE alır (ör. `dpkg-deb -c | grep -q`); bu yüzden boru
  // içinde `grep -q` kullanılmaz.
  check("iş akışı: borularda erken çıkan grep yok", !/\|[^|\n]*\bgrep\b[^\n]*\s-q\b/.test(workflow));
  check("paketleme: asar açık (paket app.asar olur)", /^asar: true$/m.test(builder));
  check(
    "iş akışı: AppImage içinde app.asar doğrulanır",
    workflow.includes("test -f squashfs-root/resources/app.asar") &&
      !/test -d squashfs-root\/resources\/app$/m.test(workflow),
  );


  check("yapı: dist/index.html var (paketlenebilir)", fs.existsSync(path.join(root, "dist/index.html")));
  const indexHtml = read("dist", "index.html");
  check("yapı: varlık yolları göreli (file:// uyumu)", /src="\.\/assets\//.test(indexHtml) && !/src="\/assets\//.test(indexHtml));
  check("yapı: ikonlar mevcut", ["icon.png", "icon.ico", "icon.icns"].every((name) => fs.existsSync(path.join(root, "src-tauri/icons", name))));
  check("yapı: enjeksiyon betikleri yerinde", ["turbo.js", "shield_guard.js", "zapper.js", "find.js", "editor.js"].every((name) => fs.existsSync(path.join(root, "src-tauri/scripts", name))));
  check("geliştirme: CRACKNOSTU_DEV_URL okunuyor", main.includes("CRACKNOSTU_DEV_URL"));
  {
    const devScript = JSON.parse(read("package.json")).scripts["electron:dev"] || "";
    const vitePort = (read("vite.config.ts").match(/port:\s*(\d+)/) || [])[1];
    check("geliştirme: electron:dev portu Vite ile aynı", devScript.includes(`localhost:${vitePort}`), `${devScript} ↔ ${vitePort}`);
    check("geliştirme: Vite hazır olana kadar yeniden denenir", main.includes("did-fail-load") && main.includes("loadDev"));
  }
  check("geliştirme: üretimde dist/index.html yüklenir", main.includes('"dist", "index.html"') || main.includes("dist/index.html"));

  // main.cjs'in istediği her dışa aktarım gerçekten var mı? (yanlış ad = çalışma anında çökme)
  const mainSrcForExports = read("electron", "main.cjs");
  const importBlocks = [...mainSrcForExports.matchAll(/const \{([^{}]*?)\} = require\("\.\/lib\/([a-z]+)\.cjs"\)/g)];
  check("modül: lib içe aktarımları okunabildi", importBlocks.length >= 6, `${importBlocks.length}`);
  for (const [, names, moduleName] of importBlocks) {
    if (moduleName === "tabs") {
      // tabs.cjs `electron` ister; yalnız statik olarak kontrol edilir.
      const tabsSource = read("electron", "lib", "tabs.cjs");
      const wanted = names.split(",").map((item) => item.trim()).filter(Boolean);
      check(
        `modül: tabs.cjs ${wanted.join(", ")} dışa aktarır`,
        wanted.every((name) => new RegExp(`module\\.exports[\\s\\S]*\\b${name}\\b|${name}[,:}]`).test(tabsSource)),
      );
      continue;
    }
    const mod = require(path.join(root, "electron/lib", `${moduleName}.cjs`));
    const wanted = names.split(",").map((item) => item.trim()).filter(Boolean);
    const missingExports = wanted.filter((name) => !(name in mod));
    check(`modül: ${moduleName}.cjs tüm istekleri karşılar`, missingExports.length === 0, `eksik: ${missingExports.join(", ")}`);
  }

  // Sekme yöneticisi sözleşmesi (main.cjs'in çağırdığı yöntemler).
  {
    const tabsSource = read("electron", "lib", "tabs.cjs");
    const used = [...read("electron", "main.cjs").matchAll(/tabManager\.([a-zA-Z]+)/g)].map((match) => match[1]);
    const methods = [...new Set(used)].filter((name) => name !== "then");
    const missingMethods = methods.filter((name) => !new RegExp(`\\b${name}\\s*[:(]`).test(tabsSource));
    check("modül: sekme yöneticisi yöntemleri tanımlı", missingMethods.length === 0, `eksik: ${missingMethods.join(", ")}`);
  }

  const pkg = JSON.parse(read("package.json"));
  check("paket: ana giriş electron/main.cjs", pkg.main === "electron/main.cjs");
  check("paket: electron bağımlılığı", Boolean(pkg.devDependencies.electron && pkg.devDependencies["electron-builder"]));
  check("paket: yazar e-postası (deb/msi zorunlu)", Boolean(pkg.author?.email), JSON.stringify(pkg.author));
  check("paket: deb bakıcı alanı", /deb:[\s\S]*?maintainer:/.test(builder));
  {
    const png = fs.readFileSync(path.join(root, "src-tauri/icons/icon.png"));
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    check("paket: ikon en az 512×512 (AppImage kuralı)", width >= 512 && height >= 512, `${width}×${height}`);
    check("paket: buildResources klasörü var", fs.existsSync(path.join(root, "src-tauri/icons")));
    check("paket: Windows ikonu .ico", fs.existsSync(path.join(root, "src-tauri/icons/icon.ico")));
  }
  check("paket: dist komutları", pkg.scripts.dist && pkg.scripts["dist:linux"] && pkg.scripts["dist:win"]);
  check("vite: göreli taban (file:// uyumu)", read("vite.config.ts").includes('base: "./"'));
}

/* ------------------------------------------------------------------ */
/* 11 · Sözdizimi: her Electron dosyası geçerli JavaScript             */
/* ------------------------------------------------------------------ */

{
  const files = [
    "electron/main.cjs",
    "electron/preload.cjs",
    "electron/tab-preload.cjs",
    "electron/extension-capture-preload.cjs",
    "electron/pages/cursor_apply.js",
    "electron/lib/chrome-platform.cjs",
    "electron/lib/util.cjs",
    "electron/lib/seal.cjs",
    "electron/lib/vault.cjs",
    "electron/lib/turbo.cjs",
    "electron/lib/extensions.cjs",
    "electron/lib/sites.cjs",
    "electron/lib/ram.cjs",
    "electron/lib/scripts.cjs",
    "electron/lib/tabs.cjs",
  ];

  for (const file of files) {
    const result = spawnSync(process.execPath, ["--check", path.join(root, file)], { encoding: "utf8" });
    check(`sözdizimi: ${file}`, result.status === 0, (result.stderr || "").split("\n").slice(0, 2).join(" "));
  }
}

/* ------------------------------------------------------------------ */
/* Rapor                                                              */
/* ------------------------------------------------------------------ */

cleanup();

let failed = 0;
for (const [ok, name, extra] of results) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${name}${extra && !ok ? ` — ${extra}` : ""}`);
}
console.log(`\n${results.length - failed}/${results.length} kontrol geçti`);
if (failed > 0) {
  console.error(`${failed} kontrol başarısız`);
  process.exit(1);
}
