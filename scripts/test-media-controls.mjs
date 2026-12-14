import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { createMediaControls, PROBE } = createRequire(import.meta.url)("../electron/lib/media-controls.cjs");
let playing = true, actions = [];
const frame = { async executeJavaScript(code, gesture) {
  if (code === PROBE) return [{ index: 0, playing, paused: !playing, video: true, pip: true, title: "Test parçası" }];
  assert.equal(gesture, true); actions.push(code);
  if (code.includes("await m.play()")) playing = !playing;
  return { paused: !playing };
} };
const wc = { isDestroyed: () => false, getURL: () => "https://example.test/path", mainFrame: { framesInSubtree: [frame] } };
const entry = { tabs: { labels: () => ["a"], webContentsOf: () => wc } };
const manager = createMediaControls();
let rows = await manager.scan(entry);
assert.equal(rows.length, 1); assert.equal(rows[0].source, "example.test"); assert.equal(rows[0].title, "Test parçası");
const id = rows[0].id;
await manager.control(entry, id, "back"); assert.match(actions[0], /currentTime-10/);
await manager.control(entry, id, "forward"); assert.match(actions[1], /currentTime\+10/);
await manager.control(entry, id, "pip"); assert.match(actions[2], /requestPictureInPicture/);
await manager.control(entry, id, "toggle"); rows = await manager.scan(entry); assert.equal(rows[0].playing, false);
await manager.control(entry, id, "toggle"); rows = await manager.scan(entry); assert.equal(rows[0].playing, true);
await assert.rejects(manager.control(entry, id, "evil"));
await assert.rejects(manager.control({ tabs: entry.tabs }, id, "toggle"));
playing = false; assert.deepEqual(await manager.scan(entry), []);
console.log("✓ Medya kontrolü: sekme/kaynak, 10 saniye, oynat/duraklat, PiP ve pencere yalıtımı");

// Web Audio-only session: list by real audibility; expose only registered actions.
let audible = true, state = "playing", invoked = [];
const webFrame = { async executeJavaScript(code) {
  if (code === PROBE) return { media: [], session: { title: "Web Audio", state, actions: ["play", "pause", "seekbackward"] } };
  invoked.push(code); if (code.includes('"pause"')) { state = "paused"; audible = false; } if (code.includes('"play"')) { state = "playing"; audible = true; } return { state };
} };
const webContents = { isDestroyed: () => false, getURL: () => "https://audio.example/", getTitle: () => "Audio", isCurrentlyAudible: () => audible, mainFrame: { framesInSubtree: [webFrame] } };
const audioEntry = { tabs: { labels: () => ["audio"], webContentsOf: () => webContents } };
let [audio] = await manager.scan(audioEntry); assert.equal(audio.title, "Web Audio"); assert.equal(audio.capabilities.back, true); assert.equal(audio.capabilities.forward, false);
await manager.control(audioEntry, audio.id, "back"); assert.match(invoked[0], /seekbackward/);
await assert.rejects(manager.control(audioEntry, audio.id, "forward"), /desteklenmiyor/);
await manager.control(audioEntry, audio.id, "toggle"); [audio] = await manager.scan(audioEntry); assert.equal(audio.playing, false); await manager.control(audioEntry, audio.id, "toggle");
const blind = { ...webContents, mainFrame: { framesInSubtree: [] }, isCurrentlyAudible: () => true };
const blindEntry = { tabs: { labels: () => ["blind"], webContentsOf: () => blind } };
const [unknown] = await manager.scan(blindEntry); assert.equal(unknown.playing,true); assert.equal(unknown.capabilities.pause,false); await assert.rejects(manager.control(blindEntry, unknown.id,"toggle"));
console.log("✓ Web Audio: gerçek ses algılama, medya oturumu yetenekleri ve desteklenmeyen kontrol");
const many = Array.from({length: 125}, (_, index) => ({ isDestroyed: () => false, isCurrentlyAudible: () => true, getURL: () => `https://site${index}.test/`, getTitle: () => `Site ${index}`, mainFrame: { framesInSubtree: [{ executeJavaScript: async () => ({media: [], session: null}) }] } }));
const manyEntry = { tabs: { labels: () => many.map((_, i) => String(i)), webContentsOf: (label) => many[Number(label)] } };
const listed = await manager.scan(manyEntry); assert.equal(listed.length, 125); assert.ok(listed.some((row) => row.source === "site124.test"));
console.log("✓ 120 kare sorgu sınırı aşılırsa da ses üreten tüm sekmeler listelenir");
