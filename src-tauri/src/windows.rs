//! Çoklu pencere yönetimi.
//!
//! Bir sekme "Yeni pencerede aç" ile ayrı bir Tauri penceresine taşınabilir;
//! "Tüm pencereleri tek pencerede birleştir" komutu ise açık tüm ayrı
//! pencerelerin sekmelerini ana pencereye geri getirir.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, Webview};

use crate::browser::MAIN_LABEL;
use crate::state::AppState;

/// Birleştirme sonrası ana pencereye gönderilen sekme adresleri.
const MERGE_EVENT: &str = "merge-tabs";

#[derive(Clone, Serialize)]
struct MergePayload {
    urls: Vec<String>,
}

/// Pencerenin kimliği ve (ayrı pencereyse) açılışta gösterilecek adres.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowBoot {
    pub label: String,
    pub initial_url: Option<String>,
    pub detached: bool,
}

/// Arayüz açılırken çağırır: bu pencere kim, hangi adresle açıldı?
#[tauri::command]
pub async fn window_boot(webview: Webview, state: State<'_, AppState>) -> Result<WindowBoot, String> {
    let label = webview.label().to_string();
    let initial_url = state.boot_of(&label);

    Ok(WindowBoot {
        detached: label != MAIN_LABEL,
        initial_url,
        label,
    })
}

/// Penceredeki açık sekmelerin adreslerini kaydeder (birleştirme için).
#[tauri::command]
pub async fn window_report_tabs(
    webview: Webview,
    state: State<'_, AppState>,
    urls: Vec<String>,
) -> Result<(), String> {
    state.set_tabs(webview.label(), urls);
    Ok(())
}

/// Bir sekmeyi ayrı pencerede açar (yalnızca masaüstü).
#[cfg(desktop)]
#[tauri::command]
pub async fn window_detach(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    title: String,
) -> Result<String, String> {
    crate::browser::open_detached_window(&app, &state, &url, &title)
}

/// Yeni pencere (isteğe bağlı gizli) açar.
///
/// Gizli pencerede gezinme geçmişe yazılmaz; pencere kapanırken çerez ve
/// önbellek verisi silinir (`lib.rs` pencere olayı).
#[cfg(desktop)]
#[tauri::command]
pub async fn window_new(
    app: AppHandle,
    state: State<'_, AppState>,
    private: Option<bool>,
) -> Result<String, String> {
    crate::browser::open_window(&app, &state, None, "", private.unwrap_or(false))
}

/// Mobilde ayrı pencere yok.
#[cfg(mobile)]
#[tauri::command]
pub async fn window_new(private: Option<bool>) -> Result<String, String> {
    let _ = private;
    Err("Bu sürümde ayrı pencere yok".to_string())
}

/// Mobilde pencere çoğaltma desteklenmez.
#[cfg(mobile)]
#[tauri::command]
pub async fn window_detach(url: String, title: String) -> Result<String, String> {
    let _ = (url, title);
    Err("Bu sürümde ayrı pencere yok; sekme aynı pencerede açılır".to_string())
}

/// Açık tüm ayrı pencerelerin sekmelerini ana pencerede toplar.
#[tauri::command]
pub async fn window_merge_all(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<String>, String> {
    let targets: Vec<String> = app
        .webview_windows()
        .keys()
        .filter(|label| label.as_str() != MAIN_LABEL)
        .cloned()
        .collect();

    let mut urls: Vec<String> = Vec::new();

    for label in &targets {
        urls.extend(state.tabs_of(label));

        if let Some(window) = app.get_webview_window(label) {
            let _ = window.close();
        }
        state.forget_window(label);
    }

    if !urls.is_empty() {
        let _ = app.emit_to(MAIN_LABEL, MERGE_EVENT, MergePayload { urls: urls.clone() });
    }

    Ok(urls)
}

/// Açık ayrı pencerelerin etiketlerini döndürür (arayüz göstergesi için).
#[tauri::command]
pub async fn window_list(app: AppHandle) -> Result<Vec<String>, String> {
    Ok(app
        .webview_windows()
        .keys()
        .filter(|label| label.as_str() != MAIN_LABEL)
        .cloned()
        .collect())
}
