"use strict";
const { cursorRoleRules } = require("./cursor-roles.cjs");
const ROLES = ["default", "pointer", "text", "wait", "not-allowed"];
const DATA = /^data:image\/(?:png|svg\+xml|gif|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/=]+$/i;
const validData = (value) => typeof value === "string" && value.length <= 800_064 && DATA.test(value);
function extractGlobalCursor(css, roles) {
  if (roles && (typeof roles !== "object" || Object.keys(roles).length)) return "";
  if (typeof css !== "string") return "";
  const match = /^url\("(data:image\/(?:png|svg\+xml|gif|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/=]+)"\) 2 2, auto$/i.exec(css);
  return match && validData(match[1]) ? match[1] : "";
}
function normalizeAnimations(value, inputRoles) {
  const roles = {}, animations = {}; let size = 0;
  for (const role of ROLES) if (validData(inputRoles?.[role]) && size + inputRoles[role].length <= 1_500_000) { roles[role] = inputRoles[role]; size += inputRoles[role].length; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return { roles, animations };
  for (const role of ROLES) {
    const item = value[role];
    if (!item || !Array.isArray(item.frames) || !Array.isArray(item.delays) || item.frames.length < 2 || item.frames.length > 128 || item.frames.length !== item.delays.length || item.frames[0] !== roles[role]) continue;
    if (!item.frames.every(validData) || !item.delays.every((n) => Number.isInteger(n) && n >= 17 && n <= 2_147_483_647)) continue;
    const n = item.frames.reduce((sum, frame) => sum + frame.length, 0); if (size + n > 1_500_000) continue;
    size += n; animations[role] = { frames: [...item.frames], delays: [...item.delays] };
  }
  return { roles, animations };
}
/** Serialized CSS replacement prevents stale frames reappearing after focus/navigation changes. */
function createCursorAnimator({ getTarget, keys, now = () => Date.now(), schedule = setTimeout, cancel = clearTimeout }) {
  const queues = new WeakMap();
  let configVersion = 0, generation = 0, current = null, timer = null, ready = false, roles = {}, animations = {}, globalCursor = false;
  function stop() { generation++; if (timer !== null) cancel(timer); timer = null; current = null; }
  function configure(nextRoles, nextAnimations, singleCursor = "") {
    stop(); ready = false; configVersion++;
    globalCursor = validData(singleCursor) && (!nextRoles || Object.keys(nextRoles).length === 0);
    ({ roles, animations } = normalizeAnimations(nextAnimations, globalCursor ? { default: singleCursor } : nextRoles));
    return configVersion;
  }
  function write(page, rule, valid = () => true) {
    const previous = queues.get(page) || Promise.resolve();
    const work = previous.catch(() => {}).then(async () => {
      if (!valid() || page.isDestroyed()) return false;
      const old = keys.get(page.id);
      if (!rule) { if (old) { keys.delete(page.id); await page.removeInsertedCSS(old).catch(() => {}); } return false; }
      const key = await page.insertCSS(rule, { cssOrigin: "user" });
      if (!valid() || page.isDestroyed()) { if (!page.isDestroyed()) await page.removeInsertedCSS(key).catch(() => {}); return false; }
      keys.set(page.id, key);
      if (old) await page.removeInsertedCSS(old).catch(() => {});
      return true;
    }).catch(() => false);
    queues.set(page, work); return work;
  }
  function applyStatic(page, rule, version) { return write(page, rule, () => configVersion === version); }
  function finish(version) { if (version !== configVersion) return; ready = true; sync(); }
  function sync() {
    let target = null;
    if (ready && Object.keys(animations).length) { try { target = getTarget(); } catch { /* window closed */ } }
    if (target && target.isDestroyed()) target = null;
    if (target === current) return;
    stop();
    if (!target) return;
    current = target; const run = generation, start = now();
    const tracks = Object.entries(animations).map(([role, item]) => ({ role, item, index: 0, due: start + item.delays[0] }));
    const tick = async () => {
      timer = null;
      if (run !== generation || target.isDestroyed() || getTarget() !== target) { sync(); return; }
      const time = now(); let changed = false;
      for (const track of tracks) {
        let steps = 0;
        while (time >= track.due && steps++ < 128) { track.index = (track.index + 1) % track.item.frames.length; track.due += track.item.delays[track.index]; changed = true; }
        if (steps >= 128 && time >= track.due) track.due = time + track.item.delays[track.index];
      }
      if (changed) {
        const selected = { ...roles }; for (const track of tracks) selected[track.role] = track.item.frames[track.index];
        const rule = globalCursor
          ? `html, body, *, a, button, input, textarea, select, [role="button"] { cursor: url("${selected.default}") 2 2, auto !important; }`
          : cursorRoleRules(selected);
        await write(target, rule, () => run === generation && getTarget() === target);
      }
      if (run !== generation || target.isDestroyed() || getTarget() !== target) { sync(); return; }
      timer = schedule(tick, Math.max(1, Math.min(...tracks.map((track) => track.due)) - now())); timer?.unref?.();
    };
    timer = schedule(tick, Math.max(1, Math.min(...tracks.map((track) => track.due)) - now())); timer?.unref?.();
  }
  return { configure, applyStatic, finish, sync, stop };
}
module.exports = { createCursorAnimator, normalizeAnimations, extractGlobalCursor };
