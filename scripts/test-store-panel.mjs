/**
 * Eklenti Mağazası panelinin **gerçek** render testi.
 *
 * Panel `react-dom/server` ile HTML'e çevrilir (Tauri gerekmez) ve mağaza
 * deneyiminin parçaları tek tek aranır:
 *
 *  - başlık ve "Eklenti Mağazası" kimliği,
 *  - “GreasyFork & Açık Eklenti Mağazasında Ara” arama kutusu,
 *  - Chrome Web Store ve GreasyFork hızlı erişim düğmeleri,
 *  - yedi hazır eklentinin adları (uBlock tarzı engelleyici, Dark Reader,
 *    SponsorBlock, çevirici, video hızlandırıcı, çerez reddedici, yakınlaştırıcı),
 *  - aç/kapat anahtarları ve `.crx` sınırı açıklaması.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

// Panel TSX → tek dosya JS (react dışarıda kalır).
const bundle = await build({
  entryPoints: [path.join(root, "src", "components", "ExtensionsPanel.tsx")],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"],
  logLevel: "silent",
});

const code = bundle.outputFiles[0].text;
const moduleFile = path.join(root, "node_modules", ".cache-cracknostu-panel.cjs");
const fs = await import("node:fs");
fs.mkdirSync(path.dirname(moduleFile), { recursive: true });
fs.writeFileSync(moduleFile, code);
const { ExtensionsPanel } = require(moduleFile);

const builtin = (id, name, description, category) => ({
  id,
  name,
  description,
  kind: "builtin",
  enabled: false,
  category,
  matches: ["*"],
  origin: "Cracknostu",
  updatedAt: "",
});

const extensions = [
  builtin("adblock", "uBlock Tarzı Reklam & İzleyici Engelleyici", "Reklam kutularını engeller.", "Gizlilik"),
  builtin("dark-mode", "Dark Reader (Her Siteye Akıllı Gece Modu)", "Koyu tema.", "Görünüm"),
  builtin("youtube-clean", "SponsorBlock (YouTube Sponsor Atlama)", "Sponsorları geçer.", "Video"),
  builtin("video-speed", "HTML5 Video Hızlandırıcı", "1,75× hız.", "Video"),
  builtin("page-translate", "Anlık Sayfa Çevirici", "Türkçeye çevirir.", "Araçlar"),
  builtin("cookie-decline", "Otomatik Çerez Reddedici", "Çerezleri reddeder.", "Gizlilik"),
  builtin("zoom-boost", "Sayfa Yakınlaştırıcı ve Yazı Büyütücü", "%112 büyütür.", "Görünüm"),
  {
    id: "user-1",
    name: "Kendi Betiğim",
    description: "1200 karakter · userscript",
    kind: "userscript",
    enabled: true,
    matches: ["ornek.com"],
    origin: "https://greasyfork.org/scripts/1.user.js",
    updatedAt: "1",
  },
];

const noop = () => {};
const markup = renderToStaticMarkup(
  React.createElement(ExtensionsPanel, {
    extensions,
    busy: false,
    onToggle: noop,
    onAddFromFile: noop,
    onRemove: noop,
    onInstallUrl: async () => {},
    onSearch: async () => [],
    onInstallHit: async () => {},
    onOpenLink: noop,
    onClose: noop,
  }),
);

check("panel: Eklenti Mağazası başlığı", markup.includes("Eklenti Mağazası"));
check(
  "panel: arama kutusu ipucu birebir",
  markup.includes("GreasyFork &amp; Açık Eklenti Mağazasında Ara") ||
    markup.includes("GreasyFork & Açık Eklenti Mağazasında Ara"),
);
check("panel: arama girdisi işaretli", markup.includes("data-store-search"));
check("panel: Chrome Web Store düğmesi", markup.includes("Chrome Web Store"));
check("panel: GreasyFork düğmesi", markup.includes(">GreasyFork<"));
check("panel: Ara düğmesi", markup.includes(">Ara<"));
check("panel: uBlock tarzı engelleyici listede", markup.includes("uBlock Tarzı Reklam"));
check("panel: Dark Reader listede", markup.includes("Dark Reader (Her Siteye Akıllı Gece Modu)"));
check("panel: SponsorBlock listede", markup.includes("SponsorBlock (YouTube Sponsor Atlama)"));
check("panel: HTML5 video hızlandırıcı listede", markup.includes("HTML5 Video Hızlandırıcı"));
check("panel: anlık çevirici listede", markup.includes("Anlık Sayfa Çevirici"));
check("panel: çerez reddedici listede", markup.includes("Otomatik Çerez Reddedici"));
check("panel: raf etiketleri görünür", markup.includes(">Gizlilik<") && markup.includes(">Video<"));
check(
  "panel: 7 hazır eklenti + 1 betik sayacı",
  (markup.match(/role="switch"/g) ?? []).length === 8,
  String((markup.match(/role="switch"/g) ?? []).length),
);
check("panel: .crx sınırı yazılı", markup.includes(".crx") && markup.includes("Web Store"));
check("panel: eklenen betik listesi", markup.includes("Kendi Betiğim"));
check("panel: dosyadan ekle düğmesi", markup.includes("Dosyadan ekle"));

/* --- Chrome Web Store köprüsü: sayfada eklenti algılandığında --- */

const bridgeMarkup = renderToStaticMarkup(
  React.createElement(ExtensionsPanel, {
    extensions,
    busy: false,
    onToggle: noop,
    onAddFromFile: noop,
    onRemove: noop,
    onInstallUrl: async () => {},
    onSearch: async () => [],
    onInstallHit: async () => {},
    onOpenLink: noop,
    onClose: noop,
    bridge: {
      kind: "chromestore",
      id: "cjpalhdlnbpafiamejdnhcphjbkeiagm",
      name: "uBlock Origin",
      query: "uBlock",
      label: "Chrome Web Store · uBlock Origin",
    },
    onInstallFromPage: async () => {},
    onQuickInstall: async () => {},
  }),
);

check("köprü: panelde eklenti bandı yok (algılanmadıysa)", !markup.includes("data-extension-bridge"));
check("köprü: bant görünür", bridgeMarkup.includes("data-extension-bridge"));
check("köprü: eklenti adı yazılır", bridgeMarkup.includes("uBlock Origin"));
check(
  "köprü: “Bu Sayfadaki Eklentiyi Cracknostu'ya Kur” düğmesi",
  bridgeMarkup.includes("Bu Sayfadaki Eklentiyi Cracknostu&#x27;ya Kur") ||
    bridgeMarkup.includes("Bu Sayfadaki Eklentiyi Cracknostu'ya Kur"),
);
check("köprü: kur düğmesi işaretli", bridgeMarkup.includes("data-bridge-install"));
check("köprü: popüler kartlar bölümü", bridgeMarkup.includes("data-popular-cards"));
check(
  "köprü: 8 popüler kart",
  (bridgeMarkup.match(/data-popular-card=/g) ?? []).length === 8,
  String((bridgeMarkup.match(/data-popular-card=/g) ?? []).length),
);
check("köprü: Return YouTube Dislike kartı", bridgeMarkup.includes("Return YouTube Dislike"));
check("köprü: karanlık kaydırma çubuğu kartı", bridgeMarkup.includes("Karanlık Kaydırma Çubuğu"));
check("köprü: GreasyFork araması yazılır", bridgeMarkup.includes("uBlock"));

fs.unlinkSync(moduleFile);

const failed = results.filter(([ok]) => !ok).length;
for (const [ok, name, extra] of results) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra && !ok ? `  ${extra}` : ""}`);
}
console.log(`\n${results.length - failed} PASS / ${failed} FAIL`);
process.exit(failed === 0 ? 0 : 1);
