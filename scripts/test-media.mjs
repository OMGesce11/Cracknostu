/**
 * ADIM 15 — "kutudan çıktığı gibi video" sözleşmesi.
 *
 * İki değişikliği kilitler:
 *
 *  1. **Doğal kimlik, sahte Safari yok.** Alt webview'ler motorun kendi sistem
 *     User-Agent'ıyla açılır; sahte `Macintosh … Safari/605.1.15` kimliği
 *     tamamen kaldırıldı (YouTube'da `?themeRefresh=1` döngüsüne ve Shorts
 *     donmasına yol açıyordu). Tek istisna `google.com` (ve alt alan adları):
 *     orada Chrome kimliği kullanılır (“Chrome İndir” uyarısı / Web Store
 *     kısıtı için). H.264/MP4 tercihi artık GStreamer kodek sıralamasıyla
 *     yapılır (bkz. `tune_codecs`).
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
/* 1 · Doğal kimlik + H.264 tercihi + önbellek                         */
/* ------------------------------------------------------------------ */

check(
  "ua.rs: sahte Safari kimliği tamamen kaldırıldı",
  !uaRs.includes("SAFARI_IDENTITY") &&
    !uaRs.includes("safari_user_agent") &&
    !uaRs.includes("Version/17.6 Safari/605.1.15"),
);
check(
  "ua.rs: doğal kimlik (None) varsayılan",
  /pub fn user_agent_override\(url: &str\) -> Option<String>/.test(uaRs) &&
    /if is_google_host\(url\) \{\s*Some\(chrome_user_agent\(\)\)\s*\} else \{\s*None\s*\}/.test(
      uaRs,
    ),
);
check("ua.rs: google.com denetimi", /pub fn is_google_host\(url: &str\) -> bool/.test(uaRs));
check(
  "ua.rs: yalnızca google.com + alt alan adları Chrome'a düşer",
  uaRs.includes('host == "google.com"') && uaRs.includes('host.ends_with(".google.com")'),
);
check("ua.rs: Chrome kimliği hâlâ üretilebilir (yalnız google)", /pub fn chrome_user_agent\(\) -> String/.test(uaRs));
check(
  "ua.rs: Rust birim testleri (doğal kimlik + google ayrımı)",
  /fn varsayilan_kimlik_gecersiz_kilma_yok\(\)/.test(uaRs) &&
    /fn google_alinan_adinda_chrome_kimligi\(\)/.test(uaRs),
);

check(
  "browser.rs: kimlik geçersiz kılması yalnızca google için",
  /let user_agent = ua::user_agent_override\(url\.as_str\(\)\);/.test(browserRs) &&
    /Some\(agent\) => builder\.user_agent\(&agent\)[\s\S]{0,40}None => builder/.test(browserRs),
);
check(
  "browser.rs: zincirde koşulsuz user_agent yok",
  !/\.user_agent\(&user_agent\)\n\s*\.initialization_script/.test(browserRs),
);
check(
  "browser.rs: kimlik seçimi url taşınmadan önce",
  browserRs.indexOf("let user_agent = ua::user_agent_override") <
    browserRs.indexOf("WebviewBuilder::new(label, WebviewUrl::External(url))"),
);

const mediaRs = read("src-tauri", "src", "media.rs");
const libRs = read("src-tauri", "src", "lib.rs");

for (const setting of [
  "set_media_playback_requires_user_gesture(false)",
  "set_enable_mediasource(true)",
  "set_enable_media_stream(true)",
  "set_enable_page_cache(true)",
  "set_hardware_acceleration_policy(HardwareAccelerationPolicy::Always)",
]) {
  check(`media.rs: ${setting}`, mediaRs.includes(setting));
}
check(
  "media.rs: WebContext disk önbelleği WebBrowser",
  mediaRs.includes("context.set_cache_model(CacheModel::WebBrowser)") &&
    mediaRs.includes("view.context()"),
);
check(
  "media.rs: ayarlar Linux hedefinde uygulanır",
  /#\[cfg\(target_os = "linux"\)\][\s\S]{0,900}HardwareAccelerationPolicy::Always/.test(mediaRs),
);
check(
  "lib.rs: H.264/MP4 tercihi (VP9/AV1 çözücüleri devre dışı)",
  /fn tune_codecs\(\)/.test(libRs) &&
    libRs.includes("GST_PLUGIN_FEATURE_RANK") &&
    libRs.includes("avdec_h264:MAX") &&
    ["vp9dec", "av1dec", "dav1ddec"].every((name) => libRs.includes(`"${name}"`)),
);
check(
  "lib.rs: kodek ayarı herhangi bir webview'den önce",
  libRs.indexOf("tune_codecs();") < libRs.indexOf("tauri::Builder::default()"),
);
check(
  "lib.rs: kullanıcı GST sıralaması verirse dokunulmaz",
  /var_os\(RANK_ENV\)\.is_some\(\) \{\s*return;/.test(libRs),
);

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
