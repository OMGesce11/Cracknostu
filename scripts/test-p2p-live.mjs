/** İki ayrı Chromium bağlamı + gerçek PeerServer/WebSocket + gerçek RTCDataChannel.
 * Ekran/mikrofon donanımı gerekmez. Üretim kodunda test modu/backdoor yok.
 * Kurulum/çalıştırma: docs/p2p-verification.md. Çıktılar node_modules altında.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { once } from "node:events";
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { brotliDecompressSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createIdentity } from "../src/lib/identity.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tools = path.resolve(root, process.env.CRACKNOSTU_TEST_TOOLS || "node_modules/.cache-p2p-live-tools");
const requireTools = createRequire(path.join(tools, "package.json"));
const require = createRequire(import.meta.url);
const { createP2PDownloads } = require("../electron/lib/p2p-downloads.cjs");
let pw, ExpressPeerServer, express;
try { ({ chromium: pw } = requireTools("playwright-core")); ({ ExpressPeerServer } = requireTools("peer")); express = requireTools("express"); }
catch { throw new Error("Canlı test araçları eksik. docs/p2p-verification.md içindeki npm install --prefix komutunu çalıştırın."); }
const output = path.resolve(root, process.env.CRACKNOSTU_P2P_OUTPUT || "node_modules/.cache-p2p-live-output");
await fsp.mkdir(output, { recursive: true });
const downloads = await fsp.mkdtemp(path.join(output, "Downloads-"));
const writer = createP2PDownloads({ downloadDir: () => downloads });
const report = { checks: [], transfers: [], browser: "", transport: "Two isolated Chromium contexts; local PeerServer signaling; actual RTCDataChannel; disk sink uses Electron writer through test-only Playwright binding", publicServicesTested: false };
const check = (name, detail) => { report.checks.push({ name, detail }); console.log(`✓ ${name}${detail ? ` · ${detail}` : ""}`); };
const hashFile = async (file) => { const digest = createHash("sha256"); for await (const chunk of fs.createReadStream(file)) digest.update(chunk); return digest.digest("hex"); };

const app = express();
const server = http.createServer(app);
const sockets = new Set();
server.on("connection", (socket) => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
app.use("/", ExpressPeerServer(server, { path: "/", allow_discovery: false }));
server.listen(0, "0.0.0.0"); await once(server, "listening");
const signalUrl = `ws://localhost:${server.address().port}/peerjs`;
const base = process.env.CRACKNOSTU_TEST_URL || "http://localhost:1420/";
let executablePath = process.env.CRACKNOSTU_TEST_CHROMIUM;
let args = ["--no-sandbox", "--disable-dev-shm-usage"];
const env = { ...process.env };
if (!executablePath) {
  const chromium = requireTools("@sparticuz/chromium").default;
  executablePath = await chromium.executablePath();
  args = chromium.args.filter((arg) => !["--disable-web-security", "--allow-running-insecure-content", "--disable-site-isolation-trials"].includes(arg));
  // Minimal sandboxlarda NSS/NSPR yoktur. Paketin kendi AL2023 kitaplıkları;
  // dışarıdan binary indirme veya depoya binary ekleme yok.
  const packageRoot = path.dirname(path.dirname(requireTools.resolve("@sparticuz/chromium")));
  const packedLibs = path.join(packageRoot, "bin/al2023.tar.br");
  if (process.platform === "linux" && fs.existsSync(packedLibs)) {
    const libs = path.join(tools, ".runtime"); await fsp.mkdir(libs, { recursive: true });
    const extract = spawnSync("tar", ["xf", "-", "-C", libs], { input: brotliDecompressSync(fs.readFileSync(packedLibs)) });
    assert.equal(extract.status, 0, String(extract.stderr));
    env.LD_LIBRARY_PATH = `${path.join(libs, "lib")}:${env.LD_LIBRARY_PATH || ""}`;
  }
}
const browser = await pw.launch({ executablePath, args, headless: true, env });
report.browser = browser.version();
let owners = 0;
const diskEvents = [];
const pageErrors = [];

async function context(identity, friends, offline = false) {
  const owner = ++owners;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.exposeBinding("__testDisk", async (_source, operation, data) => {
    diskEvents.push({ owner, operation });
    if (operation === "begin") return writer.begin(owner, data);
    if (operation === "write") { await delay(3); return writer.write(owner, data); }
    if (operation === "finish") return writer.finish(owner, data);
    if (operation === "abort") return writer.abort(owner, data);
    throw Error("unknown disk test operation");
  });
  await ctx.addInitScript(({ identity, friends, offline, signalUrl }) => {
    localStorage.setItem("cracknostu.identity.v1", JSON.stringify(identity));
    localStorage.setItem("cracknostu.identity.label.v1", identity.label);
    localStorage.setItem("cracknostu.friends.v1", JSON.stringify(friends));
    window.__rtcTest = { pcs: [], channels: [], binarySent: 0, binaryReceived: 0, maxChunk: 0, fileReads: 0, microphoneRequests: 0, copied: [], progress: [], offline, micMode: "missing-api", audio: [] };
    const meter = window.__rtcTest;
    const NativePeer = window.RTCPeerConnection;
    const seen = new WeakSet();
    const track = (channel) => {
      if (seen.has(channel)) return channel;
      seen.add(channel); meter.channels.push(channel);
      const send = channel.send.bind(channel);
      channel.send = (data) => {
        if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) { meter.binarySent += data.byteLength; meter.maxChunk = Math.max(meter.maxChunk, data.byteLength); }
        return send(data);
      };
      channel.addEventListener("message", (event) => { if (event.data instanceof ArrayBuffer) meter.binaryReceived += event.data.byteLength; });
      return channel;
    };
    window.RTCPeerConnection = class extends NativePeer {
      constructor(...args) { super(...args); meter.pcs.push(this); this.addEventListener("datachannel", (event) => track(event.channel)); }
      createDataChannel(...args) { return track(super.createDataChannel(...args)); }
    };
    const nativeSlice = File.prototype.slice;
    File.prototype.slice = function (...args) { meter.fileReads++; return nativeSlice.apply(this, args); };
    const NativeSocket = window.WebSocket;
    window.WebSocket = class extends NativeSocket {
      constructor(url, protocols) {
        const parsed = new URL(url);
        if (parsed.hostname === "0.peerjs.com") {
          if (meter.offline) throw Error("Test: signaling unavailable");
          const target = new URL(signalUrl); target.search = parsed.search; url = target.href;
        }
        super(url, protocols);
      }
    };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { meter.copied.push(text); } } });
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
    window.__installTestMicrophone = (mode) => {
      meter.micMode = mode;
      if (mode === "missing-api") { Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined }); return; }
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => {
        meter.microphoneRequests++;
        if (meter.micMode !== "synthetic") throw new DOMException("Test microphone", meter.micMode === "denied" ? "NotAllowedError" : "NotFoundError");
        const audio = new AudioContext(); const oscillator = audio.createOscillator(); const destination = audio.createMediaStreamDestination();
        oscillator.connect(destination); oscillator.start(); await audio.resume(); meter.audio.push(audio); return destination.stream;
      } } });
    };
    window.showSaveFilePicker = async ({ suggestedName, startIn }) => {
      if (startIn !== "downloads") throw Error("Downloads not requested");
      // Kullanıcı dosya seçimini temsil eden bağ; write/finish gerçek disk
      // modülüne gider. İşletim sistemi dosya seçicisi/Android emüle edilmez.
      return { name: suggestedName, createWritable: async () => {
        const token = await window.__testDisk("begin", { fileName: suggestedName, fileSize: window.__acceptedTestFileSize });
        let offset = 0;
        return { write: async (chunk) => {
          let binary = ""; for (const value of chunk) binary += String.fromCharCode(value);
          await window.__testDisk("write", { token, offset, data: btoa(binary) }); offset += chunk.byteLength;
        }, close: async () => { await window.__testDisk("finish", { token }); }, abort: async () => { await window.__testDisk("abort", { token }); } };
      } };
    };
    window.addEventListener("DOMContentLoaded", () => {
      new MutationObserver(() => {
        for (const element of document.querySelectorAll("[data-transfer-percent]")) {
          const value = Number(element.textContent.replace("%", ""));
          if (meter.progress.at(-1) !== value) meter.progress.push(value);
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
  }, { identity, friends, offline, signalUrl });
  const page = await ctx.newPage();
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(base);
  await page.bringToFront();
  await page.locator("[data-welcome-splash]").waitFor({ state: "detached", timeout: 25000 });
  await page.locator("[data-cobrowse-toggle]").first().click();
  await page.locator("[data-cobrowse-panel]").waitFor();
  return { ctx, page, owner };
}
const friend = (identity, id) => ({ id, name: identity.label, code: identity.code, addedAt: 1 });
const row = (page, identity) => page.locator(`[data-friend-row="${identity.code}"]`);
const waitOffer = async (page, fileName) => {
  const dialog = page.locator("[data-incoming-transfer-dialog]"); await dialog.waitFor({ timeout: 25000 });
  assert.ok((await dialog.textContent()).includes(fileName)); return dialog;
};
const readyCount = async (page) => page.evaluate(() => window.__rtcTest.pcs.filter((pc) => pc.connectionState !== "closed").length);
const fileSelect = async (page, identity, payload) => {
  if (!await page.locator("[data-cobrowse-panel]").isVisible()) await page.locator("[data-cobrowse-toggle]").first().click();
  const [choosing] = await Promise.all([page.waitForEvent("filechooser"), row(page, identity).getByTitle("Dosya Gönder (veya sürükle / Ctrl+V)", { exact: true }).click()]);
  await choosing.setFiles(payload);
};
async function acceptAndVerify(sender, receiver, fileName, bytes, expectedHash) {
  await waitOffer(receiver.page, fileName);
  await receiver.page.evaluate((size) => { window.__acceptedTestFileSize = size; }, bytes);
  await receiver.page.locator("[data-transfer-accept]").click();
  for (const endpoint of [sender, receiver]) await endpoint.page.locator('[data-transfer-status="complete"]').filter({ hasText: fileName }).waitFor({ timeout: 45000 });
  const files = (await fsp.readdir(downloads)).filter((name) => name === fileName || name.startsWith(fileName.replace(/\.[^.]*$/, "") + " ("));
  const target = path.join(downloads, files.at(-1));
  const actualHash = await hashFile(target);
  assert.equal((await fsp.stat(target)).size, bytes); assert.equal(actualHash, expectedHash);
  const metrics = await sender.page.evaluate(() => ({ maxChunk: window.__rtcTest.maxChunk, progress: window.__rtcTest.progress, pcs: window.__rtcTest.pcs.length }));
  assert.ok(metrics.maxChunk <= 65536); assert.equal(metrics.pcs, 1);
  report.transfers.push({ fileName, bytes, sha256: actualHash, maxChunk: metrics.maxChunk });
  check(`RTC dosya · ${fileName}`, `${bytes} bayt, SHA-256 ${actualHash}`);
}
const dismiss = async (...endpoints) => {
  for (const { page } of endpoints) {
    const buttons = page.locator('[data-transfer-status="complete"] button, [data-transfer-status="rejected"] button, [data-transfer-status="error"] button, [data-transfer-status="cancelled"] button');
    while (await buttons.count()) await buttons.first().click();
  }
};
const assertOneConnection = async (...endpoints) => { for (const { page } of endpoints) assert.equal(await readyCount(page), 1); };

try {
  const [ada, bora, other] = await Promise.all([createIdentity({ label: "Ada" }), createIdentity({ label: "Bora" }), createIdentity({ label: "Yanlış hedef" })]);
  const a = await context(ada, [friend(other, "wrong-first"), friend(bora, "bora")]);
  const b = await context(bora, [friend(ada, "ada")]);
  for (const endpoint of [a, b]) await endpoint.page.waitForFunction(() => document.querySelector("[data-friend-signal]")?.textContent.includes("hazır"), null, { timeout: 15000 });
  check("İki bağımsız oturumda otomatik kimlik sinyali hazır");
  await a.page.evaluate(() => {
    const data = new DataTransfer(); data.items.add(new File(["seçim-yok"], "yanlışlıkla.bin"));
    document.querySelector("[data-friends-panel]").dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  assert.equal(await readyCount(a.page), 0);
  check("Arkadaş seçilmeden Ctrl+V ilk arkadaşa göndermez");

  const rejected = Buffer.from("Reddedilen dosyanın hiçbir baytı gönderilmemeli");
  await fileSelect(a.page, bora, { name: "reddet.bin", mimeType: "application/octet-stream", buffer: rejected });
  const rejectionDialog = await waitOffer(b.page, "reddet.bin");
  assert.ok((await rejectionDialog.textContent()).includes("Ada size reddet.bin"));
  await delay(250);
  const before = await a.page.evaluate(() => ({ bytes: window.__rtcTest.binarySent, reads: window.__rtcTest.fileReads }));
  assert.deepEqual(before, { bytes: 0, reads: 0 }); assert.equal(diskEvents.length, 0);
  await b.page.locator("[data-transfer-reject]").click();
  await a.page.locator('[data-transfer-status="rejected"]').waitFor();
  assert.equal(await a.page.evaluate(() => window.__rtcTest.binarySent), 0);
  check("Kabul öncesi ve red sonrası 0 dosya baytı / 0 File.slice / 0 disk açma");
  await assertOneConnection(a, b); await dismiss(a, b);

  const source = Buffer.alloc(8 * 1024 * 1024 + 137); for (let i = 0; i < source.length; i++) source[i] = (i * 17 + 23) % 251;
  const expected = createHash("sha256").update(source).digest("hex");
  await fileSelect(a.page, bora, { name: "rtc-8MiB.bin", mimeType: "application/octet-stream", buffer: source });
  await acceptAndVerify(a, b, "rtc-8MiB.bin", source.length, expected);
  for (const endpoint of [a, b]) {
    const progress = await endpoint.page.evaluate(() => window.__rtcTest.progress);
    assert.ok(progress.includes(0) && progress.includes(100) && progress.some((value) => value > 0 && value < 100), JSON.stringify(progress));
  }
  check("İki tarafta DOM'da canlı %0 → ara yüzdeler → %100");
  await dismiss(a, b);

  const dropData = Buffer.alloc(65536 + 17, 91);
  await row(a.page, other).click();
  await a.page.evaluate(({ code, bytes }) => {
    const data = new DataTransfer(); data.items.add(new File([new Uint8Array(bytes)], "karta-bırak.bin"));
    document.querySelector(`[data-friend-row="${code}"]`).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
  }, { code: bora.code, bytes: [...dropData] });
  await acceptAndVerify(a, b, "karta-bırak.bin", dropData.length, createHash("sha256").update(dropData).digest("hex"));
  await assertOneConnection(a, b); check("Başka arkadaş seçiliyken karta drop doğru hedefe yalnız bir kez gider"); await dismiss(a, b);

  const pasteData = Buffer.from("Seçili arkadaş için Ctrl+V — gerçek RTC");
  await row(a.page, bora).click();
  await a.page.evaluate((bytes) => {
    const data = new DataTransfer(); data.items.add(new File([new Uint8Array(bytes)], "panodan.txt"));
    document.querySelector("[data-friends-panel]").dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
  }, [...pasteData]);
  await acceptAndVerify(a, b, "panodan.txt", pasteData.length, createHash("sha256").update(pasteData).digest("hex"));
  check("Seçili arkadaşta Ctrl+V paste handler gerçek RTC aktarır"); await dismiss(a, b);

  const micBefore = await a.page.evaluate(() => window.__rtcTest.microphoneRequests);
  assert.equal(micBefore, 0);
  await row(a.page, bora).getByTitle("Ortak Tarayıcıya Davet Et", { exact: true }).click();
  await b.page.locator('[data-friend-invite="room"]').waitFor(); await b.page.locator("[data-invite-accept]").click();
  for (const endpoint of [a, b]) await endpoint.page.locator("[data-friend-room]").waitFor();
  await a.page.mouse.move(400, 380); await b.page.locator(`[data-cursor="${ada.code}"]`).waitFor();
  await assertOneConnection(a, b);
  assert.equal(await a.page.evaluate(() => window.__rtcTest.microphoneRequests), 0);
  check("Ortak tarayıcı daveti aynı PC'de kabul edilir; mikrofon API'si yokken canlı imleç akar");
  await a.page.getByRole("button", { name: "Odadan çık", exact: true }).click();
  await b.page.locator("[data-friend-room]").waitFor({ state: "detached" });

  await row(a.page, bora).getByTitle("Sesli Ara", { exact: true }).click();
  await b.page.locator('[data-friend-invite="voice"]').waitFor(); await b.page.locator("[data-invite-accept]").click();
  for (const endpoint of [a, b]) await endpoint.page.locator("[data-friend-room]").waitFor();
  await a.page.waitForFunction(() => document.body.textContent.includes("Mikrofon açılamadı"));
  await a.page.mouse.move(480, 410); await b.page.locator(`[data-cursor="${ada.code}"]`).waitFor();
  check("Tek tık ses davetinde eksik mikrofon API'si odayı/veri kanalını bozmaz");
  for (const mode of ["not-found", "denied"]) {
    await a.page.evaluate((mode) => window.__installTestMicrophone(mode), mode);
    const requests = await a.page.evaluate(() => window.__rtcTest.microphoneRequests);
    await a.page.locator("[data-friend-mic]").click();
    await a.page.waitForFunction((previous) => window.__rtcTest.microphoneRequests > previous, requests);
    await assertOneConnection(a, b); assert.ok(await a.page.locator("[data-friend-room]").count());
    check(`Mikrofon ${mode === "denied" ? "izin reddi" : "donanım yokluğu"}: bağlantı/oda açık kalır`);
  }
  for (const endpoint of [a, b]) { await endpoint.page.evaluate(() => window.__installTestMicrophone("synthetic")); await endpoint.page.locator("[data-friend-mic]").click(); }
  for (const endpoint of [a, b]) await endpoint.page.waitForFunction(async () => {
    const pc = window.__rtcTest.pcs[0]; if (!pc?.getSenders().some((sender) => sender.track?.kind === "audio")) return false;
    return [...(await pc.getStats()).values()].some((report) => report.type === "outbound-rtp" && report.kind === "audio" && report.bytesSent > 0);
  }, null, { timeout: 15000 });
  await assertOneConnection(a, b);
  check("Sentetik mikrofonla iki yönde gerçek RTP ses baytı; dosya/oda/ses için PC sayısı hâlâ 1/oturum");
  const stats = await a.page.evaluate(async () => [...(await window.__rtcTest.pcs[0].getStats()).values()].filter((item) => ["transport", "data-channel"].includes(item.type)).map(({ type, state, dtlsState, bytesSent, bytesReceived, messagesSent, messagesReceived }) => ({ type, state, dtlsState, bytesSent, bytesReceived, messagesSent, messagesReceived })));
  report.rtcStats = stats;
  await a.ctx.close(); await b.ctx.close(); await writer.abortOwner(a.owner); await writer.abortOwner(b.owner);

  const c = await context(ada, [friend(bora, "bora")], true);
  const d = await context(bora, [friend(ada, "ada")], true);
  const manual = Buffer.alloc(131072 + 13, 207);
  await fileSelect(c.page, bora, { name: "manuel-yedek.bin", mimeType: "application/octet-stream", buffer: manual });
  await c.page.locator("[data-friend-copy-code]").waitFor({ timeout: 15000 });
  await c.page.locator("[data-friend-copy-code]").click();
  const offer = await c.page.evaluate(() => window.__rtcTest.copied.at(-1));
  assert.ok(offer?.startsWith("CRK-FRIEND-1."));
  await d.page.getByLabel("Arkadaş Doğrudan Bağlantı Kodu", { exact: true }).fill(offer); await d.page.locator("[data-friend-apply-code]").click();
  await d.page.locator("[data-friend-copy-code]").waitFor({ timeout: 15000 }); await d.page.locator("[data-friend-copy-code]").click();
  const answer = await d.page.evaluate(() => window.__rtcTest.copied.at(-1)); assert.ok(answer?.startsWith("CRK-FRIEND-1."));
  await c.page.getByLabel("Arkadaş Doğrudan Bağlantı Kodu", { exact: true }).fill(answer); await c.page.locator("[data-friend-apply-code]").click();
  await waitOffer(d.page, "manuel-yedek.bin");
  assert.equal(await c.page.evaluate(() => window.__rtcTest.binarySent), 0);
  await acceptAndVerify(c, d, "manuel-yedek.bin", manual.length, createHash("sha256").update(manual).digest("hex"));
  await assertOneConnection(c, d);
  check("Sinyal tamamen kapalıyken tek tık kopyalanan Offer → Answer → gerçek RTC dosyası");
  assert.deepEqual(pageErrors, []);
  check("Chromium sayfa hatası yok");
  await c.ctx.close(); await d.ctx.close(); await writer.abortOwner(c.owner); await writer.abortOwner(d.owner);
  report.ok = true;
} catch (error) {
  report.ok = false; report.error = error.stack || String(error); process.exitCode = 1; console.error(error);
  for (const [i, ctx] of browser.contexts().entries()) for (const page of ctx.pages()) {
    await page.screenshot({ path: path.join(output, `failure-${i}.png`) }).catch(() => {});
    console.error("DOM", (await page.locator("body").innerText().catch(() => "")).slice(-4500));
  }
} finally {
  for (let owner = 1; owner <= owners; owner++) await writer.abortOwner(owner);
  await fsp.writeFile(path.join(output, "report.json"), JSON.stringify(report, null, 2) + "\n");
  await browser.close();
  for (const socket of sockets) socket.destroy(); server.closeAllConnections(); server.close();
  console.log(`Canlı RTC: ${report.checks.length} kontrol · ${report.ok ? "BAŞARILI" : "BAŞARISIZ"} · Chromium ${report.browser}`);
  // PeerServer kendi expiration aralığını dışarı açmaz; tüm sayfa/soketler
  // kapandıktan ve rapor yazıldıktan sonra yalnız test süreci sonlandırılır.
  process.exit(process.exitCode || 0);
}
