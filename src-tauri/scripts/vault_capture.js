/*
 * Cracknostu Çevrimdışı Kasa — sayfa yakalama betiği.
 *
 * Rust bu betiği sekmenin webview'inde çalıştırır (eval_with_callback).
 * Sonuç: tek dosyalık, tamamen yerel bir HTML belgesi.
 *
 *   - Tüm <link rel=stylesheet> ve <style> kuralları tek bir <style> içinde toplanır
 *   - CSS içindeki url(...) görselleri data: URI'ye çevrilir
 *   - <img>, <source>, poster ve satır içi stil görselleri data: URI'ye çevrilir
 *   - Erişilemeyen görseller "__CN_ASSET_n__" işaretçisiyle bırakılır; Rust bunları
 *     kendi HTTP istemcisiyle indirip yerine koyar
 *   - <script> etiketleri kaldırılır (arşiv statik ve güvenli kalır)
 *
 * İlerleme: window.__cnVaultProgress.label
 */
(function () {

  /*
   * Sayfa güvenliği: gövdenin tamamı tek bir `try/catch` içinde.
   * Tek bir betik hatası bile sitenin kendi JavaScript'ini (ve video
   * oynatıcısını) durdurmaz; konsola hata basılmaz.
   */
  try {
  "use strict";

  if (window.__cnVaultCapture) return;

  var MAX_ASSET_BYTES = 6 * 1024 * 1024;

  function report(label) {
    window.__cnVaultProgress = { label: String(label) };
  }

  function blobToDataUri(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result));
      };
      reader.onerror = function () {
        reject(reader.error || new Error("okunamadı"));
      };
      reader.readAsDataURL(blob);
    });
  }

  function absoluteUrl(value, base) {
    if (!value) return null;
    try {
      return new URL(String(value).trim(), base || location.href).href;
    } catch (error) {
      return null;
    }
  }

  function capture() {
    var cache = new Map();
    var inflight = new Map();
    var misses = [];
    var missedSheets = [];
    var inlined = 0;
    var failed = 0;

    function marker(url) {
      var index = misses.length;
      misses.push(url);
      return "__CN_ASSET_" + index + "__";
    }

    /** URL'yi data: URI'ye çevirir; olmazsa Rust için işaretçi döndürür. */
    function inlineAsset(value, base) {
      if (!value) return Promise.resolve(null);

      var trimmed = String(value).trim();
      if (!trimmed || trimmed.indexOf("data:") === 0 || trimmed.charAt(0) === "#") {
        return Promise.resolve(null);
      }

      var resolved = absoluteUrl(trimmed, base);
      if (!resolved || (resolved.indexOf("http:") !== 0 && resolved.indexOf("https:") !== 0)) {
        return Promise.resolve(null);
      }

      if (cache.has(resolved)) return Promise.resolve(cache.get(resolved));
      if (inflight.has(resolved)) return inflight.get(resolved);

      var controller = new AbortController();
      var timer = setTimeout(function () {
        controller.abort();
      }, 12000);

      var task = fetch(resolved, {
        credentials: "include",
        cache: "force-cache",
        referrerPolicy: "no-referrer-when-downgrade",
        signal: controller.signal
      })
        .then(function (response) {
          if (!response.ok) throw new Error("HTTP " + response.status);
          var length = Number(response.headers.get("content-length") || 0);
          if (length > MAX_ASSET_BYTES) throw new Error("çok büyük");
          return response.blob();
        })
        .then(function (blob) {
          if (blob.size > MAX_ASSET_BYTES) throw new Error("çok büyük");
          return blobToDataUri(blob);
        })
        .then(function (uri) {
          inlined += 1;
          cache.set(resolved, uri);
          return uri;
        })
        .catch(function () {
          failed += 1;
          var placeholder = marker(resolved);
          cache.set(resolved, placeholder);
          return placeholder;
        })
        .finally(function () {
          clearTimeout(timer);
          inflight.delete(resolved);
        });

      inflight.set(resolved, task);
      return task;
    }

    /* ---------- CSS ---------- */

    var URL_PATTERN = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;

    async function inlineCssUrls(cssText, base) {
      var matches = [];
      var match;
      URL_PATTERN.lastIndex = 0;
      while ((match = URL_PATTERN.exec(cssText))) {
        matches.push({ token: match[2].trim(), base: base });
      }
      if (!matches.length) return cssText;

      var replacements = new Map();
      for (var i = 0; i < matches.length; i += 1) {
        var token = matches[i].token;
        var key = (matches[i].base || "") + "|" + token;
        if (replacements.has(key)) continue;
        replacements.set(key, await inlineAsset(token, matches[i].base));
      }

      return cssText.replace(URL_PATTERN, function (full, quote, raw) {
        var value = String(raw).trim();
        var key = base + "|" + value;
        var replacement = replacements.get(key);
        if (!replacement) return full;
        return 'url("' + replacement + '")';
      });
    }

    function readRules(sheet) {
      try {
        var rules = sheet.cssRules;
        if (!rules) return null;
        var parts = [];
        for (var i = 0; i < rules.length; i += 1) parts.push(rules[i].cssText);
        return parts.join("\n");
      } catch (error) {
        return null;
      }
    }

    async function collectStyles(documentClone) {
      report("Stil dosyaları toplanıyor…");

      var nodes = Array.prototype.slice.call(
        document.querySelectorAll('style, link[rel~="stylesheet"]')
      );
      var chunks = [];
      var seen = new Set();

      for (var i = 0; i < nodes.length; i += 1) {
        var node = nodes[i];

        if (node.tagName === "STYLE") {
          var raw = node.textContent || "";
          if (!raw.trim()) continue;
          chunks.push(await inlineCssUrls(raw, document.baseURI));
          continue;
        }

        var href = absoluteUrl(node.getAttribute("href"), document.baseURI);
        if (!href || seen.has(href)) continue;
        seen.add(href);

        var fromRules = node.sheet ? readRules(node.sheet) : null;
        if (fromRules && fromRules.trim()) {
          chunks.push(await inlineCssUrls(fromRules, href));
          continue;
        }

        var text = null;
        try {
          var response = await fetch(href, { credentials: "include", cache: "force-cache" });
          if (response.ok) text = await response.text();
        } catch (error) {
          text = null;
        }

        if (text && text.trim()) {
          chunks.push(await inlineCssUrls(text, href));
        } else {
          missedSheets.push(href);
        }
      }

      /* Kopyadaki uzak stil bağlantılarını temizle */
      var staleLinks = documentClone.querySelectorAll('link[rel~="stylesheet"], style');
      for (var j = 0; j < staleLinks.length; j += 1) staleLinks[j].remove();

      var head = documentClone.querySelector("head");
      if (!head) {
        head = documentClone.createElement("head");
        documentClone.documentElement.insertBefore(head, documentClone.documentElement.firstChild);
      }

      if (chunks.length) {
        var styleElement = documentClone.createElement("style");
        styleElement.setAttribute("data-cracknostu-vault", "style");
        styleElement.textContent = chunks.join("\n\n");
        head.appendChild(styleElement);
      }

      return chunks.length;
    }

    /* ---------- Görseller ---------- */

    var IMAGE_SELECTOR = "img, video[poster], input[type=image]";

    /** Kopyadaki görselin gerçek kaynağını bulur (canlı öğe ile eşleştirilir). */
    function candidateSource(element, live) {
      var lazyAttributes = ["data-src", "data-lazy-src", "data-original", "data-echo", "data-url"];
      for (var i = 0; i < lazyAttributes.length; i += 1) {
        var lazy = element.getAttribute(lazyAttributes[i]) || (live && live.getAttribute(lazyAttributes[i]));
        if (lazy && lazy.indexOf("data:") !== 0) return lazy;
      }
      if (live && live.currentSrc) return live.currentSrc;
      return element.getAttribute("src") || "";
    }

    async function rewriteImages(root, label, liveImages) {
      if (!root) return;
      report(label || "Görseller indiriliyor…");

      var images = Array.prototype.slice.call(root.querySelectorAll(IMAGE_SELECTOR));

      for (var i = 0; i < images.length; i += 1) {
        var element = images[i];
        var live = liveImages ? liveImages[i] : null;
        var source =
          element.tagName === "VIDEO"
            ? element.getAttribute("poster") || ""
            : element.tagName === "INPUT"
              ? element.getAttribute("src") || ""
              : candidateSource(element, live);

        if (!source) continue;
        if (source.indexOf("data:") === 0) continue;

        var resolved = absoluteUrl(source, document.baseURI);
        if (!resolved) continue;

        var uri = await inlineAsset(resolved);
        if (!uri) continue;

        if (element.tagName === "VIDEO") element.setAttribute("poster", uri);
        else {
          element.setAttribute("src", uri);
          element.removeAttribute("srcset");
          element.removeAttribute("sizes");
          element.removeAttribute("loading");
        }
        if (element.hasAttribute("data-src")) element.setAttribute("data-src", uri);
      }

      /* <picture>/<source> — kaynak listesini tek görsele indir */
      var sources = Array.prototype.slice.call(root.querySelectorAll("source[srcset], source[src]"));
      for (var s = 0; s < sources.length; s += 1) {
        var node = sources[s];
        if (node.closest("video, audio")) {
          node.remove();
          continue;
        }
        var srcset = node.getAttribute("srcset") || node.getAttribute("src") || "";
        var first = srcset.split(",")[0].trim().split(/\s+/)[0];
        var sourceUrl = absoluteUrl(first, document.baseURI);
        if (!sourceUrl) {
          node.remove();
          continue;
        }
        var sourceUri = await inlineAsset(sourceUrl);
        if (!sourceUri) node.remove();
        else {
          node.setAttribute("srcset", sourceUri);
          node.removeAttribute("sizes");
        }
      }

      /* Satır içi style="background-image:url(...)" */
      var styled = Array.prototype.slice.call(root.querySelectorAll('[style*="url("]'));
      for (var t = 0; t < styled.length; t += 1) {
        var inline = styled[t].getAttribute("style") || "";
        var replaced = await inlineCssUrls(inline, document.baseURI);
        if (replaced !== inline) styled[t].setAttribute("style", replaced);
      }

      /* Gölge köklerindeki içerik */
      var templates = Array.prototype.slice.call(root.querySelectorAll("template[shadowrootmode]"));
      for (var k = 0; k < templates.length; k += 1) {
        await rewriteImages(templates[k].content, "Gölge DOM görselleri…");
      }
    }

    /* ---------- Gölge DOM ---------- */

    function captureShadowRoots(documentClone) {
      var liveHosts = [];
      var cloneHosts = [];

      (function walk(live, clone) {
        if (live.shadowRoot) {
          liveHosts.push(live);
          cloneHosts.push(clone);
        }
        var liveChildren = live.children || [];
        var cloneChildren = clone.children || [];
        for (var i = 0; i < liveChildren.length && i < cloneChildren.length; i += 1) {
          walk(liveChildren[i], cloneChildren[i]);
        }
      })(document.documentElement, documentClone.documentElement);

      for (var i = 0; i < liveHosts.length; i += 1) {
        try {
          var shadow = liveHosts[i].shadowRoot;
          if (!shadow) continue;

          var template = documentClone.createElement("template");
          template.setAttribute("shadowrootmode", "open");
          template.setAttribute("data-cracknostu-vault", "shadow");

          /* ShadowRoot klonlanamaz (cloneNode NotSupportedError verir);
             bu yüzden çocuk düğümler tek tek klonlanır. */
          for (var node = shadow.firstChild; node; node = node.nextSibling) {
            template.content.appendChild(node.cloneNode(true));
          }

          cloneHosts[i].insertBefore(template, cloneHosts[i].firstChild);
        } catch (error) {
          /* kapalı gölge kökü — yoksay */
        }
      }

      return liveHosts.length;
    }

    /* ---------- Ana akış ---------- */

    return (async function run() {
      report("Sayfa kopyalanıyor…");

      var documentClone = document.cloneNode(true);

      /* Gölge kökler, kopya üzerinde başka bir değişiklik yapılmadan önce
         (aynı sıra numaralarıyla eşleştirilerek) alınır. */
      var shadowCount = captureShadowRoots(documentClone);

      /* Yerel arşivde anlamsız/uymayan etiketleri kaldır */
      [
        "script",
        'link[rel="preload"]',
        'link[rel="prefetch"]',
        'link[rel="preconnect"]',
        'link[rel="dns-prefetch"]',
        'link[rel="manifest"]',
        'link[rel="modulepreload"]',
        'meta[http-equiv="Content-Security-Policy"]',
        'meta[http-equiv="refresh"]',
        "base"
      ].forEach(function (selector) {
        var found = documentClone.querySelectorAll(selector);
        for (var i = 0; i < found.length; i += 1) found[i].remove();
      });

      /* iframe'ler çevrimdışı çalışmaz — boşalt */
      var frames = documentClone.querySelectorAll("iframe");
      for (var f = 0; f < frames.length; f += 1) frames[f].removeAttribute("src");

      var liveImages = Array.prototype.slice.call(document.querySelectorAll(IMAGE_SELECTOR));
      var styleCount = await collectStyles(documentClone);
      await rewriteImages(documentClone, null, liveImages);

      var html = documentClone.documentElement
        ? "<!DOCTYPE html>\n" + documentClone.documentElement.outerHTML
        : "";

      report("Arşiv paketleniyor…");

      return JSON.stringify({
        ok: true,
        html: html,
        title: document.title || location.hostname || "Kaydedilen sayfa",
        url: location.href,
        capturedAt: new Date().toISOString(),
        styles: styleCount,
        shadows: shadowCount,
        inlined: inlined,
        failed: failed,
        misses: misses,
        missedSheets: missedSheets
      });
    })();
  }

  /** UTF-8 metni base64'e çevirir (Rust parça parça okur). */
  function encodeBase64(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    var step = 0x8000;
    for (var offset = 0; offset < bytes.length; offset += step) {
      binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + step));
    }
    return btoa(binary);
  }

  window.__cnVaultCapture = capture;
  window.__cnVaultEncodeBase64 = encodeBase64;
  window.__cnVaultProgress = null;
  } catch (error) {
    /* Yakalama hatası sayfayı etkilemez */
  }
})();
