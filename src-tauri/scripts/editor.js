/**
 * Cracknostu — Canlı Web Sayfası Düzenleme Stüdyosu (sayfa bağlamı).
 *
 * **Varsayılan olarak tamamen kapalıdır.** Betik her sekme belgesine enjekte
 * edilir ama yalnızca `open()` çağrıldığında araç çubuğunu kurar, olay
 * dinleyicisi ekler ve sayfaya müdahale eder. Normal gezinme hiç etkilenmez.
 *
 * Açıkken:
 *   • `Taşı` modu: tıklanan kutu seçilir, sürüklenerek taşınır, sağ alt
 *     tutamaktan boyutlandırılır, çöp kutusundan (veya Delete ile) silinir.
 *   • `Metin` modu: başlık/paragraf/liste öğeleri `contentEditable` olur.
 *   • Üç renk seçici: arka plan, yazı, bağlantı rengi (canlı).
 *   • `Fotoğraf`: dosyadan (FileReader → dataURL) ya da adresten yeni görsel.
 *   • `Metin ekle`: sayfaya yeni, taşınabilir bir metin kutusu bırakır.
 *   • `Kaydet`: Rust tarafı `export()` belgesini alan adı bazında diske yazar;
 *     sonraki ziyaretlerde `apply()` aynı düzeni geri getirir.
 *   • `Sıfırla`: tüm düzenlemeleri geri alır ve kaydı siler.
 *
 * Sayfada Tauri IPC'si yoktur: “Kaydet”/“Sıfırla” istekleri `status()`
 * yoklamasıyla Rust tarafına taşınır, sonuç `ack()` ile burada gösterilir.
 */
(() => {

  /*
   * Sayfa güvenliği: gövdenin tamamı tek bir `try/catch` içinde.
   * Tek bir betik hatası bile sitenin kendi JavaScript'ini (ve video
   * oynatıcısını) durdurmaz; konsola hata basılmaz.
   */
  try {
  if (window.__cnEditor) return;

  const INK = "#0F2942";
  const SOFT = "rgba(15, 41, 66, 0.62)";
  const FRAME = "rgba(158, 197, 236, 0.95)";
  const BAR_ID = "__cn_editor_bar";
  const STYLE_ID = "__cn_editor_style";
  const FRAME_ID = "__cn_editor_frame";

  const state = {
    active: false,
    mode: "move",
    root: { background: "", color: "", link: "" },
    /** el -> { html?: string, style: {prop: value}, removed?: true } */
    touched: new Map(),
    /** el -> { html, style } (geri alma için ilk hâl) */
    originals: new Map(),
    inserted: [],
    selected: null,
    drag: null,
    pendingSave: false,
    pendingReset: false,
    message: "",
  };

  /* ----------------------------- yardımcılar ----------------------------- */

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
    return String(value).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }

  /** Kaydetme/geri yükleme için kararlı CSS seçicisi. */
  function selectorFor(element) {
    if (!element || element.nodeType !== 1) return "";
    if (element.id) return `#${cssEscape(element.id)}`;

    const parts = [];
    let node = element;
    let depth = 0;

    while (node && node.nodeType === 1 && depth < 8) {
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
      const parent = node.parentElement;
      if (parent) {
        const tagName = node.tagName;
        const same = Array.prototype.filter.call(parent.children, (child) => child.tagName === tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      node = parent;
      depth += 1;
    }

    return parts.join(" > ");
  }

  function pick(target) {
    if (!target || target.nodeType !== 1) return null;
    if (target.closest && target.closest(`#${BAR_ID}, #${FRAME_ID}`)) return null;
    return target;
  }

  function remember(element) {
    if (state.originals.has(element)) return;
    state.originals.set(element, {
      html: element.innerHTML,
      style: element.getAttribute("style") || "",
      editable: element.getAttribute("contenteditable"),
    });
  }

  function touch(element) {
    remember(element);
    let record = state.touched.get(element);
    if (!record) {
      record = { style: {} };
      state.touched.set(element, record);
    }
    return record;
  }

  function setStyle(element, prop, value) {
    remember(element);
    const record = touch(element);
    element.style.setProperty(prop, value, "important");
    record.style[prop] = value;
  }

  function icon(path, size) {
    return (
      `<svg viewBox="0 0 24 24" width="${size || 13}" height="${size || 13}" fill="none" ` +
      `stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ` +
      `aria-hidden="true" style="display:block">${path}</svg>`
    );
  }

  const ICONS = {
    move: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    text: '<path d="M4 6h16M4 12h10M4 18h7"/>',
    image:
      '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5L5 20"/>',
    addText: '<path d="M4 7h9M4 12h6M4 17h9"/><path d="M17 10v8M13 14h8"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  };

  /* ------------------------------- stil ------------------------------- */

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      `html[data-cn-editing] [contenteditable="true"] {`,
      `  outline: 1px dashed ${FRAME} !important; outline-offset: 2px !important;`,
      `  cursor: text !important; min-width: 12px;`,
      "}",
      `html[data-cn-editing] [contenteditable="true"]:focus {`,
      "  outline: 2px solid #4d8fd6 !important; background: rgba(158, 197, 236, 0.10) !important;",
      "}",
      `html[data-cn-editing][data-cn-mode="move"], html[data-cn-editing][data-cn-mode="move"] body {`,
      "  cursor: default !important;",
      "}",
      `#${FRAME_ID} {`,
      "  position: fixed; z-index: 2147483646; pointer-events: none;",
      `  border: 1.5px solid ${FRAME}; border-radius: 4px;`,
      "  box-shadow: 0 0 0 1px rgba(237,245,253,0.6) inset;",
      "  transition: none;",
      "}",
      `#${FRAME_ID} [data-cn-handle] {`,
      "  position: absolute; pointer-events: auto;",
      "  display: grid; place-items: center; border-radius: 6px;",
      "  background: #DDF0FF; color: " + INK + "; border: 1px solid " + FRAME + ";",
      "  width: 22px; height: 22px; cursor: pointer;",
      "}",
      `#${FRAME_ID} [data-cn-handle="resize"] { right: -11px; bottom: -11px; cursor: nwse-resize; }`,
      `#${FRAME_ID} [data-cn-handle="delete"] { right: -11px; top: -11px; }`,
      `#${BAR_ID} {`,
      "  position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%);",
      "  z-index: 2147483647; display: flex; align-items: center; gap: 6px; flex-wrap: wrap;",
      "  justify-content: center; max-width: calc(100vw - 24px); box-sizing: border-box;",
      "  padding: 6px 8px; border-radius: 14px; background: #DDF0FF; color: " + INK + ";",
      "  font: 500 12px/1.2 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;",
      "  box-shadow: 0 16px 34px -18px rgba(11, 32, 51, 0.85); border: 1px solid rgba(15,41,66,0.12);",
      "  user-select: none;",
      "}",
      `#${BAR_ID} button {`,
      "  all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 5px;",
      "  height: 26px; padding: 0 8px; border-radius: 8px; cursor: pointer;",
      `  font: 500 11.5px/1 ui-sans-serif, system-ui, sans-serif; color: ${INK};`,
      "}",
      `#${BAR_ID} button:hover { background: rgba(15, 41, 66, 0.08); }`,
      `#${BAR_ID} button[data-active="true"] { background: #EDF5FD; box-shadow: 0 0 0 1px rgba(15,41,66,0.15); }`,
      `#${BAR_ID} button[data-primary="true"] { background: ${INK}; color: #DDF0FF; }`,
      `#${BAR_ID} .cn-sep { width: 1px; height: 18px; background: rgba(15, 41, 66, 0.16); margin: 0 2px; }`,
      `#${BAR_ID} .cn-swatch { position: relative; width: 24px; height: 24px; border-radius: 7px; overflow: hidden; cursor: pointer; border: 1px solid rgba(15,41,66,0.2); }`,
      `#${BAR_ID} .cn-swatch input { position: absolute; inset: -6px; width: 40px; height: 40px; border: 0; padding: 0; cursor: pointer; background: transparent; }`,
      `#${BAR_ID} .cn-swatch span { position: absolute; left: 3px; bottom: 2px; font: 600 8px/1 ui-sans-serif, sans-serif; color: ${INK}; pointer-events: none; }`,
      `#${BAR_ID} .cn-note { color: ${SOFT}; font-size: 10.5px; max-width: 220px; }`,
      `[data-cn-added] { z-index: 2147483000; }`,
      `[data-cn-added="text"] { cursor: text; }`,
      `[data-cn-added="image"] { cursor: move; }`,
    ].join("\n");

    (document.head || document.documentElement).appendChild(style);
  }

  /* --------------------------- kök renkler --------------------------- */

  function applyRoot() {
    ensureStyle();
    const { background, color, link } = state.root;
    const rules = [];
    if (background) rules.push(`html, body { background: ${background} !important; }`);
    if (color)
      rules.push(
        `body, body *:not(a):not(a *):not(svg):not(svg *) { color: ${color} !important; }`,
      );
    if (link) rules.push(`a, a *, a:visited { color: ${link} !important; }`);

    let node = document.getElementById(`${STYLE_ID}_root`);
    if (!node) {
      node = document.createElement("style");
      node.id = `${STYLE_ID}_root`;
      (document.head || document.documentElement).appendChild(node);
    }
    node.textContent = rules.join("\n");
  }

  function setRoot(key, value) {
    state.root[key] = value;
    applyRoot();
  }

  /* ------------------------------ araç çubuğu ------------------------------ */

  function bar() {
    return document.getElementById(BAR_ID);
  }

  function button(label, iconPath, onClick, extra) {
    const el = document.createElement("button");
    el.type = "button";
    el.innerHTML = `${icon(iconPath)}<span>${label}</span>`;
    if (extra && extra.active) el.dataset.active = "true";
    if (extra && extra.primary) el.dataset.primary = "true";
    if (extra && extra.title) el.title = extra.title;
    el.addEventListener("pointerdown", (event) => event.stopPropagation(), true);
    el.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    return el;
  }

  function separator() {
    const span = document.createElement("span");
    span.className = "cn-sep";
    return span;
  }

  function swatch(label, key) {
    const wrap = document.createElement("label");
    wrap.className = "cn-swatch";
    wrap.title = label;
    const input = document.createElement("input");
    input.type = "color";
    input.value = state.root[key] || "#9ec5ec";
    input.addEventListener("pointerdown", (event) => event.stopPropagation(), true);
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("input", () => setRoot(key, input.value));
    const text = document.createElement("span");
    text.textContent = label;
    wrap.appendChild(input);
    wrap.appendChild(text);
    return wrap;
  }

  function mountBar() {
    removeBar();
    ensureStyle();

    const el = document.createElement("div");
    el.id = BAR_ID;
    el.setAttribute("role", "toolbar");
    el.setAttribute("aria-label", "Canlı Sayfa Düzenleyici");
    el.addEventListener("pointerdown", (event) => event.stopPropagation(), true);
    el.addEventListener("click", (event) => event.stopPropagation());
    el.addEventListener("keydown", (event) => event.stopPropagation());

    const title = document.createElement("span");
    title.className = "cn-note";
    title.style.fontWeight = "600";
    title.style.color = INK;
    title.textContent = "Canlı Sayfa Düzenleyici";
    el.appendChild(title);
    el.appendChild(separator());

    const moveBtn = button("Taşı", ICONS.move, () => setMode("move"), { active: state.mode === "move" });
    moveBtn.dataset.cnMove = "true";
    const textBtn = button("Metin", ICONS.text, () => setMode("text"), { active: state.mode === "text" });
    textBtn.dataset.cnText = "true";
    el.appendChild(moveBtn);
    el.appendChild(textBtn);
    el.appendChild(separator());

    el.appendChild(swatch("Arka", "background"));
    el.appendChild(swatch("Yazı", "color"));
    el.appendChild(swatch("Link", "link"));
    el.appendChild(separator());

    el.appendChild(button("Fotoğraf", ICONS.image, pickImageFile));
    el.appendChild(button("Adresten", ICONS.image, pickImageUrl));
    el.appendChild(button("Metin ekle", ICONS.addText, insertText));

    const note = document.createElement("span");
    note.className = "cn-note";
    note.dataset.cnNote = "true";
    el.appendChild(separator());
    el.appendChild(
      button("Kaydet", ICONS.save, () => {
        state.pendingSave = true;
        state.message = "Kaydediliyor…";
        renderNote();
      }, { primary: true }),
    );
    el.appendChild(
      button("Sıfırla", ICONS.reset, () => {
        state.pendingReset = true;
        state.message = "Geri alınıyor…";
        renderNote();
      }),
    );
    el.appendChild(button("Kapat", ICONS.close, close));
    el.appendChild(note);

    (document.body || document.documentElement).appendChild(el);
    renderNote();
  }

  function renderNote() {
    const el = bar();
    if (!el) return;
    const note = el.querySelector("[data-cn-note]");
    if (!note) return;
    const count = changeCount();
    note.textContent = state.message || (count ? `${count} değişiklik` : "Değişiklik yok");
  }

  function removeBar() {
    const el = bar();
    if (el) el.remove();
  }

  /* ------------------------------ seçim çerçevesi ------------------------------ */

  function frame() {
    let el = document.getElementById(FRAME_ID);
    if (el) return el;

    el = document.createElement("div");
    el.id = FRAME_ID;
    el.innerHTML =
      `<button data-cn-handle="delete" title="Seçili öğeyi sil">${icon(ICONS.trash, 12)}</button>` +
      `<button data-cn-handle="resize" title="Boyutlandır">${icon(
        '<path d="M21 21 H13 M21 21 V13 M21 21 L13 13"/>',
        12,
      )}</button>`;
    (document.body || document.documentElement).appendChild(el);

    el.querySelector('[data-cn-handle="delete"]').addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      removeSelected();
    });
    el.querySelector('[data-cn-handle="resize"]').addEventListener("pointerdown", startResize);

    return el;
  }

  function syncFrame() {
    const el = state.selected;
    const overlay = frame();
    if (!el || !el.isConnected) {
      overlay.style.display = "none";
      return;
    }
    const rect = el.getBoundingClientRect();
    overlay.style.display = "block";
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
  }

  function select(element) {
    state.selected = element;
    syncFrame();
  }

  function deselect() {
    state.selected = null;
    syncFrame();
  }

  /* ------------------------------- taşıma ------------------------------- */

  function startDrag(event) {
    if (state.mode !== "move" || event.button !== 0) return;
    const target = pick(event.target);
    if (!target) return;

    event.preventDefault();
    event.stopPropagation();

    select(target);

    const computed = window.getComputedStyle(target);
    if (computed.position === "static") setStyle(target, "position", "relative");

    state.drag = {
      kind: "move",
      el: target,
      x: event.clientX,
      y: event.clientY,
      left: parseFloat(target.style.left) || 0,
      top: parseFloat(target.style.top) || 0,
    };
  }

  function startResize(event) {
    const el = state.selected;
    if (!el) return;
    event.preventDefault();
    event.stopPropagation();

    const rect = el.getBoundingClientRect();
    setStyle(el, "box-sizing", "border-box");
    state.drag = {
      kind: "resize",
      el,
      x: event.clientX,
      y: event.clientY,
      width: rect.width,
      height: rect.height,
    };
  }

  function onPointerMove(event) {
    const drag = state.drag;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;

    if (drag.kind === "move") {
      setStyle(drag.el, "left", `${Math.round(drag.left + dx)}px`);
      setStyle(drag.el, "top", `${Math.round(drag.top + dy)}px`);
    } else {
      setStyle(drag.el, "width", `${Math.max(24, Math.round(drag.width + dx))}px`);
      setStyle(drag.el, "height", `${Math.max(16, Math.round(drag.height + dy))}px`);
    }

    syncFrame();
    renderNote();
  }

  function onPointerUp() {
    state.drag = null;
  }

  function removeSelected() {
    const el = state.selected;
    if (!el) return;
    const record = touch(el);
    record.removed = true;
    record.html = el.innerHTML;
    el.style.setProperty("display", "none", "important");
    deselect();
    renderNote();
  }

  /* -------------------------------- metin -------------------------------- */

  const TEXT_SELECTOR = "h1, h2, h3, h4, h5, h6, p, li, blockquote, figcaption, td, th, dt, dd";

  function enableTextEdit() {
    document.querySelectorAll(TEXT_SELECTOR).forEach((el) => {
      if (el.closest(`#${BAR_ID}`)) return;
      // Düzenleme başlamadan önceki hâli sakla; “Sıfırla” buna döner.
      remember(el);
      el.setAttribute("contenteditable", "true");
      el.addEventListener("input", onTextInput);
      el.addEventListener("keydown", onTextKeydown);
    });
  }

  function disableTextEdit() {
    document.querySelectorAll('[contenteditable="true"]').forEach((el) => {
      if (el.closest(`#${BAR_ID}`)) return;
      el.removeAttribute("contenteditable");
      el.removeEventListener("input", onTextInput);
      el.removeEventListener("keydown", onTextKeydown);
    });
  }

  function onTextInput(event) {
    const el = event.currentTarget;
    const record = touch(el);
    record.html = el.innerHTML;
    renderNote();
  }

  function onTextKeydown(event) {
    // Bağlantı/Enter ile sayfa terk edilmesin; satır sonu serbest.
    if (event.key === "Escape") event.currentTarget.blur();
  }

  function setMode(mode) {
    state.mode = mode;
    document.documentElement.dataset.cnMode = mode;

    if (mode === "text") {
      enableTextEdit();
      deselect();
    } else {
      disableTextEdit();
    }

    const el = bar();
    if (el) {
      const moveBtn = el.querySelector("[data-cn-move]");
      const textBtn = el.querySelector("[data-cn-text]");
      if (moveBtn) moveBtn.dataset.active = mode === "move" ? "true" : "false";
      if (textBtn) textBtn.dataset.active = mode === "text" ? "true" : "false";
    }
  }

  /* ------------------------------ yeni öğeler ------------------------------ */

  function basePosition() {
    return {
      left: `${Math.round(Math.max(16, (window.innerWidth - 340) / 2))}px`,
      top: `${Math.round(Math.max(16, window.innerHeight / 2 - 120))}px`,
    };
  }

  function insertImage(src) {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "Eklenen görsel";
    img.dataset.cnAdded = "image";
    const pos = basePosition();
    Object.assign(img.style, {
      position: "fixed",
      left: pos.left,
      top: pos.top,
      width: "320px",
      height: "auto",
      maxWidth: "80vw",
      borderRadius: "12px",
      boxShadow: "0 18px 40px -20px rgba(11, 32, 51, 0.75)",
      cursor: "move",
    });
    document.body.appendChild(img);
    state.inserted.push(img);
    select(img);
    renderNote();
  }

  function insertText() {
    const box = document.createElement("div");
    box.dataset.cnAdded = "text";
    box.textContent = "Yeni metin";
    const pos = basePosition();
    Object.assign(box.style, {
      position: "fixed",
      left: pos.left,
      top: `${Math.round(Number.parseInt(pos.top, 10) + 60)}px`,
      maxWidth: "min(420px, 80vw)",
      padding: "10px 12px",
      borderRadius: "10px",
      background: "rgba(237, 245, 253, 0.92)",
      color: INK,
      font: "500 16px/1.5 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
      outline: `1px dashed ${FRAME}`,
      cursor: "text",
    });
    box.setAttribute("contenteditable", "true");
    document.body.appendChild(box);
    state.inserted.push(box);
    try {
      box.focus();
      const range = document.createRange();
      range.selectNodeContents(box);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
    } catch {
      /* seçim desteklenmiyorsa odak yeterli */
    }
    renderNote();
  }

  function pickImageFile() {
    const chooser = document.createElement("input");
    chooser.type = "file";
    chooser.accept = "image/*";
    chooser.style.display = "none";

    const cleanup = () => chooser.remove();
    chooser.addEventListener("change", () => {
      const file = chooser.files && chooser.files[0];
      if (file) {
        // Tauri ve tarayıcıda aynı çalışır: dosya dataURL'e çevrilir.
        const reader = new FileReader();
        reader.onload = () => {
          insertImage(String(reader.result));
          cleanup();
        };
        reader.onerror = cleanup;
        reader.readAsDataURL(file);
      } else {
        cleanup();
      }
    });
    chooser.addEventListener("cancel", cleanup);

    document.body.appendChild(chooser);
    chooser.click();
  }

  function pickImageUrl() {
    const url = window.prompt("Görsel adresi (https://…)");
    if (!url) return;
    const clean = url.trim();
    if (!/^(https?:|data:image\/)/i.test(clean)) {
      state.message = "Adres http(s) ile başlamalı";
      renderNote();
      return;
    }
    insertImage(clean);
  }

  /* ---------------------------- olay bağlama ---------------------------- */

  function bind() {
    document.addEventListener("pointerdown", startDrag, true);
    document.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("click", onClickCapture, true);
    window.addEventListener("scroll", syncFrame, { passive: true, capture: true });
    window.addEventListener("resize", syncFrame);
  }

  function unbind() {
    document.removeEventListener("pointerdown", startDrag, true);
    document.removeEventListener("pointermove", onPointerMove, true);
    document.removeEventListener("pointerup", onPointerUp, true);
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("click", onClickCapture, true);
    window.removeEventListener("scroll", syncFrame, true);
    window.removeEventListener("resize", syncFrame);
  }

  function onClickCapture(event) {
    if (!state.active || state.mode !== "move") return;
    const target = event.target && event.target.closest ? event.target.closest("a[href], form button[type=submit]") : null;
    if (!target) return;
    if (target.closest(`#${BAR_ID}, #${FRAME_ID}`)) return;
    // Seçim yapılır, gezinme yapılmaz.
    event.preventDefault();
    event.stopPropagation();
  }

  function onKeyDown(event) {
    if (!state.active) return;
    const tag = (event.target && event.target.tagName) || "";
    const typing = Boolean(event.target && event.target.isContentEditable);

    if (event.key === "Escape") {
      deselect();
      return;
    }

    if ((event.key === "Delete" || event.key === "Backspace") && state.selected && !typing) {
      event.preventDefault();
      event.stopPropagation();
      removeSelected();
      return;
    }

    // Taşıma modunda bağlantıya tıklamak gezinmeyi tetiklemesin.
    if (state.mode === "move" && tag === "A" && !typing) event.preventDefault();
  }

  /* ---------------------------- belge üretimi ---------------------------- */

  function changeCount() {
    let count = state.touched.size + state.inserted.length;
    if (state.root.background || state.root.color || state.root.link) count += 1;
    return count;
  }

  function exportDoc() {
    const nodes = [];

    state.touched.forEach((record, el) => {
      if (!el.isConnected) return;
      const entry = { sel: selectorFor(el) };
      if (!entry.sel) return;
      if (record.html != null) entry.html = record.html;
      if (record.removed) entry.removed = true;
      const style = {};
      Object.keys(record.style || {}).forEach((prop) => {
        style[prop] = record.style[prop];
      });
      if (Object.keys(style).length) entry.style = style;
      nodes.push(entry);
    });

    const inserted = state.inserted
      .filter((el) => el.isConnected)
      .map((el) => ({
        parent: selectorFor(el.parentElement || document.body),
        html: el.outerHTML,
      }));

    return JSON.stringify({
      version: 1,
      site: location.hostname,
      url: location.href,
      savedAt: new Date().toISOString(),
      root: {
        background: state.root.background || "",
        color: state.root.color || "",
        link: state.root.link || "",
      },
      nodes,
      inserted,
    });
  }

  function applyDoc(doc) {
    if (!doc || typeof doc !== "object") return;
    ensureStyle();

    const root = doc.root || {};
    if (root.background) state.root.background = root.background;
    if (root.color) state.root.color = root.color;
    if (root.link) state.root.link = root.link;
    if (state.root.background || state.root.color || state.root.link) applyRoot();

    (doc.nodes || []).forEach((node) => {
      if (!node || !node.sel) return;
      let el = null;
      try {
        el = document.querySelector(node.sel);
      } catch {
        el = null;
      }
      if (!el) return;

      if (node.style) {
        Object.keys(node.style).forEach((prop) => {
          el.style.setProperty(prop, node.style[prop], "important");
        });
      }
      if (typeof node.html === "string") el.innerHTML = node.html;
      if (node.removed) {
        el.setAttribute("data-cn-removed", "1");
        el.style.setProperty("display", "none", "important");
      }
    });

    (doc.inserted || []).forEach((item) => {
      if (!item || typeof item.html !== "string") return;
      let parent = document.body;
      try {
        parent = (item.parent && document.querySelector(item.parent)) || document.body;
      } catch {
        parent = document.body;
      }
      const template = document.createElement("template");
      template.innerHTML = item.html;
      const node = template.content.firstElementChild;
      if (!node) return;
      node.setAttribute("data-cn-applied", "1");
      parent.appendChild(node);
    });
  }

  /* ------------------------------- geri alma ------------------------------- */

  function revert() {
    // Eklenen öğeler
    state.inserted.forEach((el) => {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });
    state.inserted = [];

    // Düzenlenmiş öğeler: ilk hâllerine dön
    state.originals.forEach((original, el) => {
      if (!el || !el.isConnected) return;
      if (typeof original.html === "string") el.innerHTML = original.html;
      if (original.style) el.setAttribute("style", original.style);
      else el.removeAttribute("style");
      el.removeAttribute("data-cn-removed");
      if (original.editable) el.setAttribute("contenteditable", original.editable);
      else el.removeAttribute("contenteditable");
    });

    state.touched.clear();
    state.originals.clear();
    state.selected = null;

    // Uygulanmış kayıtlı düzenlemeler (apply ile gelen)
    document.querySelectorAll("[data-cn-removed]").forEach((el) => {
      el.removeAttribute("data-cn-removed");
      el.style.removeProperty("display");
    });
    document.querySelectorAll("[data-cn-applied]").forEach((el) => el.remove());

    state.root = { background: "", color: "", link: "" };
    const root = document.getElementById(`${STYLE_ID}_root`);
    if (root) root.remove();

    const overlay = document.getElementById(FRAME_ID);
    if (overlay) overlay.style.display = "none";

    state.message = "";
    renderNote();
  }

  /* --------------------------------- API --------------------------------- */

  function open(doc) {
    ensureStyle();
    state.active = true;
    document.documentElement.setAttribute("data-cn-editing", "1");
    document.documentElement.dataset.cnMode = state.mode;
    mountBar();
    bind();
    if (doc) applyDoc(doc);
    renderNote();
  }

  function close() {
    state.active = false;
    state.drag = null;
    document.documentElement.removeAttribute("data-cn-editing");
    delete document.documentElement.dataset.cnMode;
    disableTextEdit();
    deselect();
    removeBar();
    const overlay = document.getElementById(FRAME_ID);
    if (overlay) overlay.style.display = "none";
    unbind();
  }

  window.__cnEditor = {
    open,
    close,
    apply: applyDoc,
    export: exportDoc,
    revert,
    status() {
      return JSON.stringify({
        active: state.active,
        changes: changeCount(),
        saveRequested: state.pendingSave,
        resetRequested: state.pendingReset,
        message: state.message,
      });
    },
    ack(kind) {
      if (kind === "save") {
        state.pendingSave = false;
        state.message = "Kaydedildi";
      } else if (kind === "reset") {
        state.pendingReset = false;
        state.message = "Orijinaline döndürüldü";
      }
      renderNote();
    },
    reset() {
      revert();
      state.message = "Orijinaline döndürüldü";
      renderNote();
    },
    ping: () => true,
  };
  } catch (error) {
    /* Düzenleyici hatası sayfanın kendi betiklerini durdurmaz */
  }
})();
