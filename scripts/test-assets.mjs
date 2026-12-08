/**
 * Marka görselleri: logo **gömülü varlık** olarak mı geliyor?
 *
 * Electron üretim paketi arayüzü `file://` ile yükler. `src="/logo-ink.png"`
 * gibi mutlak bir yol dosya sistemi köküne (`/logo-ink.png`) gider ve görsel
 * kırılır — `.AppImage` / `.exe` içinde boş bir `alt="Cracknostu"` kalır.
 *
 * Bu süit üç şeyi kilitler:
 *  1. `src/` içinde mutlak varlık yolu **yok**.
 *  2. Logo `?inline` ile içe aktarılır (Vite `data:` URI'ye gömer) → hangi
 *     protokol olursa olsun (file://, asar, http) görünür.
 *  3. Derleme çıktısı da bunu doğrular: `dist/index.html` göreli yol kullanır,
 *     JS paketinde logo base64 gömülüdür, ayrı PNG dosyasına işaret etmez.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const COMPONENTS = ["HomePage", "Sidebar", "TabStrip"];

/* ------------------------------------------------------------------ */
/* 1 · Kaynakta mutlak varlık yolu yok                                */
/* ------------------------------------------------------------------ */

const componentSources = Object.fromEntries(
  COMPONENTS.map((name) => [name, read("src", "components", `${name}.tsx`)]),
);

for (const [name, source] of Object.entries(componentSources)) {
  check(`${name}: mutlak logo yolu yok`, !source.includes('"/logo-ink.png"') && !source.includes("'/logo-ink.png'"));
  check(`${name}: LOGO_INK kullanılıyor`, source.includes("LOGO_INK") && source.includes("src={LOGO_INK}"));
  check(`${name}: marka modülünü içe aktarıyor`, /import \{ LOGO_INK \} from "\.\.\/lib\/brand";/.test(source));
}

// `src/` genelinde `<img src="/...">` biçiminde mutlak yol kalmamalı.
const srcFiles = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(tsx?|jsx?)$/.test(entry.name) && !/\.test\./.test(entry.name)) srcFiles.push(full);
  }
})(path.join(root, "src"));

const absoluteRefs = srcFiles.filter((file) => /src="\/[^"]*\.(png|jpe?g|gif|webp|avif|svg)"/.test(fs.readFileSync(file, "utf8")));
check("src: hiçbir bileşende mutlak görsel yolu yok", absoluteRefs.length === 0, absoluteRefs.map((f) => path.relative(root, f)).join(", "));

/* ------------------------------------------------------------------ */
/* 2 · Gömülü varlık                                                  */
/* ------------------------------------------------------------------ */

const brand = read("src", "lib", "brand.ts");
check("marka: logo `?inline` ile içe aktarılır", /import logoInk from "\.\.\/assets\/logo-ink\.png\?inline";/.test(brand));
check("marka: LOGO_INK dışa aktarılır", /export const LOGO_INK: string = logoInk;/.test(brand));
check("marka: logo dosyası src/assets altında", fs.existsSync(path.join(root, "src/assets/logo-ink.png")));
check("marka: public kopyası kaldırıldı (çift kaynak yok)", !fs.existsSync(path.join(root, "public/logo-ink.png")));
check("marka: site kendi kopyasını korur", fs.existsSync(path.join(root, "site/assets/logo-ink.png")));
check(
  "marka: `?inline` için tip bildirimi var",
  read("src", "vite-env.d.ts").includes('declare module "*.png?inline"'),
);

const logoBytes = fs.statSync(path.join(root, "src/assets/logo-ink.png")).size;
check("marka: logo makul boyutta (gömme için)", logoBytes > 1000 && logoBytes < 200_000, `${logoBytes} B`);

/* ------------------------------------------------------------------ */
/* 3 · Derleme çıktısı                                                */
/* ------------------------------------------------------------------ */

const distIndex = read("dist", "index.html");
check("derleme: favicon göreli (./logo-mark.png)", distIndex.includes('href="./logo-mark.png"') && !distIndex.includes('href="/logo-mark.png"'));
check("derleme: betik/stil yolları göreli", !/(src|href)="\/(assets|src)\//.test(distIndex));

const assetDir = path.join(root, "dist/assets");
const scripts = fs.readdirSync(assetDir).filter((name) => name.endsWith(".js"));
const bundle = scripts.map((name) => fs.readFileSync(path.join(assetDir, name), "utf8")).join("\n");

check(
  "derleme: logo base64 olarak gömülü",
  /data:image\/png;base64,[A-Za-z0-9+/=]{1000,}/.test(bundle),
);
check(
  "derleme: logo ayrı dosyaya referans vermiyor",
  !bundle.includes("logo-ink-") && !fs.readdirSync(assetDir).some((name) => name.startsWith("logo-ink")),
);
check("derleme: gömülü logo makul boyutta", (bundle.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/) || [""])[0].length > 9000);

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
