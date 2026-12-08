/**
 * Cracknostu — Sayfa içinde bul (sayfa bağlamı).
 *
 * Her sekme belgesine enjekte edilir; **arama başlatılmadıkça sayfaya hiç
 * dokunmaz** (stil, vurgu ve olay dinleyicisi yalnızca `start()` ile kurulur,
 * `stop()` hepsini geri alır).
 *
 * Eşleşmeler metin düğümleri üzerinde gezer; sayfanın kendi DOM yapısı
 * değiştirilmez: her düğüm `Range` ile sarılır ve `highlight` kaydı tutulur.
 */
(() => {

  /*
   * Sayfa güvenliği: gövdenin tamamı tek bir `try/catch` içinde.
   * Tek bir betik hatası bile sitenin kendi JavaScript'ini (ve video
   * oynatıcısını) durdurmaz; konsola hata basılmaz.
   */
  try {
  if (window.__cnFind) return;

  const STYLE_ID = "__cn_find_style";
  const HIT_CLASS = "__cn_find_hit";
  const ACTIVE_CLASS = "__cn_find_active";

  /** @type {{ query: string, hits: Range[], index: number }} */
  const state = { query: "", hits: [], index: 0 };
  let overlay = null;

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      `::highlight(${HIT_CLASS}) { background-color: rgba(158, 197, 236, 0.65); color: #0f2942; }`,
      `::highlight(${ACTIVE_CLASS}) { background-color: #3f7fbf; color: #edf5fd; }`,
      ".__cn_find_dot { outline: 1px dashed rgba(63, 127, 191, 0.65) !important; outline-offset: 1px !important; }",
    ].join("\n");
    (document.head || document.documentElement).appendChild(style);
  }

  function clearHits() {
    // CSS Custom Highlight API destekleniyorsa kayıtları bırak.
    try {
      if (window.CSS && CSS.highlights) {
        CSS.highlights.delete(HIT_CLASS);
        CSS.highlights.delete(ACTIVE_CLASS);
      }
    } catch {
      /* yoksay */
    }
    state.hits = [];
    state.index = 0;
  }

  function textNodes(root) {
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.tagName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "TEXTAREA") {
          return NodeFilter.FILTER_REJECT;
        }
        if (parent.closest("#__cn_find_bar")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let current = walker.nextNode();
    while (current) {
      nodes.push(current);
      current = walker.nextNode();
    }
    return nodes;
  }

  function collect(query) {
    const needle = query.toLocaleLowerCase("tr");
    const hits = [];
    if (!needle) return hits;

    for (const node of textNodes(document.body)) {
      const haystack = String(node.nodeValue).toLocaleLowerCase("tr");
      let from = 0;
      while (from <= haystack.length) {
        const at = haystack.indexOf(needle, from);
        if (at < 0) break;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + needle.length);
        hits.push(range);
        from = at + needle.length;
        if (hits.length > 4000) return hits;
      }
    }
    return hits;
  }

  function applyHighlights() {
    if (!(window.CSS && CSS.highlights && typeof Highlight === "function")) return;
    const all = new Highlight(...state.hits);
    CSS.highlights.set(HIT_CLASS, all);
    const active = state.hits[state.index];
    if (active) CSS.highlights.set(ACTIVE_CLASS, new Highlight(active));
  }

  function focusHit() {
    const range = state.hits[state.index];
    if (!range) return;
    const element =
      range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    if (element && typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  function result() {
    return JSON.stringify({
      matches: state.hits.length,
      index: state.hits.length ? state.index + 1 : 0,
      active: Boolean(state.query),
    });
  }

  function start(query) {
    ensureStyle();
    clearHits();
    state.query = String(query || "");
    if (!state.query) return result();

    state.hits = collect(state.query);
    state.index = 0;
    applyHighlights();
    focusHit();
    return result();
  }

  function step(backward) {
    if (!state.hits.length) return result();
    const delta = backward ? -1 : 1;
    state.index = (state.index + delta + state.hits.length) % state.hits.length;
    applyHighlights();
    focusHit();
    return result();
  }

  function stop() {
    state.query = "";
    clearHits();
    try {
      if (window.CSS && CSS.highlights) {
        CSS.highlights.clear();
      }
    } catch {
      /* yoksay */
    }
    const style = document.getElementById(STYLE_ID);
    if (style) style.remove();
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
  }

  window.__cnFind = {
    start,
    step,
    stop,
    status: result,
    /** Testler için: vurgu API'si yoksa da eşleşme sayısı doğru mu? */
    count: (query) => collect(String(query || "")).length,
  };
  } catch (error) {
    /* Bul hatası sayfanın kendi betiklerini durdurmaz */
  }
})();
