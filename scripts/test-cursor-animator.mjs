import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { createCursorAnimator, normalizeAnimations } = createRequire(import.meta.url)("../electron/lib/cursor-animator.cjs");
const first = "data:image/png;base64,AAAA", second = "data:image/png;base64,AQAB", third = "data:image/png;base64,AgAC";
const roles = { default: first }, animation = { default: { frames: [first, second, third], delays: [50, 100, 200] } };
assert.deepEqual(normalizeAnimations(animation, roles).animations.default.delays, [50,100,200]);
assert.deepEqual(normalizeAnimations({ default: { frames: [first, 'url(bad)'], delays: [50,100] } }, roles).animations, {});
let time = 0, next = 0, target = null; const tasks = new Map(), keys = new Map(), rendered = [], removed = [];
const schedule = (callback, delay) => { const id = ++next; tasks.set(id, { callback, due: time + delay }); return id; };
const cancel = (id) => tasks.delete(id);
const page = (id) => ({ id, isDestroyed: () => false, async insertCSS(css) { rendered.push([id, css]); return `key-${rendered.length}`; }, async removeInsertedCSS(key) { removed.push(key); } });
const a = page(1), b = page(2);
const animator = createCursorAnimator({ getTarget: () => target, keys, now: () => time, schedule, cancel });
async function advance(ms) { time += ms; while (true) { const found = [...tasks.entries()].sort((x,y) => x[1].due-y[1].due).find(([,job]) => job.due <= time); if (!found) break; tasks.delete(found[0]); await found[1].callback(); } }
const version = animator.configure(roles, animation); await animator.applyStatic(a, "static", version); target = a; animator.finish(version);
assert.equal(tasks.size, 1); await advance(49); assert.equal(rendered.length, 1); await advance(1); assert.match(rendered.at(-1)[1], /AQAB/);
await advance(100); assert.match(rendered.at(-1)[1], /AgAC/);
target = null; animator.sync(); assert.equal(tasks.size, 0); const stopped = rendered.length; await advance(1000); assert.equal(rendered.length, stopped);
target = b; animator.sync(); await advance(50); assert.equal(rendered.at(-1)[0], 2); assert.match(rendered.at(-1)[1], /AQAB/);
const nextVersion = animator.configure({}, {}); await animator.applyStatic(b, null, nextVersion); animator.finish(nextVersion); assert.equal(tasks.size, 0); assert.ok(removed.length >= 2);
// A late insert from a now-background tab must be removed, never restored as the active cursor.
let resolveInsert; const late = { id: 9, isDestroyed: () => false, insertCSS: () => new Promise((resolve) => { resolveInsert = resolve; }), removeInsertedCSS: async (key) => { removed.push(key); } };
const race = animator.configure(roles, animation); const pending = animator.applyStatic(late, "old", race); await new Promise((resolve) => setImmediate(resolve));
animator.configure({}, {}); resolveInsert("late-key"); await pending; assert.equal(keys.has(9), false); assert.ok(removed.includes("late-key"));
console.log("✓ ANI oynatıcı: kare süreleri, sekme/pencere arka planı, iptal ve geciken CSS yarışı");
