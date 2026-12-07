//! Sayfa içi araçlar: sayfa içinde bul, yakınlaştırma, tam ekran, tarama
//! verilerini silme ve çıkış.
//!
//! Hepsi **sekme webview'i** üzerinde çalışır; komutlar `label` ile hangi
//! sekmenin hedeflendiğini söyler. Mobilde alt webview API'si olmadığı için
//! yakınlaştırma/tam ekran sessizce atlanır, geri kalanlar çalışır.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State, Webview};

use crate::jsbridge;
use crate::state::AppState;

/// Sayfa içinde bul sonucu.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FindResult {
    /// Eşleşme sayısı.
    pub matches: usize,
    /// Etkin eşleşmenin sırası (1 tabanlı, 0 = yok).
    pub index: usize,
    /// Arama hâlâ açık mı?
    pub active: bool,
}

fn require_label(label: &str) -> Result<(), String> {
    if label.trim().is_empty() {
        return Err("Sekme etiketi boş".to_string());
    }
    Ok(())
}

/// Sayfada arama başlatır; eşleşmeler vurgulanır.
#[tauri::command]
pub async fn page_find(
    app: AppHandle,
    label: String,
    query: String,
) -> Result<FindResult, String> {
    require_label(&label)?;
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let quoted = serde_json::to_string(&query).map_err(|_| "Arama metni geçersiz".to_string())?;
    let raw = jsbridge::eval_json(
        &webview,
        &format!("window.__cnFind ? window.__cnFind.start({quoted}) : 'null'"),
        Duration::from_millis(900),
    )
    .await?;

    let text = jsbridge::plain(&raw);
    Ok(serde_json::from_str::<FindResult>(&text).unwrap_or_default())
}

/// Bir sonraki/önceki eşleşmeye geçer.
#[tauri::command]
pub async fn page_find_step(
    app: AppHandle,
    label: String,
    backward: bool,
) -> Result<FindResult, String> {
    require_label(&label)?;
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let flag = if backward { "true" } else { "false" };
    let raw = jsbridge::eval_json(
        &webview,
        &format!("window.__cnFind ? window.__cnFind.step({flag}) : 'null'"),
        Duration::from_millis(700),
    )
    .await?;

    let text = jsbridge::plain(&raw);
    Ok(serde_json::from_str::<FindResult>(&text).unwrap_or_default())
}

/// Aramayı kapatır, vurguları temizler.
#[tauri::command]
pub async fn page_find_stop(app: AppHandle, label: String) -> Result<(), String> {
    if let Some(webview) = app.get_webview(&label) {
        let _ = webview.eval("window.__cnFind && window.__cnFind.stop();".to_string());
    }
    Ok(())
}

/// Sekme yakınlaştırmasını ayarlar (0,25–3,0).
#[tauri::command]
pub async fn page_zoom(app: AppHandle, label: String, scale: f64) -> Result<f64, String> {
    require_label(&label)?;
    let clamped = scale.clamp(0.25, 3.0);

    #[cfg(desktop)]
    {
        let webview = app
            .get_webview(&label)
            .ok_or_else(|| "Sekme bulunamadı".to_string())?;
        webview
            .set_zoom(clamped)
            .map_err(|error| format!("Yakınlaştırma uygulanamadı: {error}"))?;
    }

    #[cfg(mobile)]
    {
        let _ = &app;
    }

    Ok(clamped)
}

/// Pencereyi tam ekrana alır / çıkarır (yalnızca masaüstü).
#[tauri::command]
pub async fn window_fullscreen(app: AppHandle, label: String, on: bool) -> Result<bool, String> {
    require_label(&label)?;

    #[cfg(desktop)]
    {
        let webview = app
            .get_webview(&label)
            .ok_or_else(|| "Sekme bulunamadı".to_string())?;
        // Tauri 2'de `Webview::window()` doğrudan `Window` döndürür (Option değil);
        // masaüstünde webview her zaman bir pencerenin içindedir.
        let window = webview.window();
        window
            .set_fullscreen(on)
            .map_err(|error| format!("Tam ekran değiştirilemedi: {error}"))?;
        Ok(on)
    }

    #[cfg(mobile)]
    {
        let _ = (app, label, on);
        Ok(false)
    }
}

/// Uygulamadan çıkar.
#[tauri::command]
pub async fn app_quit(app: AppHandle) -> Result<(), String> {
    app.exit(0);
    #[allow(unreachable_code)]
    Ok(())
}

/// Pencerenin sekmelerinin çerez/önbellek verisini siler.
///
/// Geçmiş kayıtları ayrıca `seal_clear("history")` ile silinir; arayüz bunu
/// kullanıcının onayına göre çağırır.
#[tauri::command]
pub async fn browser_data_clear(
    app: AppHandle,
    state: State<'_, AppState>,
    webview: Webview,
) -> Result<usize, String> {
    #[cfg(desktop)]
    {
        // Arayüz webview'inin etiketi aynı zamanda pencere etiketidir; o
        // pencerenin tüm sekme webview'leri + kendisi temizlenir.
        let window = webview.label().to_string();
        let mut labels = state.owned_webviews(&window);
        labels.push(window);
        labels.sort();
        labels.dedup();

        let mut cleared = 0usize;
        for id in labels {
            if let Some(view) = app.get_webview(&id) {
                if view.clear_all_browsing_data().is_ok() {
                    cleared += 1;
                }
            }
        }
        Ok(cleared)
    }

    #[cfg(mobile)]
    {
        let _ = (&app, &state, &webview);
        Err("Tarama verisi temizleme yalnızca masaüstünde çalışır".to_string())
    }
}
