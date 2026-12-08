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

/* 2 · Chromium kodekler + paket içeriği                               */
/* ------------------------------------------------------------------ */

/*
 * Masaüstü artık **Electron (Chromium)** ile paketlenir: H.264/AAC, WebM ve
 * HLS/DASH kutudan çıktığı gibi çalışır, GStreamer/WebKitGTK kurulumu
 * gerekmez. Bu yüzden eski "AppImage içine GStreamer gömme" denetimlerinin
 * yerini **Chromium paket denetimleri** alır.
 */

const builder = read("electron-builder.yml");
const appimage = conf?.bundle?.linux?.appimage || {};

check("tauri.conf: kodek gömme ayarı duruyor (mobil/Tauri yolu)", appimage.bundleMediaFramework === true);
check(
  "electron-builder: Linux paketleri AppImage + deb",
  /linux:[\s\S]*?AppImage[\s\S]*?deb/.test(builder) || /linux:[\s\S]*?- deb/.test(builder),
);
check("electron-builder: Windows paketleri nsis + msi", /win:[\s\S]*?nsis[\s\S]*?msi/.test(builder));
check(
  "electron-builder: enjeksiyon betikleri pakete girer",
  builder.includes("app-scripts") && builder.includes("src-tauri/scripts"),
);
check(
  "electron-builder: medya/sayfa betikleri paket içinde doğrulanır",
  workflow.includes("resources/app-scripts/turbo.js") && workflow.includes("resources/app-scripts/shield_guard.js"),
);
check("build.yml: GStreamer kurulumu gerekmez (Chromium kodekleri dâhil)", !workflow.includes("gstreamer1.0-plugins-base"));
check(
  "build.yml: Linux işi electron-builder kullanır",
  workflow.includes("electron-builder --linux AppImage deb"),
);
check(
  "build.yml: AppImage içeriği açılır ve denetlenir",
  workflow.includes("--appimage-extract") && workflow.includes("squashfs-root"),
);
check(
  "build.yml: paket yapısı (app + app-scripts) aranır",
  [
    "test -f squashfs-root/resources/app.asar",
    'for entry in \'"main.cjs"\' \'"preload.cjs"\' \'"tab-preload.cjs"\' \'"assets"\'; do',
    "test -d squashfs-root/resources/app-scripts",
  ].every((line) => workflow.includes(line)),
);
check(
  "build.yml: .deb içeriği denetlenir",
  workflow.includes("dpkg-deb -c") && workflow.includes("resources/app-scripts/turbo.js"),
);
// `set -o pipefail` açıkken `dpkg-deb -c | grep -q` SIGPIPE verir: grep erken
// çıkar, boru kapanır, dpkg-deb "write error" ile döner → adım kırılır.
check(
  "build.yml: deb denetimi SIGPIPE üretmez (grep -F + >/dev/null)",
  workflow.includes("dpkg-deb -c \"$DEB\" | grep -F 'resources/app-scripts/turbo.js' >/dev/null"),
);
check(
  "build.yml: hiçbir boruda `grep -q` yok (pipefail güvenli)",
  !/\|[^|\n]*\bgrep\b[^\n]*\s-q\b/.test(workflow),
);
check("build.yml: YAML sekmelerle bozulmamış", !/^\t/m.test(workflow));

// Medya ayarları: pipeline bozulmadan yalnız kodek/GPU/önbellek ayarları.
check(
  "media.rs: otomatik oynatma + GPU + önbellek",
  mediaRs.includes("set_media_playback_requires_user_gesture(false)") &&
    mediaRs.includes("HardwareAccelerationPolicy::Always") &&
    mediaRs.includes("CacheModel::WebBrowser"),
);

check(
  "README: Arch Linux ek paket gerekmez",
  /Arch Linux/.test(readme) && /AppImage/.test(readme) && /kodek/i.test(readme),
);
check(
  "BUILD.md: Electron masaüstü derlemesi anlatılır",
  /electron-builder/.test(buildDoc) || /Electron/.test(buildDoc),
);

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
