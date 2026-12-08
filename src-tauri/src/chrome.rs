//! Chrome Web Store uyumluluğu — `window.chrome` köprüsü.
//!
//! WebKitGTK (Tauri) motoru `window.chrome` nesnesini **tanımlamaz**. Chrome
//! Web Store sayfası bu nesneye bakarak “tarayıcı uyumlu mu?” kararı veriyor;
//! nesne yoksa eklenti sayfası “Öğe şu anda kullanılamıyor” diyor ve
//! “Chrome'a ekle” düğmesi kilitli kalıyor. Google servisleri de aynı nesneyi
//! yoklayarak bazı özellikleri kapatıyor.
//!
//! Bu modül, sayfanın kendi betiklerinden **önce** çalışan küçük bir
//! başlatma betiği üretir:
//!
//!  * `window.chrome` yoksa oluşturur; **varsa dokunmaz** (gerçek bir motor
//!    nesnesi varsa üzerine yazmak siteyi bozardı).
//!  * `chrome.runtime`, `chrome.webstore`, `chrome.app` gibi mağazanın
//!    beklediği alt nesneleri **yalnızca eksikse** ekler.
//!  * Olay (`onMessage`, `onInstalled` …) yer tutucuları gerçek arayüzü taklit
//!    eder: `addListener`/`removeListener`/`hasListener` çağrıları hata vermez.
//!  * Hiçbir ağ isteği yapmaz, hiçbir veriyi dışarı göndermez; betik tamamen
//!    yereldir ve idempotenttir (aynı sayfada iki kez çalışsa sonuç aynıdır).
//!
//! Not: Bu bir “Chrome taklidi” değil, **uyumluluk katmanıdır**. Cracknostu
//! `.crx` çalıştırmaz; mağaza sayfasındaki eklentinin açık kaynak karşılığı
//! ayrı bir köprüyle (arayüzdeki “Eklenti Köprüsü” şeridi) kurulur.

/// Sayfaya enjekte edilen başlatma betiği.
///
/// Tek bir IIFE içinde çalışır; global kapsama yalnızca `window.chrome`
/// eklenir. Tüm atamalar `try/catch` ile korunur: dondurulmuş (frozen) bir
/// `window` üzerinde bile sayfa yüklenmeye devam eder.
pub const SCRIPT: &str = r#"
(() => {
  try {
    const w = window;
    const has = (value) => typeof value === "object" && value !== null;

    if (!has(w.chrome)) {
      try {
        Object.defineProperty(w, "chrome", {
          value: {},
          writable: true,
          configurable: true,
          enumerable: false,
        });
      } catch (_) {
        w.chrome = {};
      }
    }

    const chrome = w.chrome;
    if (!has(chrome)) return;

    const noop = () => undefined;
    // Chrome olay nesnesi yer tutucusu: mağaza betikleri abone olur, çalışmaz.
    const event = () => ({
      addListener: noop,
      removeListener: noop,
      hasListener: () => false,
      hasListeners: () => false,
    });

    const ensure = (key, value) => {
      if (!chrome[key]) chrome[key] = value;
      return chrome[key];
    };

    const runtime = ensure("runtime", {});
    if (has(runtime)) {
      if (typeof runtime.sendMessage !== "function") runtime.sendMessage = noop;
      if (typeof runtime.connect !== "function") runtime.connect = noop;
      if (typeof runtime.getManifest !== "function") {
        // Mağaza, manifest sürümünü okuyarak eklenti sayfasını çizer.
        runtime.getManifest = () => ({ manifest_version: 3 });
      }
      if (typeof runtime.getURL !== "function") runtime.getURL = (path) => String(path || "");
      if (typeof runtime.reload !== "function") runtime.reload = noop;
      if (!runtime.onMessage) runtime.onMessage = event();
      if (!runtime.onMessageExternal) runtime.onMessageExternal = event();
      if (!runtime.onInstalled) runtime.onInstalled = event();
      if (!runtime.onConnect) runtime.onConnect = event();
      if (runtime.id === undefined) runtime.id = undefined;
    }

    const webstore = ensure("webstore", {});
    if (has(webstore) && typeof webstore.install !== "function") {
      // Kurulum yalnızca gerçek bir Chrome mağaza akışında mümkündür; burada
      // sessizce yok sayılır, sayfada hata oluşmaz.
      webstore.install = (url, onSuccess, onFailure) => {
        if (typeof onFailure === "function") onFailure("Cracknostu .crx kurmaz");
        return undefined;
      };
    }

    ensure("app", {});
    if (typeof chrome.csi !== "function") chrome.csi = () => ({});
    if (typeof chrome.loadTimes !== "function") chrome.loadTimes = () => ({});
  } catch (_) {
    /* Uyumluluk katmanı sayfayı asla engellemez. */
  }
})();
"#;

/// Betiği döndürür (`WebviewBuilder::initialization_script`).
pub fn script() -> &'static str {
    SCRIPT
}

#[cfg(test)]
mod tests {
    use super::SCRIPT;

    #[test]
    fn defines_chrome_namespaces() {
        for needle in ["window", "chrome", "runtime", "webstore", "app"] {
            assert!(SCRIPT.contains(needle), "eksik: {needle}");
        }
    }

    #[test]
    fn never_overwrites_existing_chrome() {
        // Var olan nesne korunur: yalnızca yoksa tanımlanır.
        assert!(SCRIPT.contains("if (!has(w.chrome))"));
    }

    #[test]
    fn is_wrapped_in_try_catch() {
        assert!(SCRIPT.contains("try {"));
        assert!(SCRIPT.contains("} catch (_)"));
        assert!(SCRIPT.contains("})()"));
    }

    #[test]
    fn provides_event_stubs() {
        for needle in ["addListener", "removeListener", "hasListener", "onMessage"] {
            assert!(SCRIPT.contains(needle), "eksik: {needle}");
        }
    }

    #[test]
    fn performs_no_network_io() {
        for needle in ["fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket("] {
            assert!(!SCRIPT.contains(needle), "ağ çağrısı olmamalı: {needle}");
        }
    }
}
