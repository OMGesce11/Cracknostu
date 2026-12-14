/* YouTube-only fallback. Player streams and normal playback are never rewritten. */
(function () {
  "use strict";
  var host = String(location.hostname || "").toLowerCase();
  if (!(host === "youtube.com" || host.endsWith(".youtube.com")) || window.__cnYoutubeGuard) return;
  window.__cnYoutubeGuard = true;
  function paused() {
    try { return window.__cnShield ? window.__cnShield.isPaused() : localStorage.getItem("__cn_shield_paused__") === "1"; }
    catch (_) { return false; }
  }
  function cleanResponse(root) {
    if (paused() || !root || typeof root !== "object") return root;
    var stack = [root], seen = new WeakSet(), count = 0;
    while (stack.length && count++ < 1000) {
      var value = stack.pop();
      if (!value || typeof value !== "object" || seen.has(value)) continue;
      seen.add(value);
      if (value.streamingData || value.videoDetails || value.playabilityStatus) {
        ["adPlacements", "playerAds", "adSlots"].forEach(function (key) {
          if (Array.isArray(value[key])) { try { value[key] = []; } catch (_) {} }
        });
      }
      Object.keys(value).forEach(function (key) {
        if (key === "streamingData" || key === "videoDetails" || key === "adPlacements" || key === "playerAds" || key === "adSlots") return;
        var next = value[key]; if (next && typeof next === "object") stack.push(next);
      });
    }
    return root;
  }
  var nativeParse = JSON.parse;
  JSON.parse = function () {
    var value = Reflect.apply(nativeParse, this, arguments);
    if (typeof arguments[0] === "string" && /"(?:adPlacements|playerAds|adSlots)"/.test(arguments[0])) {
      try { cleanResponse(value); } catch (_) {}
    }
    return value;
  };
  try {
    var descriptor = Object.getOwnPropertyDescriptor(window, "ytInitialPlayerResponse");
    if (!descriptor || (descriptor.configurable && !descriptor.get && !descriptor.set)) {
      var initial = descriptor ? cleanResponse(descriptor.value) : undefined;
      Object.defineProperty(window, "ytInitialPlayerResponse", { configurable: true, enumerable: descriptor ? descriptor.enumerable : true,
        get: function () { return initial; }, set: function (value) { try { initial = cleanResponse(value); } catch (_) { initial = value; } } });
    }
  } catch (_) {}

  var changedVideos = new Map();
  function restore() {
    changedVideos.forEach(function (state, video) {
      try { if (video.muted === true) video.muted = state.muted; if (video.playbackRate === 16) video.playbackRate = state.rate; } catch (_) {}
    });
    changedVideos.clear();
  }
  function inspect() {
    if (paused()) { restore(); return; }
    var warnings = document.querySelectorAll("ytd-enforcement-message-view-model");
    var removed = false;
    warnings.forEach(function (warning) {
      var dialog = warning.closest("tp-yt-paper-dialog, ytd-popup-container");
      (dialog || warning).remove(); removed = true;
    });
    document.querySelectorAll("tp-yt-paper-dialog").forEach(function (dialog) {
      var text = String(dialog.textContent || "").replace(/\s+/g, " ");
      if (/(?:ad[ -]?block(?:ers|ing)?.{0,100}(?:youtube|terms of service)|reklam engelleyici.{0,100}(?:youtube|hizmet şart))/i.test(text)) {
        dialog.remove(); removed = true;
      }
    });
    if (removed) {
      var player = document.querySelector("#movie_player");
      if (!document.querySelector('tp-yt-paper-dialog[opened], [role="dialog"][aria-modal="true"]')) {
        [document.documentElement, document.body].forEach(function (el) { if (el) { el.style.removeProperty("overflow"); el.style.removeProperty("position"); } });
        document.querySelectorAll("iron-overlay-backdrop.opened, tp-yt-iron-overlay-backdrop.opened").forEach(function (el) { el.classList.remove("opened"); });
      }
      try { if (player && typeof player.playVideo === "function") player.playVideo(); } catch (_) {}
    }
    var active = new Set();
    document.querySelectorAll(".html5-video-player.ad-showing, #movie_player.ad-showing").forEach(function (player) {
      var video = player.querySelector("video");
      if (video) {
        active.add(video);
        if (!changedVideos.has(video)) changedVideos.set(video, { muted: video.muted, rate: video.playbackRate });
        try { video.muted = true; } catch (_) {}
        try { video.playbackRate = 16; } catch (_) {}
        try { if (Number.isFinite(video.duration) && video.duration > 0) video.currentTime = video.duration; } catch (_) {}
      }
      var button = player.querySelector(".ytp-ad-skip-button, .ytp-skip-ad-button");
      if (button && !button.disabled) button.click();
    });
    changedVideos.forEach(function (state, video) {
      if (active.has(video)) return;
      try { if (video.muted === true) video.muted = state.muted; if (video.playbackRate === 16) video.playbackRate = state.rate; } catch (_) {}
      changedVideos.delete(video);
    });
  }
  var timer = null;
  function schedule() { if (timer === null) timer = setTimeout(function () { timer = null; try { inspect(); } catch (_) {} }, 0); }
  function start() {
    if (!document.documentElement) return;
    var selector = "ytd-enforcement-message-view-model, tp-yt-paper-dialog, .html5-video-player, #movie_player";
    function relevant(node) {
      return node && node.nodeType === 1 && ((node.matches && node.matches(selector)) ||
        (node.closest && node.closest("tp-yt-paper-dialog, .html5-video-player, #movie_player")) ||
        (node.querySelector && node.querySelector(selector)));
    }
    new MutationObserver(function (records) {
      if (records.some(function (record) {
        return relevant(record.target) || Array.prototype.some.call(record.addedNodes || [], relevant);
      })) schedule();
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    document.addEventListener("timeupdate", schedule, true);
    document.addEventListener("loadedmetadata", schedule, true);
    schedule();
  }
  try {
    var shield = window.__cnShield;
    if (shield && typeof shield.setPaused === "function") {
      var originalSetPaused = shield.setPaused;
      shield.setPaused = function () { var result = Reflect.apply(originalSetPaused, this, arguments); schedule(); return result; };
    }
  } catch (_) {}
  if (document.documentElement) start(); else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
