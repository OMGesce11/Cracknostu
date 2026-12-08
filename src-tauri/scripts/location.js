/*
 * Cracknostu — adres çubuğu senkronizasyonu (sayfa bağlamı).
 *
 * **Yalnızca ana çerçevede çalışır.** Reklam/izleme `<iframe>` çerçeveleri
 * (googlesyndication.com, doubleclick.net, sodar…) bu betiği çalıştırsa bile
 * `window.top !== window` olduğu için hemen çıkar; iframe gezinmeleri adres
 * çubuğunu ve sekme geçmişini **asla** değiştirmez.
 *
 * Görevi: sayfa yenilenmeden değişen adresi (SPA gezinmeleri) görünür kılmak.
 *   • `history.pushState` / `replaceState` sarmalanır → yeni girdi mi, yerinde
 *     değişiklik mi olduğu ayırt edilir.
 *   • `popstate` / `hashchange` → geri/ileri gezintisi.
 *   • `yt-navigate-finish`, `yt-page-data-updated`, `spfdone` → YouTube'un
 *     kendi gezinme olayları (bazı sürümlerde pushState çağrılmıyor).
 *
 * Sayfaya Tauri IPC'si **verilmez**: Rust tarafı `read()` çıktısını kısa
 * aralıklarla okur (`location.rs`). Okuma saf bir nesne döndürür, DOM'a
 * dokunmaz, hiçbir isteği engellemez.
 */
(function () {
  "use strict";

  // Ana çerçeve değilse hiçbir şey yapma (iframe koruması).
  try {
    if (window.top !== window) return;
  } catch (error) {
    return;
  }

  if (window.__cnLocation) return;

  try {
    var KEY = "__cnLocation";

    /** Bu belgedeki gezinme yığını (URL'ler) ve imleci. */
    var stack = [location.href];
    var index = 0;
    var state = { mode: "load", seq: 0 };
    // Belge kimliği: aynı webview'de yeni belge yüklenince değişir. Arayüz
    // eski belgeden gelen (gecikmiş) okumaları bununla ayıklar.
    var DOC = Math.random().toString(36).slice(2, 10);

    function current() {
      return String(location.href || "");
    }

    function record(mode) {
      state.mode = mode;
      state.seq += 1;
    }

    function pushEntry(href) {
      stack = stack.slice(0, index + 1);
      if (stack[stack.length - 1] !== href) {
        stack.push(href);
      }
      index = stack.length - 1;
    }

    function replaceEntry(href) {
      if (index < 0 || index >= stack.length) {
        stack = [href];
        index = 0;
        return;
      }
      stack[index] = href;
    }

    /* ---------- history sarmalayıcıları ---------- */

    var nativePush = history.pushState;
    var nativeReplace = history.replaceState;

    if (typeof nativePush === "function") {
      history.pushState = function () {
        var result = nativePush.apply(history, arguments);
        try {
          pushEntry(current());
          record("push");
        } catch (error) {
          /* sayfa etkilenmez */
        }
        return result;
      };
    }

    if (typeof nativeReplace === "function") {
      history.replaceState = function () {
        var result = nativeReplace.apply(history, arguments);
        try {
          replaceEntry(current());
          record("replace");
        } catch (error) {
          /* sayfa etkilenmez */
        }
        return result;
      };
    }

    /* ---------- geri / ileri ---------- */

    function onPop() {
      try {
        var href = current();
        if (index > 0 && stack[index - 1] === href) {
          index -= 1;
        } else if (index + 1 < stack.length && stack[index + 1] === href) {
          index += 1;
        } else {
          var found = stack.lastIndexOf(href);
          if (found >= 0) index = found;
          else pushEntry(href);
        }
        record("pop");
      } catch (error) {
        /* yoksay */
      }
    }

    window.addEventListener("popstate", onPop, true);
    window.addEventListener("hashchange", onPop, true);

    /* ---------- siteye özgü gezinme olayları ---------- */

    ["yt-navigate-finish", "yt-page-data-updated", "spfdone"].forEach(function (name) {
      window.addEventListener(
        name,
        function () {
          try {
            var href = current();
            if (href === stack[index]) return;
            pushEntry(href);
            record("push");
          } catch (error) {
            /* yoksay */
          }
        },
        true,
      );
    });

    /* ---------- okuma köprüsü ---------- */

    window[KEY] = {
      /**
       * Anlık adres durumu. Rust bu nesneyi JSON olarak okur.
       * `mode`: load | push | replace | pop
       */
      read: function () {
        return {
          href: current(),
          mode: state.mode,
          seq: state.seq,
          index: index,
          length: stack.length,
          doc: DOC,
        };
      },
      /** Belge değiştiğinde (ör. aynı webview'de yeni sayfa) yığını sıfırlar. */
      reset: function () {
        stack = [current()];
        index = 0;
        record("load");
        return true;
      },
      isTop: true,
    };

    record("load");
  } catch (error) {
    /* Adres senkronizasyonu sayfayı asla bozmaz. */
  }
})();
