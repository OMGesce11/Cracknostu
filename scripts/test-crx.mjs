/**
 * Chrome uzantısı (.crx) kurulum motoru — **gerçek** davranış testi.
 *
 * `electron/lib/crx.cjs` doğrudan Node içinde çalıştırılır; sahte bir `.crx`
 * paketi (CRX3 başlığı + ZIP) üretilip uçtan uca kurulur:
 *
 *  1. `stripCrx` — CRX3, CRX2 ve düz ZIP,
 *  2. `extractZip` — zip-slip koruması, 4000 giriş sınırı,
 *  3. `createCrxStore` — kur/kaydet/aç/kapat/raptiye/kaldır, `registry.json`,
 *  4. `autoLoad` — açılışta yüklenecek liste,
 *  5. `crxUrlFor` — Google CRX uç noktası,
 *  6. `electron/main.cjs` kablolaması: `extensions.loadExtension`, `autoLoad`,
 *     `cn:crx-install` kanalı, `crx_*` komutları,
 *  7. mağaza betiği: **"⚡ Cracknostu'ya İndir"** düğmesi doğru yere eklenir.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const AdmZip = require("adm-zip");
const crx = require(path.join(root, "electron", "lib", "crx.cjs"));

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const ID = "abcdefghijklmnopabcdefghijklmnop";

/* ------------------------------------------------------------------ */
/* Yardımcılar                                                         */
/* ------------------------------------------------------------------ */

function makeZip(files) {
  const zip = new AdmZip();
  for (const [name, body] of Object.entries(files)) {
    zip.addFile(name, Buffer.isBuffer(body) ? body : Buffer.from(String(body)));
  }
  return zip.toBuffer();
}

function wrapCrx3(zipBuffer) {
  const header = Buffer.from([0x0a, 0x0c, 0x08, 0x03, 0x12, 0x08, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06]);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(header.length, 0);
  const version = Buffer.alloc(4);
  version.writeUInt32LE(3, 0);
  return Buffer.concat([Buffer.from("Cr24", "ascii"), version, length, header, zipBuffer]);
}

function wrapCrx2(zipBuffer) {
  const header = Buffer.alloc(16);
  header.write("Cr24", 0, "ascii");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(128, 8); // açık anahtar boyu
  header.writeUInt32LE(64, 12); // imza boyu
  return Buffer.concat([header, Buffer.alloc(128), Buffer.alloc(64), zipBuffer]);
}

const manifest = {
  manifest_version: 3,
  name: "Rakam Çevirici",
  version: "2.4.1",
  action: { default_popup: "popup.html" },
};

const zip = makeZip({
  "manifest.json": JSON.stringify(manifest),
  "popup.html": "<!doctype html><h1>popup</h1>",
  "icons/icon16.png": Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  // Gerçek mağaza paketleri büyüktür; indirici 512 bayttan küçük yükü reddeder.
  "popup.js": "/*".padEnd(900, " "),
});

/* ------------------------------------------------------------------ */
/* 1) CRX başlığı                                                      */
/* ------------------------------------------------------------------ */

const crx3 = wrapCrx3(zip);
const stripped3 = crx.stripCrx(crx3);
check("CRX3: sürüm 3 okunur", stripped3.version === 3, String(stripped3.version));
check("CRX3: başlık atılır, ZIP birebir kalır", stripped3.zip.equals(zip));
check("CRX3: ZIP imzasıyla başlar", stripped3.zip[0] === 0x50 && stripped3.zip[1] === 0x4b);

const stripped2 = crx.stripCrx(wrapCrx2(zip));
check("CRX2: sürüm 2 okunur", stripped2.version === 2, String(stripped2.version));
check("CRX2: anahtar + imza atılır", stripped2.zip.equals(zip));

const plain = crx.stripCrx(zip);
check("düz ZIP: olduğu gibi geçer", plain.version === 0 && plain.zip.equals(zip));

let threw = false;
try {
  crx.stripCrx(Buffer.from("Cr24\x03\x00", "binary"));
} catch {
  threw = true;
}
check("bozuk CRX: açık hata", threw);

/* ------------------------------------------------------------------ */
/* 2) Kimlik / URL                                                     */
/* ------------------------------------------------------------------ */

check(
  "adresten kimlik çıkar",
  crx.extensionIdFromUrl(`https://chromewebstore.google.com/detail/name/${ID}?hl=tr`) === ID,
);
check("kimliksiz adres null", crx.extensionIdFromUrl("https://chromewebstore.google.com/") === null);
check("geçerli kimlik", crx.isValidExtensionId(ID));
check("büyük harfli kimlik geçersiz", !crx.isValidExtensionId(ID.toUpperCase()));
check("kısa kimlik geçersiz", !crx.isValidExtensionId("abc"));

const url = crx.crxUrlFor(ID);
check("CRX ucu clients2.google.com", url.startsWith("https://clients2.google.com/service/update2/crx?"));
check("CRX ucu response=redirect", url.includes("response=redirect"));
check("CRX ucu kimliği taşır", url.includes(encodeURIComponent(`id=${ID}&uc`)) || url.includes(`${ID}%26uc`));
check("ayna uç ayrı alan adı", crx.crxMirrorUrlFor(ID).includes("clients2.google.com"));

/* ------------------------------------------------------------------ */
/* 3) ZIP açma + güvenlik                                              */
/* ------------------------------------------------------------------ */

const work = fs.mkdtempSync(path.join(os.tmpdir(), "cn-crx-test-"));
const extracted = path.join(work, "extract");
crx.extractZip(zip, extracted);
check("manifest.json açıldı", fs.existsSync(path.join(extracted, "manifest.json")));
check("alt klasör açıldı", fs.existsSync(path.join(extracted, "icons", "icon16.png")));
check("manifest okunur", crx.readManifest(extracted).name === "Rakam Çevirici");
check("popup yolu manifest'ten", crx.popupPath(crx.readManifest(extracted)) === "popup.html");

// `addFile` adı normalize eder; kötü niyetli adı doğrudan ZIP başlığına yazıyoruz.
const slipSource = new AdmZip();
slipSource.addFile("aa/kacak.txt", Buffer.from("x"));
slipSource.addFile("manifest.json", Buffer.from("{}"));
slipSource.getEntries()[0].entryName = "../kacak.txt";
const slipZip = slipSource.toBuffer();
const slipDir = path.join(work, "slip");
let slipRejected = false;
try {
  crx.extractZip(slipZip, slipDir);
} catch (error) {
  slipRejected = /Güvensiz/.test(String(error && error.message));
}
check("zip-slip: girdi reddedilir", slipRejected);
check("zip-slip: üst klasöre yazılmaz", !fs.existsSync(path.join(work, "kacak.txt")));
check("zip-slip: hedef klasörde de yok", !fs.existsSync(path.join(slipDir, "kacak.txt")));

/* ------------------------------------------------------------------ */
/* 4) Kayıt defteri                                                    */
/* ------------------------------------------------------------------ */

const storeDir = path.join(work, "extensions");
const store = crx.createCrxStore({ dir: storeDir });

const record = store.installFromBuffer(ID, crx3);
check("kurulum kaydı döner", record.id === ID && record.name === "Rakam Çevirici");
check("sürüm manifest'ten", record.version === "2.4.1", record.version);
check("klasör userData/extensions/<ID>", fs.existsSync(path.join(storeDir, ID, "manifest.json")));
check("varsayılan tam erişim", record.access === "full");
check("varsayılan raptiyesiz", record.pinned === false);
check("registry.json yazıldı", fs.existsSync(path.join(storeDir, "registry.json")));

const registry = JSON.parse(fs.readFileSync(path.join(storeDir, "registry.json"), "utf8"));
check("registry v1", registry.version === 1, String(registry.version));
check("registry kimliği taşır", Boolean(registry.extensions[ID]));

store.pin(ID, true);
check("raptiye açılır", store.record(ID).pinned === true);
store.setAccess(ID, "request");
check("erişim isteği", store.record(ID).access === "request");
store.toggle(ID, false);
check("devre dışı", store.record(ID).enabled === false);
check("kapalı uzantı autoLoad'a girmez", store.autoLoad().length === 0);
store.toggle(ID, true);
check("etkinleşince autoLoad'a girer", store.autoLoad().length === 1);
check(
  "popup adresi chrome-extension://",
  store.popupUrl(ID) === `chrome-extension://${ID}/popup.html`,
  String(store.popupUrl(ID)),
);

const runtimeId = "b".repeat(32);
store.markLoaded(ID, true, runtimeId);
check("gerçek motor kimliği popup URL'sinde kullanılır", store.popupUrl(ID) === `chrome-extension://${runtimeId}/popup.html`);
check("motor kimliğiyle kayıt da bulunur", store.record(runtimeId)?.id === ID);
check("geçersiz motor kimliği yok sayılır", store.markLoaded(ID, true, "invalid").runtimeId === runtimeId);
const reopened = crx.createCrxStore({ dir: storeDir });
check("kayıt yeniden açılışta korunur", reopened.list().length === 1 && reopened.record(ID).pinned === true);

check("kaldırma true döner", store.remove(ID) === true);
check("klasör silinir", !fs.existsSync(path.join(storeDir, ID)));
check("liste boşalır", store.list().length === 0);

const crx2Id = "e".repeat(32);
const installedCrx2 = store.installFromBuffer(crx2Id, wrapCrx2(zip));
check("CRX2: başlık ayıklanıp kurulabilir", installedCrx2.crxVersion === 2 && fs.existsSync(path.join(installedCrx2.path, "manifest.json")));
const crx3Path = path.join(work, "sample.crx");
fs.writeFileSync(crx3Path, crx3);
const localCrx3 = store.installFromFile(crx3Path);
check("CRX3 dosyası seçilerek kurulabilir", localCrx3.crxVersion === 3 && fs.existsSync(path.join(localCrx3.path, "manifest.json")));

// ZIP (headersiz CRX) ve klasör kurulumu
const zipId = path.join(storeDir, "raw.crx");
fs.writeFileSync(zipId, zip);
const fromFile = store.installFromFile(zipId);
check("dosyadan kurulum", fromFile.name === "Rakam Çevirici" && fromFile.id.length === 32);
check("dosya kurulumu kimliği a–p", /^[a-p]{32}$/.test(fromFile.id));

const folder = path.join(work, "unpacked");
fs.mkdirSync(folder, { recursive: true });
fs.writeFileSync(path.join(folder, "manifest.json"), JSON.stringify({ ...manifest, name: "Klasör Uzantısı" }));
const fromFolder = store.installFromFolder(folder);
check("klasörden kurulum", fromFolder.name === "Klasör Uzantısı");
check(
  "seed kimliği sabit",
  crx.idFromSeed(folder) === crx.idFromSeed(folder) && /^[a-p]{32}$/.test(crx.idFromSeed(folder)),
);

const wrappedZip = new AdmZip();
wrappedZip.addFile("package/manifest.json", Buffer.from(JSON.stringify(manifest)));
wrappedZip.addFile("package/popup.html", Buffer.from("<p>popup</p>"));
const wrappedId = "c".repeat(32);
const wrapped = store.installFromBuffer(wrappedId, wrappedZip.toBuffer());
check("tek klasörle sarılmış ZIP yüklenir", fs.existsSync(path.join(wrapped.path, "manifest.json")) && fs.existsSync(path.join(wrapped.path, "popup.html")));
const invalidId = "d".repeat(32);
let badArchiveRejected = false;
try { store.installFromBuffer(invalidId, Buffer.from("PK invalid archive")); } catch { badArchiveRejected = true; }
check("hatalı arşivin geçici klasörü temizlenir", badArchiveRejected && !fs.existsSync(path.join(storeDir, `${invalidId}.tmp`)));

// manifest yoksa kurulum reddedilir
const emptyDir = path.join(work, "bos");
fs.mkdirSync(emptyDir, { recursive: true });
let rejected = false;
try {
  store.installFromFolder(emptyDir);
} catch {
  rejected = true;
}
check("manifest'siz klasör reddedilir", rejected);

// Ağ: sahte indirici
const downloads = [];
const online = crx.createCrxStore({
  dir: path.join(work, "indirilen"),
  fetchBuffer: async (target) => {
    downloads.push(target);
    return crx3;
  },
});
const downloaded = await online.installFromStore(ID);
check("mağazadan indirme çalışır", downloaded.name === "Rakam Çevirici");
check("indirici CRX ucunu çağırır", downloads.length === 1 && downloads[0].includes(ID));
check("indirilen klasör yerleşir", fs.existsSync(path.join(work, "indirilen", ID, "popup.html")));

/* ------------------------------------------------------------------ */
/* 5) main.cjs kablolaması                                             */
/* ------------------------------------------------------------------ */

const main = fs.readFileSync(path.join(root, "electron", "main.cjs"), "utf8");
check("main: crx.cjs içe aktarılır", main.includes('require("./lib/crx.cjs")'));

const builder = fs.readFileSync(path.join(root, "electron-builder.yml"), "utf8");
check("paketleme: adm-zip çalışma zamanı bağımlılığı", builder.includes("node_modules/adm-zip/**/*"));
check("paketleme: adm-zip package.json'da", JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).dependencies["adm-zip"] !== undefined);
check("motor: adm-zip require edilir", fs.readFileSync(path.join(root, "electron", "lib", "crx.cjs"), "utf8").includes('require("adm-zip")'));
check(
  "main: extensions.loadExtension + eski API yedeği",
  main.includes("targetSession.extensions") && main.includes("loadExtension(dirPath"),
);
check("main: açılışta autoLoad", main.includes("crxStore.autoLoad()"));
check("main: cn:crx-install kanalı", main.includes('ipcMain.on("cn:crx-install"'));
check("main: ilerleme kanalı cn:crx-progress", main.includes('"cn:crx-progress"'));
check("main: crx_install komutu", main.includes("crx_install:"));
check("main: crx_install_folder komutu", main.includes("crx_install_folder:"));
check("main: crx_popup komutu", main.includes("crx_popup:"));
check("main: mağaza betiği pakete eklenir", main.includes('readPage("store_install.js")'));
check("main: mağaza alan adları", main.includes("chromewebstore.google.com"));

const preload = fs.readFileSync(path.join(root, "electron", "tab-preload.cjs"), "utf8");
check("preload: __cnCrxInstall köprüsü", preload.includes("window.__cnCrxInstall"));
check("preload: yalnız kimlik deseni", preload.includes("/^[a-p]{32}$/"));
check("preload: ilerleme CustomEvent'e çevrilir", preload.includes('new CustomEvent("cn:crx-progress"'));

/* ------------------------------------------------------------------ */
/* 6) Mağaza düğmesi (gerçek DOM)                                      */
/* ------------------------------------------------------------------ */

/**
 * Küçük DOM taklidi: `store_install.js` sayfaya enjekte edildiğinde ne
 * yaptığını doğrular (düğme etiketi, konum, tıklama → köprü çağrısı).
 */
class FakeElement {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attributes = {};
    this.dataset = {};
    this.style = {};
    this.textContent = "";
    this.disabled = false;
    this.listeners = {};
    this.classList = { add: (name) => (this.className = `${this.className ?? ""} ${name}`) };
  }
  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }
  insertBefore(child, reference) {
    child.parentElement = this;
    const index = this.children.indexOf(reference);
    if (index === -1) this.children.push(child);
    else this.children.splice(index, 0, child);
    return child;
  }
  removeChild(child) {
    this.children = this.children.filter((item) => item !== child);
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === "id") this.id = String(value);
    if (name === "class") this.className = String(value);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  addEventListener(name, handler) {
    (this.listeners[name] ||= []).push(handler);
  }
  dispatch(name, event = {}) {
    for (const handler of this.listeners[name] ?? []) handler({ type: name, ...event });
  }
  querySelector() {
    return null;
  }
  closest() {
    return this.parentElement;
  }
}

const documentStub = {
  readyState: "complete",
  head: new FakeElement("head"),
  body: new FakeElement("body"),
  documentElement: new FakeElement("html"),
  _byId: new Map(),
  getElementById(id) {
    return this._byId.get(id) ?? null;
  },
  createElement(tag) {
    const element = new FakeElement(tag);
    Object.defineProperty(element, "id", {
      get: () => element.attributes.id,
      set: (value) => {
        element.attributes.id = String(value);
        documentStub._byId.set(String(value), element);
      },
    });
    return element;
  },
  querySelector(selector) {
    if (selector.includes("button")) return storeButtonAnchor;
    return null;
  },
  addEventListener() {},
};

const storeButtonAnchor = new FakeElement("button");
const anchorParent = new FakeElement("div");
anchorParent.appendChild(storeButtonAnchor);

const listeners = {};
const windowStub = {
  setTimeout: (fn) => {
    fn();
    return 0;
  },
  addEventListener: (name, handler) => {
    (listeners[name] ||= []).push(handler);
  },
  dispatchEvent: (event) => {
    for (const handler of listeners[event.type] ?? []) handler(event);
  },
};

const installed = [];
const script = fs.readFileSync(path.join(root, "electron", "pages", "store_install.js"), "utf8");
const run = new Function(
  "window",
  "document",
  "location",
  "MutationObserver",
  "CustomEvent",
  script,
);
run(
  windowStub,
  documentStub,
  { href: `https://chromewebstore.google.com/detail/cevirici/${ID}?hl=tr` },
  class {
    observe() {}
  },
  class {
    constructor(type, options) {
      this.type = type;
      this.detail = options?.detail;
    }
  },
);

windowStub.__cnCrxInstall = (id) => {
  installed.push(id);
  return true;
};

const button = documentStub.getElementById("cn-store-install");
check("mağaza: düğme eklendi", Boolean(button));
check("mağaza: etiket birebir", button?.textContent?.startsWith("⚡ Cracknostu'ya İndir"), button?.textContent);

const parent = button?.parentElement;
check(
  "mağaza: mevcut yükle düğmesinin hemen altında",
  Boolean(parent) && parent.children.indexOf(button) === parent.children.indexOf(storeButtonAnchor) + 1,
);

button.dispatch("click");
check("mağaza: tıklama kimliği köprüye verir", installed[0] === ID, installed.join(","));

windowStub.dispatchEvent({
  type: "cn:crx-progress",
  detail: { id: ID, stage: "done", label: "kuruldu", name: "Rakam Çevirici" },
});
check("mağaza: ilerleme düğmeye yansır", button.textContent.includes("Kuruldu"), button.textContent);
check("mağaza: düğme kurulumda kilitlenir", button.disabled === true);

/* ------------------------------------------------------------------ */
/* 6b) `__MSG_…__` yerelleştirme                                        */
/* ------------------------------------------------------------------ */

/* Chrome mağaza paketleri adı `__MSG_extName__` olarak taşır; gerçek ad
   `_locales/<dil>/messages.json` içindedir. Bu blok, adın sözlükten
   çözüldüğünü ve çözülemeyen yer tutucunun kullanıcıya gösterilmediğini
   doğrular. */
{
  const localeRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cn-locales-"));
  const writeLocale = (locale, messages) => {
    const dir = path.join(localeRoot, "_locales", locale);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "messages.json"), JSON.stringify(messages));
  };
  writeLocale("tr", { extName: { message: "Karanlık Okuyucu" }, extDesc: { message: "Gece modu" } });
  writeLocale("en", { extName: { message: "Dark Reader" }, extDesc: { message: "Night mode" } });
  fs.writeFileSync(
    path.join(localeRoot, "manifest.json"),
    JSON.stringify({ manifest_version: 3, name: "__MSG_extName__", version: "1.0.0", default_locale: "tr" }),
  );

  const manifest = crx.readManifest(localeRoot);
  check("yerelleştirme: manifest okundu", Boolean(manifest && manifest.name === "__MSG_extName__"));
  check(
    "yerelleştirme: __MSG_extName__ yerel sözlükten çözüldü",
    crx.displayName(manifest, "yedek", localeRoot) === "Karanlık Okuyucu",
    crx.displayName(manifest, "yedek", localeRoot),
  );

  // default_locale yoksa tr → en sırasıyla denenir.
  fs.writeFileSync(
    path.join(localeRoot, "manifest.json"),
    JSON.stringify({ manifest_version: 3, name: "__MSG_extName__", version: "1.0.0" }),
  );
  const withoutDefault = crx.readManifest(localeRoot);
  check(
    "yerelleştirme: default_locale yoksa tr kullanılır",
    crx.displayName(withoutDefault, "yedek", localeRoot) === "Karanlık Okuyucu",
  );

  // Yalnızca `en` varsa ona düşer (tr yok).
  fs.rmSync(path.join(localeRoot, "_locales", "tr"), { recursive: true, force: true });
  check(
    "yerelleştirme: tr yoksa en'e düşer",
    crx.displayName(withoutDefault, "yedek", localeRoot) === "Dark Reader",
  );

  // Hiç sözlük yoksa yer tutucu gösterilmez; okunur bir ad üretilir.
  fs.rmSync(path.join(localeRoot, "_locales"), { recursive: true, force: true });
  const orphan = crx.displayName(withoutDefault, "__MSG_extName__", localeRoot);
  check("yerelleştirme: sözlük yoksa yer tutucu gösterilmez", orphan === "Uzantı", orphan);

  // Kurulum akışı: `_locales` klasörü taşınmadan önce ad çözülür.
  writeLocale("tr", { extName: { message: "Karanlık Okuyucu" } });
  const localeZip = makeZip({
    "manifest.json": JSON.stringify({
      manifest_version: 3,
      name: "__MSG_extName__",
      version: "2.1.0",
      default_locale: "tr",
    }),
    "_locales/tr/messages.json": JSON.stringify({ extName: { message: "Karanlık Okuyucu" } }),
  });
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), "cn-locales-store-"));
  const localizedStore = crx.createCrxStore({ dir: storeDir });
  const installed = localizedStore.installFromBuffer(ID, localeZip);
  check("yerelleştirme: kurulumda ad çözüldü", installed.name === "Karanlık Okuyucu", installed.name);
  check("yerelleştirme: liste de çözülmüş adı verir", localizedStore.list()[0]?.name === "Karanlık Okuyucu");

  // Eski kayıt defteri `__MSG_extName__` tutsa bile liste gerçek adı gösterir.
  const registryPath = path.join(storeDir, "registry.json");
  const registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));
  registry.extensions[ID].name = "__MSG_extName__";
  fs.writeFileSync(registryPath, JSON.stringify(registry));
  check(
    "yerelleştirme: eski kayıt yer tutucusu düzeltilir",
    localizedStore.list()[0]?.name === "Karanlık Okuyucu",
    localizedStore.list()[0]?.name,
  );

  fs.rmSync(localeRoot, { recursive: true, force: true });
  fs.rmSync(storeDir, { recursive: true, force: true });
}

/* ------------------------------------------------------------------ */
/* 6c) Uzantılar sekmelerle **aynı oturumda** yüklenir                  */
/* ------------------------------------------------------------------ */

{
  const mainCjs = fs.readFileSync(path.join(root, "electron", "main.cjs"), "utf8");
  check(
    "oturum: uzantı bölümü sekmelerle aynı (persist:cracknostu)",
    /TAB_PARTITION\s*=\s*"persist:cracknostu"/.test(mainCjs) &&
      /sharedTabSession\(\)/.test(mainCjs),
  );
  check(
    "oturum: loadChromeExtension varsayılanı ortak oturum",
    /loadChromeExtension\(id, dirPath, targetSession = sharedTabSession\(\)\)/.test(mainCjs),
  );
  check(
    "oturum: uzantılar ilk sekmeden önce yüklenir (content script kaçmaz)",
    mainCjs.indexOf("crxStore.autoLoad()") < mainCjs.indexOf("createWindow({ label: MAIN_LABEL })"),
  );
  check(
    "oturum: popup penceresi ortak oturumda açılır",
    /session: sharedTabSession\(\)/.test(mainCjs),
  );
  check(
    "oturum: sekmeler de aynı bölümü kullanır",
    /privateMode\s*\? session\.fromPartition\(partition\) : sharedTabSession\(\)/.test(mainCjs),
  );
  check(
    "oturum: Tor penceresi kalıcı olmayan ayrı bölüm kullanır",
    /torWindow\s*\? `tor-ephemeral-\$\{Date\.now\(\)\}-\$\{finalLabel\}`/.test(mainCjs),
  );
  check(
    "oturum: yanlış oturum verilse bile uzantı ortak oturuma sabitlenir",
    /targetSession !== shared[\s\S]{0,220}targetSession = shared/.test(mainCjs),
  );
  const sidePanelStart = mainCjs.indexOf("function openSidePanel");
  const sidePanelBlock = mainCjs.slice(sidePanelStart, sidePanelStart + 4000);
  check(
    "oturum: yan panel uzantı sayfası ortak oturumda açılır",
    sidePanelBlock.includes("session: sharedTabSession()"),
  );
  check(
    "oturum: eski uyarı notu kaldırıldı",
    !/motor tarafından çalıştırılamaz/.test(
      fs.readFileSync(path.join(root, "src", "components", "ExtensionsPanel.tsx"), "utf8"),
    ),
  );
}

/* ------------------------------------------------------------------ */
/* 7) Arayüz                                                           */
/* ------------------------------------------------------------------ */

const crxLib = fs.readFileSync(path.join(root, "src", "lib", "crx.ts"), "utf8");
check("arayüz: crx_list köprüsü", crxLib.includes('"crx_list"'));
check("arayüz: erişim grupları", crxLib.includes("splitCrxByAccess"));
check("arayüz: raptiyeli liste", crxLib.includes("pinnedCrxExtensions"));

const panel = fs.readFileSync(path.join(root, "src", "components", "CrxSection.tsx"), "utf8");
check("panel: Tam erişim başlığı", panel.includes('"Tam erişim"'));
check("panel: Erişim isteği başlığı", panel.includes('"Erişim isteği"'));
check("panel: Uzantıları yönet düğmesi", panel.includes("⚙ Uzantıları yönet"));
check("panel: ⋮ menü (Kaldır/Seçenekler/Site erişimi)", panel.includes("Site erişimi") && panel.includes("Seçenekler") && panel.includes("Kaldır"));
check("panel: popup'sız uzantıda yanıltıcı yüzey hatası yok", !panel.includes("açılacak bir yüzey sunmuyor"));

// Popup görünümü: ikonun altında, içerik ölçüsünde, koyu yükleme zemini.
const popupSource = fs.readFileSync(path.join(root, "electron", "main.cjs"), "utf8").replace(/\r\n/g, "\n");
const { popupBounds } = require(path.join(root, "electron", "lib", "chrome-action-adapter.cjs"));
check("popup: ikonun sol kenarına hizalı", popupBounds({ x: 10, y: 10, width: 1000, height: 800 }, { x: 200, y: 10, height: 30 }, { width: 320, height: 240 }, { x: 0, y: 0, width: 1200, height: 900 }).x === 210);
check(
  "popup: 360×420–640×720 sınırları",
  popupSource.includes("Math.min(640") &&
    popupSource.includes("Math.max(360") &&
    popupSource.includes("Math.min(720") &&
    popupSource.includes("Math.max(420"),
);
check("popup: yükleme zemini koyu", popupSource.includes('backgroundColor: "#111622"'));
check("popup: içerik ölçülüp sonra gösterilir", popupSource.includes("revealAfterMeasure") && popupSource.includes("did-finish-load"));
check(
  "popup'sız uzantı: 300 ms sonra options sekmesi",
  popupSource.includes("util.delay(300)") &&
    popupSource.includes("extensionOpenedSurface") &&
    /const options\s*=\s*extensionOpenedSurface\s*\?\s*null\s*:\s*crxStore\.optionsUrl/.test(popupSource) &&
    /createNativeTab\(entry, options, true\)/.test(popupSource),
);
check(
  "uzantı hatası: deprecated konsol uyarısı filtrelenir",
  popupSource.includes("isExtensionRuntimeError") && /deprecated/i.test(popupSource),
);

const extensionsPanel = fs.readFileSync(path.join(root, "src", "components", "ExtensionsPanel.tsx"), "utf8");
check("panel başlığı: Uzantılar", extensionsPanel.includes(">Uzantılar<"));
check("panel: CrxSection gömülü", extensionsPanel.includes("<CrxSection"));

const pinnedUi = fs.readFileSync(path.join(root, "src", "components", "PinnedExtensions.tsx"), "utf8");
check("araç çubuğu: raptiyeli simgeler", pinnedUi.includes("data-pinned-extensions"));

const toolbar = fs.readFileSync(path.join(root, "src", "components", "Toolbar.tsx"), "utf8");
const pinnedIndex = toolbar.indexOf("<PinnedExtensions />");
const puzzleIndex = toolbar.indexOf('t("toolbar.extensions")');
check("araç çubuğu: raptiye yapbozdan önce", pinnedIndex > 0 && pinnedIndex < puzzleIndex, `${pinnedIndex} < ${puzzleIndex}`);
check("araç çubuğu: raptiyeli simgeler yapbozun hemen solunda", puzzleIndex - pinnedIndex < 500, `${pinnedIndex} → ${puzzleIndex}`);

/* ------------------------------------------------------------------ */
/* Rapor                                                               */
/* ------------------------------------------------------------------ */

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);

try {
  fs.rmSync(work, { recursive: true, force: true });
} catch {
  /* yok sayılır */
}

if (failed.length > 0) {
  console.error(`\n${failed.length} kontrol başarısız:`);
  for (const [, name, extra] of failed) console.error(` - ${name}${extra ? ` (${extra})` : ""}`);
  process.exit(1);
}
