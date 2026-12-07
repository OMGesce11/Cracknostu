//! Çoklu sekme motoru.
//!
//! Mimari: pencerenin kendi webview'ü (`main`) yalnızca arayüzü (kenar çubuğu,
//! sekme şeridi, adres çubuğu, ana sayfa) çizer. Her sekmenin sayfası ise
//! `Window::add_child` ile oluşturulan **ayrı bir alt webview** içinde açılır ve
//! arayüzün içerik alanına tam oturacak şekilde konumlandırılır.
//!
//! Bu yaklaşım sayesinde sayfalar gerçek bir tarayıcı gibi çalışır:
//! X-Frame-Options / CSP engelleri yoktur, çerezler ve oturumlar korunur.
//! Sekme yönetimi tamamen arayüzdedir; Rust tarafı yalnızca webview yaşam
//! döngüsünü ve ölçülerini yönetir.

use serde::Serialize;
use tauri::{
    webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Url, WebviewUrl,
};

use crate::{shield, vault};

/// Arayüzü çizen ana webview / pencere etiketi.
pub const MAIN_LABEL: &str = "main";

/// Alt webview olaylarının arayüze gönderildiği kanal.
const TAB_EVENT: &str = "tab-event";

/// Arayüze gönderilen olay yükü.
#[derive(Clone, Serialize)]
struct TabEvent {
    /// Olayı üreten sekme webview etiketi.
    label: String,
    /// "navigate" | "loading" | "loaded" | "title" | "blocked" | "new-window"
    kind: &'static str,
    url: String,
    title: String,
}

fn emit(app: &AppHandle, payload: TabEvent) {
    let _ = app.emit_to(MAIN_LABEL, TAB_EVENT, payload);
}

fn to_string_err(error: impl std::fmt::Display) -> String {
    error.to_string()
}

/// Adresi güvenli biçimde ayrıştırır; şema yoksa https varsayar.
fn parse_url(raw: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Adres boş olamaz".to_string());
    }

    let candidate = if trimmed.contains("://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };

    let url = candidate
        .parse::<Url>()
        .map_err(|error| format!("Geçersiz adres: {error}"))?;

    match url.scheme() {
        "http" | "https" => Ok(url),
        // Çevrimdışı kasa sayfaları kendi protokolümüzle açılır.
        vault::SCHEME if vault::is_vault_url(url.as_str()) => Ok(url),
        other => Err(format!("Desteklenmeyen protokol: {other}")),
    }
}

/// Yeni bir sekme webview'i oluşturur ve verilen dikdörtgene yerleştirir.
fn create_tab_webview(
    app: &AppHandle,
    label: &str,
    url: Url,
    area: (f64, f64, f64, f64),
) -> Result<(), String> {
    let window = app
        .get_window(MAIN_LABEL)
        .ok_or_else(|| "Ana pencere bulunamadı".to_string())?;

    let (x, y, width, height) = area;

    let nav_app = app.clone();
    let nav_label = label.to_string();

    let window_app = app.clone();

    let builder = WebviewBuilder::new(label, WebviewUrl::External(url))
        // Gizlilik kalkanı: sayfanın kendi betiklerinden önce çalışır.
        .initialization_script(shield::guard_script())
        // Sayfa içi gezinmeler arayüze bildirilir; bilinmeyen şemalar ve
        // zararlı olarak işaretlenen alan adları engellenir.
        .on_navigation(move |target| {
            let scheme = target.scheme();
            let mut allowed = match scheme {
                "http" | "https" => true,
                _ => vault::is_vault_url(target.as_str()),
            };

            let mut kind = if allowed { "navigate" } else { "blocked" };

            if allowed && scheme != vault::SCHEME {
                if let Some(host) = target.host_str() {
                    if shield::is_malware_host(host) {
                        allowed = false;
                        kind = "shield";
                    }
                }
            }

            emit(
                &nav_app,
                TabEvent {
                    label: nav_label.clone(),
                    kind,
                    url: target.to_string(),
                    title: String::new(),
                },
            );

            allowed
        })
        // Yükleme durumu arayüzde ilerleme çubuğunu besler.
        .on_page_load(|webview, payload| {
            let kind = match payload.event() {
                PageLoadEvent::Started => "loading",
                PageLoadEvent::Finished => "loaded",
            };

            emit(
                webview.app_handle(),
                TabEvent {
                    label: webview.label().to_string(),
                    kind,
                    url: payload.url().to_string(),
                    title: String::new(),
                },
            );
        })
        // Gerçek sayfa başlığı sekme başlığına yansır.
        .on_document_title_changed(|webview, title| {
            emit(
                webview.app_handle(),
                TabEvent {
                    label: webview.label().to_string(),
                    kind: "title",
                    url: String::new(),
                    title,
                },
            );
        })
        // target="_blank" bağlantıları yeni bir sekmede açılır.
        .on_new_window(move |target, _features| {
            emit(
                &window_app,
                TabEvent {
                    label: String::new(),
                    kind: "new-window",
                    url: target.to_string(),
                    title: String::new(),
                },
            );
            NewWindowResponse::Deny
        })
        .devtools(cfg!(debug_assertions));

    window
        .add_child(
            builder,
            LogicalPosition::new(x, y),
            LogicalSize::new(width.max(1.0), height.max(1.0)),
        )
        .map_err(to_string_err)?;

    Ok(())
}

fn hide_all(app: &AppHandle) {
    for (label, webview) in app.webviews() {
        if label == MAIN_LABEL {
            continue;
        }
        let _ = webview.hide();
    }
}

fn hide_others(app: &AppHandle, keep: &str) {
    for (label, webview) in app.webviews() {
        if label == MAIN_LABEL || label == keep {
            continue;
        }
        let _ = webview.hide();
    }
}

/// Aktif sekmeyi senkronize eder.
///
/// * `active` — görünür olacak sekme webview etiketi (`None` ise tümü gizlenir)
/// * `url` — sekmenin adresi
/// * `navigate` — `true` ise adrese yeniden gidilir
/// * `visible` — panel/modal açıkken `false` gönderilir
/// * `x, y, width, height` — içerik alanının mantıksal piksel ölçüleri
#[tauri::command]
pub async fn tab_sync(
    app: AppHandle,
    active: Option<String>,
    url: Option<String>,
    navigate: bool,
    visible: bool,
    focus: bool,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    if !visible {
        hide_all(&app);
        return Ok(());
    }

    if width < 2.0 || height < 2.0 {
        return Ok(());
    }

    let Some(label) = active else {
        hide_all(&app);
        return Ok(());
    };

    if let Some(webview) = app.get_webview(&label) {
        if navigate {
            if let Some(raw) = url.as_deref() {
                let parsed = parse_url(raw)?;
                webview.navigate(parsed).map_err(to_string_err)?;
            }
        }

        webview
            .set_position(LogicalPosition::new(x, y))
            .map_err(to_string_err)?;
        webview
            .set_size(LogicalSize::new(width, height))
            .map_err(to_string_err)?;
        webview.show().map_err(to_string_err)?;

        if focus {
            let _ = webview.set_focus();
        }
    } else {
        let raw = url.ok_or_else(|| "Adres belirtilmedi".to_string())?;
        let parsed = parse_url(&raw)?;
        create_tab_webview(&app, &label, parsed, (x, y, width, height))?;

        if focus {
            if let Some(created) = app.get_webview(&label) {
                let _ = created.set_focus();
            }
        }
    }

    hide_others(&app, &label);
    Ok(())
}

/// Sekmeyi (alt webview'i) kapatır.
#[tauri::command]
pub async fn tab_close(app: AppHandle, label: String) -> Result<(), String> {
    if let Some(webview) = app.get_webview(&label) {
        webview.close().map_err(to_string_err)?;
    }
    Ok(())
}

/// Sekmeyi yeniden yükler.
#[tauri::command]
pub async fn tab_reload(app: AppHandle, label: String) -> Result<(), String> {
    if let Some(webview) = app.get_webview(&label) {
        webview.reload().map_err(to_string_err)?;
    }
    Ok(())
}

/// Tüm sekme webview'lerini kapatır.
#[tauri::command]
pub async fn tabs_close_all(app: AppHandle) -> Result<(), String> {
    let labels: Vec<String> = app
        .webviews()
        .keys()
        .filter(|label| label.as_str() != MAIN_LABEL)
        .cloned()
        .collect();

    for label in labels {
        if let Some(webview) = app.get_webview(&label) {
            let _ = webview.close();
        }
    }

    Ok(())
}
