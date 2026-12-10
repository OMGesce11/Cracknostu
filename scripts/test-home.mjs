/**
 * Yeni sekme (ana sayfa) — **gerçek** render testi.
 *
 * `HomePage` `react-dom/server` ile HTML'e çevrilir; sürükle-bırak yerleşimin,
 * canlı arka plan katmanının ve araç düğmelerinin arayüzde gerçekten
 * bulunduğu doğrulanır. Konumlar sahne yüzdesidir, bu yüzden kaydedilen
 * yerleşim birebir `style` olarak geri gelir.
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

const bundle = await build({
  entryPoints: [path.join(root, "src", "components", "HomePage.tsx")],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"],
  loader: { ".png": "dataurl", ".svg": "dataurl" },
  logLevel: "silent",
});

const code = bundle.outputFiles[0].text;
const moduleFile = path.join(root, "node_modules", ".cache-cracknostu-home.cjs");
fs.mkdirSync(path.dirname(moduleFile), { recursive: true });
fs.writeFileSync(moduleFile, code);
const { HomePage } = require(moduleFile);

const HOME = { clock: true, search: true, shortcuts: true, order: ["clock", "search", "shortcuts"] };
const STAGE = {
  logo: { x: 18, y: 12 },
  clock: { x: 72, y: 24 },
  search: { x: 50, y: 50 },
  shortcuts: { x: 22, y: 82 },
  console: { x: 88, y: 88 },
};
const NO_BACKGROUND = {
  kind: "none",
  source: "none",
  url: "",
  name: "",
  blur: 0,
  dim: 0.25,
  revision: 0,
};

const render = (props) =>
  renderToStaticMarkup(
    React.createElement(HomePage, {
      engine: "google",
      home: HOME,
      onNavigate: () => {},
      stage: STAGE,
      onStage: () => {},
      background: NO_BACKGROUND,
      onBackground: () => {},
      ...props,
    }),
  );

/* 1) Sahne ve öğeler */
const markup = render();
check("sahne kökü var", markup.includes("data-home-stage"));

const items = [...markup.matchAll(/data-stage-item="([^"]+)"[^>]*style="([^"]*)"/g)].map((m) => ({
  id: m[1],
  style: m[2],
}));
check("beş sürüklenebilir öğe var", items.length === 5, items.map((i) => i.id).join(","));
check(
  "öğe kimlikleri doğru",
  ["logo", "clock", "search", "shortcuts", "console"].every((id) => items.some((i) => i.id === id)),
  items.map((i) => i.id).join(","),
);
for (const item of items) {
  const point = STAGE[item.id];
  check(
    `${item.id} kaydedilen konumdan gelir`,
    item.style.includes(`left:${point.x}%`) && item.style.includes(`top:${point.y}%`),
    item.style,
  );
}
check("öğeler ortadan hizalanır", markup.includes("translate(-50%, -50%)"));
check("geniş öğeler --cn-home-max kullanır", markup.includes("min(var(--cn-home-max, 560px)"));
check("logo öğesi marka adını taşır", markup.includes(">Cracknostu</h1>"));
check("konsol yazısı istem satırıdır", markup.includes("pirate@cracknostu") && markup.includes(":~$"));

/* 2) Araç düğmeleri */
check("arka plan düğmesi var", markup.includes('aria-label="Arka plan seç (video, GIF, fotoğraf)"'));
check("yerleşim düzenleme düğmesi var", markup.includes("Yerleşimi düzenle (sürükle-bırak)"));
check("varsayılan konuma sıfırla düğmesi düzenleme moduna bağlı", !markup.includes("Varsayılan Konuma Sıfırla"));
check("arka plan paneli başlangıçta kapalı", !markup.includes("data-home-background-panel"));
check("sahne öğeleri arka planın üstünde (z-10)", markup.includes("absolute inset-0 z-10"));
check(
  "sahne araçları arka planın üstünde (z-20)",
  markup.includes("absolute right-3 top-2 z-20"),
);

/* 3) Arka plan katmanı */
check("arka plan yoksa katman çizilmez", !markup.includes("data-home-background"));

const homeSourceHasNegativeZ = (markup) => /-z-\d/.test(markup);

const video = render({
  background: { kind: "video", source: "url", url: "https://ornek.com/klip.mp4", name: "klip.mp4", blur: 12, dim: 0.4, revision: 1 },
});
check("video arka planı katmanı var", video.includes("data-home-background"));
// Sunucu tarafı render React özniteliklerini camelCase yazar (autoPlay,
// playsInline); HTML ayrıştırıcısı bunları küçük harfe indirir. Bu yüzden
// karşılaştırma büyük/küçük harf duyarsızdır.
const videoTag = (video.match(/<video[^>]*>/) || [""])[0].toLowerCase();
check("video sessiz ve döngüde", videoTag.includes("autoplay") && videoTag.includes("loop") && videoTag.includes("muted"), videoTag);
check("video playsinline", videoTag.includes("playsinline"));
check("video kapak ölçeklenir", videoTag.includes("object-cover"));
check(
  "video sahneyi kaplar (absolute inset-0 h-full w-full)",
  videoTag.includes("absolute inset-0") && videoTag.includes("h-full w-full") && !videoTag.includes("fixed"),
  (videoTag.match(/class="[^"]*"/) || [""])[0],
);
check(
  "arka plan katmanı en altta (z-index 0 + pointer-events none)",
  video.includes("pointer-events-none absolute inset-0 z-0") && video.includes('data-layer="background"'),
  (video.match(/data-home-background[^>]*/) || [""])[0],
);
check("arka planda negatif z-index kalmadı", !homeSourceHasNegativeZ(video));
check("bulanıklık uygulanır", video.includes("filter:blur(12px)"), video.match(/filter:[^";]*/)?.[0] ?? "");
check("karartma katmanı uygulanır", video.includes("rgba(6, 18, 30, 0.4)"), video.match(/rgba\(6, 18, 30[^)]*\)/)?.[0] ?? "");

const gif = render({
  background: { kind: "image", source: "url", url: "https://ornek.com/animasyon.gif", name: "animasyon.gif", blur: 0, dim: 0.2, revision: 2 },
});
check("GIF/fotoğraf img ile çizilir", gif.includes("<img") && gif.includes("animasyon.gif"));
check("GIF katmanı da karartılır", gif.includes("rgba(6, 18, 30, 0.2)"));

/* 4) Görünürlük anahtarları */
const minimal = render({ home: { clock: false, search: false, shortcuts: false, order: [] } });
check("kapatılan öğeler çizilmez", minimal.includes('data-stage-item="logo"') && !minimal.includes('data-stage-item="search"'));

/* 4b) Video “hazırlanıyor” katmanı (gerçek render) */
const loaderBundle = await build({
  stdin: {
    contents: 'export { VideoBackgroundLoader } from "./src/components/VideoBackgroundLoader.tsx";',
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"],
  logLevel: "silent",
});
const loaderFile = path.join(root, "node_modules", ".cache-cracknostu-loader.cjs");
fs.mkdirSync(path.dirname(loaderFile), { recursive: true });
fs.writeFileSync(loaderFile, loaderBundle.outputFiles[0].text);
const { VideoBackgroundLoader } = require(loaderFile);

const loader = renderToStaticMarkup(
  React.createElement(VideoBackgroundLoader, { name: "klip.mp4" }),
);
check("video yükleme katmanı çizilir", loader.includes("data-video-loader"));
check("katman başlığı Türkçe ve istenen metin", loader.includes("⏳ Video Arka Planı Yükleniyor..."), loader.slice(0, 120));
check("katman saat ikonu taşır", loader.includes("⏳"));
check("cam efekti (backdrop-blur) uygulanır", loader.includes("backdrop-blur"));
check("ilerleme çubuğu vardır", loader.includes("animate-progress"));
check("dosya adı katmanda görünür", loader.includes("klip.mp4"));
check("katman ekran okuyucuya durum bildirir", loader.includes('role="status"') && loader.includes('aria-busy="true"'));
check("katman tıklamayı engellemez", loader.includes("pointer-events-none"));

/* 5) Video yolu: base64 yok, disk yolu + asset:// var */
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const homeSource = read("src/components/HomePage.tsx");
const storeSource = read("src/lib/mediaStore.ts");
const guardSource = read("src/lib/backgroundMedia.ts");
const desktopSource = read("src/lib/desktopMedia.ts");
const backgroundSources = [homeSource, storeSource, guardSource, desktopSource].join("\n");

check(
  "arka plan yolunda base64/DataURL üretimi yok",
  !/readAsDataURL|FileReader|btoa\(|toDataURL/.test(backgroundSources),
  /readAsDataURL|FileReader|btoa\(|toDataURL/.exec(backgroundSources)?.[0] ?? "temiz",
);
check(
  "dosya seçici Tauri dialog eklentisini kullanır",
  desktopSource.includes("@tauri-apps/plugin-dialog") && desktopSource.includes("dialog.open"),
);
check(
  "masaüstü oynatma convertFileSrc (asset://) ile yapılır",
  desktopSource.includes("convertFileSrc") && homeSource.includes("playbackUrlForPath"),
);
check(
  "tarayıcı önizlemesi ham blob + createObjectURL kullanır",
  storeSource.includes("URL.createObjectURL") && homeSource.includes("loadWebBackground"),
);
check(
  "seçici yolu kaydeder (source: \"path\")",
  homeSource.includes('source: "path"') && homeSource.includes("pickBackgroundPath"),
);
check(
  "açılışta 2 MB üstü kayıt temizlenir",
  guardSource.includes("MAX_INLINE_BYTES") && guardSource.includes("removeItem"),
);
check("kurtarma metni Türkçe bildirir", guardSource.includes("Bozuk arka plan kaydı temizlendi"));

/* 5b) Video yükleme akışı: katman, onLoadedData, biçim denetimi */
check("video katmanı ana sayfaya bağlı", homeSource.includes("<VideoBackgroundLoader") && homeSource.includes("videoLoading"));
check(
  "katman ilk kare hazır olunca kapanır",
  /onLoadedData=\{\(\) => setVideoLoading\(false\)\}/.test(homeSource) ||
    homeSource.includes("onLoadedData={() => setVideoLoading(false)}"),
);
check("yükleme hatası donma yerine uyarı verir", homeSource.includes("onError={() =>") && homeSource.includes('videoFailureMessage(background.name, "decode")'));
check("zaman aşımı koruması var", homeSource.includes("VIDEO_LOAD_TIMEOUT"));
check(
  "desteklenmeyen biçim seçimde yakalanır",
  homeSource.includes("canPlayVideo(") && homeSource.includes("unsupportedVideoMessage("),
);
check("video tüm ekranı kaplar ve kırpılır (object-cover)", homeSource.includes("object-cover"));
check("ham file:// adresi kullanılmaz", !/file:\/\//.test(backgroundSources));
check(
  "panel kapalıyken de hata şeridi görünür",
  homeSource.includes("data-home-media-error") && homeSource.includes("role=\"alert\""),
);

/* 6) Arama kutusu metin ölçeği değişkenini kullanır */
check("arama kutusu --cn-text ölçeğini kullanır", markup.includes("text-[calc(14px*var(--cn-text))]"));

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);

if (failed.length > 0) {
  console.error(`\n${failed.length} kontrol başarısız:`);
  for (const [, name, extra] of failed) console.error(` - ${name}${extra ? ` (${extra})` : ""}`);
  process.exit(1);
}
