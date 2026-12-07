//! Çoklu sekme motoru.
//!
//! Mimari: pencerenin kendi webview'ü (`main` ya da `w1`, `w2` …) yalnızca
//! arayüzü (kenar çubuğu, sekme şeridi, adres çubuğu, ana sayfa) çizer. Her
//! sekmenin sayfası ise `Window::add_child` ile oluşturulan **ayrı bir alt
//! webview** içinde açılır ve arayüzün ilgili panel dikdörtgenine oturacak
//! şekilde konumlandırılır.
//!
//! Bölünmüş ekran bu yüzden doğal olarak desteklenir: aynı anda birden çok
//! panel gönderilir, her biri kendi dikdörtgenine yerleşir.
//!
//! Bu yaklaşım sayesinde sayfalar gerçek bir tarayıcı gibi çalışır:
//! X-Frame-Options / CSP engelleri yoktur, çerezler ve oturumlar korunur.
//!
//! ## Mobil (Android/iOS)
//!
//! Tauri'nin alt webview API'si (`Window::add_child`) yalnızca masaüstünde
//! derlenir. Bu yüzden mobilde `tab_sync` sessizce hiçbir şey yapmaz; sayfa
//! içeriği arayüzün kendi katmanında (`src/components/WebStage.tsx`) çerçeve
//! (iframe) ile gösterilir. Arayüz, sekmeler, kasa ve temiz PDF akışı aynıdır.

#![cfg_attr(mobile, allow(dead_code, unused_imports))]

use serde::{Deserialize, Serialize};
use tauri::{
    webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, Url, Webview, WebviewUrl,
};

use crate::state::AppState;
use crate::{editor, extensions, finder, reader, seal, shield, ua, vault, zapper};

/// Ana pencerenin etiketi.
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

/// Görünür bir panelin isteği (bölünmüş ekran desteği).
#[derive(Clone, Deserialize)]
pub struct PaneRequest {
    /// Sekme webview etiketi (uygulama genelinde benzersiz).
    pub label: String,
    /// Panelde gösterilecek adres.
    pub url: Option<String>,
    /// `true` ise adrese yeniden gidilir.
    pub navigate: bool,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Arayüzün gönderdiği senkronizasyon isteği.
#[derive(Deserialize)]
pub struct TabSyncRequest {
    /// Aynı anda görünen paneller. Boşsa bu pencerenin tüm sekmeleri gizlenir.
    pub panes: Vec<PaneRequest>,
    /// Modal/panel açıkken `false`; alt webview'ler gizlenir.
    pub visible: bool,
    /// Klavye odağı verilecek panel etiketi.
    pub focus: Option<String>,
}

fn emit(app: &AppHandle, ui_label: &str, payload: TabEvent) {
    let _ = app.emit_to(ui_label.to_string(), TAB_EVENT, payload);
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
#[cfg(desktop)]
fn create_tab_webview(
    app: &AppHandle,
    ui_label: &str,
    window: &tauri::Window,
    label: &str,
    url: Url,
    area: (f64, f64, f64, f64),
) -> Result<(), String> {
    let (x, y, width, height) = area;

    let nav_app = app.clone();
    let nav_label = label.to_string();
    let nav_ui = ui_label.to_string();

    let window_app = app.clone();
    let new_ui = ui_label.to_string();
    let load_ui = ui_label.to_string();
    let title_ui = ui_label.to_string();
    let history_ui = ui_label.to_string();

    let builder = WebviewBuilder::new(label, WebviewUrl::External(url))
        // Chrome kimliği: Web Store ve Google “Chrome İndir” uyarısı göstermez.
        // Platforma göre seçilir (Windows/macOS/Linux/Android Chrome sürümü).
        .user_agent(&ua::chrome_user_agent())
        // Gizlilik kalkanı: sayfanın kendi betiklerinden önce çalışır.
        .initialization_script(shield::guard_script())
        // Element zapper: seçim modu, vurgulama ve kalıcı gizleme kuralları.
        .initialization_script(zapper::script())
        // Canlı sayfa düzenleyici: varsayılan KAPALI, yalnızca tanım enjekte edilir.
        .initialization_script(editor::script())
        // Sayfa içinde bul: yalnızca arama başlatılınca sayfaya dokunur.
        .initialization_script(finder::script())
        // Temiz okuma: menüleri/reklamları atlayan içerik çıkarıcısı.
        .initialization_script(reader::script())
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
                &nav_ui,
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
        .on_page_load(move |webview, payload| {
            let kind = match payload.event() {
                PageLoadEvent::Started => "loading",
                PageLoadEvent::Finished => "loaded",
            };

            // Kayıtlı zapper kuralları her yüklemede yeniden uygulanır.
            if matches!(payload.event(), PageLoadEvent::Finished) {
                zapper::apply_for(&webview, payload.url().as_str());
                // Kaydedilmiş sayfa düzenlemeleri (düzenleme modu kapalı olsa da).
                editor::apply_for(&webview, payload.url().as_str());

                // Geçmiş: her ziyaret cihaza özel anahtarla şifrelenip yazılır.
                // Gizli pencerelerde hiç kaydedilmez.
                let app_handle = webview.app_handle();
                let private = app_handle
                    .state::<AppState>()
                    .is_private(&history_ui);
                if !private {
                    // Diske yazma ana sayfa yükleme iş parçacığını bekletmesin.
                    let seal_app = app_handle.clone();
                    let seal_url = payload.url().to_string();
                    let _ = tauri::async_runtime::spawn_blocking(move || {
                        seal::record_visit(&seal_app, &seal_url, "");
                    });
                }
            }

            // Etkin eklentiler (gece modu, reklam atlama, userscript'ler …).
            // Aynı belgede iki kez çalışmaz: betikler kendi kimliğiyle korunur.
            extensions::inject(&webview, payload.url().as_str());

            emit(
                webview.app_handle(),
                &load_ui,
                TabEvent {
                    label: webview.label().to_string(),
                    kind,
                    url: payload.url().to_string(),
                    title: String::new(),
                },
            );
        })
        // Gerçek sayfa başlığı sekme başlığına yansır.
        .on_document_title_changed(move |webview, title| {
            emit(
                webview.app_handle(),
                &title_ui,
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
                &new_ui,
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

/// Bu arayüz penceresine ait, o an görünmeyen sekmeleri gizler.
#[cfg(desktop)]
fn hide_tabs(app: &AppHandle, state: &AppState, ui_label: &str, keep: &[String]) {
    let mut alive: Vec<String> = Vec::new();

    for label in state.owned_webviews(ui_label) {
        match app.get_webview(&label) {
            // Kapanmış webview'ler kayıttan düşer.
            None => continue,
            Some(webview) => {
                if !keep.iter().any(|item| item == &label) {
                    let _ = webview.hide();
                }
                alive.push(label);
            }
        }
    }

    for label in keep {
        if !alive.iter().any(|item| item == label) {
            alive.push(label.clone());
        }
    }

    state.set_owned_webviews(ui_label, alive);
}

/// Görünen panelleri senkronize eder.
///
/// * `request.panes` — aynı anda görünecek paneller ve dikdörtgenleri
/// * `request.visible` — `false` ise bu pencerenin tüm sekmeleri gizlenir
/// * `request.focus` — klavye odağı verilecek panel
#[cfg(desktop)]
#[tauri::command]
pub async fn tab_sync(
    app: AppHandle,
    webview: Webview,
    state: State<'_, AppState>,
    request: TabSyncRequest,
) -> Result<(), String> {
    let ui_label = webview.label().to_string();
    let window = webview.window();

    if !request.visible {
        let all: Vec<String> = state.owned_webviews(&ui_label);
        for label in &all {
            if let Some(child) = app.get_webview(label) {
                let _ = child.hide();
            }
        }
        return Ok(());
    }

    let mut keep: Vec<String> = Vec::with_capacity(request.panes.len());

    for pane in request.panes.iter() {
        if pane.width < 2.0 || pane.height < 2.0 {
            continue;
        }

        if let Some(existing) = app.get_webview(&pane.label) {
            if pane.navigate {
                if let Some(raw) = pane.url.as_deref() {
                    let parsed = parse_url(raw)?;
                    existing.navigate(parsed).map_err(to_string_err)?;
                }
            }
            existing
                .set_position(LogicalPosition::new(pane.x, pane.y))
                .map_err(to_string_err)?;
            existing
                .set_size(LogicalSize::new(pane.width, pane.height))
                .map_err(to_string_err)?;
            existing.show().map_err(to_string_err)?;
        } else {
            let raw = pane
                .url
                .clone()
                .ok_or_else(|| "Adres belirtilmedi".to_string())?;
            let parsed = parse_url(&raw)?;
            create_tab_webview(
                &app,
                &ui_label,
                &window,
                &pane.label,
                parsed,
                (pane.x, pane.y, pane.width, pane.height),
            )?;
        }

        keep.push(pane.label.clone());
    }

    hide_tabs(&app, &state, &ui_label, &keep);

    if let Some(label) = request.focus {
        if keep.iter().any(|item| item == &label) {
            if let Some(child) = app.get_webview(&label) {
                let _ = child.set_focus();
            }
        }
    }

    Ok(())
}

/// Mobilde ayrı webview yoktur; sayfa arayüz katmanında gösterilir.
#[cfg(mobile)]
#[tauri::command]
pub async fn tab_sync(request: TabSyncRequest) -> Result<(), String> {
    let _ = request;
    Ok(())
}

/// Alt webview'i kapatır.
///
/// `Webview::close` (ve `hide`/`show`/`set_focus` gibi yerleşim metotları)
/// Tauri v2'de yalnızca `#[cfg(desktop)]` hedeflerinde tanımlıdır. Mobilde
/// uygulamanın tek bir webview'i olur ve sekmeler arayüz katmanında
/// (iframe) gösterildiği için kapatılacak alt webview yoktur; bu yüzden mobil
/// sürüm yalnızca sekme kaydının temizlenmesine izin verir.
#[cfg(desktop)]
fn close_child_webview(app: &AppHandle, label: &str) -> Result<(), String> {
    if let Some(child) = app.get_webview(label) {
        child.close().map_err(to_string_err)?;
    }
    Ok(())
}

/// Mobilde alt webview bulunmaz; kapatma isteği sessizce yok sayılır.
#[cfg(mobile)]
fn close_child_webview(app: &AppHandle, label: &str) -> Result<(), String> {
    let _ = (app, label);
    Ok(())
}

/// Sekmeyi (alt webview'i) kapatır.
#[tauri::command]
pub async fn tab_close(
    app: AppHandle,
    webview: Webview,
    state: State<'_, AppState>,
    label: String,
) -> Result<(), String> {
    close_child_webview(&app, &label)?;
    state.remove_owned_webview(webview.label(), &label);
    Ok(())
}

/// Sekmeyi yeniden yükler.
#[tauri::command]
pub async fn tab_reload(
    app: AppHandle,
    webview: Webview,
    state: State<'_, AppState>,
    label: String,
) -> Result<(), String> {
    // Yalnızca bu pencerenin sekmeleri yenilenebilir.
    if !state
        .owned_webviews(webview.label())
        .iter()
        .any(|item| item == &label)
    {
        return Ok(());
    }
    if let Some(child) = app.get_webview(&label) {
        child.reload().map_err(to_string_err)?;
    }
    Ok(())
}

/// Bu pencerenin tüm sekme webview'lerini kapatır.
#[tauri::command]
pub async fn tabs_close_all(
    app: AppHandle,
    webview: Webview,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let labels = state.owned_webviews(webview.label());
    for label in labels {
        let _ = close_child_webview(&app, &label);
    }
    state.set_owned_webviews(webview.label(), Vec::new());
    Ok(())
}

/// Arayüz penceresinin ilk açılışta hangi adresi göstereceğini (`window_boot`)
/// ve ayrı pencerelerin yönetimini sağlayan yardımcı.
///
/// Mobilde pencere çoğaltma yoktur; `windows::window_detach` hata döndürür.
#[cfg(desktop)]
pub fn open_detached_window(
    app: &AppHandle,
    state: &AppState,
    url: &str,
    title: &str,
) -> Result<String, String> {
    open_window(app, state, Some(url), title, false)
}

/// Yeni pencere açar; `url` boşsa pencere ana sayfayla başlar.
///
/// `private` ise pencere `AppState` içinde gizli olarak işaretlenir: gezinme
/// geçmişe yazılmaz ve pencere kapanırken çerez/önbellek verisi silinir.
pub fn open_window(
    app: &AppHandle,
    state: &AppState,
    url: Option<&str>,
    title: &str,
    private: bool,
) -> Result<String, String> {
    let label = state.next_window_label();
    if let Some(url) = url.filter(|value| !value.trim().is_empty()) {
        state.set_boot(&label, url.to_string());
    }
    if private {
        state.mark_private(&label);
    }

    let window_title = if title.trim().is_empty() {
        if private {
            "Cracknostu — Gizli Pencere".to_string()
        } else {
            "Cracknostu".to_string()
        }
    } else {
        format!("{} — Cracknostu", title.trim())
    };

    tauri::WebviewWindowBuilder::new(app, label.as_str(), WebviewUrl::App("index.html".into()))
        .title(window_title)
        .inner_size(1180.0, 800.0)
        .min_inner_size(760.0, 520.0)
        .background_color(tauri::window::Color(158, 197, 236, 255))
        .build()
        .map_err(to_string_err)?;

    Ok(label)
}
