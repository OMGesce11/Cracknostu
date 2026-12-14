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

use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{
    webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, Url, Webview, WebviewUrl,
};

use crate::state::AppState;
use crate::{
    cursors, editor, extensions, finder, jsbridge, media, reader, seal, shield, turbo, ua, vault,
    zapper,
};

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
    /// İçerik alanının üst kenarı: araç çubuğu + sekme şeridi + durum
    /// şeritlerinin **alt** kenarı. Alt webview bu çizginin üstüne yerleşemez.
    #[serde(default)]
    pub top_inset: f64,
    /// Kabuk ekranı (ana menü/ayarlar/çevrimdışı kasa) açık: medya **gerçekten**
    /// duraklatılır. Yalnız gizleme/mute yeterli değildir.
    #[serde(default, rename = "suspendMedia")]
    pub suspend_media: bool,
}

/// Adres çubuğuna **asla** yazılmayan reklam/izleme alan adları.
///
/// `on_navigation` bazı platformlarda alt çerçeveler için de tetiklenir; bu
/// liste olmadan bir reklam `<iframe>`'i adres çubuğuna yazılabiliyordu.
const AD_HOSTS: [&str; 10] = [
    "googlesyndication.com",
    "doubleclick.net",
    "googleadservices.com",
    "googletagmanager.com",
    "googletagservices.com",
    "adservice.google.",
    "2mdn.net",
    "scorecardresearch.com",
    "sodar",
    "adsafeprotected.com",
];

/// Alan adı reklam/izleme kaynağı mı?
fn is_ad_host(host: &str) -> bool {
    let host = host.to_ascii_lowercase();
    AD_HOSTS.iter().any(|ad| host.contains(ad))
}

/// Gezinmenin adres çubuğuna yazılıp yazılmayacağını belirler.
///
/// Kurallar (madde madde, saf ve yan etkisiz):
/// 1. yalnızca `http`/`https`,
/// 2. reklam/izleme alan adı değil,
/// 3. mevcut belgeyle **aynı köken** (alt çerçevelerin başka sitelere
///    gitmesi adres çubuğunu değiştirmez; asıl belge geçişleri zaten
///    `on_page_load` ile gelir).
fn address_for(target: &Url, current: Option<&str>) -> Option<String> {
    if !matches!(target.scheme(), "http" | "https") {
        return None;
    }

    if let Some(host) = target.host_str() {
        if is_ad_host(host) {
            return None;
        }
    }

    let same_origin = match current.and_then(|value| value.parse::<Url>().ok()) {
        Some(previous) => {
            previous.scheme() == target.scheme()
                && previous.host_str() == target.host_str()
                && previous.port_or_known_default() == target.port_or_known_default()
        }
        None => true,
    };

    if !same_origin {
        return None;
    }

    Some(target.to_string())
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

    // Adres çubuğu durumu: son bilinen adres. `on_navigation` yalnızca aynı
    // kökene giden gezinmeleri yayınlar; belge geçişlerinde `on_page_load`
    // bu değeri günceller.
    let address = Arc::new(Mutex::new(Some(url.to_string())));
    let nav_address = Arc::clone(&address);
    let load_address = Arc::clone(&address);

    // Turbo + kurtarma betikleri: bu adres için kasa/arşiv eşleşmesi burada
    // hesaplanır ve sayfaya gömülür (Ayarlar → Performans ve Ağ).
    let (turbo_script, recovery_script) = turbo::scripts(app, url.as_str());

    // Kimlik: motorun **doğal sistem User-Agent**'ı kullanılır (hiçbir sahte
    // tarayıcı kimliği yok). Yalnızca `https://google.com` ve alt alan adları
    // için Chrome kimliği geçersiz kılınır: “Chrome İndir” uyarısı ve Chrome
    // Web Store kısıtı yalnızca bu kimlikle kaybolur.
    let user_agent = ua::user_agent_override(url.as_str());

    let builder = WebviewBuilder::new(label, WebviewUrl::External(url))
        // Adres çubuğu sayfaya **betik enjekte etmez**: adres yalnızca
        // aşağıdaki yerleşik `on_navigation` / `on_page_load` olaylarından
        // gelir. Sayfalar (YouTube dâhil) motorun saf hâlinde çalışır.
        // Gizlilik kalkanı: sayfanın kendi betiklerinden önce çalışır.
        .initialization_script(include_str!("../scripts/media_pause.js"))
        .initialization_script(shield::guard_script())
        // Element zapper: seçim modu, vurgulama ve kalıcı gizleme kuralları.
        .initialization_script(zapper::script())
        // Canlı sayfa düzenleyici: varsayılan KAPALI, yalnızca tanım enjekte edilir.
        .initialization_script(editor::script())
        // Sayfa içinde bul: yalnızca arama başlatılınca sayfaya dokunur.
        .initialization_script(finder::script())
        // Temiz okuma: menüleri/reklamları atlayan içerik çıkarıcısı.
        .initialization_script(reader::script())
        // Ortak oturum imleç katmanı: sayfa içinde, tıklamayı engellemeyen
        // katmanda diğer katılımcıların fare imleçleri çizilir.
        .initialization_script(cursors::script())
        // Turbo: reklam/izleyici ve ağır kaynakları istek aşamasında keser,
        // statik bileşenleri yerelde önbelleğe alır (profil oluşmadan önce).
        .initialization_script(turbo_script)
        // Akıllı Kurtarma: 10 sn zaman aşımı / 5xx durumunda üç seçenekli ekran.
        .initialization_script(recovery_script)
        // Gezinme kararı: bilinmeyen şemalar ve zararlı alan adları engellenir.
        // Adres çubuğu da bu yerleşik olaydan beslenir: geçerli bir http(s)
        // adresi ve reklam/izleme alan adı değilse yazılır (`address_for`).
        .on_navigation(move |target| {
            let scheme = target.scheme();
            // `about:blank`, `data:` ve `blob:` alt çerçevelerde yaygındır;
            // engellenmeleri sayfaları bozar (ve adres çubuğuna yansımazlar).
            let internal = matches!(scheme, "about" | "data" | "blob");
            let allowed = internal
                || matches!(scheme, "http" | "https")
                || vault::is_vault_url(target.as_str());

            if !allowed {
                emit(
                    &nav_app,
                    &nav_ui,
                    TabEvent {
                        label: nav_label.clone(),
                        kind: "blocked",
                        url: target.to_string(),
                        title: String::new(),
                    },
                );
                return false;
            }

            if matches!(scheme, "http" | "https") {
                if let Some(host) = target.host_str() {
                    if shield::is_malware_host(host) {
                        emit(
                            &nav_app,
                            &nav_ui,
                            TabEvent {
                                label: nav_label.clone(),
                                kind: "shield",
                                url: target.to_string(),
                                title: String::new(),
                            },
                        );
                        return false;
                    }
                }
            }

            // Adres çubuğu: yalnızca süzgeçten geçen gezinmeler yayınlanır.
            let current = nav_address.lock().ok().and_then(|value| value.clone());
            if let Some(addr) = address_for(target, current.as_deref()) {
                if let Ok(mut slot) = nav_address.lock() {
                    *slot = Some(addr.clone());
                }
                emit(
                    &nav_app,
                    &nav_ui,
                    TabEvent {
                        label: nav_label.clone(),
                        kind: "navigate",
                        url: addr,
                        title: String::new(),
                    },
                );
            }

            true
        })
        // Yükleme durumu arayüzde ilerleme çubuğunu besler.
        .on_page_load(move |webview, payload| {
            let kind = match payload.event() {
                PageLoadEvent::Started => "loading",
                PageLoadEvent::Finished => "loaded",
            };

            // Zaman aşımı bekçisi: yükleme 10 sn içinde bitmezse arayüze
            // "failed" olayı düşer, kurtarma ekranı açılır.
            match payload.event() {
                PageLoadEvent::Started => {
                    turbo::arm(webview.app_handle(), webview.label(), payload.url().as_str());

                    // **Ana belge** yüklemesi: adres çubuğu burada güncellenir.
                    // `on_page_load` üst düzey belge için tetiklenir; iframe
                    // yüklemeleri bu olayı üretmez.
                    if let Ok(mut slot) = load_address.lock() {
                        *slot = Some(payload.url().to_string());
                    }
                    emit(
                        webview.app_handle(),
                        &load_ui,
                        TabEvent {
                            label: webview.label().to_string(),
                            kind: "navigate",
                            url: payload.url().to_string(),
                            title: String::new(),
                        },
                    );
                }
                PageLoadEvent::Finished => {
                    // "Yüklendi" ancak sayfa gerçekten çizildiyse geçerlidir;
                    // hata belgesinde gözcü beklemeden kurtarma açılır.
                    turbo::settle(webview.app_handle(), webview.label(), payload.url().as_str());
                }
            }

            // Uykuya alınmış sekme geri yüklendi: kaldığı yerden devam eder.
            if matches!(payload.event(), PageLoadEvent::Finished) {
                let offset = webview
                    .app_handle()
                    .state::<AppState>()
                    .take_sleep_offset(webview.label());
                if let Some(offset) = offset.filter(|value| *value > 0.0) {
                    // Sayfa yüksekliği gecikmeli oluşabildiği için üç kez denenir.
                    let script = format!(
                        "try {{ window.scrollTo(0, {offset}); \
                        setTimeout(function () {{ window.scrollTo(0, {offset}); }}, 150); \
                        setTimeout(function () {{ window.scrollTo(0, {offset}); }}, 600); }} catch (e) {{}}"
                    );
                    let _ = webview.eval(script);
                }
            }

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

    // Doğal kimlik varsayılandır: `user_agent` **yalnızca** google.com için
    // uygulanır (diğer tüm adreslerde motor kendi sistem kimliğini kullanır).
    let builder = match user_agent {
        Some(agent) => builder.user_agent(&agent),
        None => builder,
    };

    let child = window
        .add_child(
            builder,
            LogicalPosition::new(x, y),
            LogicalSize::new(width.max(1.0), height.max(1.0)),
        )
        .map_err(to_string_err)?;

    // Oynatma + GPU + disk önbelleği: kullanıcı etkileşimi beklenmez
    // (YouTube Shorts'ta ikinci/üçüncü videonun açılmamasının nedeni buydu),
    // donanım hızlandırma zorunlu, WebContext önbelleği tarayıcı kipinde.
    media::apply_webview_settings(&child);

    Ok(())
}

/// Bir alt webview dikdörtgenini **güvenli alana** kırpar.
///
/// * `top_inset` — içerik alanının üst kenarı (araç çubuğu + sekme şeridi +
///   durum şeritlerinin altı). Panel bu çizginin üstüne **çıkamaz**; arayüzün
///   üst çubuğu böylece hiçbir koşulda örtülmez.
/// * `window` — pencerenin mantıksal iç boyutu; biliniyorsa sağdan/alttan da
///   kırpılır.
///
/// Sığmayan (2 px'den küçük kalan) panel için `None` döner: çağıran taraf o
/// paneli atlar. Bu, arayüzdeki `clampPaneRect` ile **aynı** kuralın Rust
/// tarafındaki ikinci savunma katmanıdır.
#[cfg(desktop)]
pub(crate) fn clamp_pane_area(
    area: (f64, f64, f64, f64),
    top_inset: f64,
    window: Option<(f64, f64)>,
) -> Option<(f64, f64, f64, f64)> {
    let (x, y, width, height) = area;
    if !x.is_finite() || !y.is_finite() || !width.is_finite() || !height.is_finite() {
        return None;
    }

    // Ölçüm gelmezse (eski arayüz / kare gecikmesi) güvenli varsayılan: 0.
    let top = if top_inset.is_finite() { top_inset.max(0.0) } else { 0.0 };

    let x = x.max(0.0);
    // Asla içerik alanının üstüne çıkmaz.
    let y = y.max(top);

    let max_right = match window {
        Some((w, _)) if w.is_finite() => w.max(x),
        _ => x + width.max(0.0),
    };
    let max_bottom = match window {
        Some((_, h)) if h.is_finite() => h.max(y),
        _ => y + height.max(0.0),
    };

    let width = width.min(max_right - x);
    let height = height.min(max_bottom - y);

    if width < 2.0 || height < 2.0 {
        return None;
    }

    // `y` yukarı yuvarlanır: 0.4 px'lik DPI kayması bile çubuğun üstüne çıkmaz.
    Some((x.ceil(), y.ceil(), width.floor(), height.floor()))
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

    // Resume all previously suspended tabs, including background tabs that
    // are not in the visible pane list.
    if !request.suspend_media {
        for label in state.owned_webviews(&ui_label) {
            if let Some(child) = app.get_webview(&label) {
                let _ = child.eval("window.__cnMediaPause && window.__cnMediaPause.setSuspended(false)");
            }
        }
    }
    if !request.visible {
        let all: Vec<String> = state.owned_webviews(&ui_label);
        for label in &all {
            if let Some(child) = app.get_webview(label) {
                // Ask for a media pause only when explicitly requested; simply
                // switching to a shell screen must not pause playback.
                if request.suspend_media {
                    let _ = child.eval(
                        "window.__cnMediaPause && window.__cnMediaPause.setSuspended(true)",
                    );
                }
                let _ = child.hide();
            }
        }
        return Ok(());
    }



    let mut keep: Vec<String> = Vec::with_capacity(request.panes.len());

    // Pencerenin mantıksal iç boyutu: sağdan/alttan taşmayı engeller.
    let scale = window.scale_factor().unwrap_or(1.0);
    let bounds = window
        .inner_size()
        .ok()
        .map(|size| size.to_logical::<f64>(scale))
        .map(|logical| (logical.width, logical.height));

    for pane in request.panes.iter() {
        // Araç çubuğu/sekme şeridi **hiçbir zaman** örtülmesin: panel
        // geometrisi güvenli alana kırpılır (`y >= top_inset`).
        let Some((x, y, width, height)) = clamp_pane_area(
            (pane.x, pane.y, pane.width, pane.height),
            request.top_inset,
            bounds,
        ) else {
            continue;
        };

        if let Some(existing) = app.get_webview(&pane.label) {
            if pane.navigate {
                if let Some(raw) = pane.url.as_deref() {
                    let parsed = parse_url(raw)?;
                    existing.navigate(parsed).map_err(to_string_err)?;
                }
            }
            // Sıra önemli: önce boyut, sonra konum, en son göster.
            existing
                .set_size(LogicalSize::new(width, height))
                .map_err(to_string_err)?;
            existing
                .set_position(LogicalPosition::new(x, y))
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
                (x, y, width, height),
            )?;
        }

        keep.push(pane.label.clone());
    }

    hide_tabs(&app, &state, &ui_label, &keep);

    // Aynı sekmeye dönüldü: kaldığı yerden devam (duraklatma betiği kaynağı
    // ve konumu hatırlar; yeni bir play() çağrısıyla baştan başlamaz). Yalnız
    // görünen paneller için; arka plandaki sekmeye dokunulmaz.
    if !request.suspend_media {
        for label in &keep {
            if let Some(child) = app.get_webview(label) {
                let _ = child.eval(
                    "window.__cnMediaPause && window.__cnMediaPause.setSuspended(false)",
                );
            }
        }
    }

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
    state.forget_sleep_offset(&label);
    state.remove_owned_webview(webview.label(), &label);
    Ok(())
}

/// Uykuya alınan sekmede oynatma sürüyor mu ve kaydırma konumu ne?
const SLEEP_PROBE: &str = "JSON.stringify({ \
    playing: (function () { \
        if (navigator.mediaSession && navigator.mediaSession.playbackState === 'playing') return true; \
        var media = document.querySelectorAll('video, audio'); \
        for (var i = 0; i < media.length; i += 1) { \
            var item = media[i]; \
            if (!item.paused && !item.ended) return true; \
        } \
        return false; \
    })(), \
    y: (window.scrollY || window.pageYOffset || 0) \
})";

/// Arka plan sekmesini **hafif uykuya** alır (Akıllı RAM Tasarrufu).
///
/// Sayfa webview'i kapatılır (belleği boşaltılır); sekmenin başlığı, simgesi
/// ve adresi arayüzde kalır. Kaydırma konumu `AppState` içinde saklanır ve
/// sekme yeniden açıldığında sayfa **kaldığı yerden** devam eder.
///
/// Ses/video oynatan sekme uyutulmaz (müzik arka planda çalmaya devam eder);
/// bu durumda `false` döner ve arayüz bir sonraki turda yeniden dener.
#[cfg(desktop)]
#[tauri::command]
pub async fn tab_hibernate(
    app: AppHandle,
    webview: Webview,
    state: State<'_, AppState>,
    label: String,
) -> Result<bool, String> {
    // Yalnızca bu pencerenin sekmeleri uyutulabilir.
    if !state
        .owned_webviews(webview.label())
        .iter()
        .any(|item| item == &label)
    {
        return Ok(false);
    }

    let Some(child) = app.get_webview(&label) else {
        // Webview zaten yok: sekme uykuda sayılır.
        return Ok(true);
    };

    let probe = jsbridge::eval_json(
        &child,
        SLEEP_PROBE,
        std::time::Duration::from_millis(600),
    )
    .await;

    // An unreadable playback state must not destroy a potentially playing tab.
    let raw = match probe { Ok(raw) => raw, Err(_) => return Ok(false) };
    let value = match serde_json::from_str::<serde_json::Value>(&jsbridge::plain(&raw)) {
        Ok(value) => value, Err(_) => return Ok(false),
    };
    match value.get("playing").and_then(|item| item.as_bool()) {
        Some(false) => {},
        _ => return Ok(false),
    }
    let offset = value.get("y").and_then(|item| item.as_f64()).unwrap_or(0.0);

    state.set_sleep_offset(&label, if offset.is_finite() { offset.max(0.0) } else { 0.0 });
    close_child_webview(&app, &label)?;
    state.remove_owned_webview(webview.label(), &label);
    Ok(true)
}

/// Mobilde ayrı webview yoktur; uyutma isteği sessizce yok sayılır.
#[cfg(mobile)]
#[tauri::command]
pub async fn tab_hibernate() -> Result<bool, String> {
    Ok(false)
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

#[cfg(all(test, desktop))]
mod tests {
    use super::clamp_pane_area;

    #[test]
    fn panel_never_starts_above_the_toolbar() {
        // Arayüz yanlış/eski bir y değeri gönderse bile panel çubuğun altında başlar.
        let area = clamp_pane_area((16.0, 0.0, 900.0, 600.0), 96.0, Some((1200.0, 800.0)));
        assert_eq!(area, Some((16.0, 96.0, 900.0, 600.0)));
    }

    #[test]
    fn fractional_inset_rounds_up() {
        let (_, y, _, _) =
            clamp_pane_area((0.0, 0.0, 100.0, 100.0), 44.4, None).expect("panel");
        assert!(y >= 44.4, "y = {y}");
    }

    #[test]
    fn panel_is_clipped_to_the_window() {
        // Pencere yüksekliği 800, panel 100'den başlıyor: alt kenara kadar 700.
        let area = clamp_pane_area((0.0, 100.0, 2000.0, 2000.0), 100.0, Some((1200.0, 800.0)));
        assert_eq!(area, Some((0.0, 100.0, 1200.0, 700.0)));
    }

    #[test]
    fn invalid_numbers_are_rejected() {
        assert_eq!(clamp_pane_area((0.0, f64::NAN, 10.0, 10.0), 0.0, None), None);
    }

    #[test]
    fn tiny_panels_are_skipped() {
        // Güvenli alan paneli tamamen yutuyorsa gizlenir (0 boyutlu çizim olmaz).
        assert_eq!(
            clamp_pane_area((0.0, 0.0, 500.0, 500.0), 799.5, Some((1200.0, 800.0))),
            None
        );
    }
}
