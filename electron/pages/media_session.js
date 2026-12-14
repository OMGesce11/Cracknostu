/* Capture only actions explicitly registered by the page, without exposing Electron IPC. */
(() => {
  if (window.__cnMediaSession || !navigator.mediaSession) return;
  const session = navigator.mediaSession;
  const original = session.setActionHandler;
  if (typeof original !== "function") return;
  const allowed = new Set(["play", "pause", "seekbackward", "seekforward"]);
  const handlers = new Map();
  try {
    Object.defineProperty(session, "setActionHandler", {
      configurable: true, writable: true,
      value: function (action, handler) {
        const result = Reflect.apply(original, this, arguments);
        if (this === session && allowed.has(action)) {
          if (typeof handler === "function") handlers.set(action, handler);
          else handlers.delete(action);
        }
        return result;
      },
    });
    Object.defineProperty(window, "__cnMediaSession", { configurable: false, value: Object.freeze({
      snapshot() { return { actions: [...handlers.keys()], state: session.playbackState, title: String(session.metadata?.title || document.title || "").slice(0, 300) }; },
      async invoke(action) {
        if (!allowed.has(action) || !handlers.has(action)) throw new Error("Medya oturumu bu işlemi desteklemiyor");
        const details = action === "seekbackward" || action === "seekforward" ? { action, seekOffset: 10 } : { action };
        await handlers.get(action)(details);
        return { state: session.playbackState };
      },
    }) });
  } catch { /* Some pages/browser versions forbid patching; playback is unaffected. */ }
})();
