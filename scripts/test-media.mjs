/**
 * ADIM 15 — "kutudan çıktığı gibi video" sözleşmesi.
 *
 * İki değişikliği kilitler:
 *
 *  1. **Safari/WebKit kimliği.** Alt webview'ler varsayılan olarak macOS Safari
 *     kimliğiyle açılır; YouTube bu kimlikle VP9/AV1 yerine standart
 *     **H.264/MP4** akışı sunar, dolayısıyla kullanıcı ek kodek paketi kurmaz.
 *     Tek istisna `google.com` (ve alt alan adları): orada Chrome kimliği
 *     kullanılır (“Chrome İndir” uyarısı / Web Store kısıtı için).
 *  2. **Kodekler AppImage'ın içinde.** Linux işi GStreamer eklentilerini kurar
 *     ve `bundleMediaFramework` ile `.AppImage` içine gömer; ayrıca derleme
 *     sonrası paketin içinde eklentilerin gerçekten bulunduğu doğrulanır.
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const uaRs = read("src-tauri", "src", "ua.rs");
const browserRs = read("src-tauri", "src", "browser.rs");
const conf = JSON.parse(read("src-tauri", "tauri.conf.json"));
const workflow = read(".github", "workflows", "build.yml");
const readme = read("README.md");
const buildDoc = read("BUILD.md");

/* ------------------------------------------------------------------ */
/* 1 · Safari WebKit kimliği                                           */
/* ------------------------------------------------------------------ */

const SAFARI_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15";

check("ua.rs: Safari kimliği birebir sabit", uaRs.includes(SAFARI_UA));
check("ua.rs: `safari_user_agent()` dışa açık", /pub fn safari_user_agent\(\) -> String/.test(uaRs));
check("ua.rs: adrese göre kimlik seçici", /pub fn user_agent_for\(url: &str\) -> String/.test(uaRs));
check("ua.rs: google.com denetimi", /pub fn is_google_host\(url: &str\) -> bool/.test(uaRs));
check(
  "ua.rs: yalnızca google.com + alt alan adları Chrome'a düşer",
  /host == "google\.com" \|\| host\.ends_with\("\.google\.com"\)/.test(uaRs),
);
check(
  "ua.rs: varsayılan dal Safari",
  /if is_google_host\(url\) \{\s*safari_user_agent\(\)/.test(uaRs) === false &&
    /if is_google_host\(url\) \{\s*chrome_user_agent\(\)\s*\} else \{\s*safari_user_agent\(\)/.test(uaRs),
);
check("ua.rs: Chrome kimliği hâlâ üretilebilir", /pub fn chrome_user_agent\(\) -> String/.test(uaRs));
check(
  "ua.rs: Safari kimliğinde Chrome izi yok",
  !/SAFARI_IDENTITY[\s\S]{0,240}Chrome\//.test(uaRs),
);
check(
  "ua.rs: Rust birim testleri (Safari + google ayrımı)",
  /fn safari_kimligi_birebir_istenen_dize\(\)/.test(uaRs) &&
    /fn varsayilan_kimlik_safari\(\)/.test(uaRs) &&
    /fn google_alinan_adinda_chrome_kimligi\(\)/.test(uaRs),
);

check(
  "browser.rs: webview kimliği adrese göre seçilir",
  /let user_agent = ua::user_agent_for\(url\.as_str\(\)\);/.test(browserRs) &&
    /\.user_agent\(&user_agent\)/.test(browserRs),
);
check(
  "browser.rs: eski sabit (Chrome) kimlik kullanılmıyor",
  !/\.user_agent\(&ua::chrome_user_agent\(\)\)/.test(browserRs),
);
check(
  "browser.rs: kimlik seçimi url taşınmadan önce",
  browserRs.indexOf("let user_agent = ua::user_agent_for") <
    browserRs.indexOf("WebviewBuilder::new(label, WebviewUrl::External(url))"),
);

/* ------------------------------------------------------------------ */
/* 2 · Medya kodekleri AppImage içinde                                 */
/* ------------------------------------------------------------------ */

const appimage = conf?.bundle?.linux?.appimage || {};
check("tauri.conf: bundleMediaFramework açık", appimage.bundleMediaFramework === true);

for (const pkg of [
  "gstreamer1.0-plugins-base",
  "gstreamer1.0-plugins-good",
  "gstreamer1.0-plugins-bad",
  "gstreamer1.0-plugins-ugly",
  "gstreamer1.0-libav",
]) {
  check(`build.yml: ${pkg} kurulur`, workflow.includes(pkg));
}
check("build.yml: gst-inspect aracı kurulur (gstreamer1.0-tools)", workflow.includes("gstreamer1.0-tools"));
const gstInstallLines = workflow
  .split("\n")
  .filter((line) => /^\s+\S/.test(line) && !line.trim().startsWith("#") && /gstreamer/.test(line));
const gstDevPackages = gstInstallLines.filter((line) => /-dev\b/.test(line));
check(
  "build.yml: kurulan GStreamer paketlerinde `-dev` yok (libunwind-dev çakışması)",
  gstDevPackages.length === 0,
  gstDevPackages.map((line) => line.trim()).join(", "),
);
check(
  "build.yml: apt adımı tek seferde çözülebilir (yalnızca çalışma zamanı)",
  /gstreamer1\.0-libav \\\n\s+gstreamer1\.0-gl \\\n\s+gstreamer1\.0-tools\n/.test(workflow),
);
check("build.yml: kodek varlığı denetlenir (gst-inspect)", workflow.includes("gst-inspect-1.0"));
check(
  "build.yml: H.264/AAC/HLS/DASH denetimi",
  ["avdec_h264", "avdec_aac", "hlsdemux", "dashdemux"].every((plugin) => workflow.includes(plugin)),
);
check(
  "build.yml: HLS eklentisi doğru adla aranır (hlsdemux, hlsdl değil)",
  !/gst-inspect-1\.0 hlsdl|for plugin in[^\n]*\bhlsdl\b/.test(workflow),
  "Ubuntu 22.04'te HLS eklentisi `hlsdemux`; `hlsdl` üçüncü parti bir kütüphanedir",
);
check(
  "build.yml: derleme öncesi gömme ayarı doğrulanır",
  workflow.includes(`grep -q '"bundleMediaFramework": true' src-tauri/tauri.conf.json`),
);
check(
  "build.yml: AppImage içeriği açılır ve denetlenir",
  workflow.includes("--appimage-extract") && workflow.includes("squashfs-root"),
);
check(
  "build.yml: paket içinde libav/isomp4/playback aranır",
  ["libgstlibav.so", "libgstisomp4.so", "libgstplayback.so"].every((lib) => workflow.includes(lib)),
);
check("build.yml: kodekler yoksa iş başarısız olur", /✗ GStreamer eklentileri AppImage içinde bulunamadı"; exit 1/.test(workflow));
check("build.yml: YAML sekmelerle bozulmamış", !/^\t/m.test(workflow));

check(
  "README: Arch Linux ek paket gerekmez",
  /Arch Linux/.test(readme) && /AppImage/.test(readme) && /kodek/i.test(readme),
);
check("BUILD.md: kodek gömme notu", /gstreamer1\.0-libav/.test(buildDoc) || /bundleMediaFramework/.test(buildDoc));

/* ------------------------------------------------------------------ */
/* Rapor                                                               */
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
