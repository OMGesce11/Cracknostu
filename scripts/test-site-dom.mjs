/**
 * Gerçek site HTML/CSS/betiklerini jsdom'da çalıştırır. Taklit saat yalnızca
 * tarayıcı zamanlayıcılarının yerini alır: üretim animasyon fonksiyonları
 * değiştirilmez. Böylece yaz / dönüştür / mühürle ve 0→100→sıfır döngüleri
 * gerçek zaman beklemeden, her ara aşamasıyla doğrulanır.
 *
 * jsdom geometri/font çizmez; duyarlı yerleşim ve WOFF2 yüklemesi ayrıca
 * gerçek Chromium'da kontrol edilir. Kimlik akışı Node WebCrypto kullanır.
 *
 *   node scripts/test-site-dom.mjs
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";

const here = dirname(fileURLToPath(import.meta.url));
const site = (name) => join(here, "..", "site", name);
const files = Object.fromEntries(await Promise.all(
  ["index.html", "style.css", "i18n.js", "scenes.js", "app.js", "showcase.js", "cobrowse.js"].map(async (name) => [name, await readFile(site(name), "utf8")]),
));
const windows = new Set();
after(() => {
  for (const window of windows) window.close();
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** setTimeout/interval/rAF aynı monoton saati paylaşır. */
function installClock(window) {
  let now = 0;
  let nextId = 0;
  const tasks = new Map();
  const cancelled = new Set();
  const schedule = (callback, delay, interval = 0) => {
    const id = ++nextId;
    tasks.set(id, { at: now + Math.max(1, Number(delay) || 0), callback, interval });
    return id;
  };
  const clear = (id) => { tasks.delete(id); cancelled.add(id); };
  window.setTimeout = (fn, delay, ...args) => schedule(() => fn(...args), delay);
  window.clearTimeout = clear;
  window.setInterval = (fn, delay, ...args) => schedule(() => fn(...args), delay, Math.max(1, Number(delay) || 0));
  window.clearInterval = clear;
  window.requestAnimationFrame = (fn) => schedule(() => fn(now), 16);
  window.cancelAnimationFrame = clear;
  Object.defineProperty(window.performance, "now", { value: () => now });
  return {
    get now() { return now; },
    advance(ms) {
      const target = now + ms;
      let turns = 0;
      while (true) {
        const next = [...tasks].filter(([, item]) => item.at <= target).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!next) break;
        assert.ok(++turns < 100000, "zamanlayıcı sonsuz döngüye girdi");
        const [id, item] = next;
        tasks.delete(id);
        now = item.at;
        item.callback();
        if (item.interval && !cancelled.has(id)) tasks.set(id, { ...item, at: now + item.interval });
      }
      now = target;
    },
  };
}

/** Canvas çağrıları sayılır; uzun döngülerde her kareyi bellekte tutmayız. */
function makeContextStub(calls) {
  const stub = {
    canvas: null, fillStyle: "#000", strokeStyle: "#000", globalAlpha: 1, font: "", lineWidth: 1,
    fillRect: () => { calls.fillRect += 1; },
    clearRect: () => { calls.clearRect += 1; },
    drawImage: () => { calls.drawImage += 1; },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 0 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  };
  for (const method of ["strokeRect", "beginPath", "closePath", "moveTo", "lineTo", "arc", "fill", "stroke", "save", "restore", "translate", "scale", "setTransform", "fillText", "putImageData"]) {
    stub[method] = () => {};
  }
  return stub;
}

async function bootSite({ reducedMotion = false, observe = false, geometry = false } = {}) {
  const safeHtml = files["index.html"].replace(/<link[^>]*>/g, "").replace(/<script[\s\S]*?<\/script>/g, "");
  const dom = new JSDOM(safeHtml, {
    url: "https://cracknostu.pages.dev/", runScripts: "outside-only", pretendToBeVisual: true,
  });
  const { window } = dom;
  const doc = window.document;
  windows.add(window);
  const clock = installClock(window);
  const calls = { fillRect: 0, clearRect: 0, drawImage: 0 };
  const observers = new Set();
  let hidden = false;
  Object.defineProperty(doc, "hidden", { get: () => hidden, configurable: true });
  if (observe) {
    window.IntersectionObserver = class {
      targets = new Set();
      constructor(callback) { this.callback = callback; observers.add(this); }
      observe(target) { this.targets.add(target); }
      unobserve(target) { this.targets.delete(target); }
      disconnect() { this.targets.clear(); observers.delete(this); }
    };
  }
  window.HTMLCanvasElement.prototype.getContext = function getContext() {
    if (!this.__ctx) this.__ctx = makeContextStub(calls);
    return this.__ctx;
  };
  window.HTMLMediaElement.prototype.load = () => {};
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.fetch = () => Promise.reject(new Error("ağ kapalı"));
  window.matchMedia = (media = "") => ({
    matches: reducedMotion && media.includes("prefers-reduced-motion"), media,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    onchange: null, dispatchEvent: () => false,
  });
  Object.defineProperty(window, "crypto", { value: globalThis.crypto, configurable: true });
  Object.defineProperty(window.navigator, "clipboard", { value: { writeText: async () => {} }, configurable: true });
  const style = doc.createElement("style");
  style.textContent = files["style.css"];
  doc.head.append(style);

  if (geometry) {
    // Üretim kodu sabit piksel uçuşu yerine bunların merkezlerini ölçmeli.
    const rect = (left, top, width, height) => ({ left, top, width, height });
    doc.querySelector(".p2p-lane").getBoundingClientRect = () => rect(10, 20, 300, 100);
    doc.querySelector(".p2p-node--sender .demo-avatar").getBoundingClientRect = () => rect(30, 50, 30, 30);
    doc.querySelector(".p2p-node--receiver .demo-avatar").getBoundingClientRect = () => rect(260, 50, 30, 30);
  }
  for (const file of ["scenes.js", "app.js", "cobrowse.js"]) window.eval(files[file]);
  // DOMContentLoaded'ı jsdom'un kendi yaşam döngüsü teslim etsin.
  await wait(0);
  return {
    dom, window, doc, calls, clock,
    intersect(target, isIntersecting) {
      for (const observer of observers) {
        if (observer.targets.has(target)) observer.callback([{ target, isIntersecting }]);
      }
    },
    hide(value) { hidden = value; doc.dispatchEvent(new window.Event("visibilitychange")); },
    close() { window.cracknostuSite.demos.stop(); window.close(); windows.delete(window); },
  };
}

const main = await bootSite();
const { window, doc, clock, calls } = main;

test("dom: sayfa hatasız kurulur, köprü ve sahneler hazır", () => {
  assert.ok(window.CracknostuScenes);
  assert.ok(window.cracknostuSite);
  assert.equal(window.cracknostuSite.scenes.available, true);
  assert.ok(calls.fillRect > 0, "sahne hiç çizilmedi");
});

test("dom: 01–13 ortak sınıfları korur; 07 kasadır, uzantılar silinmez", () => {
  const features = [...doc.querySelectorAll(".feature")];
  assert.deepEqual(features.map((el) => el.querySelector("[data-demo]").dataset.demo), ["studio", "extensions", "offline", "split", "p2p", "cobrowse", "cipher", "ytdlp", "tor", "ramtabs", "media", "cursors", "shield"]);
  features.forEach((feature, i) => {
    assert.ok(feature.querySelector(".feature-copy h3"));
    assert.ok(feature.querySelector(".feature-list .ico"));
    assert.ok(feature.querySelector(".browser-url"));
    assert.ok(feature.querySelector(".feature-index").textContent.startsWith(String(i + 1).padStart(2, "0")));
  });
  assert.equal(doc.querySelectorAll(".cipher-record").length, 3);
  assert.deepEqual([...doc.querySelectorAll(".cipher-badge")].map((el) => el.textContent), ["Çözüldü ✓", "Mühürlü", "Çözüldü ✓"]);
  assert.equal(doc.querySelectorAll('[data-demo="extensions"]').length, 1);
});

test("dom: kasada yazılan harfler sırayla sembole dönüşür, kilit kapanır ve döngü sıfırlanır", async () => {
  const s = await bootSite();
  try {
    const panel = s.doc.querySelector("[data-cipher-panel]");
    const plain = s.doc.querySelector("[data-cipher-plain]");
    const symbols = s.doc.querySelector("[data-cipher-symbols]");
    const status = s.doc.querySelector("[data-cipher-status]");
    const full = "“Gizli notum: 1453”";
    const length = Array.from(full).length;
    const encodeAt = length * 75 + 650;
    const sealedAt = encodeAt + length * 110 + 420;
    assert.equal(panel.dataset.cipherStage, "typing");
    assert.equal(plain.textContent, "");
    s.clock.advance(160);
    assert.equal(plain.textContent, full.slice(0, 2));
    assert.equal(symbols.textContent, plain.textContent);
    s.clock.advance(encodeAt + 160 - s.clock.now);
    const encoded = Number(panel.dataset.encoded);
    assert.equal(panel.dataset.cipherStage, "encoding");
    assert.ok(encoded > 0 && encoded < length, "bir seferde tüm metin değişmemeli");
    assert.equal(symbols.querySelectorAll(".is-encoded").length, encoded);
    assert.equal([...symbols.children].slice(encoded).map((el) => el.textContent).join(""), full.slice(encoded));
    s.clock.advance(120);
    assert.ok(Number(panel.dataset.encoded) > encoded);
    s.clock.advance(sealedAt + 100 - s.clock.now);
    assert.equal(panel.dataset.cipherStage, "sealed");
    assert.equal(status.textContent, "Mühürlü");
    assert.equal(Number(panel.dataset.encoded), length);
    assert.equal(plain.textContent, full);
    assert.notEqual(symbols.textContent, full);
    assert.ok(panel.querySelector(".cipher-lock-shackle"), "hareketli piksel kilit bulunmalı");
    s.clock.advance(sealedAt + 2200 + 32 - s.clock.now);
    assert.equal(panel.dataset.cipherStage, "typing");
    assert.equal(panel.dataset.encoded, "0");
    assert.equal(plain.textContent, "");
  } finally { s.close(); }
});

test("dom: P2P dosyası ölçülen sol uçtan sağ uca gider; yüzde, rozet ve sıfırlama aynı saattedir", async () => {
  const s = await bootSite({ geometry: true });
  try {
    const bar = s.doc.querySelector("[data-p2p-progressbar]");
    const packet = s.doc.querySelector(".p2p-packet");
    const badge = s.doc.querySelector("[data-p2p-badge]");
    const status = s.doc.querySelector("[data-p2p-status]");
    assert.equal(bar.getAttribute("aria-valuenow"), "0");
    assert.match(packet.style.transform, /translate\(35px, 45px\)/);
    assert.equal(packet.querySelector(".p2p-packet-name").textContent, "GECE-YOLCULUGU.PNG");
    s.clock.advance(800);
    assert.ok(packet.classList.contains("is-paste"));
    s.clock.advance(1170 + 2400 - s.clock.now);
    assert.ok(packet.classList.contains("is-transferring"));
    assert.ok(Math.abs(Number(bar.getAttribute("aria-valuenow")) - 50) <= 1);
    assert.match(packet.style.transform, /translate\(15\dpx, 31px\)/);
    assert.equal(badge.hidden, true);
    s.clock.advance(5960 - s.clock.now);
    assert.equal(bar.getAttribute("aria-valuenow"), "99", "paket varmadan yüzde 100 yazmamalı");
    assert.equal(badge.hidden, true);
    s.clock.advance(6100 - s.clock.now);
    assert.equal(bar.getAttribute("aria-valuenow"), "100");
    assert.equal(s.doc.querySelector("[data-p2p-percent]").textContent, "100%");
    assert.equal(s.doc.querySelector("[data-p2p-progress]").style.width, "100%");
    assert.match(packet.style.transform, /translate\(265px, 45px\)/);
    assert.ok(packet.classList.contains("is-complete"));
    assert.equal(status.textContent, "Aktarım tamamlandı · İndirildi");
    assert.equal(badge.textContent, "✓ İNDİRİLDİ");
    assert.equal(badge.hidden, false);
    assert.ok(s.doc.querySelector("[data-p2p-check]").classList.contains("is-visible"));
    const opacity = badge.style.opacity;
    s.clock.advance(400);
    assert.notEqual(badge.style.opacity, opacity, "tamamlanma rozeti yanıp sönmeli");
    s.clock.advance(8570 + 32 - s.clock.now);
    assert.equal(bar.getAttribute("aria-valuenow"), "0");
    assert.equal(badge.hidden, true);
    assert.equal(badge.style.opacity, "1");
    assert.equal(packet.classList.contains("is-complete"), false);
    assert.match(packet.style.transform, /translate\(35px, 45px\)/);
  } finally { s.close(); }
});

test("dom: iki farklı imleç hareket eder, tıklama halkası çıkar ve üst ses çubukları değişir", async () => {
  const s = await bootSite();
  try {
    const frame = s.doc.querySelector('[data-demo="cobrowse"]');
    const cursors = [...frame.querySelectorAll(".room-cursor")];
    const rings = [...frame.querySelectorAll(".room-click-ring")];
    const bars = [...frame.querySelectorAll(".voice-bars i")];
    assert.equal(cursors.length, 2);
    assert.equal(rings.length, 2);
    assert.ok(frame.querySelector(".room-demo-toolbar .voice-bars"));
    assert.equal(frame.querySelector(".room-demo-footer .voice-bars"), null);
    const before = cursors.map((el) => [el.style.left, el.style.top]);
    const heights = bars.map((el) => el.style.height);
    s.clock.advance(400);
    cursors.forEach((cursor, i) => assert.notDeepEqual([cursor.style.left, cursor.style.top], before[i]));
    assert.notDeepEqual(bars.map((el) => el.style.height), heights);
    const color = (el) => s.window.getComputedStyle(el).color;
    assert.notEqual(color(cursors[0]), color(cursors[1]));
    s.clock.advance(1200);
    assert.ok(Number(rings[0].style.opacity) > 0, "ilk imleç tıklama halkası üretmeli");
    const firstRing = rings[0].style.transform;
    s.clock.advance(96);
    assert.notEqual(rings[0].style.transform, firstRing, "halka genişlemeli");
    s.clock.advance(2100 * 8);
    assert.equal(frame.querySelectorAll(".room-click-ring").length, 2, "döngü DOM düğümü biriktirmemeli");
  } finally { s.close(); }
});

test("dom: ekran dışı ve gizli sekmede demolar durur, görünür olunca kaldığı yerden sürer", async () => {
  const s = await bootSite({ observe: true });
  try {
    const frames = [...s.doc.querySelectorAll('[data-demo="p2p"], [data-demo="cobrowse"], [data-demo="cipher"]')];
    const bar = s.doc.querySelector("[data-p2p-progressbar]");
    frames.forEach((frame) => assert.equal(frame.dataset.demoRunning, "false"));
    s.clock.advance(10000);
    assert.equal(bar.getAttribute("aria-valuenow"), "0");
    frames.forEach((frame) => s.intersect(frame, true));
    s.clock.advance(2200);
    const before = bar.getAttribute("aria-valuenow");
    assert.ok(Number(before) > 0);
    s.hide(true);
    frames.forEach((frame) => assert.equal(frame.dataset.demoRunning, "false"));
    s.clock.advance(20000);
    assert.equal(bar.getAttribute("aria-valuenow"), before);
    s.hide(false);
    s.clock.advance(160);
    assert.ok(Number(bar.getAttribute("aria-valuenow")) > Number(before));
    frames.forEach((frame) => s.intersect(frame, false));
    const paused = bar.getAttribute("aria-valuenow");
    s.clock.advance(10000);
    assert.equal(bar.getAttribute("aria-valuenow"), paused);
    frames.forEach((frame) => s.intersect(frame, true));
    s.window.dispatchEvent(new s.window.Event("pagehide"));
    s.clock.advance(10000);
    assert.equal(bar.getAttribute("aria-valuenow"), paused);
    s.window.dispatchEvent(new s.window.Event("pageshow"));
    s.clock.advance(160);
    assert.ok(Number(bar.getAttribute("aria-valuenow")) > Number(paused));
  } finally { s.close(); }
});

test("dom: video gelince kasa simülasyonu gizlenir ve durur", async () => {
  const s = await bootSite();
  try {
    const frame = s.doc.querySelector('[data-demo="cipher"]');
    s.clock.advance(200);
    frame.querySelector("video").dispatchEvent(new s.window.Event("canplay"));
    await wait(0); // MutationObserver
    assert.ok(frame.classList.contains("has-video"));
    assert.equal(frame.dataset.demoRunning, "false");
    const text = frame.querySelector("[data-cipher-plain]").textContent;
    s.clock.advance(6000);
    assert.equal(frame.querySelector("[data-cipher-plain]").textContent, text);
  } finally { s.close(); }
});

test("dom: hareket azaltma P2P'yi 0'da, kasayı mühürlü ve imleçleri sabit bırakır", async () => {
  const s = await bootSite({ reducedMotion: true });
  try {
    const bar = s.doc.querySelector("[data-p2p-progressbar]");
    const panel = s.doc.querySelector("[data-cipher-panel]");
    const cursors = [...s.doc.querySelectorAll(".room-cursor")];
    const before = cursors.map((el) => el.getAttribute("style"));
    assert.equal(s.doc.querySelector("[data-p2p-status]").textContent, "Ctrl+V · aktarım simülasyonu hazır");
    assert.equal(bar.getAttribute("aria-valuenow"), "0");
    assert.equal(panel.dataset.cipherStage, "sealed");
    assert.equal(s.doc.querySelector("[data-cipher-status]").textContent, "Mühürlü");
    s.clock.advance(20000);
    assert.equal(bar.getAttribute("aria-valuenow"), "0");
    assert.equal(s.doc.querySelector("[data-p2p-badge]").hidden, true);
    assert.equal(s.doc.querySelector(".p2p-packet").classList.contains("is-transferring"), false);
    assert.deepEqual(cursors.map((el) => el.getAttribute("style")), before);
    assert.ok([...s.doc.querySelectorAll(".room-click-ring")].every((el) => el.style.opacity === "0"));
  } finally { s.close(); }
});

test("dom: gün batımı çizer ve seçici üç sahneyi de değiştirebilir", () => {
  const canvas = doc.querySelector("#sunset");
  assert.equal(canvas.dataset.scene, "sunset");
  const before = calls.drawImage;
  clock.advance(120);
  assert.ok(calls.drawImage > before);
  for (const id of ["rain", "snow", "sunset"]) {
    const button = doc.querySelector(`[data-scene="${id}"]`);
    button.click();
    assert.equal(canvas.dataset.scene, id);
    assert.equal(button.getAttribute("aria-pressed"), "true");
    assert.equal(doc.querySelectorAll('[data-scene][aria-pressed="true"]').length, 1);
    clock.advance(40);
  }
});

test("dom: CTA özgün üç cümleyi eksiksiz yazar; silip yeniden başlar", () => {
  const target = doc.querySelector("#cta-type-text");
  const lines = window.cracknostuSite.ctaType.lines;
  assert.equal(lines.length, 3);
  const seen = new Set();
  let reset = false;
  for (let elapsed = 0; elapsed < 30000; elapsed += 24) {
    clock.advance(24);
    if (lines.includes(target.textContent)) seen.add(target.textContent);
    if (seen.size === 3 && target.textContent === lines[0]) { reset = true; break; }
  }
  assert.equal(seen.size, 3);
  assert.ok(reset, "CTA üçüncü uzun cümleden sonra başa dönmeli");
  const bridge = window.cracknostuSite.typewriter;
  assert.ok(bridge.fullText.includes("senin hakkın"));
});

test("dom: hesap paneli açılır ve kapanır", () => {
  const panel = doc.querySelector("#cb-panel");
  assert.equal(panel.hidden, true);
  doc.querySelector("#cb-open").click();
  assert.equal(panel.hidden, false);
  assert.ok(doc.documentElement.classList.contains("cb-open"));
  doc.querySelector("[data-cb-close]").click();
  assert.equal(panel.hidden, true);
  assert.equal(doc.documentElement.classList.contains("cb-open"), false);
});

test("dom: panelden CRK kimliği ve uygulamayla uyumlu kurtarma anahtarı üretilir", async () => {
  doc.querySelector("#cb-open").click();
  doc.querySelector("#cb-name").value = "Ada";
  doc.querySelector("#cb-create").click();
  const code = doc.querySelector("#cb-identity-code");
  for (let i = 0; i < 30 && code.hidden; i++) await wait(10);
  assert.equal(code.hidden, false);
  assert.match(code.textContent, /^CRK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  assert.equal(window.CracknostuSite.getState().identity, code.textContent);
  const key = window.CracknostuSite.exportRecoveryKey(JSON.parse(window.localStorage.getItem("cracknostu.site.identity.v1")));
  assert.match(key, /^CRK1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{4}$/);
  doc.querySelector("[data-cb-close]").click();
});

test("tema: gece renkleri, bütün başlık/etiket/listelerde ortak piksel ailesi ve parlak ikonlar", () => {
  const computed = (selector) => window.getComputedStyle(doc.querySelector(selector));
  assert.equal(computed("body").backgroundColor, "rgb(9, 12, 18)");
  assert.equal(computed("body").color, "rgb(241, 245, 249)");
  assert.equal(computed(".cb-dialog").backgroundColor, "rgba(17, 24, 39, 0.94)");
  assert.equal(computed(".nav").backgroundColor, "rgba(9, 12, 18, 0.72)");
  assert.equal(computed(".footer-brand p").color, "rgb(148, 163, 184)");
  for (const el of doc.querySelectorAll("body, h1, h2, h3, h4, p, li, button, input, textarea, code, .browser-url, .p2p-demo *, .room-demo *, .demo-cipher *, .extensions-demo *")) {
    if (el.tagName.toLowerCase() === "path") continue;
    assert.match(window.getComputedStyle(el).fontFamily, /Press Start 2P/, `${el.tagName}.${el.getAttribute("class")}`);
  }
  for (const icon of doc.querySelectorAll(".feature-list .ico")) {
    const style = window.getComputedStyle(icon);
    assert.equal(style.color, "rgb(96, 165, 250)");
    assert.equal(style.opacity, "1");
    assert.equal(style.strokeWidth, "2");
  }
});

test("dom: panelde kimlik dışında oda/ses denetimi yok", () => {
  const panel = doc.querySelector("#cb-panel");
  for (const selector of ["#cb-setup", "#cb-live", "#cb-join", "#cb-voice", "#cb-leave", "#cb-people"]) {
    assert.equal(panel.querySelector(selector), null);
  }
  assert.ok(panel.querySelector(".cb-info"));
});

test("dom: döngüleri durdur ve pencereyi kapat", () => {
  window.cracknostuSite.scenes.stop();
  window.cracknostuSite.stars.stop();
  main.close();
});

test("dom: 10–13 demoları tıklanır, sınır, rol, oynatma, PiP ve sarma durumlarını değiştirir", async () => {
  const s = await bootSite();
  try {
    s.window.eval(files['i18n.js']); s.window.eval(files['showcase.js']);
    const api = s.window.CracknostuI18n; api.setLanguage('tr');
    const $ = (selector) => s.doc.querySelector(selector);
    const panel = $('[data-ram-panel]'), toggle = $('[data-ram-toggle]');
    assert.equal(panel.hidden, true); toggle.click(); assert.equal(panel.hidden, false); assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    const limit = $('[data-ram-limit]'); limit.value = '256'; limit.dispatchEvent(new s.window.Event('change', { bubbles: true }));
    assert.equal($('[data-ram-target-status]').textContent, 'Uyuyor'); assert.match($('[data-ram-state]').textContent, /412 MB > 256 MB/);
    limit.value = '512'; limit.dispatchEvent(new s.window.Event('change', { bubbles: true })); assert.equal($('[data-ram-target-status]').textContent, 'Sessiz');
    const player = $('[data-demo="media"] .showcase'); $('[data-media-play]').click(); assert.ok(player.classList.contains('is-paused'));
    assert.equal($('[data-media-play]').getAttribute('aria-label'), 'Oynat');
    $('[data-media-loop]').click(); assert.match($('[data-media-loop]').textContent, /∞/); $('[data-media-loop]').click(); assert.match($('[data-media-loop]').textContent, /1/);
    $('[data-media-convert]').click(); assert.match($('[data-media-detail]').textContent, /ZIP/);
    $('button[data-role="text"]').click(); assert.equal($('[data-cursor-label]').textContent, 'Yazı'); assert.equal($('button[data-role="text"]').getAttribute('aria-pressed'), 'true');
    $('[data-seek="10"]').click(); assert.equal($('[data-shield-time]').textContent, '01:34'); $('[data-seek="-10"]').click(); assert.equal($('[data-shield-time]').textContent, '01:24');
    $('[data-downloads-toggle]').click(); assert.equal($('[data-downloads-list]').hidden, true); assert.equal($('[data-downloads-toggle]').getAttribute('aria-expanded'), 'false');
    $('[data-pip]').click(); assert.equal($('[data-pip]').getAttribute('aria-pressed'), 'true');
    $('[data-shield]').click(); assert.equal($('[data-shield]').getAttribute('aria-pressed'), 'false');
    const extension = $('.extension-toggle'); extension.click(); assert.equal(extension.getAttribute('aria-pressed'), 'false');
    const download = $('.ytdl-download'), picks = $('.ytdl-picks'); download.click(); assert.equal(picks.hidden, true); download.click();
    const quality = picks.querySelector('button'); quality.click(); assert.equal(quality.getAttribute('aria-pressed'), 'true');
    const tor = $('.torx-switch'); tor.click(); assert.equal(tor.getAttribute('aria-pressed'), 'false');
    const photo = $('[data-studio-photo]'); photo.dispatchEvent(new s.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); assert.match(photo.style.transform, /translate\(5px(?:, 0px)?\)/);
    api.setLanguage('fr'); assert.equal($('[data-cursor-label]').textContent, 'Texte'); assert.equal($('[data-media-play]').getAttribute('aria-label'), 'Lire');
  } finally { s.close(); }
});

test("dom: dört kartın tüm çeviri anahtarları 25 dilde ve RTL yönü doğru", async () => {
  const s = await bootSite();
  try {
    s.window.eval(files['i18n.js']); s.window.eval(files['showcase.js']);
    const api = s.window.CracknostuI18n;
    assert.equal(api.languages.length, 25);
    const elements = [...s.doc.querySelectorAll('[data-demo="ramtabs"], [data-demo="media"], [data-demo="cursors"], [data-demo="shield"]')];
    const attrs = [...s.doc.querySelectorAll('.feature:nth-of-type(n+10) [data-i18n], .feature:nth-of-type(n+10) [data-i18n-aria], [data-i18n="show.lead"]')];
    assert.equal(elements.length, 4); assert.ok(attrs.length > 30);
    for (const {code, dir} of api.languages) {
      api.setLanguage(code);
      assert.equal(s.doc.documentElement.dir, dir);
      for (const node of attrs) {
        const key = node.getAttribute('data-i18n') || node.getAttribute('data-i18n-aria');
        assert.ok(api.t(key) && api.t(key) !== key, `${code}: ${key}`);
      }
      for (const category of ['ramtabs', 'media', 'cursors', 'shield']) for (const part of ['title', 'copy', 'one', 'two']) {
        const value = api.t(`show.${category}.${part}`); assert.ok(value.length > 8, `${code}: ${category}.${part}`);
        if (code !== 'tr') assert.notEqual(value, (() => { api.setLanguage('tr'); const tr = api.t(`show.${category}.${part}`); api.setLanguage(code); return tr; })(), `${code}: Türkçeye düşüyor`);
      }
    }
  } finally { s.close(); }
});
