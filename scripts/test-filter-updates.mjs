/**
 * Canlı filtre listeleri, kalkan rozeti ve güvenli Electron otomasyonu —
 * sözleşme testi.
 *
 * Ağa çıkılmaz: liste indirme `fetchImpl` ile taklit edilir. Test gerçek
 * ayrıştırıcıyı, önbellek geri dönüşünü, dinamik kural entegrasyonunu ve
 * GitHub Actions/Issue/PR metinlerini denetler.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

import { parseVersion, shouldRunScheduled, updateKind } from "./auto-security-update.mjs";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

const {
  createFilterUpdates,
  domainFromRule,
  mergeRules,
  parseFilterList,
  sanitizeRuleList,
} = require(path.join(root, "electron", "lib", "filter-updates.cjs"));
const sites = require(path.join(root, "electron", "lib", "sites.cjs"));
const { createScripts } = require(path.join(root, "electron", "lib", "scripts.cjs"));

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* ---------------- 1) Liste ayrıştırma ---------------- */

const parsed = parseFilterList(
  `! yorum
||ads.example.com^
||track.example.com^$third-party
@@||safe.example.com^
||path.example.com/ads/
##.reklam
||TR.example.com^
`,
  "izleyici",
);
const domains = new Map(parsed.map((rule) => [rule.domain, rule.category]));
check("filtre: alan adı kuralı ayrıştırılır", domains.get("ads.example.com") === "izleyici");
check("filtre: $third-party seçeneği kabul edilir", domains.get("track.example.com") === "izleyici");
check("filtre: istisna (@@) atlanır", !domains.has("safe.example.com"));
check("filtre: yol deseni tüm alanı engellemez", !domains.has("path.example.com"));
check("filtre: kozmetik kural atlanır", !parsed.some((rule) => rule.domain.includes("#")));
check("filtre: büyük harf normalize edilir", domains.has("tr.example.com"));
check("filtre: yol kuralı ayrıştırıcısı", domainFromRule("||a.b.example.com^$script") === "a.b.example.com" && !domainFromRule("||example.com/ads/"));
check("filtre: korunan alan adları dışarıda", !parseFilterList("||youtube.com^\n||googlevideo.com^\n||doubleclick.net^", "reklam").some((rule) => rule.domain === "youtube.com"));
check("filtre: birleştirme tekilleştirir", mergeRules([{ domain: "a.example", category: "reklam" }], [{ domain: "a.example", category: "izleyici" }]).length === 1);
check("filtre: üçüncü şahıs kuralı işaretlenir", parseFilterList("||scoped.example^$third-party", "izleyici")[0]?.thirdParty === true);
check("filtre: bozuk önbellek kaydı temizlenir", sanitizeRuleList([{ domain: "ok.example", category: "reklam" }, { domain: "youtube.com", category: "reklam" }, null]).length === 1);

/* ---------------- 2) Önbellek ve çevrimdışı geri dönüş ---------------- */

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "cn-filters-"));
const sources = [
  { id: "ads", url: "https://lists.test/ads.txt", category: "reklam" },
  { id: "privacy", url: "https://lists.test/privacy.txt", category: "izleyici" },
];
const mockFetch = async (url) => ({
  ok: true,
  text: async () =>
    String(url).includes("privacy")
      ? "||tracker.example^\n||analytics.example^$third-party\n" + "! padding\n".repeat(8)
      : "||adverts.example^\n||sponsor.example^\n" + "! padding\n".repeat(8),
});
const updater = createFilterUpdates({ dir: temp, sources, timeoutMs: 100 });
const refreshed = await updater.refresh({ fetchImpl: mockFetch });
check("filtre: indirilen listeler birleşir", Array.isArray(refreshed) && refreshed.length === 4, String(refreshed?.length));
check("filtre: reklam kategorisi korunur", refreshed?.some((rule) => rule.domain === "adverts.example" && rule.category === "reklam"));
check("filtre: izleyici kategorisi korunur", refreshed?.some((rule) => rule.domain === "tracker.example" && rule.category === "izleyici"));
check("filtre: önbellek diske yazılır", fs.existsSync(path.join(temp, "shield-filters.json")));

const reloaded = createFilterUpdates({ dir: temp, sources, timeoutMs: 100 });
check("filtre: yeni oturumda önbellek yüklenir", reloaded.loadCached().length === 4);
check("filtre: çevrimdışı liste korunur", (await reloaded.refresh({ fetchImpl: async () => { throw new Error("ağ yok"); } })) === null && reloaded.loadCached().length === 4);

const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "cn-filters-empty-"));
const empty = createFilterUpdates({ dir: emptyDir, sources, timeoutMs: 100 });
check("filtre: önbellek yoksa boş ek liste (yerleşik kurallar sürer)", empty.loadCached().length === 0 && sites.categoryForHost("doubleclick.net") === "reklam");

/* ---------------- 3) Kalkan zincirine bağlama ---------------- */

const applied = sites.setDynamicRules(refreshed || []);
check("kalkan: dinamik kurallar ağ katmanına eklenir", applied > 0 && sites.categoryForHost("sub.adverts.example") === "reklam");
check("kalkan: dinamik liste kural sayısına yansır", sites.ruleCount() > sites.shieldData.rules.length);
sites.setDynamicRules([{ domain: "scoped.example", category: "izleyici", thirdParty: true }]);
const { categoryForRequest } = require(path.join(root, "electron", "lib", "shield.cjs"));
check("kalkan: üçüncü şahıs isteği engellenir", categoryForRequest("https://scoped.example/a.js", "script", "https://site.example/") === "izleyici");
check("kalkan: birinci taraf isteği engellenmez", categoryForRequest("https://scoped.example/a.js", "script", "https://scoped.example/") === null);
const guardCode = createScripts({
  dir: path.join(root, "src-tauri", "scripts"),
  filterRules: () => [{ domain: "scoped.example", category: "izleyici", thirdParty: true }],
}).shieldGuard();
check("kalkan: sayfaya gömülen listeye canlı kurallar girer", guardCode.includes("scoped.example"));

async function guardDom(pageUrl) {
  const dom = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
    url: pageUrl,
    runScripts: "outside-only",
  });
  dom.window.eval(guardCode);
  const script = dom.window.document.createElement("script");
  script.src = "https://scoped.example/a.js";
  dom.window.document.head.appendChild(script);
  await new Promise((resolve) => setTimeout(resolve, 20));
  return dom;
}

const thirdPartyDom = await guardDom("https://site.example/");
check(
  "kalkan: üçüncü şahıs betiği DOM'dan kaldırılır",
  !thirdPartyDom.window.document.querySelector('script[src="https://scoped.example/a.js"]'),
);
const firstPartyDom = await guardDom("https://scoped.example/");
check(
  "kalkan: birinci taraf betiği korunur",
  Boolean(firstPartyDom.window.document.querySelector('script[src="https://scoped.example/a.js"]')),
);
sites.setDynamicRules([]);

/* ---------------- 4) Sürüm güvenlik kuralı ---------------- */

const v45 = parseVersion("45.7.0");
check("otomasyon: sürüm ayrıştırılır", v45 && v45.raw === "45.7.0" && parseVersion("^45.7.0").major === 45);
check("otomasyon: aynı sürüm güncelleme sayılmaz", updateKind(v45, parseVersion("45.7.0")) === "none");
check("otomasyon: patch güncellemesi", updateKind(v45, parseVersion("45.7.9")) === "patch");
check("otomasyon: minor güncellemesi", updateKind(v45, parseVersion("45.8.0")) === "minor");
check("otomasyon: major atlaması ayrılır", updateKind(v45, parseVersion("46.0.0")) === "major");
check("otomasyon: geriye dönük sürüm yok sayılır", updateKind(v45, parseVersion("44.9.9")) === "none");
check("otomasyon: manuel tetikleme kapıyı atlar", shouldRunScheduled(0, "workflow_dispatch") === true);
check("otomasyon: zamanlama iki haftada bir", shouldRunScheduled(0, "schedule") === true && shouldRunScheduled(7 * 24 * 60 * 60 * 1000, "schedule") === false);

const workflow = read(".github", "workflows", "auto-security-update.yml");
const automation = read("scripts", "auto-security-update.mjs");
check("otomasyon: iki haftalık Pazartesi cron", /schedule:\s*\n\s*- cron: "0 6 \* \* 1"/.test(workflow));
check("otomasyon: manuel tetikleme", /workflow_dispatch:/.test(workflow) && /shouldRunScheduled\(/.test(automation));
check("otomasyon: npm view electron version", /npm",\s*\["view",\s*"electron",\s*"version"\]/.test(automation));
check("otomasyon: major sürümde Issue", /kind === "major"/.test(automation) && /issue",\s*"create"/.test(automation));
check("otomasyon: aynı ana sürümde PR", /pr",\s*"create"/.test(automation) && /--base",\s*"main"/.test(automation));
check("otomasyon: build doğrulaması", /npm",\s*\["run",\s*"build"\]/.test(automation));
check("otomasyon: otomatik merge yok", !/pr",\s*"merge"/.test(automation) && !/--auto/.test(automation));
check("otomasyon: yazma izinleri", /contents: write/.test(workflow) && /pull-requests: write/.test(workflow) && /issues: write/.test(workflow));

/* ---------------- 5) Rozet + canlı güncelleme kablolaması ---------------- */

const toolbar = read("src", "components", "Toolbar.tsx");
const main = read("electron", "main.cjs");
const scripts = read("electron", "lib", "scripts.cjs");
check("rozet: kalkan ikonunda canlı sayı", toolbar.includes("data-shield-badge") && /blocked > 99 \? "99\+" : blocked/.test(toolbar));
check("rozet: tıklanınca özet popover'ı", toolbar.includes("<ShieldPopover") && read("src", "components", "ShieldPopover.tsx").includes("hosts.map"));
check("canlı: önbellek açılışta yüklenir", main.includes("setDynamicRules(filterUpdates.loadCached())"));
check("canlı: arka planda yenilenir", main.includes("filterUpdates") && /filterUpdates\s*\n?\s*\.refresh/.test(main));
check("canlı: sayfa kalkanına canlı liste", main.includes("filterRules: allRules") && scripts.includes("filterRules"));
check("canlı: çevrimdışı yerleşik liste", main.includes("createNetworkShield") && sites.shieldData.rules.length > 100);

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);
if (failed.length) {
  console.error(`\n${failed.length} kontrol başarısız`);
  process.exit(1);
}
