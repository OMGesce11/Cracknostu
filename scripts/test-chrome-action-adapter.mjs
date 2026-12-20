import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { installActionAdapter, actionBadge, popupBounds } = require("../electron/lib/chrome-action-adapter.cjs");

const details = new Map();
const first = { id: 1, windowId: 10, url: "https://first.example/", title: "First", active: true, isDestroyed: () => false };
const second = { id: 2, windowId: 20, url: "https://second.example/", title: "Second", active: true, isDestroyed: () => false };
const handlers = new Map([
  ["tabs.query", { callback: (_event, info) => [...details.values()].filter((item) => (!info.active || item.active) && (info.windowId !== -2 || item.windowId === 20)) }],
  ["browserAction.openPopup", { callback: () => { throw new Error("not replaced"); } }],
]);
let updated = 0, notified = 0, opened;
const action = { onUpdate: () => updated++, getState: () => ({ actions: [{ id: "abc", text: "ALL", color: "#123456", tabs: { 2: { text: "125%", color: [255, 0, 10, 128] }, 3: { text: "" } } }] }) };
const bridge = { ctx: { router: { handlers }, store: { tabs: new Set([first, second]) } }, api: { tabs: { createTabDetails: (tab) => details.set(tab.id, { ...tab }) }, browserAction: action } };
installActionAdapter(bridge, () => notified++, (extension, options) => { opened = { extension, options }; });
assert.deepEqual(handlers.get("tabs.query").callback({}, { active: true, currentWindow: true }).map((item) => [item.id, item.url, item.title]), [[2, second.url, second.title]]);
second.url = "https://changed.example/"; second.title = "Changed";
assert.equal(handlers.get("tabs.query").callback({}, { currentWindow: true })[0].title, "Changed");
assert.equal(handlers.get("tabs.query").callback({}, { active: true }).length, 2);
handlers.get("browserAction.openPopup").callback({ extension: { id: "abc" } }, { windowId: 20 });
assert.equal(opened.extension.id, "abc"); assert.equal(opened.options.windowId, 20);
action.onUpdate(); action.onUpdate(); await Promise.resolve(); assert.equal(updated, 2); assert.equal(notified, 1);
assert.deepEqual(actionBadge(bridge, "abc", 2), { text: "125%", color: "rgba(255,0,10,0.5019607843137255)" });
assert.equal(actionBadge(bridge, "abc", 3).text, ""); assert.equal(actionBadge(bridge, "abc", 99).text, "ALL");
const content = { x: 0, y: 0, width: 1000, height: 800 }, work = { x: 0, y: 0, width: 1000, height: 800 };
const top = popupBounds(content, { x: 960, y: 10, height: 30 }, { width: 320, height: 240 }, work);
assert.ok(top.x + top.width <= 1000 && top.y >= 40);
const bottom = popupBounds(content, { x: 960, y: 750, height: 30 }, { width: 320, height: 240 }, work);
assert.ok(bottom.y + bottom.height <= 750 && bottom.x + bottom.width <= 1000);
console.log("✓ Uzantı adaptörü: gerçek sekme sorgusu, popup, rozet ve ekran sınırları");
