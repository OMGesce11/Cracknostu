"use strict";
const crypto = require("node:crypto");

// Only fixed, app-owned scripts run; the renderer never supplies JavaScript.
const PROBE = `(() => Array.from(document.querySelectorAll('video,audio')).slice(0,32).map((m, index) => ({index, playing: !m.paused && !m.ended && m.readyState > 1, paused: m.paused, video: m instanceof HTMLVideoElement, pip: m instanceof HTMLVideoElement && document.pictureInPictureEnabled && !m.disablePictureInPicture, title: String(navigator.mediaSession?.metadata?.title || document.title || '').slice(0,300)})))()`;
const ACTIONS = Object.freeze({
  back: "m.currentTime=Math.max(0,m.currentTime-10)",
  forward: "m.currentTime=Math.min(Number.isFinite(m.duration)?m.duration:Infinity,m.currentTime+10)",
  toggle: "m.paused ? await m.play() : m.pause()",
  pip: "if (!(m instanceof HTMLVideoElement) || !document.pictureInPictureEnabled) throw new Error('PiP desteklenmiyor'); if (document.pictureInPictureElement === m) await document.exitPictureInPicture(); else await m.requestPictureInPicture()",
});
function timeout(promise, ms = 1500) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Medya yanıt vermedi")), ms); timer.unref?.(); })]).finally(() => clearTimeout(timer));
}
function createMediaControls() {
  const windows = new WeakMap();
  function state(entry) {
    if (!windows.has(entry)) windows.set(entry, { refs: new Map(), controlledPause: null, queue: Promise.resolve() });
    return windows.get(entry);
  }
  async function scanNow(entry) {
    const current = state(entry);
    const frames = [];
    for (const label of entry.tabs.labels().slice(0, 80)) {
      const wc = entry.tabs.webContentsOf(label);
      if (!wc || wc.isDestroyed()) continue;
      let source;
      try { const u = new URL(wc.getURL()); if (!/^https?:$/.test(u.protocol) && u.protocol !== "file:") continue; source = u.hostname || "Yerel dosya"; } catch { continue; }
      const list = wc.mainFrame?.framesInSubtree || (wc.mainFrame ? [wc.mainFrame] : []);
      for (const frame of list.slice(0, 30)) { if (frames.length >= 120) break; frames.push({ frame, source, label }); }
    }
    const probes = await Promise.all(frames.map(async (item) => {
      try { return { ...item, media: await timeout(item.frame.executeJavaScript(PROBE)) }; } catch { return { ...item, media: [] }; }
    }));
    const old = current.refs;
    const next = new Map();
    const output = [];
    for (const { frame, label, source, media } of probes) {
      if (!Array.isArray(media)) continue;
      for (const m of media.slice(0, 32)) {
        if (!m || !Number.isInteger(m.index) || m.index < 0 || m.index >= 32) continue;
        const existing = [...old].find(([, ref]) => ref.frame === frame && ref.index === m.index && ref.label === label);
        const id = existing?.[0] || crypto.randomUUID();
        if (!m.playing && !(current.controlledPause === id && m.paused)) continue;
        next.set(id, { frame, index: m.index, label });
        output.push({ id, title: String(m.title || "Medya").slice(0, 300), source, playing: Boolean(m.playing), pip: Boolean(m.video && m.pip) });
      }
    }
    current.refs = next;
    if (current.controlledPause && !next.has(current.controlledPause)) current.controlledPause = null;
    return output.slice(0, 32);
  }
  async function controlNow(entry, id, action) {
    if (!Object.hasOwn(ACTIONS, action)) throw new Error("Geçersiz medya komutu");
    const current = state(entry), ref = current.refs.get(String(id));
    if (!ref || !entry.tabs.labels().includes(ref.label)) throw new Error("Medya artık kullanılabilir değil");
    const script = `(async () => { const m = Array.from(document.querySelectorAll('video,audio'))[${ref.index}]; if (!m) throw new Error('Medya bulunamadı'); ${ACTIONS[action]}; return {paused: m.paused}; })()`;
    const result = await timeout(ref.frame.executeJavaScript(script, true));
    if (action === "toggle") current.controlledPause = result?.paused ? String(id) : null;
    return true;
  }
  function enqueue(entry, work) {
    const current = state(entry);
    const job = current.queue.then(work, work);
    current.queue = job.catch(() => {});
    return job;
  }
  return { scan: (entry) => enqueue(entry, () => scanNow(entry)), control: (entry, id, action) => enqueue(entry, () => controlNow(entry, id, action)) };
}
module.exports = { createMediaControls, PROBE, ACTIONS };
