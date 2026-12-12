/*
 * İmleç galerileri (sweezy-cursors.com / cursors-4u.com) için tek tıkla
 * "⚡ Cracknostu İmleci Yap" düğmesi.
 *
 * Sayfa yalnızca DOM ve `data-cn-cursor-*` öznitelikleriyle konuşur; ana
 * dünyaya IPC yüzeyi verilmez. `electron/tab-preload.cjs` bu isteği izole
 * dünyada doğrular, ana süreç de alan adını ve dosya türünü yeniden denetler.
 */
(() => {
  try {
    const HOSTS = ["sweezy-cursors.com", "cursors-4u.com"];
    const host = String(location.hostname || "").toLowerCase();
    if (!HOSTS.some((base) => host === base || host.endsWith(`.${base}`))) return;
    if (window.__cnCursorApplyInstalled) return;
    window.__cnCursorApplyInstalled = true;

    const BUTTON_ATTR = "data-cn-cursor-apply";
    const REQUEST_ATTR = "data-cn-cursor-request";
    const PROGRESS_ATTR = "data-cn-cursor-progress";
    const FILE_RE = /\.(?:cur|png|gif|svg)(?:$|[?#])/i;
    let lastButton = null;
    let scanTimer = null;
    const seenUrls = new Set();

    const absolute = (value) => {
      try {
        const url = new URL(String(value || ""), location.href);
        return /^https?:$/.test(url.protocol) ? url.href : "";
      } catch {
        return "";
      }
    };

    const fileName = (url) => {
      try {
        const path = new URL(url).pathname;
        const name = decodeURIComponent(path.split("/").filter(Boolean).pop() || "imlec");
        return name.replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120) || "imlec";
      } catch {
        return "imlec";
      }
    };

    const fileUrl = (node) => {
      if (!node) return "";
      const candidates = [];
      if (node.tagName === "A") {
        candidates.push(node.getAttribute("href"), node.getAttribute("data-href"), node.getAttribute("data-url"));
        try {
          candidates.push(node.querySelector("img")?.currentSrc, node.querySelector("img")?.src);
        } catch {
          /* yok sayılır */
        }
      } else if (node.tagName === "IMG") {
        candidates.push(node.currentSrc, node.getAttribute("src"), node.getAttribute("data-src"));
        try {
          const anchor = node.closest("a");
          candidates.push(anchor?.getAttribute("href"));
        } catch {
          /* yok sayılır */
        }
      }
      for (const value of candidates) {
        const url = absolute(value);
        if (url && FILE_RE.test(url)) return url;
      }
      return "";
    };

    /** Logo/başlık görsellerine değil, imleç kartı/indirme alanına odaklan. */
    const looksLikeCursor = (node) => {
      let context = "";
      try {
        const anchor = node.closest?.("a");
        context = [
          node.className,
          node.id,
          node.getAttribute?.("alt"),
          node.getAttribute?.("title"),
          node.getAttribute?.("src"),
          anchor?.href,
          anchor?.textContent,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
      } catch {
        return true;
      }
      if (/logo|brand|site-header|navbar|^nav\b/.test(context)) return false;
      return /cursor|imlec|imleç|preview|download|indir/.test(context);
    };

    const displayName = (url, anchor, image) => {
      const title = anchor?.getAttribute("download") || anchor?.getAttribute("title") || image?.getAttribute("alt");
      const clean = String(title || "").replace(/\s+/g, " ").trim();
      return (clean || fileName(url)).slice(0, 120);
    };

    const sendRequest = (url, name, button) => {
      try {
        const root = document.documentElement;
        if (!root) return;
        root.setAttribute(REQUEST_ATTR, JSON.stringify({ url, name }));
        window.dispatchEvent(new Event("cn:cursor-request"));
        lastButton = button;
        button.disabled = true;
        button.textContent = "⏳ İndiriliyor…";
      } catch {
        /* sayfa DOM'u değişmiş olabilir */
      }
    };

    const makeButton = (url, name) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute(BUTTON_ATTR, "1");
      button.textContent = "⚡ Cracknostu İmleci Yap";
      button.title = "Bu imleci Cracknostu'da anında uygula";
      button.style.cssText = [
        "display:inline-flex",
        "align-items:center",
        "gap:3px",
        "margin:4px 2px",
        "padding:4px 7px",
        "border:1px solid rgba(124,58,237,.55)",
        "border-radius:7px",
        "background:#f5f3ff",
        "color:#5b21b6",
        "font:600 11px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif",
        "cursor:pointer",
        "position:relative",
        "z-index:2147483000",
        "box-shadow:0 1px 2px rgba(0,0,0,.12)",
      ].join(";");
      button.addEventListener("mouseenter", () => {
        button.style.background = "#ede9fe";
      });
      button.addEventListener("mouseleave", () => {
        button.style.background = "#f5f3ff";
      });
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        sendRequest(url, name, button);
      });
      return button;
    };

    const addButton = (node, anchor) => {
      if (!node || !node.isConnected) return;
      const container = anchor && anchor.isConnected ? anchor : node;
      if (!container || container.querySelector?.(`[${BUTTON_ATTR}]`)) return;
      const parent = container.parentElement;
      const url = fileUrl(container);
      if (!url || seenUrls.has(url)) return;
      seenUrls.add(url);
      const image = container.tagName === "IMG" ? container : container.querySelector?.("img");
      const button = makeButton(url, displayName(url, anchor || container, image));
      try {
        button.setAttribute("data-cn-cursor-url", url);
      } catch {
        /* yok sayılır */
      }
      try {
        container.insertAdjacentElement("afterend", button);
      } catch {
        try {
          parent?.appendChild(button);
        } catch {
          /* düğme eklenemezse sayfa bozulmaz */
        }
      }
    };

    const scan = () => {
      scanTimer = null;
      try {
        if (!document.body) return;
        let added = 0;
        const anchors = document.querySelectorAll("a[href]");
        for (const anchor of anchors) {
          if (added >= 80) break;
          if (anchor.querySelector(`[${BUTTON_ATTR}]`)) continue;
          const url = fileUrl(anchor);
          if (!url) continue;
          addButton(anchor, anchor);
          added += 1;
        }
        // Bazı galeriler önizlemeyi CSS `cursor:url(...)` ile verir.
        const styled = document.querySelectorAll('[style*="cursor"]');
        for (const node of styled) {
          if (added >= 80) break;
          if (node.querySelector?.(`[${BUTTON_ATTR}]`)) continue;
          const raw = node.getAttribute("style") || "";
          const match = raw.match(/url\(\s*["']?([^"')]+\.(?:cur|png|gif|svg)(?:\?[^"')]*)?)["']?\s*\)/i);
          if (!match) continue;
          const url = absolute(match[1]);
          if (!url || seenUrls.has(url)) continue;
          const button = makeButton(url, displayName(url, node.closest?.("a"), node));
          seenUrls.add(url);
          try {
            node.insertAdjacentElement("afterend", button);
            added += 1;
          } catch {
            /* yok sayılır */
          }
        }

        const images = document.querySelectorAll("img[src]");
        for (const image of images) {
          if (added >= 80) break;
          if (image.closest(`[${BUTTON_ATTR}]`)) continue;
          if (!looksLikeCursor(image)) continue;
          const url = fileUrl(image);
          if (!url) continue;
          if (image.closest("a")?.querySelector?.(`[${BUTTON_ATTR}]`)) continue;
          addButton(image, image.closest("a"));
          added += 1;
        }
      } catch {
        /* dinamik DOM: bir sonraki taramada yeniden denenir */
      }
    };

    const scheduleScan = () => {
      if (scanTimer) return;
      scanTimer = window.setTimeout(scan, 180);
    };

    const onProgress = () => {
      try {
        const raw = document.documentElement?.getAttribute(PROGRESS_ATTR) || "";
        if (!raw || !lastButton) return;
        const payload = JSON.parse(raw);
        if (payload.id && lastButton.getAttribute("data-cn-cursor-id") && payload.id !== lastButton.getAttribute("data-cn-cursor-id")) {
          return;
        }
        if (payload.stage === "loading") {
          lastButton.textContent = "⏳ İndiriliyor…";
          lastButton.disabled = true;
        } else if (payload.stage === "done") {
          lastButton.textContent = `✓ ${payload.name || "İmleç"} uygulandı`;
          lastButton.disabled = false;
          lastButton.style.background = "#dcfce7";
          lastButton.style.borderColor = "#16a34a";
          lastButton.style.color = "#166534";
        } else if (payload.stage === "error") {
          lastButton.textContent = "⚠ Tekrar dene";
          lastButton.disabled = false;
          lastButton.style.background = "#fff1f2";
          lastButton.style.borderColor = "#e11d48";
          lastButton.style.color = "#9f1239";
          lastButton.title = String(payload.message || "İmleç indirilemedi");
        }
      } catch {
        /* geçersiz ilerleme yok sayılır */
      }
    };

    window.addEventListener("cn:cursor-progress", onProgress);
    try {
      if (document.documentElement) {
        new MutationObserver(onProgress).observe(document.documentElement, {
          attributes: true,
          attributeFilter: [PROGRESS_ATTR],
        });
      }
    } catch {
      /* gözlemci kurulamazsa olay yolu yine çalışır */
    }

    // Dinamik galeri: kartlar sonradan eklenir.
    try {
      if (document.body) {
        new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });
      } else {
        document.addEventListener("DOMContentLoaded", () => {
          try {
            new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });
          } catch {
            /* yok sayılır */
          }
        }, { once: true });
      }
    } catch {
      /* yok sayılır */
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", scheduleScan, { once: true });
    } else {
      scheduleScan();
    }
  } catch {
    /* imleç sitesindeki bir hata sayfayı etkilemez */
  }
})();
