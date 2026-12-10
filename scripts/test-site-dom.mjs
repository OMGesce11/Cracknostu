/**
 * Tarayıcı olmadan arayüzü çalıştırır: `jsdom` ile gerçek `index.html`
 * yüklenir, canvas bağlamı stub'lanır ve üç site betiği (scenes/app/cobrowse)
 * sırayla çalıştırılır. Amaç, "tarayıcı yok" ortamında davranışı doğrulamak:
 *
 *   • üç sahne ve tek tıkla geçiş (canvas `data-scene`, `aria-pressed`)
 *   • sahne karelerinin gerçekten çizilmesi (fillRect/drawImage çağrıları)
 *   • CTA daktilosunun yazması, hesap panelinin açılıp kapanması
 *   • panelden CRK kimliği oluşturma ve kurtarma anahtarı üretimi
 *
 *   node scripts/test-site-dom.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";

const here = dirname(fileURLToPath(import.meta.url));
const site = (name) => join(here, "..", "site", name);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Canvas 2D bağlamı yerine çağrıları sayan bir sahte bağlam. */
function makeContextStub(calls) {
  const stub = {
    canvas: null,
    fillStyle: "#000",
    strokeStyle: "#000",
    globalAlpha: 1,
    font: "",
    lineWidth: 1,
    fillRect: (...args) => calls.fillRect.push(args),
    clearRect: () => calls.clearRect.push(1),
    strokeRect: () => {},
    drawImage: () => calls.drawImage.push(1),
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    scale: () => {},
    setTransform: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    measureText: () => ({ width: 0 }),
    fillText: () => {},
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData: () => {},
  };
  return stub;
}

async function bootSite(reducedMotion = false) {
  const html = await readFile(site("index.html"), "utf8");
  // <link>/<script> ağ isteklerini kapat: betikleri elle çalıştıracağız.
  const safeHtml = html
    .replace(/<link[^>]*>/g, "")
    .replace(/<script[\s\S]*?<\/script>/g, "");

  const dom = new JSDOM(safeHtml, {
    url: "https://cracknostu.pages.dev/",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const calls = { fillRect: [], clearRect: [], drawImage: [] };

  window.HTMLCanvasElement.prototype.getContext = function getContext() {
    if (!this.__ctx) this.__ctx = makeContextStub(calls);
    return this.__ctx;
  };
  window.fetch = () => Promise.reject(new Error("ağ kapalı"));
  window.matchMedia = (media = "") => ({
    matches: reducedMotion && media.includes("prefers-reduced-motion"),
    media,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  });
  // jsdom'un `crypto` nesnesinde `subtle` yok: Node'un WebCrypto'sunu bağla.
  if (!window.crypto || !window.crypto.subtle) {
    Object.defineProperty(window, "crypto", { value: globalThis.crypto, configurable: true });
  }
  Object.defineProperty(window.navigator, "clipboard", {
    value: { writeText: async () => {} },
    configurable: true,
  });

  // Stil dosyasını sayfaya göm: hesaplanan renkleri doğrulayabilelim.
  const css = await readFile(site("style.css"), "utf8");
  const style = window.document.createElement("style");
  style.textContent = css;
  window.document.head.append(style);

  const run = async (file) => {
    const source = await readFile(site(file), "utf8");
    window.eval(source);
  };

  await run("scenes.js");
  await run("app.js");
  await run("cobrowse.js");
  return { dom, window, calls };
}

const { dom, window, calls } = await bootSite();
const doc = window.document;

// Emniyet kemeri: bir test takılırsa süreç sonsuza kadar yaşamasın.
const guard = setTimeout(() => {
  console.error("dom testleri zaman aşımına uğradı");
  process.exit(1);
}, 60000);
guard.unref();

test("dom: sayfa hatasız kurulur, köprü ve sahneler hazır", () => {
  assert.ok(window.CracknostuScenes, "scenes.js yüklenmeli");
  assert.ok(window.cracknostuSite, "app.js köprüsü yok");
  assert.equal(window.cracknostuSite.scenes.available, true);
  assert.ok(calls.fillRect.length > 0, "sahne hiç çizilmedi");
});

test("dom: gizli dil önizlemesi düz nottan sembollere, mühürlü bloğa geçer", async () => {
  const panel = doc.querySelector("[data-cipher-panel]");
  const symbols = doc.querySelector("[data-cipher-symbols]");
  const status = doc.querySelector("[data-cipher-status]");
  assert.ok(panel && symbols && status, "canlı şifreleme paneli eksik");
  assert.equal(panel.dataset.cipherStage, "plain");
  assert.match(doc.querySelector("[data-cipher-plain]").textContent, /Gizli notum: 1453/);

  await wait(950);
  assert.equal(panel.dataset.cipherStage, "encoding");
  assert.equal(status.textContent, "Cihaza özgü semboller");

  await wait(1200);
  assert.equal(panel.dataset.cipherStage, "sealed");
  assert.equal(status.textContent, "Mühürlü 🔒");
  assert.match(symbols.textContent, /⟡/);
});

test("dom: P2P Ctrl+V döngüsü yüzde yüzü, tamamlandı durumunu ve indirme rozetini gösterir", async () => {
  const bar = doc.querySelector("[data-p2p-progressbar]");
  const status = doc.querySelector("[data-p2p-status]");
  const badge = doc.querySelector("[data-p2p-badge]");
  const packet = doc.querySelector(".p2p-packet");
  assert.ok(bar && status && badge && packet, "P2P durum öğeleri eksik");
  assert.equal(bar.getAttribute("role"), "progressbar");

  const deadline = Date.now() + 7000;
  while (bar.getAttribute("aria-valuenow") !== "100" && Date.now() < deadline) {
    await wait(100);
  }
  assert.equal(bar.getAttribute("aria-valuenow"), "100");
  assert.equal(doc.querySelector("[data-p2p-percent]").textContent, "100%");
  assert.equal(status.textContent, "Aktarım tamamlandı · İndirildi");
  assert.equal(badge.hidden, false);
  assert.ok(doc.querySelector("[data-p2p-check]").classList.contains("is-visible"));
});

test("dom: prefers-reduced-motion P2P simülasyonunu sabit ve tamamlanmamış bırakır", async () => {
  const reduced = await bootSite(true);
  await wait(30);
  const { document: reducedDoc } = reduced.window;
  const bar = reducedDoc.querySelector("[data-p2p-progressbar]");
  const status = reducedDoc.querySelector("[data-p2p-status]");
  assert.equal(status.textContent, "Ctrl+V · aktarım simülasyonu hazır");
  assert.equal(bar.getAttribute("aria-valuenow"), "0");
  assert.equal(reducedDoc.querySelector(".p2p-packet").classList.contains("is-transferring"), false);
  assert.equal(reducedDoc.querySelector("[data-cipher-status]").textContent, "Mühürlü 🔒");
  reduced.dom.window.close();
});

test("dom: hero gün batımı sahnesiyle açılır ve kareler akar", async () => {
  const canvas = doc.querySelector("#sunset");
  assert.equal(canvas.dataset.scene, "sunset");
  const before = calls.drawImage.length;
  await wait(120);
  assert.ok(calls.drawImage.length > before, "animasyon karesi üretilmedi");
  const pressed = [...doc.querySelectorAll("[data-scene]")].filter(
    (btn) => btn.getAttribute("aria-pressed") === "true",
  );
  assert.deepEqual(pressed.map((btn) => btn.dataset.scene), ["sunset"]);
});

test("dom: seçici düğmeleriyle sahne değişir", async () => {
  const canvas = doc.querySelector("#sunset");
  for (const id of ["rain", "snow", "sunset"]) {
    const button = doc.querySelector(`[data-scene="${id}"]`);
    button.click();
    assert.equal(canvas.dataset.scene, id, `sahne ${id} yüklenmedi`);
    assert.equal(button.getAttribute("aria-pressed"), "true");
    await wait(40);
  }
});

test("dom: CTA daktilosu yazmaya başlar", async () => {
  const target = doc.querySelector("#cta-type-text");
  assert.ok(target, "#cta-type-text yok");
  await wait(400);
  assert.ok((target.textContent || "").length > 1, "CTA metni yazılmadı");
  const lines = window.cracknostuSite.ctaType.lines;
  assert.equal(lines.length, 3);
  assert.ok(lines.some((line) => line.startsWith(target.textContent.slice(0, 5))));
});

test("dom: hesap paneli açılır, kapanır (kimlik akışı)", async () => {
  const panel = doc.querySelector("#cb-panel");
  assert.equal(panel.hidden, true);

  doc.querySelector("#cb-open").click();
  assert.equal(panel.hidden, false);
  assert.ok(doc.documentElement.classList.contains("cb-open"));

  doc.querySelector("[data-cb-close]").click();
  assert.equal(panel.hidden, true);
  assert.equal(doc.documentElement.classList.contains("cb-open"), false);
});

test("dom: panelden CRK kimliği üretilir ve kurtarma anahtarı çıkar", async () => {
  doc.querySelector("#cb-open").click();
  doc.querySelector("#cb-name").value = "Ada";
  doc.querySelector("#cb-create").click();
  await wait(300);

  const code = doc.querySelector("#cb-identity-code");
  assert.equal(code.hidden, false, "kimlik kodu görünmeli");
  assert.match(code.textContent, /^CRK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);

  const state = window.CracknostuSite.getState();
  assert.equal(state.identity, code.textContent);

  const key = window.CracknostuSite.exportRecoveryKey(
    JSON.parse(window.localStorage.getItem("cracknostu.site.identity.v1")),
  );
  assert.match(key, /^CRK1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{4}$/);

  doc.querySelector("[data-cb-close]").click();
});

test("tema: hesaplanan renkler gece paletiyle uygulanır", () => {
  const computed = (selector) => window.getComputedStyle(doc.querySelector(selector));
  assert.equal(computed("body").backgroundColor, "rgb(9, 12, 18)");
  assert.equal(computed("body").color, "rgb(241, 245, 249)");
  assert.equal(computed(".cb-dialog").backgroundColor, "rgba(17, 24, 39, 0.94)");
  assert.equal(computed(".nav").backgroundColor, "rgba(9, 12, 18, 0.72)");
  assert.equal(computed(".footer-brand p").color, "rgb(148, 163, 184)");
});

test("dom: Press Start 2P başlıklarda, Silkscreen arayüzde ve JetBrains Mono kodlarda", () => {
  const family = (element) => window.getComputedStyle(element).fontFamily;
  assert.equal(window.getComputedStyle(doc.body).lineHeight, "26.4px");
  for (const heading of doc.querySelectorAll("h1, h2, h3")) {
    assert.match(family(heading), /Press Start 2P/);
  }
  for (const button of doc.querySelectorAll("button")) {
    assert.match(family(button), /Silkscreen/);
  }
  assert.match(family(doc.querySelector(".feature-list li")), /Silkscreen/);
  assert.match(family(doc.querySelector(".cb-code")), /JetBrains Mono/);
});

test("dom: paneldeki kimlik kartı dışında oda/ses denetimi yok", () => {
  const panel = doc.querySelector("#cb-panel");
  for (const selector of ["#cb-setup", "#cb-live", "#cb-join", "#cb-voice", "#cb-leave", "#cb-people"]) {
    assert.equal(panel.querySelector(selector), null, `${selector} panelde kalmamalı`);
  }
  assert.ok(panel.querySelector(".cb-info"), "bilgi kutusu eksik");
});

test("dom: döngüleri durdur, pencereyi kapat", () => {
  window.cracknostuSite.scenes.stop();
  window.cracknostuSite.stars.stop();
  window.close();
  dom.window.close();
  clearTimeout(guard);
});
