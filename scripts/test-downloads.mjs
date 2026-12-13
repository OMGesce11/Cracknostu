/**
 * İndirme bağlantıları + yayın dosya adları: **tek sözleşme**.
 *
 * Sitedeki (`site/index.html`, `site/app.js`) doğrudan indirme bağlantıları,
 * `electron-builder.yml` içindeki dosya adları ve CI'ın `latest` sürümüne
 * yüklediği dosyalar birbirini tutmak zorunda. Adlar sürüm önekli ve
 * **tireli**dir:
 *
 *   Cracknostu-<sürüm>-setup.exe      (Windows NSIS)
 *   Cracknostu-<sürüm>.msi            (Windows MSI)
 *   Cracknostu-<sürüm>-x86_64.AppImage (Linux)
 *   Cracknostu-<sürüm>-amd64.deb      (Linux)
 *   Cracknostu-<sürüm>-universal.apk  (Android)
 *
 * Tek bir ad kayarsa sitedeki düğme 404 verir; bu süit onu yakalar.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const pkg = JSON.parse(read("package.json"));
const VERSION = pkg.version;
const BASE = "https://github.com/OMGesce11/Cracknostu/releases/download/latest/";

const EXPECTED = {
  "windows/exe": `Cracknostu-${VERSION}-setup.exe`,
  "windows/msi": `Cracknostu-${VERSION}.msi`,
  "linux/appimage": `Cracknostu-${VERSION}-x86_64.AppImage`,
  "linux/deb": `Cracknostu-${VERSION}-amd64.deb`,
  "android/apk": `Cracknostu-${VERSION}-universal.apk`,
};
const NAMES = Object.values(EXPECTED);

/* ------------------------------------------------------------------ */
/* 1 · site/index.html                                                */
/* ------------------------------------------------------------------ */

const html = read("site", "index.html");
const links = [...html.matchAll(/<a\b[^>]*data-platform="([^"]+)"[^>]*data-file="([^"]+)"[^>]*href="([^"]+)"/g)].map(
  (match) => ({ platform: match[1], file: match[2], href: match[3] }),
);

check("site: beş indirme düğmesi iki yerde (10 düğme)", links.length === 10, `${links.length}`);
check(
  "site: her düğme doğru dosyaya bağlı",
  links.every((link) => EXPECTED[`${link.platform}/${link.file}`] === link.href.replace(BASE, "")),
  JSON.stringify(links.filter((link) => EXPECTED[`${link.platform}/${link.file}`] !== link.href.replace(BASE, ""))),
);
check("site: tüm bağlantılar releases/download/latest altında", links.every((link) => link.href.startsWith(BASE)));

const allReleaseUrls = [...html.matchAll(new RegExp(`${BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^"\\s]+)`, "g"))].map(
  (match) => match[1],
);
const uniqueNames = [...new Set(allReleaseUrls)];
check("site: yalnızca beş farklı dosya adı geçiyor", uniqueNames.length === 5, uniqueNames.join(", "));
check(
  "site: dosya adları sözleşmeyle birebir",
  uniqueNames.every((name) => NAMES.includes(name)),
  uniqueNames.filter((name) => !NAMES.includes(name)).join(", "),
);
check("site: eski alt çizgili (Tauri) adlar kalmadı", !/Cracknostu_\d/.test(html));
check("site: .deb bağlantısı tam adres", html.includes(`${BASE}${EXPECTED["linux/deb"]}`));

/* Birincil (öneri) düğme: Windows'ta .exe'ye işaret eder. */
const primary = [...html.matchAll(/<a\b[^>]*data-dl-primary[^>]*href="([^"]+)"/g)].map((match) => match[1]);
check("site: iki birincil düğme var", primary.length === 2, `${primary.length}`);
check("site: birincil düğme .exe indirir", primary.every((href) => href === `${BASE}${EXPECTED["windows/exe"]}`));

/* ------------------------------------------------------------------ */
/* 2 · site/app.js                                                    */
/* ------------------------------------------------------------------ */

const appJs = read("site", "app.js");
check("app.js: sürüm tabanı doğru", appJs.includes(`const RELEASE_BASE = "${BASE}";`));
const mapBlock = (appJs.split("const RELEASE_FILES = {")[1] || "").split("};")[0];
const mapPairs = [...mapBlock.matchAll(/"([a-z]+\/[a-z]+)":\s*"([^"]+)"/g)].map((match) => [match[1], match[2]]);

check("app.js: beş dosya eşlemesi", mapPairs.length === 5, `${mapPairs.length}`);
check(
  "app.js: eşleme site tablosuyla birebir",
  mapPairs.every(([key, value]) => EXPECTED[key] === value) && mapPairs.length === Object.keys(EXPECTED).length,
  JSON.stringify(mapPairs),
);
check("app.js: düğme bağlantısı tablodan türetilir", /releaseUrlFor\(btn\.dataset\.platform, btn\.dataset\.file\)/.test(appJs));
check("app.js: eski alt çizgili adlar kalmadı", !/Cracknostu_\d/.test(appJs));
check("app.js: sözdizimi geçerli", (() => {
  try {
    new Function(appJs);
    return true;
  } catch {
    return false;
  }
})());

/* ------------------------------------------------------------------ */
/* 3 · electron-builder.yml                                           */
/* ------------------------------------------------------------------ */

const builder = read("electron-builder.yml");
check("builder: AppImage adı sabit (x86_64)", builder.includes(`artifactName: Cracknostu-\${version}-x86_64.AppImage`));
check("builder: deb adı sabit (amd64)", builder.includes(`artifactName: Cracknostu-\${version}-amd64.deb`));
check(
  "builder: Windows adları sabit",
  builder.includes(`artifactName: Cracknostu-\${version}-setup.\${ext}`) &&
    builder.includes(`artifactName: Cracknostu-\${version}.\${ext}`),
);
check("builder: apk adı CI ile aynı kalıpta", read(".github", "workflows", "build.yml").includes(`Cracknostu-$VERSION-universal.apk`));

/* ------------------------------------------------------------------ */
/* 4 · CI yayın adımı                                                 */
/* ------------------------------------------------------------------ */

const workflow = read(".github", "workflows", "build.yml");
const listed = [...workflow.matchAll(/"(Cracknostu-\$VERSION-[^"]+|Cracknostu-\$VERSION[^"]*)"/g)].map((match) => match[1]);
check("ci: beklenen dosya listesi altı kalıp", listed.length >= 6, listed.join(", "));
check(
  "ci: listelenen kalıplar sözleşmeyle aynı",
  [
    "Cracknostu-$VERSION-setup.exe",
    "Cracknostu-$VERSION.msi",
    "Cracknostu-$VERSION-x64.msix",
    "Cracknostu-$VERSION-x86_64.AppImage",
    "Cracknostu-$VERSION-amd64.deb",
    "Cracknostu-$VERSION-universal.apk",
  ].every((pattern) => listed.includes(pattern)),
  listed.join(", "),
);
check("ci: beklenmeyen paketler yayından çıkarılır", /Beklenmeyen paket yayından çıkarıldı/.test(workflow));
check("ci: eksik dosyada yayın iptal", /Beklenen 6 dosyadan biri yok, yayın iptal edildi/.test(workflow));
check("ci: fazla dosyada yayın iptal", /Kurulum dosyası sayısı/.test(workflow) && /-ne 6/.test(workflow));
check(
  "ci: yükleme yalnızca tireli adları kapsar",
  ["dist/*-setup.exe", "dist/*.msi", "dist/*.msix", "dist/*-x86_64.AppImage", "dist/*-amd64.deb", "dist/*-universal.apk", "dist/SHA256SUMS.txt"].every(
    (glob) => workflow.includes(glob),
  ),
);
check("ci: eşleşmeyen dosyada yükleme başarısız", workflow.includes("fail_on_unmatched_files: true"));

/* ------------------------------------------------------------------ */
/* 4b · Release işi: sürüm okuması için depo gerekli                  */
/* ------------------------------------------------------------------ */

// `release` işi yalnızca artefakt indirir; `package.json`'dan sürüm okumak
// için checkout şart, aksi halde "Cannot find module './package.json'".
const jobBlocks = {};
{
  const jobsPart = workflow.split(/^jobs:\s*$/m)[1] || "";
  let current = null;
  for (const line of jobsPart.split("\n")) {
    const match = line.match(/^ {2}([a-z][a-z0-9_-]*):\s*$/);
    if (match) {
      current = match[1];
      jobBlocks[current] = [];
      continue;
    }
    if (current) jobBlocks[current].push(line);
  }
}
const jobText = (name) => (jobBlocks[name] || []).join("\n");

check("ci: release işi okunabildi", Boolean(jobBlocks.release), Object.keys(jobBlocks).join(", "));
check("ci: release işinde checkout var", jobText("release").includes("actions/checkout@v4"));
check(
  "ci: package.json okuyan her işte checkout var",
  Object.entries(jobBlocks)
    .filter(([, lines]) => lines.join("\n").includes("require('./package.json')"))
    .every(([name]) => jobText(name).includes("actions/checkout")),
  Object.keys(jobBlocks).join(", "),
);
check(
  "ci: sürüm okuması package.json yokluğunda anlaşılır hata verir",
  (workflow.match(/package\.json bulunamadı/g) || []).length >= 2,
);
check(
  "ci: checkout, artefakt indirmeden önce",
  jobText("release").indexOf("actions/checkout@v4") < jobText("release").indexOf("actions/download-artifact@v4"),
);

/* ------------------------------------------------------------------ */
/* 5 · Sürüm tutarlılığı                                              */
/* ------------------------------------------------------------------ */

check("sürüm: package.json ve tauri.conf aynı", JSON.parse(read("src-tauri", "tauri.conf.json")).version === VERSION);
check("sürüm: site " + VERSION + " yazıyor", html.includes(`Sürüm ${VERSION}`));

/* ------------------------------------------------------------------ */
/* 6 · Kısa README ve yeni güncelleme bildirimi                         */
/* ------------------------------------------------------------------ */
const readme = read("README.md");
check("README: beş gerçek doğrudan indirme bağlantısı korunur", NAMES.every((name) => readme.includes(`${BASE}${name}`)));
check("README: gerçek web sitesi bağlantısı", readme.includes("https://cracknostu.pages.dev/"));
check("README: indirme çapasındaki Türkçe İ harfi bağlantıyı bozmaz", readme.includes('href="#indir"') && readme.includes('<a id="indir"></a>'));
check("ci: derleme bildirimi yayınlanır", workflow.includes("dist/update-manifest.json") && workflow.includes("node scripts/write-update-manifest.mjs dist"));

/* ------------------------------------------------------------------ */
/* Rapor                                                              */
/* ------------------------------------------------------------------ */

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
