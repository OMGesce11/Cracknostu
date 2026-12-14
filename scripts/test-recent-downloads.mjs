import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createRecentDownloads } = require("../electron/lib/recent-downloads.cjs");
let clock = 1000, changed = 0, opened = "", stored = [], locked = false;
const seal = {
  put(collection, json) {
    assert.equal(collection, "downloads");
    if (locked) throw Error("locked");
    const record = { code: `code-${stored.length}`, at: new Date(clock).toISOString(), data: json };
    stored.unshift(record);
    return record;
  },
  list() { if (locked) throw Error("locked"); return [...stored]; },
};
const recent = createRecentDownloads({ seal, now: () => clock, exists: (file) => file === "/downloads/report.pdf", reveal: (file) => { opened = file; }, onChange: () => { changed++; } });
class Download extends EventEmitter {
  getFilename() { return "report.pdf"; }
  getURL() { return "https://example.test/report.pdf"; }
  getTotalBytes() { return 100; }
  getReceivedBytes() { return this.received || 0; }
  getSavePath() { return "/downloads/report.pdf"; }
}
const item = new Download();
recent.track(item);
item.received = 60; clock += 1000; item.emit("updated");
let [row] = recent.list();
assert.equal(row.status, "progress");
assert.equal(row.received, 60);
assert.equal(row.durationMs, 1000);
assert.equal(row.canReveal, false);
assert.equal(recent.open(row.id), false);
clock += 1000; item.received = 100; item.emit("done", {}, "completed");
[row] = recent.list();
assert.equal(recent.list().length, 1, "history must not duplicate current session");
assert.equal(row.status, "completed");
assert.equal(row.durationMs, 2000);
assert.equal(row.canReveal, true);
assert.equal("path" in row, false);
assert.equal(recent.open(row.id), true);
assert.equal(opened, "/downloads/report.pdf");
assert.equal(JSON.parse(stored[0].data).size, 100);
recent.forget(row.id); stored = [];
assert.deepEqual(recent.list(), []);
locked = true;
const cancelled = new Download(); recent.track(cancelled); cancelled.emit("done", {}, "cancelled");
assert.equal(recent.list()[0].status, "cancelled");
assert.equal(recent.list()[0].canReveal, false);
locked = false;
stored = [{ code: "historic", at: new Date(clock).toISOString(), data: JSON.stringify({ name: "report.pdf", path: "/downloads/report.pdf", size: 100 }) }];
recent.clear();
assert.equal(recent.open("historic"), true);
assert.equal(recent.open("arbitrary/path"), false);
assert.ok(changed >= 6);
console.log("✓ Son indirmeler: ilerleme, süre, geçmiş, kilitli kasa, iptal ve güvenli klasörde gösterme");
