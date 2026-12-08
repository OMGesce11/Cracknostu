/*
 * Cracknostu — video tamponu temizliği (RAM sızıntısı koruması).
 *
 * **Yalnızca ana çerçevede çalışır** (`window.top !== window` → hemen çıkar).
 *
 * YouTube Shorts akışında her video kendi `<video>` öğesini ve kendi medya
 * kaynağını (MSE / `blob:`) oluşturur. Aşağı kaydırdıkça yukarıda kalan eski
 * oynatıcılar duraklatılmış hâlde bellekte kalır: donanım çözücüleri ve
 * tamponlar serbest bırakılmadığı için uzun kullanımda RAM sürekli büyür.
 *
 * Bu betik iki kademeli, **temkinli** bir temizlik yapar:
 *
 *   1. Ekran dışı + duraklatılmış video 12 sn sonra `preload = "none"` olur
 *      (yeni veri indirilmez, oynatma durumu bozulmaz).
 *   2. 45 sn boyunca ekran dışında kalan, duraklatılmış ve **görünmez**
 *      (DOM'dan kopmuş, `display:none` ya da sıfır boyutlu) eski videoların
 *      medya kaynağı bırakılır: `src` kaldırılır + `load()` çağrılır. Böylece
 *      çözücü ve tamponlar boşalır. YouTube sekmeye geri dönüldüğünde
 *      oynatıcıyı kendisi yeniden kurar (öğe zaten görünmüyordu).
 *
 * **Oynatılan hiçbir videoya dokunulmaz.** Ekranda görünen video, ses çalan
 * sekme ve tam ekran oynatma hiçbir koşulda etkilenmez. Hiçbir ağ isteği
 * üretilmez, hiçbir veri toplanmaz; yalnızca `window.__cnMedia.stats` altında
 * sayaç tutulur (arayüz/test gözlemi için).
 */
(function () {
  "use strict";

  try {
    if (window.top !== window) return;
  } catch (error) {
    return;
  }

  if (window.__cnMedia) return;

  try {
    /** Ekran dışı kalan video bu süre sonra yeni veri indirmeyi bırakır. */
    var IDLE_PRELOAD_MS = 12_000;
    /** Bu süreden sonra görünmez eski videonun tamponu bırakılır. */
    var IDLE_RELEASE_MS = 45_000;
    /** Temizlik taraması aralığı. */
    var SWEEP_MS = 4_000;
    /** “Görünür” sayılmak için gereken en küçük alan (px²). */
    var VISIBLE_AREA = 9_000;
    /** Aynı anda en fazla bu kadar tampon bırakılır (ani toplu boşaltma yok). */
    var RELEASE_BUDGET = 2;

    var stats = { scanned: 0, preload: 0, released: 0, lastAt: 0 };
    /** video → { hiddenSince, released } */
    var memory = typeof WeakMap === "function" ? new WeakMap() : null;

    function now() {
      return Date.now();
    }

    /** Öğenin görünür alanı (viewport ile kesişim, px²). */
    function visibleArea(element) {
      try {
        var rect = element.getBoundingClientRect();
        var vw = window.innerWidth || 0;
        var vh = window.innerHeight || 0;
        if (!vw || !vh) return 0;
        var width = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
        var height = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
        return width * height;
      } catch (error) {
        return 0;
      }
    }

    /** Görünmez mi? (DOM'dan kopmuş, gizli ya da sıfır boyutlu) */
    function invisible(video) {
      try {
        if (!video.isConnected) return true;
        if (video.offsetParent === null && video.offsetWidth === 0 && video.offsetHeight === 0) {
          return true;
        }
        var rect = video.getBoundingClientRect();
        return rect.width < 2 || rect.height < 2;
      } catch (error) {
        return false;
      }
    }

    function playing(video) {
      try {
        return !video.paused && !video.ended && video.readyState > 0;
      } catch (error) {
        return false;
      }
    }

    function fullscreen() {
      return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    }

    /** Medya kaynağını bırakır (öğe zaten görünmüyor). */
    function release(video) {
      try {
        if (video.getAttribute("data-cn-media-released") === "1") return false;
        // Kaynak bırakılırken oynatma başlamasın.
        if (!video.paused) return false;
        video.preload = "none";
        video.removeAttribute("src");
        // `load()` çözücüyü ve tamponları serbest bırakır.
        video.load();
        video.setAttribute("data-cn-media-released", "1");
        return true;
      } catch (error) {
        return false;
      }
    }

    function sweep() {
      // Sekme arka planda ya da tam ekran oynatma varken hiçbir şey yapılmaz.
      if (document.visibilityState === "hidden" || fullscreen()) return;

      var videos;
      try {
        videos = document.querySelectorAll("video");
      } catch (error) {
        return;
      }

      // Tek oynatıcılı sayfalarda (normal video sayfası) tampon bırakılmaz:
      // yalnızca akış/çoklu oynatıcı sayfalarında (Shorts, sosyal akış) çalışır.
      var allowRelease = videos.length > 1;

      var stamp = now();
      var budget = RELEASE_BUDGET;
      stats.lastAt = stamp;

      for (var index = 0; index < videos.length; index += 1) {
        var video = videos[index];
        stats.scanned += 1;

        var record = memory ? memory.get(video) : null;
        if (!record) {
          record = { hiddenSince: 0, released: false };
          if (memory) memory.set(video, record);
        }

        // Oynatılan ya da görünen video: hiç dokunulmaz, sayaç sıfırlanır.
        if (playing(video) || visibleArea(video) > VISIBLE_AREA) {
          record.hiddenSince = 0;
          continue;
        }

        if (!record.hiddenSince) {
          record.hiddenSince = stamp;
          continue;
        }

        var idle = stamp - record.hiddenSince;
        if (idle < IDLE_PRELOAD_MS) continue;

        // 1. kademe: yeni veri indirme.
        try {
          if (video.preload !== "none") {
            video.preload = "none";
            stats.preload += 1;
          }
        } catch (error) {
          /* yoksay */
        }

        // 2. kademe: görünmez eski videonun tamponu bırakılır.
        if (
          allowRelease &&
          idle >= IDLE_RELEASE_MS &&
          budget > 0 &&
          !record.released &&
          invisible(video)
        ) {
          if (release(video)) {
            record.released = true;
            stats.released += 1;
            budget -= 1;
          }
        }
      }
    }

    function later(callback) {
      try {
        if (typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(callback, { timeout: 2_000 });
          return;
        }
      } catch (error) {
        /* yoksay */
      }
      setTimeout(callback, 0);
    }

    window.__cnMedia = {
      stats: function () {
        return {
          scanned: stats.scanned,
          preload: stats.preload,
          released: stats.released,
          lastAt: stats.lastAt,
        };
      },
      /** Test/gözlem için tek seferlik tarama. */
      sweep: function () {
        try {
          sweep();
        } catch (error) {
          /* yoksay */
        }
        return window.__cnMedia.stats();
      },
      reset: function () {
        stats = { scanned: 0, preload: 0, released: 0, lastAt: 0 };
        memory = typeof WeakMap === "function" ? new WeakMap() : null;
        return true;
      },
      isTop: true,
    };

    // İlk tarama sayfa oturduktan sonra; sonra yavaş tempoda.
    setTimeout(function () {
      later(sweep);
      setInterval(function () {
        later(sweep);
      }, SWEEP_MS);
    }, 3_000);
  } catch (error) {
    /* Video temizliği sayfayı asla bozmaz. */
  }
})();
