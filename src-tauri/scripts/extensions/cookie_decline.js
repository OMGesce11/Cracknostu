/*
 * Cracknostu · Otomatik Çerez Reddedici
 *
 * Çerez/GDPR bildirimlerinde **kabul** düğmesine asla basmaz; yalnızca
 * "reddet / sadece gerekli / kabul etme" gibi seçenekleri tıklar. Böyle bir
 * düğme yoksa bildirimi kapatmayı dener.
 */
(function (onCleanup) {
  var REJECT = /(reject\s*all|reject|decline|refuse|deny|only\s+necessary|necessary\s+only|essential\s+only|use\s+necessary\s+only|continue\s+without|without\s+accepting|disagree|reddet|kabul\s*etme|sadece\s+gerekli|yalnızca\s+gerekli|sadece\s+zorunlu|zorunlu\s+çerezler|onaylamıyorum|istemiyorum|hayır)/i;
  var ACCEPT = /(accept\s*all|accept|allow\s*all|allow|agree|i\s*agree|consent|kabul\s*et|kabul\s*ediyorum|onayla|tümünü\s*kabul|izin\s*ver)/i;
  var CLOSE = /(close|dismiss|kapat|×|✕|x$)/i;

  var BANNER = '[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], ' +
    '[id*="gdpr" i], [class*="gdpr" i], [id*="cerez" i], [class*="cerez" i], ' +
    '[aria-label*="cookie" i], [aria-label*="çerez" i], [role="dialog"]';

  var done = false;
  var spent = 0;

  function visible(node) {
    if (!node || !node.getClientRects().length) return false;
    var style = window.getComputedStyle(node);
    return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) !== 0;
  }

  function bannerRoots() {
    var roots = [];
    var nodes = document.querySelectorAll(BANNER);
    for (var index = 0; index < nodes.length; index += 1) {
      var node = nodes[index];
      var style = window.getComputedStyle(node);
      if (!visible(node)) continue;
      if (style.position === "fixed" || style.position === "sticky" || node.getAttribute("role") === "dialog") {
        roots.push(node);
      }
    }
    return roots;
  }

  function label(node) {
    var text = (node.getAttribute("aria-label") || "") + " " + (node.textContent || "");
    return text.replace(/\s+/g, " ").trim().slice(0, 80);
  }

  function clickIn(root, pattern, avoid) {
    var nodes = root.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]');
    for (var index = 0; index < nodes.length; index += 1) {
      var node = nodes[index];
      if (!visible(node)) continue;
      var text = label(node);
      if (!text) continue;
      if (avoid && avoid.test(text)) continue;
      if (!pattern.test(text)) continue;
      try {
        node.click();
        return true;
      } catch (error) {
        /* yoksay */
      }
    }
    return false;
  }

  function attempt() {
    if (done) return;
    spent += 1;

    var roots = bannerRoots();
    if (!roots.length) return;

    for (var index = 0; index < roots.length; index += 1) {
      var root = roots[index];
      if (clickIn(root, REJECT, ACCEPT)) {
        done = true;
        return;
      }
      if (clickIn(root, CLOSE, ACCEPT)) {
        done = true;
        return;
      }
    }
  }

  attempt();

  var timer = setInterval(function () {
    if (done || spent > 24) {
      clearInterval(timer);
      return;
    }
    attempt();
  }, 800);

  document.addEventListener("DOMContentLoaded", attempt);

  onCleanup(function () {
    clearInterval(timer);
    document.removeEventListener("DOMContentLoaded", attempt);
  });
})(onCleanup);
