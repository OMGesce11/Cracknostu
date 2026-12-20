/**
 * BÖLÜM 1–3 güvenlik ve dağıtım sözleşmeleri.
 *
 *  1. Tor: kapalıyken doğrudan bağlantı yok, WebRTC politikası zorunlu.
 *  2. P2P: gelen parçalar `createWriteStream` ile doğrudan İndirilenler'e yazılır.
 *  3. Kasa: yeni ana parola sarmalı scrypt kullanır; eski sarmal okunabilir.
 *  4. Arayüz: hover kartı yok, 📊 Sekme Durumu var; sağ tık menüsü ekrana sığar.
 *  5. Lisans + mağaza dosyaları + site sayıları/v16.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const exists = (...parts) => fs.existsSync(path.join(root, ...parts));
const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* ------------------------------- 1. Tor ------------------------------- */

const tor = require(path.join(root, "electron", "lib", "tor.cjs"));
const main = read("electron", "main.cjs");
const tabs = read("electron", "lib", "tabs.cjs");
check("tor: kill-switch proxy erişilemeyen SOCKS5", tor.blockedProxy().mode === "fixed_servers" && tor.blockedProxy().proxyRules === "socks5://127.0.0.1:1");
check("tor: pencere açılışında proxy veya kill-switch", /setProxy\(torPort \? proxyFor\(torPort\) : blockedProxy\(\)\)/.test(main));
const torSource = read("electron", "lib", "tor.cjs");
check("tor: Tor kapalıyken oturumlar doğrudan bağlanmaz", main.includes("torSessions:") && torSource.includes("? blockedProxy()") && torSource.includes(": { mode: \"direct\" }"));
check("tor: shell + her sekmede disable_non_proxied_udp", main.includes("hardenWebRTC(shellView.webContents)") && tabs.includes("hardenWebRTC(view.webContents)") && tor.hardenWebRTC({ setWebRTCIPHandlingPolicy: (value) => { check("tor: webrtc politikası değeri", value === "disable_non_proxied_udp"); } }) === undefined);
check("tor: kopunca arayüze engel durumu", main.includes("IP sızıntısını önlemek için trafik durduruldu") && read("src", "App.tsx").includes("data-tor-killswitch-download") && read("src", "App.tsx").includes("data-tor-killswitch-close"));
{
  const torCalls = [];
  const normalCalls = [];
  const fakeTor = { setProxy: (config) => { torCalls.push(config); }, isDestroyed: () => false };
  const fakeNormal = { setProxy: (config) => { normalCalls.push(config); }, isDestroyed: () => false };
  const engine = tor.createTor({
    sessions: () => [fakeTor, fakeNormal],
    torSessions: () => [fakeTor],
    detect: async () => 9050,
    probe: async () => true,
  });
  const active = await engine.start();
  assert.equal(active.active, true);
  await engine.stop();
  check(
    "tor: kapanınca Tor oturumu kill-switch'te kalır, normal oturum doğrudan",
    torCalls.at(-1)?.mode === "fixed_servers" &&
      torCalls.at(-1)?.proxyRules === "socks5://127.0.0.1:1" &&
      normalCalls.at(-1)?.mode === "direct",
  );
}

/* ------------------------------- 2. P2P ------------------------------- */

const { createP2PDownloads, MAX_CHUNK } = require(path.join(root, "electron", "lib", "p2p-downloads.cjs"));
const source = read("electron", "lib", "p2p-downloads.cjs");
check("p2p: createWriteStream + geri basınç", source.includes("fsSync.createWriteStream") && source.includes('once("drain"') && !source.includes("entry.file = await fs.open"));
{
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "cn-p2p-stream-"));
  const api = createP2PDownloads({ downloadDir: () => dir });
  const size = MAX_CHUNK * 9 + 123;
  const token = await api.begin("owner", { fileName: "buyuk.bin", fileSize: size });
  let offset = 0;
  let piece = 0;
  while (offset < size) {
    const length = Math.min(MAX_CHUNK, size - offset);
    const bytes = Buffer.alloc(length, piece++ % 251);
    const next = await api.write("owner", { token, offset, data: bytes.toString("base64") });
    assert.equal(next, offset + length);
    offset = next;
  }
  const target = await api.finish("owner", { token });
  const stat = await fsp.stat(target);
  assert.equal(stat.size, size);
  const head = await fsp.readFile(target, { encoding: null });
  assert.equal(head[0], 0);
  assert.equal(head[MAX_CHUNK], 1 % 251);
  check("p2p: 9+ parça diske akar, dosya boyutu doğru", stat.size === size, `${size} bayt`);
  check("p2p: geçici .part kalmaz", !(await fsp.readdir(dir)).some((name) => name.endsWith(".part")));

  const abortToken = await api.begin("owner", { fileName: "iptal.bin", fileSize: 1000 });
  await api.write("owner", { token: abortToken, offset: 0, data: Buffer.alloc(10, 7).toString("base64") });
  await api.abort("owner", { token: abortToken });
  check("p2p: iptal geçici dosyayı siler", !(await fsp.readdir(dir)).some((name) => name.includes(abortToken)));
  await fsp.rm(dir, { recursive: true, force: true });
}

/* ------------------------------- 3. Kasa ------------------------------ */

const { createSeal } = require(path.join(root, "electron", "lib", "seal.cjs"));
const sealCjs = read("electron", "lib", "seal.cjs");
const sealRs = read("src-tauri", "src", "seal.rs");
check("kasa: JS scryptSync N=2^15", sealCjs.includes("crypto.scryptSync") && sealCjs.includes("SCRYPT_N = 32768") && sealCjs.includes('kdf: "scrypt"'));
check("kasa: Rust scrypt N=2^15", sealRs.includes("scrypt(password.as_bytes()") && sealRs.includes("SCRYPT_LOG_N: u8 = 15") && sealRs.includes('"scrypt".to_string()'));
check("kasa: güvenli depo safeStorage adaptörü", main.includes("safeStorage.encryptString(text)") && main.includes("safeStorage.decryptString(raw)"));
{
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "cn-scrypt-"));
  const seal = createSeal({ dir });
  const initial = seal.status();
  assert.equal(initial.ready, true);
  const set = seal.masterSet("dogru-parola-123");
  assert.equal(set.master, true);
  const stored = JSON.parse(await fsp.readFile(path.join(dir, "identity.seal"), "utf8"));
  check("kasa: yeni mühür scrypt kdf alanı taşır", stored.master?.kdf === "scrypt");
  seal.lock();
  assert.equal(seal.status().locked, true);
  assert.throws(() => seal.masterUnlock("yanlis-parola"), /Ana parola yanlış/);
  const unlocked = seal.masterUnlock("dogru-parola-123");
  check("kasa: scrypt sarmalı doğru parolayla açılır", unlocked.locked === false && seal.hasKey());
  await fsp.rm(dir, { recursive: true, force: true });
}

/* ----------------------------- 4. Arayüz ------------------------------ */

const strip = read("src", "components", "TabStrip.tsx");
const sidebar = read("src", "components", "Sidebar.tsx");
const status = read("src", "components", "TabStatusDialog.tsx");
const app = read("src", "App.tsx");
const ctx = read("src", "components", "TabContextMenu.tsx");
check("arayüz: hover kartı ve 'Bellek ölçülüyor' kaldırıldı", !strip.includes("Bellek ölçülüyor") && !strip.includes("data-tab-card") && !strip.includes("showTabCard"));
check("arayüz: sol altta 📊 Sekme Durumu", sidebar.includes("data-tab-status-toggle") && sidebar.includes('t("app.tabStatus")') && app.includes("<TabStatusDialog"));
check("arayüz: durum paneli RAM + ses", status.includes("MB RAM") && status.includes("ses açık") && status.includes("setInterval"));
check("arayüz: sağ tık menüsü innerWidth - menü - 16", ctx.includes("MENU_MARGIN = 16") && ctx.includes("window.innerWidth - width - MENU_MARGIN") && ctx.includes('addEventListener("resize", place)'));
check("arayüz: uzaktan tıklama izni varsayılan kapalı", read("src", "components", "CoBrowsePanel.tsx").includes("Karşı tarafın sayfada tıklama yapmasına izin ver") && read("src", "components", "CoBrowsePanel.tsx").includes("Kapalı · varsayılan, yalnızca izleme"));

/* --------------------- 5. Lisans, site, mağaza ------------------------ */

const license = read("LICENSE");
check("lisans: MIT + OMGesce11", license.startsWith("MIT License") && license.includes("OMGesce11"));
check("lisans: package.json ve README", JSON.parse(read("package.json")).license === "MIT" && read("README.md").includes("MIT lisansı"));
const html = read("site", "index.html");
check("site: v18 önbellek", !html.includes("?v=16") && (html.match(/\?v=18/g) || []).length >= 6);
check("site: 13 güç / 236 ayar", html.includes("13 süper güç") && html.includes("236 ince ayar") && !html.includes("201") && !html.includes("Yedi süper güç"));
check("site: 25 dilde yeni vitrin sözlüğü", read("site", "i18n.js").includes('const SHOWCASE =') && read("site", "i18n.js").includes('ALL[code]["site.features.eyebrow"]'));
check("mağaza: Flathub manifest + metainfo + desktop", exists("packaging", "flathub", "com.omgesce11.Cracknostu.yml") && exists("packaging", "flathub", "com.omgesce11.Cracknostu.metainfo.xml") && exists("packaging", "flathub", "com.omgesce11.Cracknostu.desktop"));
check("mağaza: fastlane tr/en metadata + changelog", ["tr-TR", "en-US"].every((locale) => ["title.txt", "short_description.txt", "full_description.txt", "changelogs/1.txt"].every((file) => exists("fastlane", "metadata", "android", locale, ...file.split("/")))));
const workflow = read(".github", "workflows", "build.yml");
check("mağaza: MSIX betiği + CI adımı + artifact", exists("scripts", "build-msix.ps1") && exists("packaging", "msix", "AppxManifest.xml") && workflow.includes("build-msix.ps1") && workflow.includes("release/*.msix"));
const msixManifest = read("packaging", "msix", "AppxManifest.xml");
check("mağaza: MSIX tam güven EntryPoint", msixManifest.includes('EntryPoint="Windows.FullTrustApplication"') && !msixManifest.includes("RuntimeBehavior"));
check("mağaza: 5 dakikalık gönderim rehberi", exists("STORE_SUBMISSION.md") && read("STORE_SUBMISSION.md").includes("Microsoft Store") && read("STORE_SUBMISSION.md").includes("Flathub"));

let failed = 0;
console.log("Güvenlik + arayüz + mağaza sözleşmeleri\n");
for (const [ok, name, extra] of results) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  (${extra})` : ""}`);
}
console.log("─".repeat(60));
console.log(`${results.length - failed}/${results.length} kontrol geçti`);
if (failed > 0) process.exitCode = 1;
