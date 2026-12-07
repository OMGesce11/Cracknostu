/*
 * Cracknostu · HTML5 Video Hızlandırıcı
 *
 * Sayfadaki tüm HTML5 `<video>` öğelerini varsayılan olarak 1,75× hızda oynatır
 * (ders, podcast, uzun videolar için). Kısayollar:
 *
 *   Shift + . → hızı artır        Shift + , → hızı azalt
 *   Shift + 0 → 1× (normal)
 *
 * Hız alan adına göre `localStorage`da saklanır; aynı sitede sonraki videolar
 * aynı hızda açılır. Sağ altta kısa bir "hız" rozeti gösterilir ve iki saniye
 * sonra kaybolur. Eklenti kapatılınca hızlar 1×'e döner.
 */
(function (onCleanup) {
  var DEFAULT_RATE = 1.75;
  var MIN = 0.25;
  var MAX = 4;
  var KEY = "cracknostu-speed:" + location.hostname;

  var badge = null;
  var badgeTimer = null;
  var videoEls = [];
  var rate = readRate();

  function clamp(value) {
    return Math.min(MAX, Math.max(MIN, Math.round(value * 100) / 100));
  }

  function readRate() {
    try {
      var stored = parseFloat(window.localStorage.getItem(KEY));
      if (isFinite(stored)) return clamp(stored);
    } catch (error) {
      /* depolama kapalı olabilir */
    }
    return DEFAULT_RATE;
  }

  function saveRate() {
    try {
      window.localStorage.setItem(KEY, String(rate));
    } catch (error) {
      /* yoksay */
    }
  }

  function showBadge() {
    if (!document.body) return;
    if (!badge) {
      badge = document.createElement("div");
      badge.id = "cracknostu-speed-badge";
      badge.setAttribute("role", "status");
      badge.setAttribute("aria-live", "polite");
      badge.style.cssText = [
        "position:fixed",
        "right:16px",
        "bottom:16px",
        "z-index:2147483647",
        "display:flex",
        "align-items:center",
        "gap:6px",
        "padding:6px 10px",
        "border-radius:999px",
        "background:rgba(21,45,63,0.92)",
        "color:#cfe6f5",
        "font:600 12px/1 system-ui,-apple-system,'Segoe UI',sans-serif",
        "box-shadow:0 8px 20px rgba(9,24,36,0.28)",
        "pointer-events:none"
      ].join(";");
      document.body.appendChild(badge);
    }
    badge.textContent = "⏩ " + rate.toFixed(2).replace(".", ",") + "×";
    badge.style.display = "flex";

    if (badgeTimer) window.clearTimeout(badgeTimer);
    badgeTimer = window.setTimeout(function () {
      if (badge) badge.style.display = "none";
    }, 2000);
  }

  function videos() {
    var list = document.querySelectorAll("video");
    var out = [];
    for (var i = 0; i < list.length; i++) out.push(list[i]);
    return out;
  }

  function apply() {
    videoEls = videos();
    for (var i = 0; i < videoEls.length; i++) {
      var element = videoEls[i];
      try {
        if (element.playbackRate !== rate) element.playbackRate = rate;
      } catch (error) {
        /* bazı oynatıcılar kilitler */
      }
    }
  }

  function onMediaEvent(event) {
    var target = event.target;
    if (!target || target.tagName !== "VIDEO") return;
    try {
      if (target.playbackRate !== rate) target.playbackRate = rate;
    } catch (error) {
      /* yoksay */
    }
  }

  function setRate(next) {
    rate = clamp(next);
    saveRate();
    apply();
    showBadge();
  }

  function onKeyDown(event) {
    if (!event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;

    var key = event.key;
    if (key === ">" || key === ".") {
      event.preventDefault();
      setRate(rate + 0.25);
    } else if (key === "<" || key === ",") {
      event.preventDefault();
      setRate(rate - 0.25);
    } else if (key === ")" || key === "0") {
      event.preventDefault();
      setRate(1);
    }
  }

  function loop() {
    apply();
    timer = window.setInterval(apply, 2000);
  }

  var timer = null;

  apply();
  document.addEventListener("play", onMediaEvent, true);
  document.addEventListener("loadedmetadata", onMediaEvent, true);
  document.addEventListener("ratechange", onMediaEvent, true);
  document.addEventListener("keydown", onKeyDown, true);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loop, { once: true });
  } else {
    loop();
  }

  onCleanup(function () {
    document.removeEventListener("play", onMediaEvent, true);
    document.removeEventListener("loadedmetadata", onMediaEvent, true);
    document.removeEventListener("ratechange", onMediaEvent, true);
    document.removeEventListener("keydown", onKeyDown, true);
    if (timer) window.clearInterval(timer);
    if (badgeTimer) window.clearTimeout(badgeTimer);

    var list = videos();
    for (var i = 0; i < list.length; i++) {
      try {
        list[i].playbackRate = 1;
      } catch (error) {
        /* yoksay */
      }
    }

    if (badge && badge.parentNode) badge.parentNode.removeChild(badge);
    badge = null;
    var style = document.getElementById("cracknostu-speed-badge");
    if (style && style.parentNode) style.parentNode.removeChild(style);
  });
})(onCleanup);
