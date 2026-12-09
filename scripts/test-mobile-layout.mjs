/**
 * Mobil (telefon) arayüz testi.
 *
 * İki katman:
 *
 *  1. **Gerçek render** — `MobileNav` jsdom'da React 19 ile bağlanır:
 *     Geri/İleri/Ana Sayfa/Sekmeler/Menü düğmeleri, `[n]` sayacı, sekmeler
 *     sayfasının açılıp sekme seçmesi/kapatması ve menü sayfası çalışır.
 *  2. **Yapı denetimi** — `App.tsx`, `Toolbar.tsx`, `HomePage.tsx`,
 *     `MainMenu.tsx`, `index.html`, `index.css` ve `useCompactLayout`
 *     kaynaklarında güvenli alan boşlukları, gizlenen kenar çubuğu/sekme
 *     şeridi, tek satır adres çubuğu ve 4 sütunlu kısayol ızgarası doğrulanır.
 *
 * Electron/Tauri gerekmez; masaüstünde `?mobile=1` ile aynı düzen açılır.
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

/* ------------------------------------------------------------------ */
/* 1 · MobileNav — gerçek DOM                                         */
/* ------------------------------------------------------------------ */

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: "https://cracknostu.test/?mobile=1",
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
if (!globalThis.navigator) {
  Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
}
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const bundle = await build({
  entryPoints: [path.join(root, "src", "components", "MobileNav.tsx")],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react-dom/client", "react/jsx-runtime"],
  logLevel: "silent",
});

const moduleFile = path.join(root, "node_modules", ".cache-cracknostu-mobilenav.cjs");
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const { MobileNav } = require(moduleFile);

const React = require("react");
const { createRoot } = require("react-dom/client");
const act = React.act;

const clicks = [];
const tabs = [
  { id: "t1", title: "Cracknostu", url: "https://cracknostu.pages.dev/" },
  { id: "t2", title: "GitHub", url: "https://github.com/" },
  { id: "t3", title: "", url: "" },
];

const container = document.getElementById("root");
const reactRoot = createRoot(container);

await act(async () => {
  reactRoot.render(
    React.createElement(MobileNav, {
      canGoBack: true,
      canGoForward: false,
      onBack: () => clicks.push(["back"]),
      onForward: () => clicks.push(["forward"]),
      onHome: () => clicks.push(["home"]),
      tabs,
      activeId: "t1",
      onSelectTab: (id) => clicks.push(["select", id]),
      onCloseTab: (id) => clicks.push(["close", id]),
      onNewTab: () => clicks.push(["new"]),
      renderMenu: (close) =>
        React.createElement(
          "button",
          { type: "button", "data-test-menu": "1", onClick: close },
          "Menü içeriği",
        ),
    }),
  );
});

const $ = (selector) => container.querySelector(selector);
const click = async (element) => {
  await act(async () => {
    element?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
};

check("mobil: alt gezinti çubuğu var", Boolean($("[data-mobile-nav]")));
check(
  "mobil: beş düğme (geri, ileri, ana sayfa, sekmeler, menü)",
  ["back", "forward", "home", "tabs", "menu"].every((id) => $(`[data-mobile-nav="${id}"]`)),
);
check(
  "mobil: erişilebilir adlar",
  $('[data-mobile-nav="back"]')?.getAttribute("aria-label") === "Geri" &&
    $('[data-mobile-nav="tabs"]')?.getAttribute("aria-label") === "Sekmeler (3)" &&
    $('[data-mobile-nav="menu"]')?.getAttribute("aria-label") === "Menü",
);
check(
  "mobil: sekme sayacı [3]",
  $("[data-mobile-nav-tab-count]")?.textContent === "3",
);
check(
  "mobil: ileri düğmesi geçmiş yoksa devre dışı",
  $('[data-mobile-nav="forward"]')?.disabled === true &&
    $('[data-mobile-nav="back"]')?.disabled === false,
);

await click($('[data-mobile-nav="back"]'));
await click($('[data-mobile-nav="home"]'));
check(
  "mobil: geri/ana sayfa çağrıları",
  clicks.some((item) => item[0] === "back") && clicks.some((item) => item[0] === "home"),
);

// Sekmeler sayfası
check("mobil: sekmeler sayfası başta kapalı", !$("[data-mobile-sheet]"));
await click($('[data-mobile-nav="tabs"]'));
check(
  "mobil: sekmeler sayfası açılır",
  Boolean($('[data-mobile-sheet="tabs"]')) && Boolean($("[data-mobile-tab-list]")),
);
check(
  "mobil: üç sekme listelenir",
  container.querySelectorAll("[data-mobile-tab]").length === 3,
);
check(
  "mobil: etkin sekme işaretli",
  $('[data-mobile-tab="t1"]')?.getAttribute("data-active") === "true" &&
    $('[data-mobile-tab="t2"]')?.getAttribute("data-active") === "false",
);
check(
  "mobil: boş sekme başlığı okunur metne düşer",
  $('[data-mobile-tab="t3"]')?.textContent?.includes("Yeni sekme"),
);

await click($('[data-mobile-tab="t2"]'));
check(
  "mobil: sekme seçimi ve sayfanın kapanması",
  clicks.some((item) => item[0] === "select" && item[1] === "t2") &&
    !$("[data-mobile-sheet]"),
);

await click($('[data-mobile-nav="tabs"]'));
await click($('[data-mobile-tab-close="t1"]'));
check(
  "mobil: sekme kapatma",
  clicks.some((item) => item[0] === "close" && item[1] === "t1"),
);

await click($("[data-mobile-tab-new]"));
check("mobil: yeni sekme düğmesi", clicks.some((item) => item[0] === "new"));

// Menü sayfası
await click($('[data-mobile-nav="menu"]'));
check(
  "mobil: menü sayfası render edilir",
  Boolean($('[data-mobile-sheet="menu"]')) && Boolean($("[data-test-menu]")),
);
await click($("[data-test-menu]"));
check("mobil: menü kapanır", !$("[data-mobile-sheet]"));

// Escape ile kapanma
await click($('[data-mobile-nav="menu"]'));
await act(async () => {
  dom.window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" }));
});
check("mobil: Escape sayfayı kapatır", !$("[data-mobile-sheet]"));

await act(async () => reactRoot.unmount());

/* ------------------------------------------------------------------ */
/* 2 · Yapı denetimi                                                  */
/* ------------------------------------------------------------------ */

{
  const app = read("src", "App.tsx");
  check(
    "güvenli alan: üst boşluk max(env(safe-area-inset-top), 28px)",
    app.includes("paddingTop: \"max(env(safe-area-inset-top), 28px)\""),
  );
  check(
    "güvenli alan: alt boşluk max(env(safe-area-inset-bottom), 20px)",
    app.includes("paddingBottom: \"max(env(safe-area-inset-bottom), 20px)\""),
  );
  check("mobil: kök katmanda data-mobile-layout", app.includes('data-mobile-layout={compact ? "true" : undefined}'));
  check(
    "kenar çubuğu mobilde gizli (hidden md:flex)",
    app.includes('className="hidden h-full shrink-0 md:flex"'),
  );
  check(
    "kenar çubuğu kompakt düzende hiç render edilmez",
    app.includes("sidebarMode !== \"off\" && !htmlFullscreen && !compact"),
  );
  check(
    "sekme şeridi mobilde gizli",
    app.includes("{tabBarFirst && !htmlFullscreen && !compact && tabStrip}") &&
      app.includes("{!tabBarFirst && !htmlFullscreen && !compact && tabStrip}"),
  );
  check(
    "adres çubuğu mobilde her zaman üstte",
    app.includes("{(toolbarTop || compact) && !htmlFullscreen && toolbar}") &&
      app.includes("{!toolbarTop && !compact && !htmlFullscreen && toolbar}"),
  );
  check(
    "mobil alt gezinti App'e bağlı",
    app.includes("<MobileNav") && app.includes("{compact && !htmlFullscreen && mobileNav}"),
  );
  check(
    "mobil menü: MainMenu alt sayfa olarak",
    app.includes("renderMenu={mobileMenu}") && app.includes("sheet"),
  );
  check(
    "kompakt düzen: tek sütun",
    app.includes('style={{ flexDirection: compact ? "column" : verticalTabs ? "row" : "column" }}'),
  );
}

{
  const toolbar = read("src", "components", "Toolbar.tsx");
  check("araç çubuğu: compact prop", toolbar.includes("compact?: boolean") && toolbar.includes("const mobile = compact ?? isMobileShell"));
  check("araç çubuğu: mobilde tek satır (sarma yok)", toolbar.includes('mobile && "flex-nowrap gap-1 px-2 py-1.5"'));
  check(
    "araç çubuğu: mobilde geri/ileri ve sayfa menüsü gizli",
    toolbar.includes('cn("flex items-center gap-0.5", mobile && "hidden")') &&
      toolbar.includes('cn("relative", mobile && "hidden")'),
  );
  check("araç çubuğu: mobil işareti", toolbar.includes("data-mobile-compact"));
}

{
  const home = read("src", "components", "HomePage.tsx");
  check(
    "ana sayfa: kısayollar 4 sütunlu ızgara",
    home.includes("data-home-shortcuts") &&
      home.includes("grid w-full grid-cols-4") &&
      home.includes("md:flex md:flex-wrap"),
  );
  check(
    "ana sayfa: kısayol düğmeleri mobilde tam genişlik, dengeli dikey boşluk",
    home.includes("min-h-[58px] w-full flex-col items-center") && home.includes("gap-y-4"),
  );
  check(
    "ana sayfa: terminal şeridi mobilde hiç render edilmez",
    home.includes("console: compact ? null : (") && home.includes("compact?: boolean"),
  );
}

{
  const menu = read("src", "components", "MainMenu.tsx");
  check("menü: alt sayfa görünümü", menu.includes("sheet?: boolean") && menu.includes('"static w-full'));
  check("menü: mobilde kenar çubuğu ayarı gizli", menu.includes("{!mobile && ("));
}

{
  const html = read("index.html");
  check("viewport: viewport-fit=cover", html.includes("viewport-fit=cover"));
}

{
  const css = read("src", "index.css");
  check(
    "CSS: mobil adres çubuğu 44 px + güvenli alan kuralları",
    css.includes("@media (max-width: 767px)") &&
      css.includes("height: 44px") &&
      css.includes("touch-action: manipulation") &&
      css.includes("overscroll-behavior: contain"),
  );
}

{
  const hook = read("src", "hooks", "useCompactLayout.ts");
  check(
    "kanca: 768 px eşiği + kabuk algılama",
    hook.includes("COMPACT_MAX_WIDTH = 768") &&
      hook.includes("isMobileShell") &&
      hook.includes("matchMedia"),
  );
}

/* ------------------------------------------------------------------ */

let failed = 0;
console.log("Mobil arayüz — gerçek DOM + kaynak denetimleri\n");
for (const [ok, name, extra] of results) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  (${extra})` : ""}`);
}
console.log("─".repeat(58));
console.log(`${results.length - failed}/${results.length} kontrol geçti`);
if (failed > 0) process.exitCode = 1;
