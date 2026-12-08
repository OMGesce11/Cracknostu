//! Sekme geçmişi — geri / ileri.
//!
//! Sayfaya **hiçbir betik enjekte edilmez**; bu komut webview'in kendi yerleşik
//! geçmişinde gezinir (`history.back()` / `history.forward()`). Adres çubuğu
//! ardından Rust'ın yerleşik `on_navigation` / `on_page_load` olaylarından
//! güncellenir.
//!
//! Buton, gezinmeyi sayfa yeniden yüklenmeden başlatır; SPA girdileri dâhil
//! normal bir tarayıcı gibi çalışır.

use std::time::Duration;

use tauri::{AppHandle, Manager};

use crate::jsbridge;

/// Geri/ileri komutunun zaman aşımı.
const HISTORY_TIMEOUT: Duration = Duration::from_millis(600);

/// Sekmenin **kendi** geçmişinde geri/ileri gider.
///
/// Başarılıysa `true` döner; webview yoksa arayüz kendi yerel yığınını kullanır.
#[tauri::command]
pub async fn tab_history(app: AppHandle, label: String, direction: String) -> bool {
    let Some(webview) = app.get_webview(&label) else {
        return false;
    };

    let script = if direction.eq_ignore_ascii_case("forward") {
        "history.forward(); \"ok\""
    } else {
        "history.back(); \"ok\""
    };

    jsbridge::eval_json(&webview, script, HISTORY_TIMEOUT)
        .await
        .is_ok()
}
