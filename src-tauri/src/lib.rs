mod background;
mod browser;
mod chrome;
mod cursors;
mod editor;
mod finder;
mod extensions;
mod page;
mod jsbridge;
mod location;
mod media;
mod reader;
mod seal;
mod shield;
mod state;
mod turbo;
mod ua;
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
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Webview oluşturulmadan **önce** çalışmalı: GPU/medya yolu hazır olsun.
    tune_graphics();

    tauri::Builder::default()
        .manage(AppState::default())
        // Akıllı hızlandırma ve kurtarma motorunun çalışma zamanı durumu.
        .manage(turbo::TurboRuntime::default())
        // Yerel dosya seçici: arka plan videosu için yalnızca dosya yolu alınır.
        .plugin(tauri_plugin_dialog::init())
        // Çevrimdışı kasa sayfaları `vault://localhost/<id>/…` adresinden sunulur.
        .register_uri_scheme_protocol(vault::SCHEME, |context, request| {
            vault::serve(context, request)
        })
        .invoke_handler(tauri::generate_handler![
            browser::tab_sync,
            browser::tab_close,
            browser::tab_reload,
            browser::tabs_close_all,
            // Adres çubuğu: yalnızca ana çerçevenin gerçek adresi + yerel geçmiş.
            location::tab_location,
            location::tab_history,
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
        // Gizli pencere kapanırken çerez/önbellek verisi silinir.
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                let label = window.label().to_string();
                let app: &tauri::AppHandle = window.app_handle();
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
