/**
 * YouTube reklam güçlendirmesi — **oynatıcı içi reklamları atlar ve gizler**.
 *
 * Ağ katmanı (`electron/lib/shield.cjs`) reklam uç noktalarını ve reklam
 * akışlarını (`googlevideo` + `oad=1`) zaten keser. Bu betik oynatıcının
 * kendi yerleştirdiği reklamları ele alır:
 *
 *  • Öncesi/ortası reklam oynarken (`ytp-ad-player-overlay`, `ad-showing`)
 *    reklam süresini sona sarar ve **atla** düğmesine basar,
 *  • reklam yuvalarını, banner'ları, "atlanamayan reklam" katmanlarını gizler,
 *  • SPA geçişlerinde (`yt-navigate-finish`) yeniden kurulur,
 *  • oynatıcıyı asla bozmaz: video/akış kaynaklarına dokunmaz, içerik
 *    oynatımını durdurmaz, sesi kısmaz.
 */
(function () {
  if (window.__cnYtAds) return;
  window.__cnYtAds = true;

  var SKIP_SELECTORS = [
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-modern",
    ".ytp-skip-ad-button",
    "button.ytp-ad-skip-button-modern",
    "ytd-button-renderer#skip-button"
  ].join(",");

  var HIDE_SELECTORS = [
    ".ytp-ad-player-overlay",
    ".ytp-ad-player-overlay-layout",
    ".ytp-ad-text-overlay",
    ".ytp-ad-image-overlay",
    ".ytp-ad-overlay-container",
    ".ytp-ad-overlay-slot",
    ".ytp-ad-progress",
    ".ytp-ad-progress-list",
    ".ytp-ad-survey",
    ".ytp-ad-persistent-progress-bar-container",
    "#player-ads",
    "#masthead-ad",
    "ytd-display-ad-renderer",
    "ytd-ad-slot-renderer",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-promoted-video-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-banner-promo-renderer",
    "ytd-companion-slot-renderer",
    "ytd-action-companion-ad-renderer",
    "ytd-engagement-panel-section-list-renderer[target-id='engagement-panel-ads']",
    "ytmusic-mealbar-promo-renderer"
  ].join(",");

  function installStyle() {
    try {
      if (document.getElementById("cn-yt-ad-style")) return;
      var style = document.createElement("style");
      style.id = "cn-yt-ad-style";
      style.setAttribute("data-cracknostu", "youtube-ads");
      style.textContent = HIDE_SELECTORS + "{display:none !important;visibility:hidden !important;}" +
        ".html5-video-player:not(.ad-showing) .ytp-ad-module{display:none !important;}" +
        "ytd-rich-item-renderer:has(ytd-ad-slot-renderer){display:none !important;}";
      (document.head || document.documentElement).appendChild(style);
    } catch (error) {
      /* yoksay */
    }
  }

  function player() {
    return document.querySelector(".html5-video-player");
  }

  function adShowing() {
    var root = player();
    return Boolean(root && root.classList.contains("ad-showing"));
  }

  /** Reklam süresini sona sarar; içerik videosuna dokunmaz. */
  function finishAd() {
    if (!adShowing()) return false;
    var video = document.querySelector(".html5-main-video") || document.querySelector("video");
    if (!video) return false;
    try {
      var end = Number(video.duration);
      if (Number.isFinite(end) && end > 0 && video.currentTime < end - 0.4) {
        video.currentTime = Math.max(0, end - 0.1);
        return true;
      }
    } catch (error) {
      /* süre henüz bilinmiyorsa atla düğmesi denenir */
    }
    return false;
  }

  function pressSkip() {
    var button = document.querySelector(SKIP_SELECTORS);
    if (!button) return false;
    try {
      button.click();
      return true;
    } catch (error) {
      return false;
    }
  }

  function sweep() {
    installStyle();
    if (!adShowing()) return;
    pressSkip();
    finishAd();
    // "Atlanamayan" reklamda oynatıcıyı hızlandırmak yerine yalnızca gizle.
    var overlay = document.querySelector(".ytp-ad-player-overlay-layout, .ytp-ad-player-overlay");
    if (overlay) overlay.setAttribute("data-cn-ad-hidden", "1");
  }

  var timer = null;
  function start() {
    installStyle();
    if (timer) return;
    timer = setInterval(sweep, 350);
  }

  try {
    var observer = new MutationObserver(function () {
      installStyle();
      if (adShowing()) sweep();
    });
    var attach = function () {
      if (!document.documentElement) return;
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "src"]
      });
      start();
      sweep();
    };
    if (document.documentElement) attach();
    else document.addEventListener("DOMContentLoaded", attach, { once: true });
  } catch (error) {
    start();
  }

  /* Oynatıcı olayları: reklam başlar başlamaz atla. */
  ["yt-navigate-finish", "yt-page-data-updated", "yt-player-updated"].forEach(function (name) {
    window.addEventListener(name, function () {
      setTimeout(sweep, 200);
      setTimeout(sweep, 900);
    });
  });

  window.__cnYtAdsApi = { adShowing: adShowing, sweep: sweep };
})();
