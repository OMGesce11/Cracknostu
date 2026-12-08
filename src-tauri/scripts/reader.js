/**
 * Cracknostu — Temiz okuma çıkarıcısı (sayfa bağlamı).
 *
 * Sayfadaki menüleri, reklamları, yan sütunları, yorumları ve "abone ol"
 * katmanlarını atlar; yalnızca ana metni başlık/paragraf/liste/alıntı
 * bloklarına ayırır. Sonuç JSON olarak Rust'a, oradan da arayüze gider ve
 * orada sade bir PDF'e dönüştürülür.
 *
 * Harici bağımlılık yok; "readability" yaklaşımının küçük bir uyarlamasıdır.
 */
(() => {

  /*
   * Sayfa güvenliği: gövdenin tamamı tek bir `try/catch` içinde.
   * Tek bir betik hatası bile sitenin kendi JavaScript'ini (ve video
   * oynatıcısını) durdurmaz; konsola hata basılmaz.
   */
  try {
  if (window.__cnReader) return;

  /** Reklam, menü, pop-up gibi gürültülü sınıf/kimlik parçaları. */
  const JUNK_RE =
    /(^|[\s_-])(ad|ads|adv|adslot|advert|adsense|banner|sponsor|promo|promoted|popup|modal|overlay|newsletter|subscribe|signup|paywall|cookie|consent|gdpr|social|share|sharing|sidebar|aside|nav|navbar|navigation|menu|megamenu|footer|header|comments?|related|recommend(ed|ation)?s?|widget|toolbar|breadcrumbs?|outbrain|taboola|sticky|toast|skip-link)([\s_-]|$)/i;

  /** Hiç içerik taşımayan etiketler. */
  const SKIP_TAGS = new Set([
    "script", "style", "noscript", "iframe", "svg", "canvas", "form", "button", "select",
    "option", "input", "textarea", "template", "nav", "aside", "footer", "header", "menu",
    "dialog", "video", "audio", "object", "embed", "map", "nav",
  ]);

  /** Doğrudan blok olarak alınan etiketler. */
  const HEADING_TAGS = { h1: "h1", h2: "h2", h3: "h3", h4: "h3" };

  function normalize(text) {
    return String(text || "")
      .replace(/\u00a0/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\s*\n\s*/g, " ")
      .trim();
  }

  function isJunk(element) {
    if (!element || element.nodeType !== 1) return true;
    const tag = element.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag)) return true;
    if (element.getAttribute("aria-hidden") === "true") return true;
    if (element.hasAttribute("hidden")) return true;

    const signature = `${element.id || ""} ${typeof element.className === "string" ? element.className : ""}`;
    if (signature.trim() && JUNK_RE.test(signature)) return true;

    // Gizli öğeler
    try {
      const style = window.getComputedStyle(element);
      if (style && (style.display === "none" || style.visibility === "hidden")) return true;
    } catch (_) {
      /* yoksay */
    }

    return false;
  }

  function ownText(element) {
    return normalize(element.innerText || element.textContent || "");
  }

  /** Bağlantı yoğunluğu yüksek bloklar (menü, ilgili içerik) elenir. */
  function linkDensity(element, textLength) {
    if (textLength <= 0) return 1;
    let linkLength = 0;
    element.querySelectorAll("a").forEach((anchor) => {
      linkLength += normalize(anchor.innerText || anchor.textContent).length;
    });
    return linkLength / textLength;
  }

  /** Aday kutuları puanlar: çok metin iyi, çok bağlantı kötü. */
  function scoreCandidate(element) {
    const paragraphs = element.querySelectorAll("p");
    let textLength = 0;
    paragraphs.forEach((paragraph) => {
      textLength += normalize(paragraph.textContent).length;
    });
    if (textLength === 0) {
      const text = ownText(element);
      textLength = Math.min(text.length, 4000) * 0.5;
    }
    if (textLength < 80) return 0;

    const density = linkDensity(element, textLength);
    const tag = element.tagName.toLowerCase();
    const bonus = tag === "article" ? 1.45 : tag === "main" ? 1.25 : element.getAttribute("role") === "main" ? 1.2 : 1;
    return textLength * Math.max(0.08, 1 - density) * bonus;
  }

  function pickRoot() {
    const selectors = ["article", "main", "[role=main]", "section", "div"];
    let best = null;
    let bestScore = 0;

    for (const selector of selectors) {
      const nodes = document.querySelectorAll(selector);
      const limit = Math.min(nodes.length, 220);
      for (let index = 0; index < limit; index += 1) {
        const node = nodes[index];
        if (isJunk(node)) continue;
        const score = scoreCandidate(node);
        if (score > bestScore) {
          bestScore = score;
          best = node;
        }
      }
      if (best && bestScore > 600) break;
    }

    return best || document.body;
  }

  function collectBlocks(root) {
    const blocks = [];
    const seen = new Set();
    let guard = 0;

    const push = (kind, text) => {
      const value = normalize(text);
      if (kind === "p" || kind === "li" || kind === "quote" || kind === "caption") {
        if (value.length < 2) return;
      } else if (!value) {
        return;
      }
      const key = `${kind}:${value.slice(0, 120)}`;
      if (seen.has(key)) return;
      seen.add(key);
      blocks.push({ kind, text: value.slice(0, 6000) });
    };

    const walk = (node) => {
      if (!node || guard > 6000 || blocks.length > 420) return;
      guard += 1;

      for (const child of Array.from(node.children || [])) {
        if (isJunk(child)) continue;
        const tag = child.tagName.toLowerCase();

        if (HEADING_TAGS[tag]) {
          push(HEADING_TAGS[tag], ownText(child));
          continue;
        }
        if (tag === "p") {
          push("p", ownText(child));
          continue;
        }
        if (tag === "blockquote") {
          push("quote", ownText(child));
          continue;
        }
        if (tag === "pre") {
          push("code", ownText(child).slice(0, 3000));
          continue;
        }
        if (tag === "li") {
          push("li", ownText(child));
          continue;
        }
        if (tag === "figcaption") {
          push("caption", ownText(child));
          continue;
        }
        if (tag === "figure") {
          const caption = child.querySelector("figcaption");
          if (caption) push("caption", ownText(caption));
          continue;
        }
        if (tag === "img") continue;

        walk(child);
      }
    };

    walk(root);
    return blocks;
  }

  function cleanTitle(root) {
    const heading = root ? root.querySelector("h1") : null;
    const fromHeading = heading ? normalize(heading.innerText || heading.textContent) : "";
    const raw = normalize(document.title || "");
    const title = fromHeading.length >= 12 ? fromHeading : raw || fromHeading;

    // "Başlık | Site Adı" ekini at.
    return title
      .replace(/\s+[|·—–-]\s+[^|·—–-]{2,28}$/, "")
      .trim()
      .slice(0, 220);
  }

  function bylineOf() {
    const selectors = [
      "[rel=author]",
      "[itemprop=author]",
      "[class*=author]",
      "[class*=byline]",
      "[class*=writer]",
    ];
    for (const selector of selectors) {
      const node = document.querySelector(selector);
      const text = node ? normalize(node.innerText || node.textContent) : "";
      if (text && text.length > 1 && text.length < 90) return text;
    }
    const meta = document.querySelector('meta[name="author"]');
    return meta ? normalize(meta.getAttribute("content")) : "";
  }

  function extract() {
    try {
      const root = pickRoot();
      const blocks = collectBlocks(root);
      const textLength = blocks.reduce((total, block) => total + block.text.length, 0);
      const host = location.hostname.replace(/^www\./, "");

      return {
        ok: blocks.length > 0,
        title: cleanTitle(root),
        site: host,
        byline: bylineOf(),
        url: location.href,
        lang: document.documentElement.lang || "tr",
        blocks,
        chars: textLength,
        readingMinutes: Math.max(1, Math.round(textLength / 900)),
        savedAt: new Date().toISOString(),
      };
    } catch (error) {
      return {
        ok: false,
        title: document.title || "",
        site: location.hostname,
        url: location.href,
        blocks: [],
        chars: 0,
        error: String(error && error.message ? error.message : error),
      };
    }
  }

  window.__cnReader = { extract };
  } catch (error) {
    /* Okuma hatası sayfanın kendi betiklerini durdurmaz */
  }
})();
