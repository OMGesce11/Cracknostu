/* Web snapshot adapter: the proxy origin is explicitly selected by the user. */
(() => {
  "use strict";
  const KEY = "cracknostu.web.previewOrigin";
  const items = [
    ["Cracknostu Hoş Geldin", "cracknostu://newtab"],
    ["İmleç Mağazası", "cracknostu://cursors"],
    ["Medya Oynatıcı", "cracknostu://media"],
    ["Wikipedia", "https://tr.wikipedia.org/"],
    ["Example.com", "https://example.com/"],
  ];
  function originOf(value) {
    try {
      const u = new URL(value);
      if (u.protocol !== "https:" || u.username || u.password || u.origin === location.origin || u.pathname !== "/" || u.search || u.hash) return "";
      if (/^(?:localhost|.*\.localhost|.*\.local|\[.*\]|[\d.]+)$/i.test(u.hostname)) return "";
      return u.origin;
    } catch { return ""; }
  }
  function origin() { try { return originOf(localStorage.getItem(KEY) || ""); } catch { return ""; } }
  function frameUrl(target) {
    const base = origin();
    if (!base) return target;
    const url = new URL("/api/preview", base); url.searchParams.set("url", target); return url.href;
  }
  window.CNPreview = Object.freeze({ frameUrl, isConfigured: () => Boolean(origin()) });

  function navigate(url) {
    const form = document.querySelector("[data-address-bar]");
    const input = form?.querySelector("input");
    if (!input) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, url);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    // React updates its draft after the input event, before the form submits.
    setTimeout(() => form.requestSubmit(), 0);
  }
  function configure() {
    const current = origin();
    const value = prompt("Ayrı önizleme servisinin HTTPS kökeni (boş bırakırsanız kapatılır). Açtığınız adresler bu servise gönderilir.", current);
    if (value === null) return;
    const next = value.trim() ? originOf(value.trim()) : "";
    if (value.trim() && !next) { alert("Uygulamadan farklı, yol içermeyen geçerli bir HTTPS kökeni girin."); return; }
    if (next && !confirm(`Açtığınız web adresleri ${next} servisine gönderilecek. Devam edilsin mi?`)) return;
    try { if (next) localStorage.setItem(KEY, next); else localStorage.removeItem(KEY); } catch { alert("Önizleme ayarı kaydedilemedi."); return; }
    for (const frame of document.querySelectorAll("iframe[data-cn-preview-target]")) frame.src = frameUrl(frame.dataset.cnPreviewTarget);
    for (const button of document.querySelectorAll("[data-cn-preview-settings]")) button.textContent = next ? "Önizleme ayarı" : "Önizleme ayarla";
  }
  function mount() {
    for (const toolbar of document.querySelectorAll("[data-toolbar]")) {
      if (toolbar.querySelector("[data-cn-bookmarks]")) continue;
      const bar = document.createElement("nav"); bar.dataset.cnBookmarks = "true";
      bar.setAttribute("aria-label", "Hızlı yer imleri");
      Object.assign(bar.style, { display: "flex", gap: "6px", overflowX: "auto", padding: "3px 12px 7px", alignItems: "center" });
      for (const [label, url] of items) {
        const button = document.createElement("button"); button.type = "button"; button.textContent = label;
        Object.assign(button.style, { flex: "none", fontSize: "11px", padding: "4px 8px", borderRadius: "8px", background: "rgba(15,41,66,.06)", color: "#0f2942" });
        button.addEventListener("click", () => navigate(url)); bar.appendChild(button);
      }
      const settings = document.createElement("button"); settings.type = "button"; settings.dataset.cnPreviewSettings = "true";
      settings.textContent = origin() ? "Önizleme ayarı" : "Önizleme ayarla";
      Object.assign(settings.style, { flex: "none", fontSize: "11px", padding: "4px 8px", borderRadius: "8px", color: "#1f5ea8" });
      settings.addEventListener("click", configure); bar.appendChild(settings); toolbar.appendChild(bar);
    }
  }
  // Sandboxed documents have origin "null". Their own scripts can forge a
  // message, so source validation alone is not authorization: ask the user.
  window.addEventListener("message", (event) => {
    if (!origin() || event.origin !== "null" || event.data?.type !== "cn-preview:navigate" || typeof event.data.url !== "string" || event.data.url.length > 4096) return;
    const frame = [...document.querySelectorAll("iframe[data-cn-preview-target]")].find((item) => item.contentWindow === event.source);
    if (!frame) return;
    try {
      const u = new URL(event.data.url);
      if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return;
      if (confirm(`Önizlemede şu adrese gidilsin mi?\n${u.href}`)) navigate(u.href);
    } catch { /* unsupported address */ }
  });
  new MutationObserver(mount).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true }); else mount();
})();
