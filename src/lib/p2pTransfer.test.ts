import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { setTimeout as delay, setImmediate as tick } from "node:timers/promises";
import { PeerFileTransfer, CHUNK_SIZE, TRANSFER_WINDOW, BUFFER_LOW, safeTransferName, formatBytes, type TransferView, type TransferSink, type FileSource } from "./p2pTransfer.ts";

class Wire extends EventTarget {
  readyState = "open";
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  control: Record<string, unknown>[] = [];
  binary = 0;
  lengths: number[] = [];
  peer: PeerFileTransfer | null = null;
  send(data: string | ArrayBuffer) {
    if (this.readyState !== "open") throw new Error("closed");
    if (typeof data === "string") {
      const message = JSON.parse(data); this.control.push(message);
      queueMicrotask(() => this.peer?.handleControl(message));
    } else {
      this.binary += data.byteLength; this.lengths.push(data.byteLength);
      queueMicrotask(() => this.peer?.handleBinary(data.slice(0)));
    }
  }
}
const latest = (views: TransferView[]) => views.at(-1)!;
const until = async (condition: () => boolean) => {
  for (let i = 0; i < 400; i++) { if (condition()) return; await delay(5); }
  assert.ok(condition(), "işlem zamanında bitmedi");
};
const noopSink = (): TransferSink => ({ write: async () => {}, close: async () => "İndirilenler/test", abort: async () => {} });
function pair(createSink: () => Promise<TransferSink> = async () => noopSink()) {
  const aWire = new Wire(), bWire = new Wire();
  const sent: TransferView[] = [], received: TransferView[] = [];
  const a = new PeerFileTransfer({ wire: aWire, senderName: () => "Ada", peerName: () => "Bora", createSink, onChange: (view) => sent.push(view) });
  const b = new PeerFileTransfer({ wire: bWire, senderName: () => "Bora", peerName: () => "Ada", createSink, onChange: (view) => received.push(view) });
  aWire.peer = b; bWire.peer = a;
  return { a, b, aWire, bWire, sent, received, close: () => { a.close(); b.close(); } };
}
const file = (size: number) => new File([Uint8Array.from({ length: size }, (_, i) => (i * 17 + 23) % 251)], "ölçüm.bin", { type: "application/octet-stream" });

test("teklif/red: kabulden önce File.slice dahil SIFIR dosya baytı", async () => {
  let reads = 0, sinks = 0;
  const p = pair(async () => { sinks++; return noopSink(); });
  try {
    const huge: FileSource = { name: "8-terabayt.bin", size: 8 * 1024 ** 4, type: "", slice: () => { reads++; throw Error("okunmamalı"); } };
    const id = p.a.offer(huge);
    await tick();
    assert.equal(latest(p.received).offer.fileSize, huge.size);
    assert.equal(latest(p.received).offer.senderName, "Ada");
    assert.equal(p.aWire.binary, 0); assert.equal(reads, 0); assert.equal(sinks, 0);
    p.b.reject(id); await tick();
    assert.equal(latest(p.sent).status, "rejected");
    assert.equal(p.aWire.binary, 0); assert.equal(reads, 0); assert.equal(sinks, 0);
  } finally { p.close(); }
});

test("64 KiB parçalar, disk ACK, iki uçta 0→100, byte/SHA-256 eşleşmesi", async () => {
  const source = file(CHUNK_SIZE * 23 + 137);
  const expected = createHash("sha256").update(Buffer.from(await source.arrayBuffer())).digest("hex");
  const digest = createHash("sha256"); let bytes = 0, closed = false;
  const p = pair(async () => ({ write: async (chunk) => { digest.update(chunk); bytes += chunk.length; }, close: async () => { closed = true; return "İndirilenler/ölçüm.bin"; }, abort: async () => {} }));
  try {
    const id = p.a.offer(source); await tick();
    assert.equal(p.aWire.binary, 0);
    await p.b.accept(id);
    await until(() => latest(p.sent)?.status === "complete");
    assert.equal(bytes, source.size); assert.equal(p.aWire.binary, source.size);
    assert.equal(digest.digest("hex"), expected);
    assert.ok(p.aWire.lengths.slice(0, -1).every((size) => size === 65536));
    assert.equal(p.aWire.lengths.at(-1), 137);
    assert.ok(closed);
    for (const views of [p.sent, p.received]) {
      assert.equal(views[0].percent, 0); assert.equal(latest(views).percent, 100);
      assert.ok(views.some((view) => view.percent > 0 && view.percent < 100));
      assert.ok(views.every((view, i) => !i || view.bytes >= views[i - 1].bytes));
      assert.ok(views.filter((view) => view.status !== "complete").every((view) => view.percent < 100));
    }
    assert.equal(latest(p.received).path, "İndirilenler/ölçüm.bin");
    assert.equal(p.aWire.bufferedAmountLowThreshold, BUFFER_LOW);
  } finally { p.close(); }
});

test("yavaş disk: uçuşta en fazla 512 KiB, aynı anda bir write, ACK yazımdan SONRA", async () => {
  let unblock!: () => void;
  const gate = new Promise<void>((resolve) => { unblock = resolve; });
  let writes = 0, concurrent = 0, maxConcurrent = 0;
  const p = pair(async () => ({ write: async () => { maxConcurrent = Math.max(maxConcurrent, ++concurrent); await gate; writes++; concurrent--; }, close: async () => "Downloads/slow.bin", abort: async () => {} }));
  try {
    const id = p.a.offer(file(CHUNK_SIZE * 40)); await tick(); await p.b.accept(id);
    await delay(50);
    assert.equal(p.aWire.binary, TRANSFER_WINDOW);
    assert.equal(writes, 0); assert.equal(p.bWire.control.filter((msg) => msg.t === "ack").length, 0);
    assert.equal(latest(p.sent).bytes, 0); assert.equal(latest(p.received).bytes, 0);
    unblock();
    await until(() => latest(p.sent).status === "complete");
    assert.equal(writes, 40); assert.equal(maxConcurrent, 1);
  } finally { unblock(); p.close(); }
});

test("bufferedAmountLowThreshold: kanal boşalmadan kaynak parçası bile okunmaz", async () => {
  const p = pair(); let reads = 0;
  try {
    const source = file(CHUNK_SIZE * 2);
    const lazy = { name: source.name, size: source.size, type: "", slice: (start: number, end: number) => { reads++; return source.slice(start, end); } };
    const id = p.a.offer(lazy); await tick(); p.aWire.bufferedAmount = BUFFER_LOW + 1;
    await p.b.accept(id); await delay(30);
    assert.equal(p.aWire.binary, 0); assert.equal(reads, 0);
    p.aWire.bufferedAmount = 0; p.aWire.dispatchEvent(new Event("bufferedamountlow"));
    await until(() => latest(p.sent).status === "complete");
    assert.equal(reads, 2);
  } finally { p.close(); }
});

test("kayıt seçicisi açıkken iptal: accept gönderilmez, geç dönen sink silinir", async () => {
  let resolve!: (sink: TransferSink) => void, aborted = false;
  const p = pair(() => new Promise<TransferSink>((done) => { resolve = done; }));
  try {
    const id = p.a.offer(file(CHUNK_SIZE)); await tick();
    const accepting = p.b.accept(id); await tick();
    p.b.cancel(id);
    resolve({ ...noopSink(), abort: async () => { aborted = true; } });
    await accepting; await tick();
    assert.ok(aborted); assert.equal(p.aWire.binary, 0);
    assert.equal(p.bWire.control.filter((msg) => msg.t === "accept").length, 0);
    assert.equal(latest(p.sent).status, "cancelled");
  } finally { p.close(); }
});

test("disk hatası: iki uç hata, yarım dosya abort, yanlış %100 yok", async () => {
  let aborted = false;
  const p = pair(async () => ({ ...noopSink(), write: async () => { throw Error("Disk dolu"); }, abort: async () => { aborted = true; } }));
  try {
    const id = p.a.offer(file(CHUNK_SIZE * 20)); await tick(); await p.b.accept(id);
    await until(() => latest(p.sent).status === "error" && aborted);
    assert.equal(latest(p.received).status, "error");
    assert.ok(!p.sent.some((v) => v.percent === 100) && !p.received.some((v) => v.percent === 100));
    assert.ok(p.aWire.binary <= TRANSFER_WINDOW);
  } finally { p.close(); }
});

test("boş dosya: kabul yine zorunlu, binary yok, kayıt tamamlanmadan %100 yok", async () => {
  let close!: () => void;
  const gate = new Promise<void>((resolve) => { close = resolve; });
  const p = pair(async () => ({ ...noopSink(), close: async () => { await gate; return "Downloads/empty.bin"; } }));
  try {
    const id = p.a.offer(file(0)); await tick(); assert.equal(p.aWire.binary, 0);
    await p.b.accept(id); await delay(20);
    assert.equal(latest(p.sent).status, "saving"); assert.equal(latest(p.sent).percent, 0);
    close(); await until(() => latest(p.sent).status === "complete");
    assert.equal(p.aWire.binary, 0); assert.equal(latest(p.received).percent, 100);
  } finally { close(); p.close(); }
});

test("sahte offset/complete ve çok büyük parça transferi tamamlayamaz", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const p = pair(async () => ({ ...noopSink(), write: async () => gate }));
  try {
    const id = p.a.offer(file(CHUNK_SIZE * 20)); await tick(); await p.b.accept(id); await tick();
    p.a.handleControl({ p2p: 1, t: "complete", id }); assert.notEqual(latest(p.sent).status, "complete");
    p.a.handleControl({ p2p: 1, t: "ack", id, offset: CHUNK_SIZE * 21 });
    assert.equal(latest(p.sent).status, "error");
    p.b.handleBinary(new ArrayBuffer(CHUNK_SIZE + 1));
    assert.equal(latest(p.received).status, "error");
  } finally { release(); p.close(); }
});

test("kapanış/iptal bekleyen backpressure listener'ını bırakır ve yeni bayt göndermez", async () => {
  const p = pair();
  try {
    const id = p.a.offer(file(CHUNK_SIZE)); await tick(); p.aWire.bufferedAmount = 999999;
    await p.b.accept(id); await tick(); p.a.close();
    p.aWire.bufferedAmount = 0; p.aWire.dispatchEvent(new Event("bufferedamountlow")); await tick();
    assert.equal(p.aWire.binary, 0); assert.equal(latest(p.sent).status, "cancelled");
  } finally { p.close(); }
});

test("dosya adı yol/Windows aygıt adı/bidi/UTF-8 sınırından temizlenir", () => {
  assert.equal(safeTransferName("../../kaçış/rapor.bin"), "-..-kaçış-rapor.bin");
  assert.equal(safeTransferName("CON.txt"), "_CON.txt");
  assert.equal(safeTransferName("\u202eexe.txt"), "-exe.txt");
  const name = safeTransferName("ş".repeat(300) + ".bin");
  assert.ok(Buffer.byteLength(name) <= 200); assert.ok(name.endsWith(".bin"));
  assert.equal(formatBytes(65536), "64 KB");
});
