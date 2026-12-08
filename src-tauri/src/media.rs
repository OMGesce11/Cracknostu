//! Medya motoru ayarları (otomatik oynatma).
//!
//! ## 1) Kesintisiz oynatma (otomatik oynatma)
//!
//! Varsayılan WebKit/WebView2 politikası **kullanıcı etkileşimi olmadan**
//! oynatmayı engeller. YouTube Shorts'ta bu, ikinci/üçüncü videonun siyah
//! kalmasına yol açar: sayfa `video.play()` çağırır, motor isteği reddeder ve
//! yeni `<video>` öğesinin hiçbir zaman akışı gelmez. Alt webview oluşturulur
//! oluşturulmaz aşağıdaki ayarlar uygulanır:
//!
//! | Ayar | Etkisi |
//! | --- | --- |
//! | `media-playback-requires-user-gesture = false` | tıklama beklemeden oynat |
//! | `enable-media-stream = true` | `getUserMedia`/WebRTC akışları |
//! | `enable-mediasource = true` | MSE (`blob:` kaynaklı YouTube akışı) |
//! | `media-playback-allows-inline = true` | satır içi (tam ekrana zorlamaz) |
//!
//! Windows'ta WebView2 (Chromium) bu ayarları API olarak sunmaz; eşdeğeri
//! `--autoplay-policy=no-user-gesture-required` bayrağıdır ve
//! `tauri.conf.json` → `additionalBrowserArgs` içinde verilir.
//!
//! ## 2) Neden `<video>` / `MediaSource` temizliği **yok**?
//!
//! Bir önceki sürümde ekran dışındaki eski videoların tamponlarını bırakan bir
//! sayfa betiği (`media.js`) vardı. YouTube Shorts'un oynatıcısı medya
//! kaynağını kendi yönettiği için bu müdahale kaydırılan videoların
//! açılmamasına yol açtı; betik **tamamen kaldırıldı**. Artık hiçbir betik
//! `<video>` öğesine, `MediaSource`/`SourceBuffer` nesnesine ya da oynatma
//! durumuna dokunmaz. Bellek yönetimi yalnızca iki güvenli yolla yapılır:
//! otomatik oynatma ayarları (aşağıda) ve arka plan sekmelerini uyutma
//! (`tab_hibernate`).

use tauri::Webview;

/// Alt webview'e otomatik oynatma ayarlarını uygular.
///
/// Kapanış `with_webview` ile **ana iş parçacığında** çalışır; bu yüzden
/// çağrı `tab_sync` (iş parçacığı) içinden güvenlidir. Hata olsa bile sekme
/// açılmaya devam eder: medya ayarı bir “iyileştirme”dir, zorunluluk değil.
#[cfg(desktop)]
pub fn apply_autoplay(webview: &Webview) {
    #[cfg(target_os = "linux")]
    {
        use webkit2gtk::{SettingsExt, WebViewExt};

        let _ = webview.with_webview(|handle| {
            // `inner()` WebKitGTK'da `webkit2gtk::WebView` verir.
            let view = handle.inner();
            if let Some(settings) = view.settings() {
                settings.set_media_playback_requires_user_gesture(false);
                settings.set_enable_media_stream(true);
                settings.set_enable_mediasource(true);
                settings.set_media_playback_allows_inline(true);
            }
        });
    }

    #[cfg(not(target_os = "linux"))]
    {
        // Windows: `--autoplay-policy=no-user-gesture-required`
        // (tauri.conf.json → additionalBrowserArgs).
        // macOS: WKWebView politikası Rust'tan verilemez; sayfa içi
        // `media.js` reddedilen `play()` çağrısını yeniden dener.
        let _ = webview;
    }
}

/// Mobilde ayrı webview ayarı yoktur (sayfa arayüz katmanında gösterilir).
#[cfg(mobile)]
pub fn apply_autoplay(_webview: &Webview) {}
