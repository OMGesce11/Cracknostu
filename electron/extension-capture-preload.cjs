"use strict";

const { contextBridge, ipcRenderer } = require("electron");
// Ağa açılan sayfalara ve içerik betiklerine ilave bir IPC yüzeyi verilmez.
if (process.type === "service-worker" || location.protocol === "chrome-extension:") {
  const streamId = (options) => ipcRenderer.invoke("cn:extension-capture", options || {});
  contextBridge.exposeInMainWorld("__cnExtensionCapture", { streamId });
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
  } });
}
