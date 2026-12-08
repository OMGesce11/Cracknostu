//! Medya motoru ayarları — oynatma, GPU hızlandırma ve disk önbelleği.
//!
//! ## 0) Tek çağrı, tek yer
//!
//! `apply_webview_settings` her alt webview oluşturulduğunda çalışır ve
//! aşağıdakileri **idempotent** biçimde uygular:
//!
//! | Ayar | Etkisi |
//! | --- | --- |
//! | `media-playback-requires-user-gesture = false` | tıklama beklemeden oynat |
//! | `enable-mediasource = true` | MSE (`blob:` kaynaklı akışlar) |
//! | `enable-media-stream = true` | `getUserMedia` / WebRTC |
//! | `enable-page-cache = true` | geri/ileri anında (önbellekten) |
//! | `hardware-acceleration-policy = ALWAYS` | GPU birleştirme zorunlu |
//! | WebContext `cache-model = WEB_BROWSER` | disk önbelleği (görsel/font/JS) |
//!
//! ## 1) Kesintisiz oynatma (otomatik oynatma)
//!
//! Varsayılan WebKit/WebView2 politikası **kullanıcı etkileşimi olmadan**
//! oynatmayı engeller. YouTube Shorts'ta bu, ikinci/üçüncü videonun siyah
//! kalmasına yol açar: sayfa `video.play()` çağırır, motor isteği reddeder ve
//! yeni `<video>` öğesinin hiçbir zaman akışı gelmez. Bu yüzden oynatma izni
//! alt webview oluşturulur oluşturulmaz verilir.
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
//! (`tab_hibernate`). Bu üç ayar dışında medya motoruna **hiç** dokunulmaz.

use tauri::Webview;

/// Alt webview'e oynatma, GPU ve önbellek ayarlarını uygular.
///
/// Kapanış `with_webview` ile **ana iş parçacığında** çalışır; bu yüzden
/// çağrı `tab_sync` (iş parçacığı) içinden güvenlidir. Hata olsa bile sekme
/// açılmaya devam eder: medya ayarı bir “iyileştirme”dir, zorunluluk değil.
#[cfg(desktop)]
pub fn apply_webview_settings(webview: &Webview) {
    #[cfg(target_os = "linux")]
    {
        use webkit2gtk::{
            CacheModel, HardwareAccelerationPolicy, SettingsExt, WebContextExt, WebViewExt,
        };

        let _ = webview.with_webview(|handle| {
            // `inner()` WebKitGTK'da `webkit2gtk::WebView` verir.
            let view = handle.inner();
            if let Some(settings) = view.settings() {
                // 1) Oynatma: sayfa kendi oynatıcısını yönetir, tıklama beklemez.
                settings.set_media_playback_requires_user_gesture(false);
                settings.set_enable_mediasource(true);
                settings.set_enable_media_stream(true);
                // 2) Geri/ileri anında: sayfa önbelleği.
                settings.set_enable_page_cache(true);
                // 3) GPU birleştirme/donanım hızlandırma her zaman açık.
                settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Always);
            }

            // 4) Disk önbelleği: görseller, yazı tipleri ve betikler yerelden
            //    milisaniyeler içinde gelir (süreç genelindeki WebContext).
            if let Some(context) = view.context() {
                context.set_cache_model(CacheModel::WebBrowser);
            }
        });
    }

    #[cfg(not(target_os = "linux"))]
    {
        // Windows: `--autoplay-policy=no-user-gesture-required`
        // (tauri.conf.json → additionalBrowserArgs). Sayfaya betik enjekte
        // edilmez; motor kendi varsayılanlarıyla oynatır.
        let _ = webview;
    }
}

/// Mobilde ayrı webview ayarı yoktur (sayfa arayüz katmanında gösterilir).
#[cfg(mobile)]
pub fn apply_webview_settings(_webview: &Webview) {}
