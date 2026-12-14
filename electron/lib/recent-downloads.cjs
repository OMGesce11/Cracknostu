"use strict";

const { randomUUID } = require("node:crypto");
const path = require("node:path");

/** Only objects observed from Electron's download session can be revealed. */
function createRecentDownloads({ seal, reveal, exists, onChange = () => {}, now = () => Date.now() }) {
  const rows = new Map();
  const read = (item, method, fallback) => {
    try { return typeof item[method] === "function" ? item[method]() : fallback; }
    catch { return fallback; }
  };
  function track(item) {
    if (!item || typeof item.once !== "function") return;
    const id = randomUUID();
    const started = now();
    const row = { id, name: path.basename(String(read(item, "getFilename", "Dosya"))) || "Dosya", path: "", url: String(read(item, "getURL", "")), size: 0, received: 0, started, durationMs: 0, status: "progress" };
    rows.set(id, row);
    while (rows.size > 100) rows.delete(rows.keys().next().value);
    const update = () => {
      row.received = Math.max(0, Number(read(item, "getReceivedBytes", 0)) || 0);
      row.size = Math.max(0, Number(read(item, "getTotalBytes", 0)) || 0);
      row.durationMs = Math.max(0, now() - started);
      onChange();
    };
    item.on?.("updated", update);
    item.once("done", (_event, state) => {
      update();
      row.status = state === "completed" ? "completed" : state === "cancelled" ? "cancelled" : "interrupted";
      row.path = row.status === "completed" ? String(read(item, "getSavePath", "")) : "";
      if (row.status === "completed" && row.path) {
        try {
          const saved = seal.put("downloads", JSON.stringify({ name: row.name, path: row.path, url: row.url, size: row.size || row.received, durationMs: row.durationMs }));
          if (saved?.code) { rows.delete(id); row.id = saved.code; rows.set(row.id, row); }
        } catch { /* locked vault: current session only */ }
      }
      onChange();
    });
    onChange();
  }
  function list() {
    const current = [...rows.values()].reverse();
    let history = [];
    try {
      history = seal.list("downloads").map((entry) => {
        try {
          const data = JSON.parse(entry.data);
          return { id: entry.code, name: path.basename(String(data.name || "Dosya")), path: String(data.path || ""), size: Math.max(0, Number(data.size) || 0), received: Math.max(0, Number(data.size) || 0), durationMs: Math.max(0, Number(data.durationMs) || 0), started: Date.parse(entry.at) || 0, status: "completed" };
        } catch { return null; }
      }).filter(Boolean);
    } catch { /* locked vault */ }
    const seen = new Set(current.map((item) => item.id));
    return [...current, ...history.filter((item) => !seen.has(item.id))].slice(0, 20).map(({ path: file, url, ...item }) => ({ ...item, canReveal: Boolean(file) && item.status === "completed" }));
  }
  function open(id) {
    let row = rows.get(id);
    if (!row) {
      try {
        const entry = seal.list("downloads").find((record) => record.code === id);
        const data = entry && JSON.parse(entry.data);
        if (data && typeof data.path === "string") row = { path: data.path, status: "completed" };
      } catch { return false; }
    }
    if (!row || row.status !== "completed" || !path.isAbsolute(row.path) || !exists(row.path)) return false;
    reveal(row.path);
    return true;
  }
  function forget(id) { rows.delete(id); onChange(); }
  function clear() { rows.clear(); onChange(); }
  return { track, list, open, forget, clear };
}
module.exports = { createRecentDownloads };
