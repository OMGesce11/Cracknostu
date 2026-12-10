/* Kasa/ana sayfa/ayarlar için geri alınabilir medya molası. Akış ve tamponlar korunur. */
(function () {
  "use strict";
  if (window.__cnMediaPause) return;
  var suspended = false;
  var remembered = new Map();

  function rememberAndPause(item) {
    if (!item || item.paused || item.ended) return;
    if (!remembered.has(item)) remembered.set(item, item.currentSrc || item.src || "");
    try { item.pause(); } catch (_) { /* kapanan belge */ }
  }
  function pauseTree(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll("video,audio").forEach(rememberAndPause);
    root.querySelectorAll("*").forEach(function (node) {
      if (node.shadowRoot) pauseTree(node.shadowRoot);
    });
  }
  // Site yeniden play() çağırsa da kabuk ekranı açıkken ses başlamasın.
  document.addEventListener("play", function (event) {
    if (suspended) rememberAndPause(event.target);
  }, true);

  window.__cnMediaPause = {
    setSuspended: function (value) {
      var next = Boolean(value);
      if (next === suspended) return;
      suspended = next;
      if (next) {
        pauseTree(document);
      } else {
        var items = Array.from(remembered.entries());
        remembered.clear();
        items.forEach(function (entry) {
          var item = entry[0];
          // Sayfa bu sırada başka videoya geçmişse veya öğeyi kaldırmışsa oynatma.
          if (!item.isConnected || item.ended || (item.currentSrc || item.src || "") !== entry[1]) return;
          try {
            var result = item.play();
            if (result && result.catch) result.catch(function () {});
          } catch (_) { /* otomatik oynatma politikası */ }
        });
      }
    },
    isSuspended: function () { return suspended; },
    hasRemembered: function () { return remembered.size > 0; }
  };
})();
