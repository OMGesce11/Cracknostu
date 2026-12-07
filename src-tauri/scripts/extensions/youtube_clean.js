/*
 * Cracknostu · YouTube Reklam ve Sponsor Atlama
 *
 * İki iş yapar:
 *  1. Video reklamlarını atlar (atlama düğmesine basar, yoksa reklamın sonuna
 *     sarar) ve kaplama reklamlarını kapatır.
 *  2. SponsorBlock API'sinden (sponsor.ajay.app) video için sponsor/selfpromo
 *     bölümlerini çeker ve bu aralıkları otomatik geçer.
 */
(function (onCleanup) {
  var SEGMENT_API = "https://sponsor.ajay.app/api/skipSegments?categories=" +
    encodeURIComponent('["sponsor","selfpromo","interaction"]') + "&videoID=";

  var segments = {};
  var pending = {};
  var timer = null;

  function video() {
    return document.querySelector("video.html5-main-video") || document.querySelector("video");
  }

  function videoId() {
    try {
      var fromQuery = new URLSearchParams(location.search).get("v");
      if (fromQuery) return fromQuery;
      if (location.hostname.indexOf("youtu.be") >= 0) {
        return location.pathname.slice(1).split("/")[0];
      }
      var match = location.pathname.match(/^\/(shorts|embed|live)\/([\w-]{6,})/);
      if (match) return match[2];
    } catch (error) {
      /* yoksay */
    }
    return "";
  }

  function skipAds() {
    var player = video();
    if (!player) return;

    var adShowing = document.querySelector(".ad-showing, .ad-interrupting, .ytp-ad-player-overlay");
    if (!adShowing) return;

    var skip = document.querySelector(
      ".ytp-ad-skip-button, .ytp-skip-ad-button, .ytp-ad-skip-button-modern, .ytp-skip-button"
    );
    if (skip) {
      skip.click();
      return;
    }

    var overlay = document.querySelector(".ytp-ad-overlay-close-button, .ytp-ad-overlay-close-container");
    if (overlay) overlay.click();

    // Atlama düğmesi yoksa reklamın sonuna sar.
    if (isFinite(player.duration) && player.duration > 0) {
      try {
        player.currentTime = player.duration;
      } catch (error) {
        /* yoksay */
      }
    }
  }

  function loadSegments(id) {
    if (!id || segments[id] || pending[id]) return;
    pending[id] = true;

    fetch(SEGMENT_API + encodeURIComponent(id))
      .then(function (response) {
        return response.ok ? response.json() : [];
      })
      .then(function (data) {
        segments[id] = (data || []).map(function (entry) {
          var range = entry.segment || entry;
          return { start: Number(range[0]) || 0, end: Number(range[1]) || 0 };
        });
      })
      .catch(function () {
        segments[id] = [];
      })
      .then(function () {
        delete pending[id];
      });
  }

  function skipSponsors() {
    var player = video();
    if (!player) return;

    var id = videoId();
    loadSegments(id);

    var list = segments[id];
    if (!list || !list.length) return;

    var time = player.currentTime;
    for (var index = 0; index < list.length; index += 1) {
      var segment = list[index];
      if (time >= segment.start - 0.2 && time < segment.end - 0.2) {
        try {
          player.currentTime = segment.end;
        } catch (error) {
          /* yoksay */
        }
        break;
      }
    }
  }

  function tick() {
    skipAds();
    skipSponsors();
  }

  tick();
  timer = setInterval(tick, 700);

  // YouTube tek sayfa uygulaması: her gezinmede bölümleri yeniden dene.
  function onNavigate() {
    tick();
  }
  document.addEventListener("yt-navigate-finish", onNavigate);
  window.addEventListener("popstate", onNavigate);

  onCleanup(function () {
    if (timer) clearInterval(timer);
    document.removeEventListener("yt-navigate-finish", onNavigate);
    window.removeEventListener("popstate", onNavigate);
  });
})(onCleanup);
