/*
 * Ortak oturum imleç katmanı — sayfa bağlamında çalışır.
 *
 * Alt webview'ler yerel katman olarak arayüzün ÜSTÜNDE çizildiği için, başka
 * bir arkadaşın fare imleci yalnızca kabukta (ana webview) çizilseydi açık
 * sayfanın altında kalırdı. Bu betik her sekme sayfasına enjekte edilir ve
 * imleçleri **sayfanın kendi içinde** gösterir.
 *
 *  • Katman `position: fixed`, `pointer-events: none`, çok yüksek `z-index`:
 *    sayfa tıklamalarını engellemez, kendi düğmelerini kilitlemez.
 *  • Gelen veriler Rust tarafından `window.__cnCursors.bulk([...])` ile itilir.
 *  • İmleçler 3 saniye güncellenmezse solar; `clear()` hepsini siler.
 *  • Idempotent: betik iki kez çalışsa da tek katman oluşur.
 */
(() => {

  /*
   * Sayfa güvenliği: gövdenin tamamı tek bir `try/catch` içinde.
   * Tek bir betik hatası bile sitenin kendi JavaScript'ini (ve video
   * oynatıcısını) durdurmaz; konsola hata basılmaz.
   */
  try {
  const KEY = "__cnCursors";
  if (window[KEY] && typeof window[KEY].bulk === "function") return;

  /**
   * DOM işlerini ilk çizimden **sonra** çalıştırır (requestIdleCallback →
   * DOMContentLoaded → setTimeout). İmleç katmanı sayfa açılışını bekletmez.
   */
  const later = (fn) => {
    const run = () => {
      try {
        fn();
      } catch (_) {
        /* iş sayfayı etkilemez */
      }
    };
    try {
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(run, { timeout: 900 });
        return;
      }
    } catch (_) {}
    try {
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", run, { once: true });
        return;
      }
    } catch (_) {}
    setTimeout(run, 0);
  };

  const LAYER_ID = "__cn_cursor_layer";
  const STALE_MS = 3000;
  /** @type {Map<string, {el: HTMLDivElement, arrow: SVGPathElement, label: HTMLSpanElement, at: number, x: number, y: number}>} */
  const cursors = new Map();
  let layer = null;
  let cleaner = null;
  let tracking = false;
  let lastPointer = null;
  const trackPointer = (event) => {
    if (!event.isTrusted) return;
    lastPointer = { x: event.clientX / (window.innerWidth || 1), y: event.clientY / (window.innerHeight || 1), at: Date.now() };
  };
  const startTracking = () => {
    if (tracking) return;
    tracking = true;
    window.addEventListener("pointermove", trackPointer, { passive: true });
  };

  const buildLayer = () => {
    const element = document.createElement("div");
    element.id = LAYER_ID;
    element.setAttribute("aria-hidden", "true");
    element.style.cssText = [
      "position:fixed",
      "inset:0",
      "pointer-events:none",
      "z-index:2147483647",
      "overflow:hidden",
      "contain:layout style",
      "margin:0",
      "padding:0",
      "border:0",
      "background:transparent",
    ].join(";");
    return element;
  };

  const mount = () => {
    const host = document.body || document.documentElement;
    if (!host) return null;
    if (!layer || !layer.isConnected) {
      layer = buildLayer();
      host.appendChild(layer);
    }
    return layer;
  };

  const safeText = (value) => String(value ?? "").slice(0, 24);
  const safeColor = (value) => (/^#[0-9a-f]{3,8}$/i.test(value) ? value : "#1f5ea8");

  const ensure = (id, name, color) => {
    const existing = cursors.get(id);
    if (existing) {
      existing.label.textContent = safeText(name) || "Misafir";
      existing.arrow.setAttribute("fill", safeColor(color));
      existing.label.style.background = safeColor(color);
      return existing;
    }

    const node = document.createElement("div");
    node.dataset.cnCursor = id;
    node.style.cssText = [
      "position:absolute",
      "left:0",
      "top:0",
      "transform:translate3d(-100px,-100px,0)",
      "will-change:transform",
      "transition:transform 40ms linear",
      "display:flex",
      "align-items:flex-start",
      "gap:2px",
      "font:600 11px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif",
      "white-space:nowrap",
    ].join(";");

    // Ok işareti (SVG): ucu tam imleç konumunda.
    const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    arrow.setAttribute("width", "16");
    arrow.setAttribute("height", "22");
    arrow.setAttribute("viewBox", "0 0 16 22");
    arrow.style.cssText = "flex:0 0 auto;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25))";

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M1 1 L1 18 L5.2 13.9 L8.2 20.4 L11.2 19 L8.2 12.6 L14 12.6 Z");
    path.setAttribute("fill", safeColor(color));
    path.setAttribute("stroke", "#ffffff");
    path.setAttribute("stroke-width", "1.2");
    path.setAttribute("stroke-linejoin", "round");
    arrow.appendChild(path);

    const label = document.createElement("span");
    label.textContent = safeText(name) || "Misafir";
    label.style.cssText = [
      "margin-top:14px",
      "margin-left:-2px",
      "padding:2px 6px",
      "border-radius:999px",
      "color:#fff",
      "background:" + safeColor(color),
      "box-shadow:0 1px 3px rgba(0,0,0,.25)",
      "max-width:160px",
      "overflow:hidden",
      "text-overflow:ellipsis",
    ].join(";");

    node.appendChild(arrow);
    node.appendChild(label);
    mount()?.appendChild(node);

    const entry = { el: node, arrow: path, label, at: Date.now(), x: 0, y: 0 };
    cursors.set(id, entry);
    return entry;
  };

  const place = (entry, x, y) => {
    const width = window.innerWidth || document.documentElement.clientWidth || 0;
    const height = window.innerHeight || document.documentElement.clientHeight || 0;
    const px = Math.max(0, Math.min(1, Number(x) || 0)) * width;
    const py = Math.max(0, Math.min(1, Number(y) || 0)) * height;
    entry.x = px;
    entry.y = py;
    entry.at = Date.now();
    entry.el.style.transform = "translate3d(" + px + "px," + py + "px,0)";
  };

  const remove = (id) => {
    const entry = cursors.get(id);
    if (!entry) return;
    entry.el.remove();
    cursors.delete(id);
  };

  const sweep = () => {
    const now = Date.now();
    for (const [id, entry] of cursors) {
      if (now - entry.at > STALE_MS) remove(id);
    }
  };

  window[KEY] = {
    /** @param {string} id @param {string} name @param {string} color @param {number} x @param {number} y */
    push(id, name, color, x, y) {
      const entry = ensure(String(id), name, color);
      if (entry) place(entry, x, y);
    },
    /** @param {Array<{id:string,name:string,color:string,x:number,y:number}>} list */
    bulk(list) {
      if (!Array.isArray(list)) return;
      startTracking();
      const seen = new Set();
      for (const item of list) {
        if (!item || item.id == null) continue;
        const id = String(item.id);
        seen.add(id);
        const entry = ensure(id, item.name, item.color);
        if (entry) place(entry, item.x, item.y);
      }
      // Listede olmayan imleçler kaldırılır (ayrılan katılımcı).
      for (const id of Array.from(cursors.keys())) {
        if (!seen.has(id)) remove(id);
      }
    },
    remove,
    clear() {
      for (const id of Array.from(cursors.keys())) remove(id);
      window.removeEventListener("pointermove", trackPointer);
      tracking = false;
      lastPointer = null;
    },
    position() { return lastPointer; },
    /**
     * Uzaktan kontrol: konuğun tıklama/kaydırma eylemini sayfada uygular.
     *
     * Yalnızca oda sahibi "Ortak Kullanım" iznini açtığında Rust tarafından
     * çağrılır. Üretilen olaylar `isTrusted: false` olduğu için site
     * betikleri çalışır; tarayıcı düzeyinde gezinme (yeni sekme açma vb.)
     * yapılmaz.
     */
    action(kind, x, y, dy) {
      const width = window.innerWidth || document.documentElement.clientWidth || 0;
      const height = window.innerHeight || document.documentElement.clientHeight || 0;
      if (kind === "scroll") {
        const amount = Math.max(-4000, Math.min(4000, Number(dy) || 0));
        window.scrollBy(0, amount);
        return;
      }
      const px = Math.max(0, Math.min(1, Number(x) || 0)) * width;
      const py = Math.max(0, Math.min(1, Number(y) || 0)) * height;
      const target = document.elementFromPoint(px, py);
      if (!target) return;
      const options = {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: px,
        clientY: py,
        view: window,
      };
      if (kind === "click") {
        target.dispatchEvent(new MouseEvent("mousedown", options));
        target.dispatchEvent(new MouseEvent("mouseup", options));
        target.dispatchEvent(new MouseEvent("click", options));
      } else {
        target.dispatchEvent(new MouseEvent("mousemove", options));
      }
    },
    count() {
      return cursors.size;
    },
  };

  // Katman, gözlemci ve zamanlayıcı **boşta** kurulur: ilk çizim beklemez.
  later(() => {
    mount();
    document.addEventListener("DOMContentLoaded", mount, { once: false });
    // SPA'lar `body`'yi değiştirebilir: katmanı geri koy.
    try {
      new MutationObserver(() => {
        if (layer && !layer.isConnected) mount();
      }).observe(document.documentElement, { childList: true });
    } catch (_) {
      /* gözlemci kurulamazsa zararsız */
    }
    cleaner = window.setInterval(sweep, 1000);
    window.addEventListener("pagehide", () => window.clearInterval(cleaner));
  });
  } catch (error) {
    /* İmleç katmanı hatası sayfayı etkilemez */
  }
})();
