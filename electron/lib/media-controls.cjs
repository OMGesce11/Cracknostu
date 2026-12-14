"use strict";
const crypto = require("node:crypto");

// Only fixed, app-owned scripts run; the renderer never supplies JavaScript.
const PROBE = `(() => ({media:Array.from(document.querySelectorAll('video,audio')).slice(0,32).map((m,index)=>({index,playing:!m.paused&&!m.ended&&m.readyState>1,paused:m.paused,video:m instanceof HTMLVideoElement,pip:m instanceof HTMLVideoElement&&document.pictureInPictureEnabled&&!m.disablePictureInPicture,title:String(navigator.mediaSession?.metadata?.title||document.title||'').slice(0,300)})),session:window.__cnMediaSession?.snapshot?.()||null}))()`;
const ACTIONS = Object.freeze({
  back: "m.currentTime=Math.max(0,m.currentTime-10)",
  forward: "m.currentTime=Math.min(Number.isFinite(m.duration)?m.duration:Infinity,m.currentTime+10)",
  toggle: "m.paused ? await m.play() : m.pause()",
  pip: "if (!(m instanceof HTMLVideoElement) || !document.pictureInPictureEnabled) throw new Error('PiP desteklenmiyor'); if (document.pictureInPictureElement === m) await document.exitPictureInPicture(); else await m.requestPictureInPicture()",
});
const SESSION_ACTIONS = new Set(["play", "pause", "seekbackward", "seekforward"]);
function timeout(promise, ms = 1500) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Medya yanıt vermedi")), ms); timer.unref?.(); })]).finally(() => clearTimeout(timer));
}
function createMediaControls() {
  const windows = new WeakMap();
  function state(entry) {
    if (!windows.has(entry)) windows.set(entry, { refs: new Map(), controlledPause: null, pauseWasSilent: false, queue: Promise.resolve() });
    return windows.get(entry);
  }
  async function scanNow(entry) {
    const current = state(entry), tabs = [], frames = [];
    for (const label of entry.tabs.labels()) {
      const wc = entry.tabs.webContentsOf(label);
      if (!wc || wc.isDestroyed()) continue;
      let source;
      try { const u = new URL(wc.getURL()); source = u.hostname || (u.protocol === "file:" ? "Yerel dosya" : u.protocol.slice(0, -1)); } catch { source = "Bilinmeyen kaynak"; }
      let audible = false; try { audible = Boolean(wc.isCurrentlyAudible?.()); } catch { /* closed */ }
      let title = "Medya"; try { title = String(wc.getTitle?.() || title).slice(0, 300); } catch { /* closed */ }
      const tab = { label, wc, source, audible, title, frames: [] }; tabs.push(tab);
      let url; try { url = new URL(wc.getURL()); } catch { continue; }
      if (!/^https?:$/.test(url.protocol) && url.protocol !== "file:") continue;
      const list = wc.mainFrame?.framesInSubtree || (wc.mainFrame ? [wc.mainFrame] : []);
      for (const frame of list.slice(0, 30)) { if (frames.length >= 120) break; frames.push({ frame, tab }); }
    }
    await Promise.all(frames.map(async ({ frame, tab }) => {
      try { const result = await timeout(frame.executeJavaScript(PROBE)); tab.frames.push({ frame, result }); } catch { /* some frames cannot be evaluated */ }
    }));
    const old = current.refs, next = new Map(), output = [];
    const idFor = (predicate) => [...old].find(([, ref]) => predicate(ref))?.[0] || crypto.randomUUID();
    for (const tab of tabs) {
      const before = output.length;
      for (const { frame, result } of tab.frames) {
        const media = Array.isArray(result) ? result : result?.media;
        if (!Array.isArray(media)) continue;
        const session = !Array.isArray(result) && result?.session && typeof result.session === "object" ? result.session : null;
        const actions = Array.isArray(session?.actions) ? session.actions.filter((x) => SESSION_ACTIONS.has(x)) : [];
        let mediaAdded = false;
        const playingCount = media.slice(0, 32).filter((item) => item?.playing).length;
        for (const m of media.slice(0, 32)) {
          if (!m || !Number.isInteger(m.index) || m.index < 0 || m.index >= 32) continue;
          const id = idFor((ref) => ref.kind === "media" && ref.frame === frame && ref.index === m.index && ref.label === tab.label);
          if (!m.playing && !(current.controlledPause === id && m.paused)) continue;
          const playing = Boolean(m.playing), caps = { play: true, pause: true, back: true, forward: true, pip: Boolean(m.video && m.pip) };
          next.set(id, { kind: "media", frame, wc: tab.wc, index: m.index, label: tab.label, actions: playingCount <= 1 ? actions : [], playing, caps });
          output.push({ id, title: String(m.title || "Medya").slice(0, 300), source: tab.source, playing, pip: caps.pip, capabilities: caps }); mediaAdded = true;
        }
        if (!mediaAdded && actions.length) {
          const id = idFor((ref) => ref.kind === "session" && ref.frame === frame && ref.label === tab.label);
          if (current.controlledPause === id) {
            if (!tab.audible) current.pauseWasSilent = true;
            else if (current.pauseWasSilent) { current.controlledPause = null; current.pauseWasSilent = false; }
          }
          if (!tab.audible && current.controlledPause !== id) continue;
          const playing = current.controlledPause === id ? false : session.state === "paused" ? false : tab.audible || session.state === "playing";
          const caps = { play: actions.includes("play"), pause: actions.includes("pause"), back: actions.includes("seekbackward"), forward: actions.includes("seekforward"), pip: false };
          next.set(id, { kind: "session", frame, wc: tab.wc, label: tab.label, actions, playing, caps });
          output.push({ id, title: String(session.title || tab.title).slice(0, 300), source: tab.source, playing, pip: false, capabilities: caps });
        }
      }
      if (tab.audible && output.length === before) {
        const id = idFor((ref) => ref.kind === "audible" && ref.wc === tab.wc && ref.label === tab.label);
        const caps = { play: false, pause: false, back: false, forward: false, pip: false };
        next.set(id, { kind: "audible", wc: tab.wc, label: tab.label, caps });
        output.push({ id, title: tab.title, source: tab.source, playing: true, pip: false, capabilities: caps });
      }
    }
    current.refs = next;
    if (current.controlledPause && !next.has(current.controlledPause)) current.controlledPause = null;
    return output;
  }
  async function controlNow(entry, id, action) {
    if (!Object.hasOwn(ACTIONS, action)) throw new Error("Geçersiz medya komutu");
    const current = state(entry), ref = current.refs.get(String(id));
    if (!ref || !entry.tabs.labels().includes(ref.label) || entry.tabs.webContentsOf(ref.label) !== ref.wc) throw new Error("Medya artık kullanılabilir değil");
    const operation = action === "toggle" ? (ref.playing ? "pause" : "play") : action;
    if (!ref.caps[operation]) throw new Error("Bu medya kontrolü desteklenmiyor");
    const sessionAction = action === "toggle" ? operation : action === "back" ? "seekbackward" : action === "forward" ? "seekforward" : "";
    if (sessionAction && ref.actions?.includes(sessionAction)) {
      await timeout(ref.frame.executeJavaScript(`window.__cnMediaSession.invoke(${JSON.stringify(sessionAction)})`, true));
      if (action === "toggle") { current.controlledPause = operation === "pause" ? String(id) : null; current.pauseWasSilent = false; }
      return true;
    }
    if (ref.kind !== "media") throw new Error("Bu medya kontrolü desteklenmiyor");
    const script = `(async () => { const m = Array.from(document.querySelectorAll('video,audio'))[${ref.index}]; if (!m) throw new Error('Medya bulunamadı'); ${ACTIONS[action]}; return {paused: m.paused}; })()`;
    const result = await timeout(ref.frame.executeJavaScript(script, true));
    if (action === "toggle") current.controlledPause = result?.paused ? String(id) : null;
    return true;
  }
  function enqueue(entry, work) { const current = state(entry); const job = current.queue.then(work, work); current.queue = job.catch(() => {}); return job; }
  return { scan: (entry) => enqueue(entry, () => scanNow(entry)), control: (entry, id, action) => enqueue(entry, () => controlNow(entry, id, action)) };
}
module.exports = { createMediaControls, PROBE, ACTIONS };
