"use strict";

const { contextBridge, ipcRenderer } = require("electron");
// Ağa açılan sayfalara ve içerik betiklerine ilave bir IPC yüzeyi verilmez.
if (process.type === "service-worker" || location.protocol === "chrome-extension:") {
  const streamId = (options) => ipcRenderer.invoke("cn:extension-capture", options || {});
  contextBridge.exposeInMainWorld("__cnExtensionCapture", { streamId });
  // `chrome.sidePanel` bu motorda yok: Sider AI gibi uzantılar
  // `sidePanel.open()` çağırdığında sessizce düşmesin diye dar bir köprü
  // verilir. Ana süreç uzantının `side_panel.default_path`'ini kendisi
  // çözer ve sağdaki canlı paneli açar.
  const openSidePanel = (options) => ipcRenderer.invoke("cn:extension-side-panel", options || {});
  contextBridge.exposeInMainWorld("__cnExtensionSidePanel", { open: openSidePanel });
  contextBridge.executeInMainWorld({ func: () => {
    const api = globalThis.chrome;
    if (!api) return;
    const capture = api.tabCapture || {};
    if (typeof capture.getMediaStreamId !== "function") {
      capture.getMediaStreamId = (options, callback) => {
        if (typeof options === "function") { callback = options; options = {}; }
        const task = globalThis.__cnExtensionCapture.streamId(options || {});
        if (!callback) return task;
        task.then((id) => callback(id), (error) => {
          // Chrome callback sözleşmesi; Promise kullanan çağıran gerçek hatayı alır.
          try { Object.defineProperty(api.runtime, "lastError", { configurable: true, value: { message: String(error.message || error) } }); } catch (_) {}
          callback(undefined);
          try { delete api.runtime.lastError; } catch (_) {}
        });
      };
    }
    if (typeof capture.capture !== "function" && globalThis.navigator?.mediaDevices?.getUserMedia) {
      capture.capture = (options, callback) => {
        options = options || { audio: true };
        const task = globalThis.__cnExtensionCapture.streamId({}).then((id) => navigator.mediaDevices.getUserMedia({
          audio: options.audio ? { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: id } } : false,
          video: options.video ? { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: id } } : false,
        }));
        if (!callback) return task;
        task.then(callback, (error) => {
          try { Object.defineProperty(api.runtime, "lastError", { configurable: true, value: { message: String(error.message || error) } }); } catch (_) {}
          callback(undefined);
          try { delete api.runtime.lastError; } catch (_) {}
        });
      };
    }
    api.tabCapture = capture;
    // Yan panel API'si: `side_panel.default_path` varsa gerçek panel açılır.
    if (typeof api.sidePanel !== "object" || api.sidePanel === null) {
      api.sidePanel = {
        open: (options) => globalThis.__cnExtensionSidePanel.open(options || {}),
        setOptions: () => Promise.resolve(),
        getOptions: () => Promise.resolve({}),
        setPanelBehavior: () => Promise.resolve(),
        getPanelBehavior: () => Promise.resolve({ openPanelOnActionClick: false }),
      };
    }
  } });
}
