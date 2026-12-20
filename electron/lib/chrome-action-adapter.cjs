"use strict";

/** Adapter for the APIs exposed by electron-chrome-extensions 4.10. */
function installActionAdapter(bridge, notify, openPopup) {
  const router = bridge?.ctx?.router;
  const tabs = bridge?.api?.tabs;
  const query = router?.handlers?.get("tabs.query");
  if (query && tabs && typeof tabs.createTabDetails === "function") {
    const original = query.callback;
    query.callback = (event, info = {}) => {
      // The upstream cache is shared across windows, and its query ignores
      // currentWindow. Refresh the actual WebContents just before filtering.
      for (const tab of bridge.ctx.store.tabs) {
        if (!tab.isDestroyed()) tabs.createTabDetails(tab);
      }
      const options = info.currentWindow === true && info.windowId == null
        ? { ...info, windowId: -2 }
        : info;
      return original(event, options);
    };
  }
  const popupHandler = router?.handlers?.get("browserAction.openPopup");
  if (popupHandler && typeof openPopup === "function") {
    popupHandler.callback = (event, options) => openPopup(event.extension, options);
  }
  const action = bridge?.api?.browserAction;
  if (action && typeof action.onUpdate === "function" && typeof notify === "function") {
    const original = action.onUpdate.bind(action);
    let queued = false;
    action.onUpdate = (...args) => {
      original(...args);
      if (queued) return;
      queued = true;
      queueMicrotask(() => { queued = false; notify(); });
    };
  }
}

function actionBadge(bridge, extensionId, tabId) {
  const action = bridge?.api?.browserAction?.getState?.()?.actions?.find((item) => item.id === extensionId);
  const tab = action?.tabs?.[tabId];
  const text = tab && Object.hasOwn(tab, "text") ? tab.text : action?.text;
  const rawColor = tab && Object.hasOwn(tab, "color") ? tab.color : action?.color;
  let color = "#1f5ea8";
  if (typeof rawColor === "string" && /^#[0-9a-f]{3,8}$/i.test(rawColor)) color = rawColor;
  else if (Array.isArray(rawColor) && rawColor.length >= 3 && rawColor.every(Number.isFinite)) {
    const rgb = rawColor.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(n))));
    const alpha = rawColor.length >= 4 ? Math.max(0, Math.min(255, rawColor[3])) / 255 : 1;
    color = `rgba(${rgb.join(",")},${alpha})`;
  }
  return { text: typeof text === "string" ? text.slice(0, 16) : "", color };
}

/** Position the popup near its icon and inside the display work area. */
function popupBounds(content, icon, size, workArea) {
  const area = workArea || content;
  const margin = 8;
  const width = Math.max(1, Math.min(size.width, area.width - margin * 2));
  const height = Math.max(1, Math.min(size.height, area.height - margin * 2));
  const left = content.x + (Number.isFinite(icon?.x) ? icon.x : content.width - width - margin);
  const top = content.y + (Number.isFinite(icon?.y) ? icon.y : 8);
  const iconHeight = Math.max(12, Number(icon?.height) || 28);
  const below = top + iconHeight + 6;
  const above = top - height - 6;
  const wantedY = below + height <= area.y + area.height - margin ? below : above;
  return {
    x: Math.round(Math.max(area.x + margin, Math.min(left, area.x + area.width - width - margin))),
    y: Math.round(Math.max(area.y + margin, Math.min(wantedY, area.y + area.height - height - margin))),
    width: Math.round(width), height: Math.round(height),
  };
}

module.exports = { installActionAdapter, actionBadge, popupBounds };
