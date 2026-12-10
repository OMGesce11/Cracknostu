import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const { createP2PDownloads, trustedP2PUi, safeName, MAX_CHUNK } = require("../electron/lib/p2p-downloads.cjs");

async function setup(t) {
  const root = await fs.mkdtemp(path.join(tmpdir(), "crk-p2p-"));
  const writer = createP2PDownloads({ downloadDir: () => root });
  t.after(async () => { await writer.abortOwner(1); await writer.abortOwner(2); await fs.rm(root, { recursive: true, force: true }); });
  return { root, writer };
}
const write = (writer, token, bytes, offset = 0, owner = 1) => writer.write(owner, { token, offset, data: Buffer.from(bytes).toString("base64") });

test("Downloads: 64 KiB stream, gerçek byte içeriği, .part temizliği ve 0600", async (t) => {
  const { root, writer } = await setup(t);
  const bytes = Buffer.alloc(MAX_CHUNK + 11, 173);
  const token = await writer.begin(1, { fileName: "örnek.bin", fileSize: bytes.length });
  assert.ok((await fs.readdir(root)).every((name) => name.endsWith(".part")));
  await write(writer, token, bytes.subarray(0, MAX_CHUNK));
  await write(writer, token, bytes.subarray(MAX_CHUNK), MAX_CHUNK);
  const saved = await writer.finish(1, { token });
  assert.equal(path.dirname(saved), root); assert.deepEqual(await fs.readFile(saved), bytes);
  assert.deepEqual(await fs.readdir(root), ["örnek.bin"]);
  if (process.platform !== "win32") assert.equal((await fs.stat(saved)).mode & 0o777, 0o600);
  await assert.rejects(writer.finish(1, { token }), /yetkisi/);
});

test("Downloads: mevcut dosya ve symlink ezilmez, çakışan ada numara eklenir", async (t) => {
  const { root, writer } = await setup(t);
  await fs.writeFile(path.join(root, "rapor.txt"), "mevcut");
  if (process.platform !== "win32") await fs.symlink(path.join(root, "rapor.txt"), path.join(root, "rapor (1).txt"));
  const token = await writer.begin(1, { fileName: "rapor.txt", fileSize: 3 });
  await write(writer, token, "abc");
  const target = await writer.finish(1, { token });
  assert.equal(path.basename(target), process.platform === "win32" ? "rapor (1).txt" : "rapor (2).txt");
  assert.equal(await fs.readFile(path.join(root, "rapor.txt"), "utf8"), "mevcut");
  assert.equal(await fs.readFile(target, "utf8"), "abc");
});

test("Downloads: başka pencere, sahte offset, eksik/tamdan fazla/bozuk base64 reddedilir", async (t) => {
  const { writer } = await setup(t);
  const token = await writer.begin(1, { fileName: "abc.bin", fileSize: 3 });
  await assert.rejects(write(writer, token, "a", 0, 2), /yetkisi/);
  await assert.rejects(write(writer, token, "a", 1), /Geçersiz/);
  await assert.rejects(writer.finish(1, { token }), /Eksik/);
  await assert.rejects(write(writer, token, Buffer.alloc(MAX_CHUNK + 1)), /Geçersiz|boyutu/);
  await assert.rejects(writer.write(1, { token, offset: 0, data: "@@@=" }), /Geçersiz/);
  await assert.rejects(write(writer, token, "abcd"), /boyutu/);
  await write(writer, token, "abc");
  await writer.finish(1, { token });
  await assert.rejects(write(writer, token, "a", 3), /yetkisi/);
});

test("Downloads: iptal ve pencere temizliği yalnız o pencerenin yarım dosyasını siler", async (t) => {
  const { root, writer } = await setup(t);
  const a = await writer.begin(1, { fileName: "a.bin", fileSize: 5 });
  const b = await writer.begin(2, { fileName: "b.bin", fileSize: 0 });
  await write(writer, a, "abc");
  await writer.abortOwner(1);
  assert.equal((await fs.readdir(root)).length, 1);
  await assert.rejects(write(writer, a, "de", 3), /yetkisi/);
  assert.equal(path.basename(await writer.finish(2, { token: b })), "b.bin");
  await writer.abort(1, { token: a });
});

test("Downloads: boyut için 2/4 GiB uygulama sınırı yok; başlatma ön ayırma yapmaz", async (t) => {
  const { root, writer } = await setup(t);
  const token = await writer.begin(1, { fileName: "büyük.bin", fileSize: 8 * 1024 ** 4 });
  const [name] = await fs.readdir(root);
  assert.equal((await fs.stat(path.join(root, name))).size, 0);
  await writer.abort(1, { token });
  assert.deepEqual(await fs.readdir(root), []);
});

test("Downloads: aynı anda ikinci write bellekte kuyruk oluşturmak yerine reddedilir", async (t) => {
  const { writer } = await setup(t);
  const token = await writer.begin(1, { fileName: "parça.bin", fileSize: 2 });
  const first = write(writer, token, "a");
  await assert.rejects(write(writer, token, "b"), /tamamlanmadı/);
  await first; await write(writer, token, "b", 1); await writer.finish(1, { token });
});

test("IPC: yalnız güvenilir kabuk ana çerçevesi; sayfa/iframe/benzer host reddi", () => {
  const frame = { url: "file:///app/dist/index.html", parent: null };
  const sender = { mainFrame: frame };
  const owner = { win: { webContents: sender } };
  const event = { sender, senderFrame: frame };
  assert.ok(trustedP2PUi(event, owner, frame.url, ""));
  assert.ok(!trustedP2PUi(event, null, frame.url, ""));
  assert.ok(!trustedP2PUi({ ...event, senderFrame: { ...frame } }, owner, frame.url, ""));
  for (const url of ["file:///etc/passwd", "https://evil.test/", "http://localhost.evil.test:1420/", "http://localhost:1420/other.html"]) {
    frame.url = url; assert.ok(!trustedP2PUi(event, owner, "file:///app/dist/index.html", "http://localhost:1420/"), url);
  }
  frame.url = "http://localhost:1420/";
  assert.ok(trustedP2PUi(event, owner, "file:///app/dist/index.html", frame.url));
  frame.parent = {}; assert.ok(!trustedP2PUi(event, owner, "file:///app/dist/index.html", frame.url));
  assert.equal(safeName("../../CON.txt"), "-..-CON.txt");
});
