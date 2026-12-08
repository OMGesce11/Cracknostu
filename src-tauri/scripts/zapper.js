/**
 * Cracknostu — Element Zapper (sayfa bağlamı).
 *
 * Sekme webview'ine doküman başında enjekte edilir. Kullanıcı araç
 * çubuğundan zapper'ı açtığında sayfa "seçim moduna" girer:
 *
 *   • farenin altındaki kutu ince açık mavi bir çerçeveyle vurgulanır,
 *   • tıklanan kutu DOM'dan kaldırılır ve seçicisi kaydedilmek üzere
 *     `picks` kuyruğuna eklenir,
 *   • `apply(rules)` ile daha önce kaydedilmiş seçiciler her ziyarette
 *     otomatik gizlenir.
 *
 * Sayfada Tauri IPC'si yok; bu yüzden durum `status()` ile dışarı verilir ve
 * Rust tarafı bu betiği `eval_with_callback` ile yoklar.
 */
(() => {

  /*
   * Sayfa güvenliği: gövdenin tamamı tek bir `try/catch` içinde.
   * Tek bir betik hatası bile sitenin kendi JavaScript'ini (ve video
   * oynatıcısını) durdurmaz; konsola hata basılmaz.
   */
  try {
  if (window.__cnZapper) return;

  const STYLE_ID = "__cn_zapper_style";
  const HUD_ID = "__cn_zapper_hud";
  const OUTLINE = "rgba(158, 197, 236, 0.95)";
  const INK = "#0F2942";

  let armed = false;
  let hovered = null;
  let picks = [];
  let rules = [];

  /* ---------- Stil ---------- */
  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "[data-cn-zap-hover] {",
      `  outline: 2px solid ${OUTLINE} !important;`,
      "  outline-offset: -2px !important;",
      // Kutu içeriğini boyamayız (koyu bantlarda metin kaybolurdu); dışa
      // doğru yumuşak bir hâle çerçeveyi her zeminde görünür kılar.
      "  box-shadow: 0 0 0 6px rgba(158, 197, 236, 0.22) !important;",
      "  cursor: crosshair !important;",
      "}",
      "html[data-cn-zap-armed], html[data-cn-zap-armed] * { cursor: crosshair !important; }",
      "[data-cn-zapped] { display: none !important; }",
      `#${HUD_ID} {`,
      "  position: fixed; top: 12px; left: 50%; transform: translateX(-50%);",
      "  z-index: 2147483647; display: flex; align-items: center; gap: 8px;",
      "  padding: 7px 14px; border-radius: 999px;",
      "  background: #DDF0FF; color: " + INK + ";",
      "  font: 500 12px/1.2 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;",
      "  box-shadow: 0 10px 26px -14px rgba(11, 32, 51, 0.7);",
      "  pointer-events: none; user-select: none;",
      "}",
      `#${HUD_ID} b { font-weight: 600; }`,
      `#${HUD_ID} span { color: rgba(15, 41, 66, 0.62); }`,
    ].join("\n");
    (document.head || document.documentElement).appendChild(style);
  }

  function showHud(text, hint) {
    ensureStyle();
    let hud = document.getElementById(HUD_ID);
    if (!hud) {
      hud = document.createElement("div");
      hud.id = HUD_ID;
      document.documentElement.appendChild(hud);
    }
    hud.textContent = "";
    const strong = document.createElement("b");
    strong.textContent = text;
    hud.appendChild(strong);
    if (hint) {
      const span = document.createElement("span");
      span.textContent = hint;
      hud.appendChild(span);
    }
  }

  function hideHud() {
    document.getElementById(HUD_ID)?.remove();
  }

  /* ---------- Seçici üretimi ---------- */
  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }

  function selectorFor(element) {
    if (!element || element.nodeType !== 1) return "";
    if (element.id) return `#${cssEscape(element.id)}`;

    const parts = [];
    let node = element;
    let depth = 0;

    while (node && node.nodeType === 1 && depth < 6) {
      const tag = node.tagName.toLowerCase();
      if (tag === "html" || tag === "body") {
        parts.unshift(tag);
        break;
      }

      if (node.id && depth > 0) {
        parts.unshift(`#${cssEscape(node.id)}`);
        break;
      }

      let part = tag;
      const classes = Array.from(node.classList || [])
        .filter((name) => !/^__cn/.test(name) && name.length < 40)
        .slice(0, 2);
      if (classes.length > 0) {
        part += "." + classes.map(cssEscape).join(".");
      } else if (node.parentElement) {
        const sameTag = Array.from(node.parentElement.children).filter(
          (child) => child.tagName === node.tagName,
        );
        if (sameTag.length > 1) part += `:nth-of-type(${sameTag.indexOf(node) + 1})`;
      }

      parts.unshift(part);
      node = node.parentElement;
      depth += 1;
    }

    return parts.join(" > ");
  }

  function labelFor(element) {
    const raw =
      element.getAttribute("aria-label") ||
      element.getAttribute("data-testid") ||
      element.className ||
      element.tagName;
    return String(raw).replace(/\s+/g, " ").trim().slice(0, 68);
  }

  /* ---------- Kutu seçimi ---------- */

  /** Satır içi (inline) etiketler: fare bunların üzerindeyken kapsayıcı seçilir. */
  const INLINE_TAGS = new Set([
    "span", "strong", "b", "em", "i", "a", "small", "label", "img", "svg", "path",
    "code", "u", "mark", "time", "cite", "abbr", "sup", "sub", "br",
  ]);

  /** Metnin parçası olan kapsayıcılar: bunların içinde tek tek öğe seçilebilir. */
  const TEXT_CONTAINERS = new Set([
    "p", "li", "blockquote", "td", "th", "figcaption", "h1", "h2", "h3", "h4", "h5", "h6",
    "pre", "code", "caption", "dd", "dt", "a",
  ]);

  /**
   * Farenin altındaki "kutu"yu belirler.
   *
   * Bir başlık metninin (`<strong>`) üzerine gelindiğinde kullanıcı aslında
   * çerez bandını hedefliyordur; bu yüzden satır içi öğeler, metin parçası
   * olmayan en yakın bloğa kadar yukarı taşınır.
   */
  function pickBox(element) {
    let node = element;

    for (let step = 0; step < 4 && node && node.parentElement; step += 1) {
      const tag = node.tagName.toLowerCase();
      let display = "";
      try {
        display = window.getComputedStyle(node).display || "";
      } catch (_) {
        display = "";
      }

      const inline = INLINE_TAGS.has(tag) || display.indexOf("inline") === 0;
      if (!inline) return node;

      const parent = node.parentElement;
      if (!parent || parent === document.body || parent === document.documentElement) return node;
      if (TEXT_CONTAINERS.has(parent.tagName.toLowerCase())) return node;

      node = parent;
    }

    return node || element;
  }

  /* ---------- Vurgulama ---------- */
  function clearHighlight() {
    if (!hovered) return;
    try {
      hovered.removeAttribute("data-cn-zap-hover");
    } catch (_) {
      /* yoksay */
    }
    hovered = null;
  }

  function highlight(element) {
    if (element === hovered) return;
    clearHighlight();
    if (!element || element === document.body || element === document.documentElement) return;
    hovered = element;
    element.setAttribute("data-cn-zap-hover", "");
  }

  /* ---------- Olaylar ---------- */
  function onMove(event) {
    if (!armed) return;
    const target = event.target;
    if (!target || target.nodeType !== 1) return;
    if (target.id === HUD_ID) return;
    highlight(pickBox(target));
  }

  function onClick(event) {
    if (!armed) return;
    const hit = event.target;
    if (!hit || hit.nodeType !== 1 || hit === document.documentElement) return;
    const target = pickBox(hit);

    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();

    const rect = target.getBoundingClientRect();
    const selector = selectorFor(target);
    const pick = {
      selector,
      label: labelFor(target),
      tag: target.tagName.toLowerCase(),
      height: Math.round(rect.height),
      width: Math.round(rect.width),
    };

    // Kutuyu hemen kaldır; kural kaydedilince sonraki ziyaretlerde de gizlenir.
    try {
      target.setAttribute("data-cn-zapped", "");
      target.style.setProperty("display", "none", "important");
      target.style.setProperty("visibility", "hidden", "important");
    } catch (_) {
      /* yoksay */
    }

    clearHighlight();
    if (selector) picks.push(pick);
    showHud(`${picks.length} kutu kaldırıldı`, "bitirmek için Esc");
  }

  function onKeyDown(event) {
    if (!armed) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      disarm();
    }
  }

  /* ---------- Kayıtlı kurallar ---------- */
  function applyRules(list) {
    rules = Array.isArray(list) ? list.filter((item) => typeof item === "string" && item) : rules;
    if (rules.length === 0) return 0;
    ensureStyle();
    let applied = 0;
    for (const selector of rules) {
      let nodes = [];
      try {
        nodes = Array.from(document.querySelectorAll(selector));
      } catch (_) {
        continue;
      }
      for (const node of nodes) {
        if (node.hasAttribute("data-cn-zapped")) continue;
        node.setAttribute("data-cn-zapped", "");
        applied += 1;
      }
    }
    return applied;
  }

  /* ---------- Genel API ---------- */
  function arm() {
    if (armed) return true;
    armed = true;
    ensureStyle();
    document.documentElement.setAttribute("data-cn-zap-armed", "");
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    showHud("Kutu seç", "tıkla · Esc ile çık");
    return true;
  }

  function disarm() {
    if (!armed && picks.length === 0) {
      hideHud();
      return false;
    }
    armed = false;
    document.documentElement.removeAttribute("data-cn-zap-armed");
    document.removeEventListener("mousemove", onMove, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("keydown", onKeyDown, true);
    clearHighlight();
    hideHud();
    return true;
  }

  function status() {
    return JSON.stringify({
      armed,
      picks,
      rules: rules.length,
    });
  }

  function drain() {
    const collected = picks;
    picks = [];
    return collected;
  }

  window.__cnZapper = {
    arm,
    disarm,
    apply: applyRules,
    status,
    drain,
    get armed() {
      return armed;
    },
  };

  // Yeni belge yüklendiğinde (SPA gezinmeleri dahil) kuralları yeniden uygula.
  // Kurallar **load sonrası** uygulanır: sayfanın ilk çizimi beklemez.
  window.addEventListener("load", () => {
    try {
      if (rules.length > 0) applyRules(rules);
    } catch (error) {
      /* kural uygulanamazsa sayfa yine açılır */
    }
  });
  } catch (error) {
    /* Zapper hatası sayfanın kendi betiklerini durdurmaz */
  }
})();
