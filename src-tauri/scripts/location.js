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

    /** Belge içi gezinme yığınında tutulan en fazla girdi sayısı. */
    var MAX_ENTRIES = 200;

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
      // Uzun oturumlarda bellek sızmasın: yığın en fazla 200 girdi tutar.
      if (stack.length > MAX_ENTRIES) {
        stack = stack.slice(stack.length - MAX_ENTRIES);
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

    /**
     * Adres bildirimini **tamamen asenkron** yapar (`setTimeout(…, 0)`).
     *
     * Sarmalayıcı içinde hiçbir iş yapılmaz: yığın güncellemesi ve sayaç
     * artışı bir sonraki görev döngüsüne bırakılır. Böylece `pushState`
     * çağıran sayfa betiği (YouTube Shorts'un video hazırlayıcısı) hiçbir
     * ek iş yükü görmez ve ardışık videolar kesintisiz yüklenir.
     */
    function notify(mode, asNewEntry) {
      var href = "";
      try {
        href = current();
      } catch (error) {
        return;
      }

      setTimeout(function () {
        try {
          if (asNewEntry) pushEntry(href);
          else replaceEntry(href);
          record(mode);
        } catch (error) {
          /* adres takibi sayfayı asla bozmaz */
        }
      }, 0);
    }

    /* ---------- history sarmalayıcıları ---------- */

    var nativePush = history.pushState;
    var nativeReplace = history.replaceState;

    if (typeof nativePush === "function") {
      history.pushState = function () {
        // Özgün fonksiyon **birebir** aynı `this` ve argümanlarla çağrılır ve
        // dönüş değeri olduğu gibi korunur: YouTube'un bir sonraki videoyu
        // hazırlayan JS motoru kesintiye uğramaz.
        var result = nativePush.apply(this, arguments);
        notify("push", true);
        return result;
      };
    }

    if (typeof nativeReplace === "function") {
      history.replaceState = function () {
        // Özgün fonksiyon **birebir** aynı `this` ve argümanlarla çağrılır ve
        // dönüş değeri olduğu gibi korunur: YouTube'un bir sonraki videoyu
        // hazırlayan JS motoru kesintiye uğramaz.
        var result = nativeReplace.apply(this, arguments);
        notify("replace", false);
        return result;
      };
    }

    /* ---------- geri / ileri ---------- */

    /**
     * Geri/ileri: imleç güncellemesi de bir sonraki görev döngüsünde yapılır
     * (sayfanın `popstate` işleyicileri asla bekletilmez).
     */
    function onPop() {
      setTimeout(function () {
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
      }, 0);
    }

    window.addEventListener("popstate", onPop, true);
    window.addEventListener("hashchange", onPop, true);

    /* ---------- siteye özgü gezinme olayları ---------- */

    ["yt-navigate-finish", "yt-page-data-updated", "spfdone"].forEach(function (name) {
      window.addEventListener(
        name,
        function () {
          try {
            // Adres değişmediyse hiç iş yapılmaz (YouTube aynı olayı sık atar).
            if (current() === stack[index]) return;
          } catch (error) {
            return;
          }
          notify("push", true);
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
