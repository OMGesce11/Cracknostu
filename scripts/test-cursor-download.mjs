import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
const require = createRequire(import.meta.url), Module = require("node:module"), original = Module._load;
let mode = "image", requested = "", pinned = "";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/XioAAAAASUVORK5CYII=", "base64");
const https = { get(url, options, callback) {
  requested = url.href; const req = new EventEmitter(); req.setTimeout = () => {}; req.destroy = (error) => req.emit("error", error);
  options.lookup(url.hostname, {}, (_error, address) => { pinned = address; });
  queueMicrotask(() => {
    const res = new EventEmitter(); res.resume = () => {}; res.statusCode = mode === "redirect" ? 302 : 200; res.headers = mode === "redirect" ? { location: "https://127.0.0.1/secret" } : {};
    callback(res); if (mode !== "redirect") { res.emit("data", mode === "bad" ? Buffer.from("not a cursor") : png); res.emit("end"); }
  });
  return req;
} };
Module._load = function (name, ...args) {
  if (name === "node:https") return https;
  if (name === "node:dns/promises") return { lookup: async (host) => host === "internal.test" ? [{ address: "127.0.0.1", family: 4 }] : [{ address: "93.184.216.34", family: 4 }] };
  return original.call(this, name, ...args);
};
const { downloadCursor } = require("../electron/lib/cursor-download.cjs"); Module._load = original;
const result = await downloadCursor("https://example.com/download"); assert.equal(result.name, "cursor.png"); assert.deepEqual(Buffer.from(result.base64, "base64"), png); assert.equal(pinned, "93.184.216.34"); assert.equal(requested, "https://example.com/download");
await assert.rejects(downloadCursor("https://internal.test/a"), /Özel ağ/);
mode = "redirect"; await assert.rejects(downloadCursor("https://example.com/download"), /Özel ağ/);
mode = "bad"; await assert.rejects(downloadCursor("https://example.com/file.png"), /desteklenen/);
console.log("✓ Uzak imleç: içerik türü doğrulaması, sabitlenmiş DNS ve özel ağ yönlendirme engeli");
