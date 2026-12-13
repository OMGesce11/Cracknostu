/**
 * Akıllı Hızlandırma ve Bağlantı Kurtarma Motoru — **sözleşme testi**.
 *
 * Motor dört katmandan oluşur ve bu test dördünü de kilitler:
 *
 *  1. Rust (`src-tauri/src/turbo.rs`) — eşikler (10 sn / 3 sn / 4 sn), komut
 *     adları, ayar normalleştirme, arşiv adresi, gözcü + yeniden deneme.
 *  2. Sayfa betikleri (`src-tauri/scripts/turbo.js`, `recovery.js`) — istek
 *     engelleme, yerel önbellek, 1,5 MB sınırı, üç seçenekli kurtarma ekranı.
 *  3. Köprü (`src/lib/turboBridge.ts`) — komut adları Rust ile bire bir.
 *  4. Arayüz — performans paneli, kurtarma ekranı ve yükleme şeridi gerçekten
 *     HTML'e çevrilir; kullanıcıya görünen etiketler tek tek aranır.
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

/* ------------------------------------------------------------------ */
/* 1 · Rust motoru                                                     */
/* ------------------------------------------------------------------ */

const turboRs = read("src-tauri", "src", "turbo.rs");
const libRs = read("src-tauri", "src", "lib.rs");
const browserRs = read("src-tauri", "src", "browser.rs");
const vaultRs = read("src-tauri", "src", "vault.rs");

check("Rust: zaman aşımı 10 saniye", /pub const TIMEOUT_MS: u64 = 10_000;/.test(turboRs));
check("Rust: yeniden deneme 3 saniye", /pub const RETRY_MS: u64 = 3_000;/.test(turboRs));
check("Rust: yavaş sayfa eşiği 4 saniye", /pub const SLOW_MS: u64 = 4_000;/.test(turboRs));
check(
  "Rust: turbo_settings varsayılanı 10 sn / 3 sn",
  /timeout_ms: TIMEOUT_MS,\s*retry_ms: RETRY_MS,/.test(turboRs),
);

const rustCommands = [
  "turbo_settings",
  "turbo_save_settings",
  "turbo_apply",
  "turbo_stats",
  "turbo_clear_cache",
  "turbo_recover",
  "turbo_probe",
  "turbo_recover_open",
  "turbo_retry_start",
  "turbo_retry_stop",
  "turbo_text_mode",
];
for (const command of rustCommands) {
  check(`Rust: #["tauri::command"] ${command}`, new RegExp(`pub (async )?fn ${command}\\b`).test(turboRs));
  check(`Rust: handler ${command}`, new RegExp(`turbo::${command},`).test(libRs));
}

check("Rust: mod turbo kayıtlı", /^mod turbo;$/m.test(libRs));
check("Rust: TurboRuntime yönetiliyor", /\.manage\(turbo::TurboRuntime::default\(\)\)/.test(libRs));
check(
  "Rust: gözcü sayfa yüklemede kurulur",
  /PageLoadEvent::Started => \{\s*turbo::arm\(/.test(browserRs),
);
check(
  "Rust: yükleme bitince gözcü susar (hata belgesi doğrulamasıyla)",
  /PageLoadEvent::Finished => \{[\s\S]{0,320}?turbo::settle\(/.test(browserRs) &&
    /fn is_error_document/.test(turboRs),
);
check(
  "Rust: turbo betiği kalkan betiğinden sonra enjekte edilir",
  browserRs.indexOf(".initialization_script(shield::guard_script())") <
    browserRs.indexOf(".initialization_script(turbo_script)"),
  "chrome → shield → … → turbo",
);
check(
  "Rust: kurtarma betiği turbo betiğinden sonra",
  browserRs.indexOf(".initialization_script(turbo_script)") <
    browserRs.indexOf(".initialization_script(recovery_script)"),
);
check(
  "Rust: WEB ARŞİVİ adresi",
  /Some\(format!\("https:\/\/web\.archive\.org\/web\/\{url\}"\)\)/.test(turboRs),
);
check(
  "Rust: 502/503/504 sınıflandırması",
  /"HTTP_502"|SERVER_COPY|http_status/.test(turboRs + read("src", "lib", "turbo.ts")),
);
check("Rust: gözcü ipliği jetonla iptal edilir", /is_watching\(&label, token\)/.test(turboRs));
check("Rust: yeniden deneme döngüsü 3 sn aralıkla", /is_retrying\(&label, token\)/.test(turboRs));
check("Rust: kasa eşleşmesi kurtarma 1. seçeneği", /vault::id_for_url\(&app, &trimmed\)/.test(turboRs));
check("Rust: unit testleri var", /#\[cfg\(test\)\]/.test(turboRs) && /fn normalize_clamps_bad_values/.test(turboRs));
check("Kasa: id_for_url + entry", /pub fn id_for_url/.test(vaultRs) && /pub fn entry/.test(vaultRs));
check(
  "Rust: motor kapalıyken istek hiç süzülmez",
  /if \(!settings\.enabled\) \{/.test(read("src-tauri", "scripts", "turbo.js")),
);

/* ------------------------------------------------------------------ */
/* 2 · Sayfa betikleri                                                 */
/* ------------------------------------------------------------------ */

const turboJs = read("src-tauri", "scripts", "turbo.js");
const recoveryJs = read("src-tauri", "scripts", "recovery.js");

for (const [name, source] of [
  ["turbo.js", turboJs],
  ["recovery.js", recoveryJs],
]) {
  check(`${name}: sözdizimi (node --check)`, (() => {
    try {
      new Function(source.replace("__CN_TURBO_CONFIG__", "{}"));
      return true;
    } catch {
      return false;
    }
  })());
  check(`${name}: yapılandırma yer tutucusu`, source.includes("__CN_TURBO_CONFIG__"));
}

check("turbo.js: Cache Storage adı", /cracknostu-turbo-v1/.test(turboJs));
check("turbo.js: 1,5 MB kaynak sınırı", /1500000/.test(turboJs));
check("turbo.js: fetch sarmalayıcısı", /window\.fetch = function/.test(turboJs));
check("turbo.js: XHR sarmalayıcısı", /XMLHttpRequest/.test(turboJs));
check("turbo.js: sendBeacon engeli", /sendBeacon/.test(turboJs));
check(
  "turbo.js: YouTube'da ağ isteği anti-adblock için kesilmez",
  /function shouldBlockNetwork\(value\)/.test(turboJs) &&
    /function isYoutubePage\(\)/.test(turboJs) &&
    /shouldBlockNetwork\(url\)/.test(turboJs),
);
check("turbo.js: ağır alan adı listesi", /doubleclick\.net/.test(turboJs) && /googletagmanager\.com/.test(turboJs));
check("turbo.js: metin modu", /function textMode\(\)/.test(turboJs) && /data-cn-text-mode/.test(turboJs));
check("turbo.js: sayfa sayaç yüzeyi", /window\.__cnTurbo = \{/.test(turboJs));

check("recovery.js: ekran adı", recoveryJs.includes("Cracknostu Akıllı Kurtarma Ekranı"));
const optionLabels = [
  "1. Çevrimdışı Kasadan Aç",
  "2. Web Arşivinden (Wayback Machine) Getir",
  "3. Akıllı Otomatik Yeniden Deneme",
];
for (const label of optionLabels) {
  check(`recovery.js: seçenek metni — ${label}`, recoveryJs.includes(label));
}
check(
  "recovery.js: seçenek sırası kasa → arşiv → deneme",
  recoveryJs.indexOf(optionLabels[0]) < recoveryJs.indexOf(optionLabels[1]) &&
    recoveryJs.indexOf(optionLabels[1]) < recoveryJs.indexOf(optionLabels[2]),
);
check("recovery.js: zaman aşımı CONFIG.timeoutMs", /CONFIG\.timeoutMs/.test(recoveryJs));
check("recovery.js: yeniden deneme CONFIG.retryMs", /CONFIG\.retryMs/.test(recoveryJs));
check("recovery.js: 3 sn'de bir yoklama", /setInterval\(tick, RETRY_MS\)/.test(recoveryJs));
check("recovery.js: hafif kontrol no-cors", /mode: "no-cors"/.test(recoveryJs));
check("recovery.js: 502/503/504 algılama", recoveryJs.includes("(502|503|504|520|521|522|523|524)"));
check("recovery.js: alt çerçevelerde çizilmez", /window\.top !== window\.self/.test(recoveryJs));

/* ------------------------------------------------------------------ */
/* 3 · Köprü sözleşmesi                                                */
/* ------------------------------------------------------------------ */

const bridge = read("src", "lib", "turboBridge.ts");
for (const command of rustCommands) {
  check(`Köprü: ${command} çağrısı`, bridge.includes(`"${command}"`));
}
check("Köprü: turbo-event aboneliği", /TURBO_EVENT = "turbo-event"/.test(bridge));
check("Köprü: kurtarma yanıtı biçimi", /export type RecoveryWire/.test(bridge));
check(
  "Köprü: Tauri dışında sessiz",
  (bridge.match(/if \(!isTauriRuntime\) return/g) ?? []).length >= 8,
);

/* ------------------------------------------------------------------ */
/* 4 · Arayüz (gerçek render)                                          */
/* ------------------------------------------------------------------ */

const entry = path.join(root, "node_modules", ".cache-turbo-entry.tsx");
fs.writeFileSync(
  entry,
  [
    'export { PerformancePanel } from "../src/components/PerformancePanel";',
    'export { RecoveryScreen } from "../src/components/RecoveryScreen";',
  ].join("\n"),
);

const bundle = await build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"],
  logLevel: "silent",
});

const moduleFile = path.join(root, "node_modules", ".cache-turbo.cjs");
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const ui = require(moduleFile);

const html = (element) => renderToStaticMarkup(element);
const noop = () => {};

/* Performans paneli: iki ana anahtar ve eşik seçenekleri */
const panel = html(
  React.createElement(ui.PerformancePanel, {
    settings: {
      enabled: true,
      autoRecover: true,
      blockHeavy: true,
      cacheAssets: true,
      timeoutMs: 10000,
      retryMs: 3000,
    },
    stats: {
      blocked: 12,
      heavyBlocked: 3,
      cacheHits: 4,
      savedBytes: 2_400_000,
      textMode: false,
      site: "ornek.com",
      enabled: true,
    },
    probe: null,
    probing: false,
    slow: false,
    textMode: false,
    desktop: true,
    onSettings: noop,
    onProbe: noop,
    onClearCache: noop,
    onFastRead: noop,
  }),
);

check("Panel: bölüm adı 'Performans ve Ağ'", panel.includes("Performans ve Ağ"));
check("Panel: 'Turbo Hızlandırma Modu' anahtarı", panel.includes("Turbo Hızlandırma Modu"));
check("Panel: 'Otomatik Kurtarma' anahtarı", panel.includes("Otomatik Kurtarma"));
check("Panel: ağır kaynak anahtarı", panel.includes("Ağır kaynakları engelle"));
check("Panel: yerel önbellek anahtarı", panel.includes("Yerel önbellek"));
check("Panel: 10 sn zaman aşımı seçeneği", panel.includes(">10 sn<"));
check("Panel: 3 sn yeniden deneme seçeneği", panel.includes(">3 sn<"));
check("Panel: canlı sayaçlar", panel.includes("Engellenen istek") && panel.includes("Önbellek isabeti"));
check("Panel: kazanılan veri biçimi", panel.includes("2.3 MB"));
check("Panel: 'Bağlantıyı sına'", panel.includes("Bağlantıyı sına"));
check("Panel: 'Önbelleği temizle'", panel.includes("Önbelleği temizle"));
check("Panel: hızlı okuma düğmesi", panel.includes("Hızlı Okuma Moduna Geç") && panel.includes("<svg"));
check("Panel: kurtarma açıklaması", panel.includes("502/503/504"));

/* Kurtarma ekranı: başlık + üç seçenek, sabit sıra */
const recovery = html(
  React.createElement(ui.RecoveryScreen, {
    offer: {
      url: "https://ornek.com/yazi",
      failure: {
        kind: "timeout",
        code: "ERR_CONNECTION_TIMED_OUT",
        title: "Bağlantı zaman aşımına uğradı",
        detail: "Sunucu 10 saniye içinde yanıt vermedi.",
        httpStatus: null,
        retryable: true,
      },
      options: [
        {
          id: "vault",
          index: 1,
          title: "1. Çevrimdışı Kasadan Aç",
          description: "Diskteki yerel kopya anında açılır.",
          available: true,
          hint: "",
          auto: true,
        },
        {
          id: "archive",
          index: 2,
          title: "2. Web Arşivinden (Wayback Machine) Getir",
          description: "Wayback Machine kopyası yüklenir.",
          available: true,
          hint: "",
          auto: false,
        },
        {
          id: "retry",
          index: 3,
          title: "3. Akıllı Otomatik Yeniden Deneme",
          description: "3 saniyede bir yoklanır.",
          available: true,
          hint: "",
          auto: false,
        },
      ],
      vault: { id: "k1", title: "Örnek yazı", savedAt: "2026-11-02" },
      archiveUrl: "https://web.archive.org/web/https://ornek.com/yazi",
      auto: "vault",
    },
    attempt: 2,
    probe: null,
    desktop: true,
    onOption: noop,
    onProbe: noop,
    onDismiss: noop,
  }),
);

check("Kurtarma: ekran adı", recovery.includes("Cracknostu Akıllı Kurtarma Ekranı"));
check("Kurtarma: hata kodu gösterilir", recovery.includes("ERR_CONNECTION_TIMED_OUT"));
check("Kurtarma: alan adı", recovery.includes("ornek.com"));
for (const label of optionLabels) {
  check(`Kurtarma: seçenek — ${label}`, recovery.includes(label));
}
check("Kurtarma: seçenek sırası 1 → 2 → 3",
  recovery.indexOf("1. Çevrimdışı") < recovery.indexOf("2. Web Arşivinden") &&
  recovery.indexOf("2. Web Arşivinden") < recovery.indexOf("3. Akıllı Otomatik"));
check("Kurtarma: otomatik rozeti", recovery.includes("otomatik"));
check("Kurtarma: kasa kaydı bilgisi", recovery.includes("Örnek yazı"));
check("Kurtarma: deneme sayacı", recovery.includes("2. deneme"));
check("Kurtarma: 'Yine de bekleyeyim'", recovery.includes("Yine de bekleyeyim"));
check("Kurtarma: bağlantı sınaması", recovery.includes("Bağlantıyı sına"));

/* Kasa kaydı yoksa 1. seçenek pasif, nedeni yazılı */
const noVault = html(
  React.createElement(ui.RecoveryScreen, {
    offer: {
      url: "https://yok.example/",
      failure: {
        kind: "dns",
        code: "ERR_NAME_NOT_RESOLVED",
        title: "Alan adı çözümlenemedi",
        detail: "DNS bu adresi tanımadı.",
        httpStatus: null,
        retryable: true,
      },
      options: [
        {
          id: "vault",
          index: 1,
          title: "1. Çevrimdışı Kasadan Aç",
          description: "",
          available: false,
          hint: "Bu site için kasa kaydı yok.",
          auto: false,
        },
        {
          id: "archive",
          index: 2,
          title: "2. Web Arşivinden (Wayback Machine) Getir",
          description: "Wayback Machine kopyası yüklenir.",
          available: true,
          hint: "",
          auto: false,
        },
        {
          id: "retry",
          index: 3,
          title: "3. Akıllı Otomatik Yeniden Deneme",
          description: "3 saniyede bir yoklanır.",
          available: true,
          hint: "",
          auto: true,
        },
      ],
      vault: null,
      archiveUrl: null,
      auto: "retry",
    },
    attempt: 0,
    desktop: true,
    onOption: noop,
    onProbe: noop,
    onDismiss: noop,
  }),
);
check("Kurtarma: kasa yoksa nedeni görünür", noVault.includes("Bu site için kasa kaydı yok."));
check(
  "Kurtarma: kasa yoksa düğme pasif",
  (noVault.match(/data-recovery-option="vault"[\s\S]*?disabled=""/) ?? []).length > 0,
);
check("Kurtarma: kasa yoksa 3. seçenek otomatik", /data-recovery-option="retry"[\s\S]*?otomatik/.test(noVault));

/* Yükleme şeridi tamamen kaldırıldı: adres çubuğu ile sayfa arasında
   hiçbir şerit yok (üstte boş alan bırakmıyordu). */
const toolbarTsx = read("src", "components", "Toolbar.tsx");
check("Şerit: LoadMeter bileşeni silindi", !fs.existsSync(path.join(root, "src/components/LoadMeter.tsx")));
check("Şerit: Toolbar'da hızlı okuma şeridi yok", !toolbarTsx.includes("LoadMeter"));
check("Şerit: eski şerit metni hiçbir yerde yok", !read("src", "App.tsx").includes("Hızlı Okuma Moduna Geç") && !toolbarTsx.includes("Hızlı Okuma Moduna Geç"));

/* ------------------------------------------------------------------ */
/* 5 · Bağlantı noktaları (App, ayarlar)                               */
/* ------------------------------------------------------------------ */

const appTsx = read("src", "App.tsx");
const prefs = read("src", "lib", "preferences.ts");
const dialog = read("src", "components", "PreferencesDialog.tsx");

check("App: motor bağlı", /useTurbo\(\{/.test(appTsx));
check("App: kurtarma ekranı çizilir", /<RecoveryScreen/.test(appTsx));
check("App: kurtarma açıkken webview gizlenir ve medya duraklar", appTsx.includes("visible: !shellScreen && !turbo.recovery") && appTsx.includes("suspendMedia: shellScreen || Boolean(turbo.recovery)"));
check(
  "App: hızlı okuma yalnızca ayarlar panelinden",
  /onTurboFastRead=\{\(\) => void turbo\.fastRead\(\)\}/.test(appTsx) &&
    !/onFastRead=\{\(\) => void turbo\.fastRead\(\)\}/.test(appTsx),
);
check("App: ayarlar paneli beslenir", /turboSettings=\{turbo\.settings\}/.test(appTsx));

check("Tercihler: turbo bloğu", /turbo: TurboSettings;/.test(prefs));
check("Tercihler: varsayılan", /turbo: DEFAULT_TURBO,/.test(prefs));
check("Tercihler: normalleştirme", /turbo: normalizeTurbo\(parsed\.turbo\)/.test(prefs));

check(
  "Ayarlar: 'Performans' sekmesi",
  /label=\{t\("settings\.performance"\)\}/.test(dialog) &&
    read("src", "i18n", "locales", "tr.ts").includes('"settings.performance": "Performans"'),
);
check("Ayarlar: performans bölümü", /section === "performance" && \(/.test(dialog));
check("Ayarlar: performans paneli kullanılır", /<PerformancePanel/.test(dialog));

/* ------------------------------------------------------------------ */
/* Rapor                                                               */
/* ------------------------------------------------------------------ */

let failed = 0;
for (const [ok, name, extra] of results) {
  if (!ok) failed += 1;
  const mark = ok ? "✓" : "✗";
  console.log(`${mark} ${name}${extra && !ok ? ` — ${extra}` : ""}`);
}
console.log(`\n${results.length - failed}/${results.length} kontrol geçti`);
if (failed > 0) {
  console.error(`${failed} kontrol başarısız`);
  process.exit(1);
}
