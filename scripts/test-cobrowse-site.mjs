/**
 * `site/cobrowse.js` (tarayıcı istemcisi) ile uygulamanın **kimlik** modelinin
 * birebir uyumlu olduğunu doğrular. Oda/ses özellikleri artık yalnızca
 * uygulamada olduğu için site tarafında oda istemcisi test edilmez.
 *
 * Tarayıcı (Chromium) bu ortamda çalışmadığı için site betiği DOM taklidiyle
 * yüklenir: `document.querySelector` boş döndüğü için panel kurulumu erken
 * çıkar, yalnızca saf fonksiyonlar (`window.CracknostuSite`) test edilir.
 *
 *   node --experimental-strip-types --test scripts/test-cobrowse-site.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const sitePath = join(here, "..", "site", "cobrowse.js");

async function loadSite() {
  const source = await readFile(sitePath, "utf8");
  const document = {
    readyState: "complete",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    createElement: () => ({ style: {}, dataset: {}, append() {}, remove() {} }),
    body: { append() {} },
  };
  const sandbox = {
    window: {},
    document,
    location: { search: "" },
    navigator: { mediaDevices: {} },
    crypto: globalThis.crypto,
    btoa: globalThis.btoa,
    atob: globalThis.atob,
    TextEncoder,
    TextDecoder,
    URL,
    URLSearchParams,
    Blob: globalThis.Blob,
    CSS: { escape: (value) => value },
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    console,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: "site/cobrowse.js" });
  return sandbox.window.CracknostuSite;
}

const app = await import("../src/lib/identity.ts");
const rooms = await import("../src/lib/coBrowse.ts");
const site = await loadSite();

test("site: aynı açık anahtar aynı CRK kodunu üretir", async () => {
  const created = await app.createIdentity({ label: "Site Testi", now: 1 });
  const code = site.deriveCodeFromJwk(created.publicJwk);
  assert.equal(code, created.code);
  assert.match(code, /^CRK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
});

test("site: uygulamanın kurtarma anahtarı sitede okunur", async () => {
  const created = await app.createIdentity({ label: "Ada", now: 1700000000000 });
  const parsed = site.parseRecoveryKey(app.exportRecoveryKey(created));
  assert.ok(parsed, "kurtarma anahtarı çözülmeli");
  assert.equal(parsed.code, created.code);
  assert.equal(parsed.label, "Ada");
  assert.equal(parsed.privateJwk.d, created.privateJwk.d);
});

test("site: kendi kurtarma anahtarını üretir, uygulama okur", async () => {
  const identity = await site.createIdentity("Zeynep");
  const key = site.exportRecoveryKey(identity);
  assert.match(key, /^CRK1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{4}$/);

  const parsed = app.parseRecoveryKey(key);
  assert.ok(parsed, "uygulama site anahtarını çözebilmeli");
  assert.equal(parsed.code, identity.code);
  assert.equal(parsed.label, "Zeynep");
  assert.equal(parsed.code, site.deriveCodeFromJwk(identity.publicJwk));
});

test("site: imza uygulamada doğrulanır (kimlik bağı)", async () => {
  const identity = await site.createIdentity("Mert");
  const signature = await site.signWithIdentity(identity, site.handshakeMessage(identity.code));
  assert.ok(signature.length > 20);
  assert.equal(
    await app.verifySignature(
      identity.publicJwk,
      rooms.handshakeMessage(identity.code),
      signature,
    ),
    true,
  );
  // Yanlış kod → imza geçersiz.
  assert.equal(
    await app.verifySignature(
      identity.publicJwk,
      rooms.handshakeMessage("CRK-2222-2222"),
      signature,
    ),
    false,
  );
});

test("site: bozuk sağlama iki tarafta da reddedilir", async () => {
  const identity = await site.createIdentity("Bozuk");
  const key = site.exportRecoveryKey(identity);
  const broken = key.slice(0, -1) + (key.endsWith("A") ? "B" : "A");
  assert.equal(site.parseRecoveryKey(broken), null);
  assert.equal(app.parseRecoveryKey(broken), null);
});

test("site: betiğin aradığı her öğe index.html'de var", async () => {
  const source = await readFile(sitePath, "utf8");
  const html = await readFile(join(here, "..", "site", "index.html"), "utf8");
  const ids = new Set(
    [...source.matchAll(/(?:\$|grab)\("#([a-z0-9-]+)"/g)].map((match) => match[1]),
  );
  assert.ok(ids.size >= 12, `beklenen öğe sayısı (${ids.size})`);
  const missing = [...ids].filter((id) => !html.includes(`id="${id}"`));
  assert.deepEqual(missing, [], `eksik öğeler: ${missing.join(", ")}`);
});

test("site: hesap paneli yalnızca kimlik — oda/ses arayüzü yok", async () => {
  const html = await readFile(join(here, "..", "site", "index.html"), "utf8");
  assert.match(html, /id="cb-panel" role="dialog" aria-modal="true"/);
  assert.match(html, /data-cb-open/);
  assert.match(html, /src="cobrowse\.js\?v=18" defer/);
  assert.match(html, /<h2 id="cb-title"[^>]*>Hesap<\/h2>/);
  assert.match(html, /Ortak Tarayıcı Odası \(Çoklu İmleç\)/);
  for (const gone of [
    'id="cb-setup"',
    'id="cb-live"',
    'id="cb-cursors"',
    'id="cb-screen"',
    'id="cb-voice"',
    'id="cb-leave"',
    'id="cb-join"',
    'Odaya katıl',
    "Sesli sohbete katıl",
    "Katılımcılar",
  ]) {
    assert.equal(html.includes(gone), false, `panelde kalmamalı: ${gone}`);
  }
});
