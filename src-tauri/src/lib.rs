mod background;
mod browser;
mod cursors;
mod editor;
mod finder;
mod extensions;
mod page;
mod p2p_downloads;
mod jsbridge;
mod history;
mod media;
mod reader;
mod seal;
mod shield;
mod state;
mod turbo;
mod ua;
mod updates;
mod vault;
mod windows;
mod zapper;

use state::AppState;
use tauri::Manager;

/// Donanım hızlandırmayı **açık** tutan ortam temizliği.
///
/// WebKitGTK (Linux) video karelerini GPU üzerinden sunmak için birleştirme
/// (compositing) ve DMA-BUF yolunu kullanır. Bu yolları kapatan değişkenler
/// (dağıtım paketlerinde, Flatpak/Snap sarmalayıcılarında sık görülür) video
/// oynatmayı yazılım çözümlemeye düşürür: kare atlaması, ses/video kayması.
/// Burada yalnızca **kapatan** değişkenler kaldırılır; başka hiçbir ortam
/// değişkenine dokunulmaz ve ağ/DNS yığınına müdahale edilmez.
///
/// Windows'ta GPU rasterizasyonu, sıfır kopya ve donanımsal video kod çözme
/// `tauri.conf.json` içindeki `additionalBrowserArgs` ile açılır.
fn tune_graphics() {
    // WebKitGTK: birleştirmeyi / DMA-BUF yolunu kapatmaya çalışan değişkenler.
    for key in [
        "WEBKIT_DISABLE_COMPOSITING_MODE",
        "WEBKIT_DISABLE_DMABUF_RENDERER",
    ] {
        if std::env::var_os(key).is_some() {
            std::env::remove_var(key);
        }
    }

    // Yazılım OpenGL'e zorlayan değişken (ör. uzak masaüstü araçları).
    for key in ["LIBGL_ALWAYS_SOFTWARE", "GALLIUM_DRIVER"] {
        if let Some(value) = std::env::var_os(key) {
            let text = value.to_string_lossy().to_ascii_lowercase();
            if key == "LIBGL_ALWAYS_SOFTWARE" || text == "softpipe" || text == "llvmpipe" {
                std::env::remove_var(key);
            }
        }
    }

    // GStreamer: yazılım video havuzuna sabitleyen kısıt kaldırılır.
    if std::env::var_os("GST_VIDEO_SINK").is_some() {
        let value = std::env::var("GST_VIDEO_SINK").unwrap_or_default();
        if value.to_ascii_lowercase().contains("fake") {
            std::env::remove_var("GST_VIDEO_SINK");
        }
    }

    #[cfg(target_os = "linux")]
    tune_codecs();
}

/// **H.264/MP4 tercihi** — ağır AV1 ve VP9 yazılım çözücüleri devre dışı.
///
/// YouTube gibi siteler oynatıcıyı kurarken `MediaSource.isTypeSupported(...)`
/// ile motorun hangi kodekleri çözebildiğini sorar. WebKitGTK bu listeyi
/// GStreamer kayıt defterinden üretir. AV1/VP9 çözücüleri **sıfır önceliğe**
/// (GST_RANK_NONE = 0) çekildiğinde motor bu tipleri desteklemediğini bildirir
/// ve site **H.264/MP4 (avc1)** akışına düşer: hem videolar anında başlar hem
/// de Shorts'ta aşağı kaydırırken ikinci/üçüncü video donmaz.
///
/// * `avdec_h264:MAX` — H.264 yazılımsal çözücü birincil (her dağıtımda var).
/// * `vp9dec`, `av1dec`, `dav1ddec`, `vavp9dec`, `vaav1dec` … → `0`.
/// * Kullanıcı `GST_PLUGIN_FEATURE_RANK` değişkenini kendisi verdiyse **dokunulmaz**
///   (kendi tercihi geçerlidir).
///
/// Değişken GStreamer ilk kez başlatılmadan **önce** yazılmalıdır; bu yüzden
/// `run()` içinde, herhangi bir webview oluşturulmadan önce çağrılır.
#[cfg(target_os = "linux")]
fn tune_codecs() {
    const RANK_ENV: &str = "GST_PLUGIN_FEATURE_RANK";
    if std::env::var_os(RANK_ENV).is_some() {
        return;
    }

    // Sıfır öncelik: bu çözücüler "yok" sayılır.
    let disabled = [
        "vp9dec",
        "vp9alphadecodebin",
        "vavp9dec",
        "av1dec",
        "av1alphadecodebin",
        "dav1ddec",
        "vaav1dec",
    ];
    let mut value = String::from("avdec_h264:MAX");
    for feature in disabled {
        value.push(',');
        value.push_str(feature);
        value.push_str(":0");
    }
    std::env::set_var(RANK_ENV, value);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Webview oluşturulmadan **önce** çalışmalı: GPU/medya yolu hazır olsun.
    tune_graphics();

    tauri::Builder::default()
        .manage(AppState::default())
        .manage(p2p_downloads::P2PDownloadState::default())
        .plugin(tauri_plugin_p2p_downloads::init())
        .manage(updates::UpdateState::default())
        .plugin(tauri_plugin_update_installer::init())
        // Akıllı hızlandırma ve kurtarma motorunun çalışma zamanı durumu.
        .manage(turbo::TurboRuntime::default())
        // Yerel dosya seçici: arka plan videosu için yalnızca dosya yolu alınır.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_deep_link::init())
        // Çevrimdışı kasa sayfaları `vault://localhost/<id>/…` adresinden sunulur.
        .register_uri_scheme_protocol(vault::SCHEME, |context, request| {
            vault::serve(context, request)
        })
        .invoke_handler(tauri::generate_handler![
            p2p_downloads::p2p_download_begin,
            p2p_downloads::p2p_download_write,
            p2p_downloads::p2p_download_finish,
            p2p_downloads::p2p_download_abort,
            updates::update_check,
            updates::update_download,
            updates::update_open,
            browser::tab_sync,
            browser::tab_close,
            browser::tab_reload,
            browser::tabs_close_all,
            // Geri/ileri: webview'in kendi yerleşik geçmişi.
            history::tab_history,
            // Akıllı RAM Tasarrufu: arka plan sekmesini uyut / uyandır.
            browser::tab_hibernate,
            windows::window_boot,
            windows::window_report_tabs,
            windows::window_detach,
            windows::window_new,
            windows::window_merge_all,
            windows::window_list,
            vault::vault_save,
            vault::vault_list,
            vault::vault_delete,
            vault::vault_page_url,
            shield::shield_status,
            shield::shield_toggle,
            zapper::zapper_arm,
            zapper::zapper_disarm,
            zapper::zapper_poll,
            zapper::zapper_rules,
            zapper::zapper_clear,
            zapper::zapper_forget,
            reader::reader_extract,
            reader::pdf_save,
            extensions::extensions_list,
            extensions::extensions_toggle,
            extensions::extensions_add,
            extensions::extensions_remove,
            extensions::extensions_apply,
            extensions::extensions_fetch,
            extensions::extensions_search,
            editor::editor_open,
            editor::editor_close,
            editor::editor_status,
            editor::editor_save,
            editor::editor_reset,
            editor::editor_sites,
            editor::editor_forget,
            seal::seal_status,
            seal::seal_self_test,
            seal::seal_put,
            seal::seal_list,
            seal::seal_delete,
            seal::seal_clear,
            seal::seal_master_set,
            seal::seal_master_unlock,
            seal::seal_master_clear,
            seal::seal_lock,
            seal::doh_probe,
            page::page_find,
            page::page_find_step,
            page::page_find_stop,
            page::page_zoom,
            page::window_fullscreen,
            page::app_quit,
            page::browser_data_clear,
            // Ortak oturum: imleçler sayfa içinde çizilir (kabuk altında kalmasın).
            cursors::co_cursor_push,
            cursors::co_cursor_clear,
            cursors::co_cursor_read,
            cursors::co_page_action,
            // Arka plan: seçilen dosya `asset://` kapsamına eklenir (base64 yok).
            background::background_asset_allow,
            // Akıllı Hızlandırma ve Bağlantı Kurtarma Motoru.
            turbo::turbo_settings,
            turbo::turbo_save_settings,
            turbo::turbo_apply,
            turbo::turbo_stats,
            turbo::turbo_clear_cache,
            turbo::turbo_recover,
            turbo::turbo_probe,
            turbo::turbo_recover_open,
            turbo::turbo_retry_start,
            turbo::turbo_retry_stop,
            turbo::turbo_text_mode,
        ])
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Started) {
                p2p_downloads::abort_owner(webview.app_handle().clone(), webview.label().to_string());
            }
        })
        // Gizli pencere kapanırken çerez/önbellek verisi silinir.
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                let label = window.label().to_string();
                let app: &tauri::AppHandle = window.app_handle();
                p2p_downloads::abort_owner(app.clone(), label.clone());
                let state = app.state::<AppState>();
                if state.is_private(&label) {
                    #[cfg(desktop)]
                    for id in state.owned_webviews(&label) {
                        if let Some(webview) = app.get_webview(&id) {
                            let _ = webview.clear_all_browsing_data();
                        }
                    }
                    state.forget_window(&label);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("Cracknostu başlatılamadı");
}
