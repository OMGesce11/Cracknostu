//! Akıllı Hızlandırma ve Bağlantı Kurtarma Motoru.
//!
//! Dört kural tek yerde:
//!
//! 1. **Turbo** — `scripts/turbo.js` her sekme webview'ine doküman başında
//!    enjekte edilir; reklam/izleyici alan adlarını, reklam çerçevelerini ve
//!    1,5 MB üstü kaynakları **istek aşamasında** keser, statik bileşenleri
//!    yerel Cache Storage'da tutar.
//! 2. **Kurtarma** — yükleme `timeoutMs` (10 sn) içinde bitmezse bu modül
//!    hafif bir TCP kontrolü yapar (DNS mi, zaman aşımı mı?), `turbo-event`
//!    olayıyla arayüze bildirir ve sayfa içi kurtarma ekranını gösterir
//!    (`scripts/recovery.js`).
//! 3. **Yavaş sayfa** — 4 saniyelik eşik arayüzde ilerleme çubuğunu ve
//!    "⚡ Hızlı Okuma Moduna Geç" düğmesini açar; düğme `turbo_text_mode`
//!    komutuyla sayfayı metin moduna geçirir.
//! 4. **Ayarlar** — `turbo_settings` / `turbo_save_settings` ile kalıcı
//!    (`app_data/turbo.json`), açık sekmelere anında uygulanır.
//!
//! Mobilde alt webview API'si yoktur; komutlar sessizce yararlı varsayılanları
//! döndürür (arayüz bozulmaz).

#![cfg_attr(mobile, allow(dead_code, unused_imports))]

use std::collections::HashMap;
use std::net::{TcpStream, ToSocketAddrs};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Url};

use crate::{jsbridge, vault};

/* ------------------------------------------------------------------ */
/* Sabitler                                                            */
/* ------------------------------------------------------------------ */

/// Arayüze gönderilen olay adı.
pub const EVENT: &str = "turbo-event";

/// Sayfa motoru (istek engelleme + önbellek + metin modu).
pub const SCRIPT: &str = include_str!("../scripts/turbo.js");

/// Sayfa içi kurtarma ekranı.
pub const RECOVERY_SCRIPT: &str = include_str!("../scripts/recovery.js");

/// Yavaş sayfa eşiği (ilerleme çubuğu).
pub const SLOW_MS: u64 = 4_000;

/// Zaman aşımı eşiği (varsayılan 10 saniye).
pub const TIMEOUT_MS: u64 = 10_000;

/// Yeniden deneme aralığı (varsayılan 3 saniye).
pub const RETRY_MS: u64 = 3_000;

/// Yapılandırmanın yazıldığı dosya adı.
const SETTINGS_FILE: &str = "turbo.json";

/// Bağlantı kontrolünde tek adres için bekleme süresi.
const PROBE_TIMEOUT: Duration = Duration::from_millis(1_500);

/// İzleme ipliklerinin uyanma aralığı (iptal edilebilir olması için küçük).
const TICK: Duration = Duration::from_millis(200);

/* ------------------------------------------------------------------ */
/* Ayarlar                                                             */
/* ------------------------------------------------------------------ */

/// Ayarlar → Performans ve Ağ.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TurboSettings {
    /// Turbo Hızlandırma Modu.
    pub enabled: bool,
    /// Otomatik Kurtarma (kasa kopyası / yeniden deneme kendiliğinden).
    pub auto_recover: bool,
    /// Ağır kaynakları ve reklam çerçevelerini engelle.
    pub block_heavy: bool,
    /// Statik bileşenleri yerel önbellekte tut.
    pub cache_assets: bool,
    /// Zaman aşımı eşiği (ms).
    pub timeout_ms: u64,
    /// Yeniden deneme aralığı (ms).
    pub retry_ms: u64,
}

impl Default for TurboSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            auto_recover: true,
            block_heavy: true,
            cache_assets: true,
            timeout_ms: TIMEOUT_MS,
            retry_ms: RETRY_MS,
        }
    }
}

/// Bozuk kayıtları güvenli aralığa çeker (arayüzdeki `normalizeTurbo` ile aynı).
pub fn normalize(settings: TurboSettings) -> TurboSettings {
    TurboSettings {
        timeout_ms: settings.timeout_ms.clamp(3_000, 60_000),
        retry_ms: settings.retry_ms.clamp(1_000, 30_000),
        ..settings
    }
}

/* ------------------------------------------------------------------ */
/* Çalışma zamanı durumu                                               */
/* ------------------------------------------------------------------ */

/// Sekme etiketi → izleme/yeniden deneme jetonları.
///
/// Her gezinmede yeni bir jeton üretilir; eski iplik jetonunu eşleşmediği
/// için kendiliğinden biter. Böylece "hayalet" zamanlayıcı kalmaz.
#[derive(Default)]
pub struct TurboRuntime {
    settings: Mutex<Option<TurboSettings>>,
    watch: Mutex<HashMap<String, u64>>,
    retries: Mutex<HashMap<String, u64>>,
    tokens: AtomicU64,
}

impl TurboRuntime {
    fn next_token(&self) -> u64 {
        self.tokens.fetch_add(1, Ordering::SeqCst) + 1
    }

    fn saved(&self) -> Option<TurboSettings> {
        self.settings.lock().ok().and_then(|guard| guard.clone())
    }

    fn store(&self, settings: TurboSettings) {
        if let Ok(mut guard) = self.settings.lock() {
            *guard = Some(settings);
        }
    }

    fn arm_watch(&self, label: &str, token: u64) {
        if let Ok(mut map) = self.watch.lock() {
            map.insert(label.to_string(), token);
        }
    }

    fn clear_watch(&self, label: &str) {
        if let Ok(mut map) = self.watch.lock() {
            map.remove(label);
        }
    }

    /// Bu etiket hâlâ aynı jetonla izleniyor mu?
    fn is_watching(&self, label: &str, token: u64) -> bool {
        token != 0
            && self
                .watch
                .lock()
                .ok()
                .and_then(|map| map.get(label).copied())
                == Some(token)
    }

    fn set_retry(&self, label: &str, token: u64) {
        if let Ok(mut map) = self.retries.lock() {
            map.insert(label.to_string(), token);
        }
    }

    fn clear_retry(&self, label: &str) {
        if let Ok(mut map) = self.retries.lock() {
            map.remove(label);
        }
    }

    fn is_retrying(&self, label: &str, token: u64) -> bool {
        token != 0
            && self
                .retries
                .lock()
                .ok()
                .and_then(|map| map.get(label).copied())
                == Some(token)
    }
}

/* ------------------------------------------------------------------ */
/* Yardımcılar                                                         */
/* ------------------------------------------------------------------ */

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|delta| delta.as_millis() as u64)
        .unwrap_or(0)
}

fn settings_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join(SETTINGS_FILE))
}

/// Etkin ayarlar: bellekte varsa o, yoksa diskten, yoksa varsayılan.
pub fn current(app: &AppHandle) -> TurboSettings {
    let runtime = app.state::<TurboRuntime>();
    if let Some(saved) = runtime.saved() {
        return saved;
    }

    let from_disk = settings_path(app)
        .and_then(|path| std::fs::read(path).ok())
        .and_then(|bytes| serde_json::from_slice::<TurboSettings>(&bytes).ok())
        .map(normalize)
        .unwrap_or_default();

    runtime.store(from_disk.clone());
    from_disk
}

/// Web Arşivi (Wayback Machine) en son çalışan kopya adresi.
pub fn archive_url(url: &str) -> Option<String> {
    let parsed = Url::parse(url).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return None;
    }
    let host = parsed.host_str()?;
    if host == "web.archive.org" || host.ends_with(".archive.org") {
        return None;
    }
    Some(format!("https://web.archive.org/web/{url}"))
}

/* ------------------------------------------------------------------ */
/* Sayfa yapılandırması + betikler                                     */
/* ------------------------------------------------------------------ */

/// Sayfa betiklerine gömülen yapılandırma.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageConfig {
    pub enabled: bool,
    pub auto_recover: bool,
    pub block_heavy: bool,
    pub cache_assets: bool,
    pub timeout_ms: u64,
    pub retry_ms: u64,
    pub slow_ms: u64,
    pub site_url: String,
    /// Bu adres için kasa kaydı varsa açılabilir kopya adresi.
    pub vault_url: Option<String>,
    /// Wayback Machine adresi.
    pub archive_url: Option<String>,
}

/// Bir adres için sayfa yapılandırmasını kurar (kasa eşleşmesi dahil).
pub fn page_config(app: &AppHandle, url: &str) -> PageConfig {
    let settings = current(app);
    let vault_url = vault::id_for_url(app, url).map(|id| vault::page_url(&id));

    PageConfig {
        enabled: settings.enabled,
        auto_recover: settings.auto_recover,
        block_heavy: settings.block_heavy,
        cache_assets: settings.cache_assets,
        timeout_ms: settings.timeout_ms,
        retry_ms: settings.retry_ms,
        slow_ms: SLOW_MS,
        site_url: url.to_string(),
        vault_url,
        archive_url: archive_url(url),
    }
}

fn inject(source: &str, config: &PageConfig) -> String {
    let json = serde_json::to_string(config).unwrap_or_else(|_| "{}".to_string());
    source.replace("__CN_TURBO_CONFIG__", &json)
}

/// (turbo betiği, kurtarma ekranı betiği) çiftini üretir.
pub fn scripts(app: &AppHandle, url: &str) -> (String, String) {
    let config = page_config(app, url);
    (inject(SCRIPT, &config), inject(RECOVERY_SCRIPT, &config))
}

/* ------------------------------------------------------------------ */
/* Olaylar                                                             */
/* ------------------------------------------------------------------ */

/// Hafif bağlantı kontrolü sonucu.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub online: bool,
    pub host: String,
    pub port: u16,
    pub latency_ms: u64,
    pub at: u64,
    pub message: String,
}

/// Arayüze giden olay yükü (`turbo-event`).
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TurboEvent {
    /// Sekme webview etiketi.
    pub label: String,
    /// `failed` | `recovering` | `recovered`
    pub kind: &'static str,
    pub url: String,
    pub code: String,
    pub message: String,
    pub attempt: u32,
    pub latency_ms: u64,
    pub at: u64,
}

fn emit(app: &AppHandle, event: TurboEvent) {
    let _ = app.emit(EVENT, event);
}

/* ------------------------------------------------------------------ */
/* Bağlantı kontrolü                                                   */
/* ------------------------------------------------------------------ */

/// Sunucu ayakta mı? Yalnızca TCP el sıkışması yapılır: hafif ve hızlıdır.
pub fn probe(url: &str) -> ProbeResult {
    let fallback = |host: &str, port: u16, message: &str| ProbeResult {
        online: false,
        host: host.to_string(),
        port,
        latency_ms: 0,
        at: now_ms(),
        message: message.to_string(),
    };

    let Ok(parsed) = Url::parse(url) else {
        return fallback("", 0, "Adres okunamadı");
    };
    let Some(host) = parsed.host_str() else {
        return fallback("", 0, "Adreste alan adı yok");
    };
    let host = host.to_string();
    let port = parsed.port_or_known_default().unwrap_or(443);

    let Ok(addresses) = (host.as_str(), port).to_socket_addrs() else {
        return fallback(&host, port, "Alan adı çözümlenemedi (DNS)");
    };

    let started = Instant::now();
    for address in addresses {
        if TcpStream::connect_timeout(&address, PROBE_TIMEOUT).is_ok() {
            return ProbeResult {
                online: true,
                host,
                port,
                latency_ms: started.elapsed().as_millis() as u64,
                at: now_ms(),
                message: "Sunucu yanıt veriyor".to_string(),
            };
        }
    }

    fallback(&host, port, "Sunucu 1,5 saniye içinde yanıt vermedi")
}

/// Zaman aşımından sonra hatanın türünü belirler (DNS mi, sessiz sunucu mu?).
pub fn failure_code(result: &ProbeResult) -> &'static str {
    if result.host.is_empty() || result.message.contains("DNS") {
        "ERR_NAME_NOT_RESOLVED"
    } else if !result.online {
        "ERR_CONNECTION_TIMED_OUT"
    } else {
        "ERR_EMPTY_RESPONSE"
    }
}

/// Sayfa "yavaş ama çalışıyor" mu?
///
/// Ağır siteler (YouTube, X, Discord…) `load` olayını 10 saniyeden çok sonra
/// tetikler; ana sayfa iskelet kutuları çizilmiş olsa bile ağ sessiz kalır.
/// Böyle bir sayfaya kurtarma ekranı basmak içeriği büsbütün gizlerdi; bu
/// yüzden gözcü ateşlenmeden önce sayfanın gerçekten boş olup olmadığına
/// bakılır. Değerlendirme yapılamazsa (JS bağlamı yok) sayfa ölü sayılır.
///
/// `async` sürüm: `jsbridge::eval_json` zaten `spawn_blocking` kullanıyor,
/// gözcü ipliğinden çağırmak için `block_on` gerekmez.
#[cfg(desktop)]
async fn page_alive(app: &AppHandle, label: &str) -> bool {
    let Some(webview) = app.get_webview(label) else {
        return false;
    };

    let script = "JSON.stringify({ rs: String(document.readyState), len: ((document.body && document.body.innerText) || '').replace(/\\s+/g, ' ').trim().length })";
    let Ok(raw) = jsbridge::eval_json(&webview, script, Duration::from_millis(1_200)).await else {
        return false;
    };

    let Ok(value) = serde_json::from_str::<serde_json::Value>(&jsbridge::plain(&raw)) else {
        return false;
    };

    let ready = value
        .get("rs")
        .and_then(|state| state.as_str())
        .unwrap_or("");
    let length = value.get("len").and_then(|len| len.as_u64()).unwrap_or(0);

    // Tamamlanmış ya da içerik üretmiş sayfa kurtarma gerektirmez.
    ready == "complete" || length >= 160
}

#[cfg(not(desktop))]
async fn page_alive(_app: &AppHandle, _label: &str) -> bool {
    false
}

/* ------------------------------------------------------------------ */
/* Zaman aşımı bekçisi                                                 */
/* ------------------------------------------------------------------ */

/// Yükleme başladığında çağrılır: `timeoutMs` içinde bitmezse kurtarma açılır.
pub fn arm(app: &AppHandle, label: &str, url: &str) {
    let settings = current(app);
    let runtime = app.state::<TurboRuntime>();
    let token = runtime.next_token();
    runtime.arm_watch(label, token);

    let app = app.clone();
    let label = label.to_string();
    let url = url.to_string();

    std::thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_millis(settings.timeout_ms);
        while Instant::now() < deadline {
            std::thread::sleep(TICK);
            if !app.state::<TurboRuntime>().is_watching(&label, token) {
                return;
            }
        }

        if !app.state::<TurboRuntime>().is_watching(&label, token) {
            return;
        }
        app.state::<TurboRuntime>().clear_watch(&label);

        // Kurtarma kararı asenkron verilir: canlılık ölçümü betik köprüsünden
        // geçer. Gözcü ipliği burada `block_on` **kullanmaz**.
        tauri::async_runtime::spawn(async move {
            // Yavaş ama çalışan sayfa: iskelet çizimi sürüyor olabilir.
            // İçerik varsa kurtarma ekranı açılmaz (YouTube/X/Discord).
            if page_alive(&app, &label).await {
                return;
            }

            // Neden yüklenmedi? DNS mi, zaman aşımı mı, sunucu mu?
            // Sonda **ayrı bloklayıcı iş parçacığında** koşar: yürütücü
            // (executor) hiçbir zaman DNS/TCP beklemez.
            let probe_url = url.clone();
            let result = match tauri::async_runtime::spawn_blocking(move || probe(&probe_url)).await {
                Ok(value) => value,
                Err(_) => return,
            };
            emit(
                &app,
                TurboEvent {
                    label,
                    kind: "failed",
                    url,
                    code: failure_code(&result).to_string(),
                    message: result.message.clone(),
                    attempt: 0,
                    latency_ms: result.latency_ms,
                    at: now_ms(),
                },
            );
        });
    });
}


/// Sayfa yüklendiğinde çağrılır: bekçiyi susturur.
pub fn note_finished(app: &AppHandle, label: &str) {
    app.state::<TurboRuntime>().clear_watch(label);
}

/// WebView'in kendi hata belgesi mi? (DNS/zaman aşımı ekranı)
fn is_error_document(href: &str) -> bool {
    let lower = href.to_ascii_lowercase();
    lower.starts_with("chrome-error://")
        || lower.starts_with("edge-error://")
        || lower.contains("chromewebdata")
}

/// `Finished` sonrası ince doğrulama.
///
/// Bazı platformlarda ağ hatası da "yüklendi" sayılır. Bu yüzden sayfaya
/// `window.__cnTurbo` var mı diye bakılır: hata belgesinde başlangıç betiği
/// çalışmaz. Doğrulama başarısızsa gözcü beklemeden kurtarma açılır —
/// ama yalnızca belge gerçekten tarayıcının hata sayfasıysa.
pub fn settle(app: &AppHandle, label: &str, url: &str) {
    note_finished(app, label);
    #[cfg(desktop)]
    settle_desktop(app, label, url);
    #[cfg(not(desktop))]
    let _ = url;
}

#[cfg(desktop)]
fn settle_desktop(app: &AppHandle, label: &str, url: &str) {
    let app = app.clone();
    let label = label.to_string();
    let url = url.to_string();

    tauri::async_runtime::spawn(async move {
        // Webview geleceğin içinde çözülür: görev yalnızca `AppHandle` taşır.
        let Some(webview) = app.get_webview(&label) else {
            return;
        };

        let script = "JSON.stringify({ turbo: !!window.__cnTurbo, href: String(location.href) })";
        let Ok(raw) = jsbridge::eval_json(&webview, script, Duration::from_millis(1_200)).await
        else {
            return;
        };

        let Ok(value) = serde_json::from_str::<serde_json::Value>(&jsbridge::plain(&raw)) else {
            return;
        };

        let turbo_ran = value
            .get("turbo")
            .and_then(|flag| flag.as_bool())
            .unwrap_or(true);
        let href = value.get("href").and_then(|item| item.as_str()).unwrap_or("");

        if turbo_ran || !is_error_document(href) {
            return;
        }

        let probe_url = url.clone();
        let result = match tauri::async_runtime::spawn_blocking(move || probe(&probe_url)).await {
            Ok(value) => value,
            Err(_) => return,
        };
        emit(
            &app,
            TurboEvent {
                label,
                kind: "failed",
                url,
                code: failure_code(&result).to_string(),
                message: result.message.clone(),
                attempt: 0,
                latency_ms: result.latency_ms,
                at: now_ms(),
            },
        );
    });
}

/* ------------------------------------------------------------------ */
/* Yeniden deneme                                                      */
/* ------------------------------------------------------------------ */

#[cfg(desktop)]
fn navigate(app: &AppHandle, label: &str, url: &str) {
    let Ok(target) = Url::parse(url) else {
        return;
    };
    if let Some(webview) = app.get_webview(label) {
        let _ = webview.navigate(target);
    }
}

#[cfg(mobile)]
fn navigate(_app: &AppHandle, _label: &str, _url: &str) {}

/// Arka planda `retry_ms` aralığıyla yoklar; sunucu gelince sayfayı yükler.
pub fn begin_retry(app: &AppHandle, label: &str, url: &str) -> bool {
    let settings = current(app);
    let runtime = app.state::<TurboRuntime>();
    let token = runtime.next_token();
    runtime.set_retry(label, token);

    let app = app.clone();
    let label = label.to_string();
    let url = url.to_string();
    let interval = settings.retry_ms;

    std::thread::spawn(move || {
        let mut attempt: u32 = 0;

        loop {
            if !app.state::<TurboRuntime>().is_retrying(&label, token) {
                return;
            }
            attempt += 1;

            // Ayrı std ipliği: sonda UI/yürütücü iş parçacığını bloklamaz.
            let result = probe(&url);
            if !app.state::<TurboRuntime>().is_retrying(&label, token) {
                return;
            }

            if result.online {
                app.state::<TurboRuntime>().clear_retry(&label);
                emit(
                    &app,
                    TurboEvent {
                        label: label.clone(),
                        kind: "recovered",
                        url: url.clone(),
                        code: String::new(),
                        message: result.message.clone(),
                        attempt,
                        latency_ms: result.latency_ms,
                        at: now_ms(),
                    },
                );
                navigate(&app, &label, &url);
                return;
            }

            emit(
                &app,
                TurboEvent {
                    label: label.clone(),
                    kind: "recovering",
                    url: url.clone(),
                    code: "ERR_CONNECTION_TIMED_OUT".to_string(),
                    message: result.message.clone(),
                    attempt,
                    latency_ms: 0,
                    at: now_ms(),
                },
            );

            // İptal edilebilir bekleme: 200 ms'lik dilimler.
            let deadline = Instant::now() + Duration::from_millis(interval);
            while Instant::now() < deadline {
                std::thread::sleep(TICK);
                if !app.state::<TurboRuntime>().is_retrying(&label, token) {
                    return;
                }
            }
        }
    });

    true
}

/// Yeniden denemeyi durdurur.
pub fn stop_retry(app: &AppHandle, label: &str) {
    app.state::<TurboRuntime>().clear_retry(label);
}

/* ------------------------------------------------------------------ */
/* Kurtarma teklifi                                                    */
/* ------------------------------------------------------------------ */

/// Kasa eşleşmesi (kurtarma ekranı 1. seçenek).
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultHit {
    pub id: String,
    pub title: String,
    pub saved_at: String,
}

/// Arayüzün kurtarma ekranı için ihtiyaç duyduğu her şey.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryOffer {
    pub url: String,
    /// Sunucudan gelen kod (`ERR_CONNECTION_TIMED_OUT`, `ERR_NAME_NOT_RESOLVED`…).
    pub code: String,
    pub vault: Option<VaultHit>,
    pub archive_url: Option<String>,
    pub probe: ProbeResult,
}

/* ------------------------------------------------------------------ */
/* Sayfa sayaçları                                                     */
/* ------------------------------------------------------------------ */

/// `window.__cnTurbo.snapshot()` yanıtı.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PageStats {
    pub blocked: u32,
    pub heavy_blocked: u32,
    pub cache_hits: u32,
    pub saved_bytes: u64,
    pub text_mode: bool,
    pub site: String,
    pub enabled: bool,
    pub top_hosts: Vec<String>,
}

/* ------------------------------------------------------------------ */
/* Komutlar                                                            */
/* ------------------------------------------------------------------ */

/// Etkin ayarları döndürür.
#[tauri::command]
pub fn turbo_settings(app: AppHandle) -> TurboSettings {
    current(&app)
}

/// Ayarları kaydeder, açık sekmelere anında uygular.
#[tauri::command]
pub fn turbo_save_settings(app: AppHandle, settings: TurboSettings) -> TurboSettings {
    let normalized = normalize(settings);

    if let Some(path) = settings_path(&app) {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(json) = serde_json::to_vec_pretty(&normalized) {
            let _ = std::fs::write(path, json);
        }
    }

    app.state::<TurboRuntime>().store(normalized.clone());
    apply(&app);
    normalized
}

/// Yeni ayarları açık sekmelerin sayfa betiklerine iter.
pub fn apply(app: &AppHandle) {
    let settings = current(app);
    let json = serde_json::to_string(&settings).unwrap_or_else(|_| "{}".to_string());
    let script = format!("window.__cnTurbo && window.__cnTurbo.configure({json});");

    for (_, webview) in app.webviews() {
        let _ = webview.eval(script.clone());
    }
}

/// Ayarları açık sekmelere anında uygular (arayüzden elle tetiklenir).
#[tauri::command]
pub fn turbo_apply(app: AppHandle) {
    apply(&app);
}

/// Sekmenin Turbo sayaçlarını okur.
#[tauri::command]
pub async fn turbo_stats(app: AppHandle, label: String) -> Result<PageStats, String> {
    let Some(webview) = app.get_webview(&label) else {
        return Ok(PageStats::default());
    };

    let raw = jsbridge::eval_json(
        &webview,
        "window.__cnTurbo ? window.__cnTurbo.snapshot() : 'null'",
        Duration::from_millis(900),
    )
    .await?;

    let text = jsbridge::plain(&raw);
    Ok(serde_json::from_str::<PageStats>(&text).unwrap_or_default())
}

/// Sekmenin yerel önbelleğini temizler; silinen kayıt sayısını döndürür.
#[tauri::command]
pub async fn turbo_clear_cache(app: AppHandle, label: String) -> Result<u64, String> {
    let Some(webview) = app.get_webview(&label) else {
        return Ok(0);
    };

    let raw = jsbridge::eval_json(
        &webview,
        "window.__cnTurbo ? String(window.__cnTurbo.clearCache()) : '0'",
        Duration::from_millis(1500),
    )
    .await?;

    Ok(jsbridge::plain(&raw)
        .trim()
        .parse::<u64>()
        .unwrap_or(0))
}

/// Sayfayı metin moduna geçirir (ağır görseller/betikler durdurulur).
#[tauri::command]
pub async fn turbo_text_mode(app: AppHandle, label: String) -> Result<bool, String> {
    let Some(webview) = app.get_webview(&label) else {
        return Ok(false);
    };

    let raw = jsbridge::eval_json(
        &webview,
        "window.__cnTurbo ? String(window.__cnTurbo.textMode()) : 'false'",
        Duration::from_millis(2500),
    )
    .await?;

    Ok(jsbridge::plain(&raw).trim() == "true")
}

/// Kurtarma teklifini hazırlar: kasa kaydı, arşiv adresi ve hafif TCP kontrolü.
#[tauri::command]
pub async fn turbo_recover(app: AppHandle, url: String) -> Result<RecoveryOffer, String> {
    let trimmed = url.trim().to_string();
    if trimmed.is_empty() {
        return Err("Adres boş".to_string());
    }

    let vault_hit = vault::id_for_url(&app, &trimmed).and_then(|id| {
        vault::entry(&app, &id).map(|entry| VaultHit {
            id: entry.id,
            title: entry.title,
            saved_at: entry.saved_at,
        })
    });

    let probe_url = trimmed.clone();
    let probe = tauri::async_runtime::spawn_blocking(move || probe(&probe_url))
        .await
        .map_err(|error| format!("Bağlantı kontrolü yapılamadı: {error}"))?;

    let code = failure_code(&probe);

    Ok(RecoveryOffer {
        code: code.to_string(),
        archive_url: archive_url(&trimmed),
        vault: vault_hit,
        probe,
        url: trimmed,
    })
}

/// Bağlantıyı sınar (panelde "Bağlantıyı sına" düğmesi).
#[tauri::command]
pub async fn turbo_probe(url: String) -> Result<ProbeResult, String> {
    tauri::async_runtime::spawn_blocking(move || probe(&url))
        .await
        .map_err(|error| format!("Bağlantı kontrolü yapılamadı: {error}"))
}

/// Kurtarma seçeneklerinden birini uygular ve hedef adresi döndürür.
#[tauri::command]
pub async fn turbo_recover_open(
    app: AppHandle,
    label: String,
    url: String,
    option: String,
) -> Result<String, String> {
    let target = match option.as_str() {
        "vault" => {
            let id = vault::id_for_url(&app, &url)
                .ok_or_else(|| "Bu site için kasa kaydı yok".to_string())?;
            vault::page_url(&id)
        }
        "archive" => archive_url(&url).ok_or_else(|| "Arşiv adresi oluşturulamadı".to_string())?,
        _ => url.clone(),
    };

    navigate(&app, &label, &target);
    Ok(target)
}

/// Arka plan yeniden denemesini başlatır.
#[tauri::command]
pub fn turbo_retry_start(app: AppHandle, label: String, url: String) -> bool {
    if label.trim().is_empty() || url.trim().is_empty() {
        return false;
    }
    begin_retry(&app, &label, url.trim())
}

/// Arka plan yeniden denemesini durdurur.
#[tauri::command]
pub fn turbo_retry_stop(app: AppHandle, label: String) {
    stop_retry(&app, &label);
}

/* ------------------------------------------------------------------ */
/* Testler                                                             */
/* ------------------------------------------------------------------ */

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn timeout_is_ten_seconds_and_retry_three() {
        assert_eq!(TIMEOUT_MS, 10_000);
        assert_eq!(RETRY_MS, 3_000);
        assert_eq!(SLOW_MS, 4_000);
        assert_eq!(TurboSettings::default().timeout_ms, TIMEOUT_MS);
        assert_eq!(TurboSettings::default().retry_ms, RETRY_MS);
    }

    #[test]
    fn normalize_clamps_bad_values() {
        let fixed = normalize(TurboSettings {
            timeout_ms: 10,
            retry_ms: 900_000,
            ..TurboSettings::default()
        });
        assert_eq!(fixed.timeout_ms, 3_000);
        assert_eq!(fixed.retry_ms, 30_000);
        assert!(fixed.enabled);
    }

    #[test]
    fn archive_url_points_to_wayback() {
        assert_eq!(
            archive_url("https://ornek.com/yazi").as_deref(),
            Some("https://web.archive.org/web/https://ornek.com/yazi")
        );
        assert_eq!(archive_url("https://web.archive.org/web/x"), None);
        assert_eq!(archive_url("ornek.com"), None);
        assert_eq!(archive_url("vault://localhost/x/index.html"), None);
    }

    #[test]
    fn failure_code_distinguishes_dns_and_timeout() {
        let dns = ProbeResult {
            online: false,
            host: "yok.example".into(),
            port: 443,
            latency_ms: 0,
            at: 0,
            message: "Alan adı çözümlenemedi (DNS)".into(),
        };
        assert_eq!(failure_code(&dns), "ERR_NAME_NOT_RESOLVED");

        let silent = ProbeResult {
            online: false,
            host: "yavas.example".into(),
            port: 443,
            latency_ms: 0,
            at: 0,
            message: "Sunucu 1,5 saniye içinde yanıt vermedi".into(),
        };
        assert_eq!(failure_code(&silent), "ERR_CONNECTION_TIMED_OUT");

        let up = ProbeResult {
            online: true,
            host: "ornek.com".into(),
            port: 443,
            latency_ms: 12,
            at: 0,
            message: "Sunucu yanıt veriyor".into(),
        };
        assert_eq!(failure_code(&up), "ERR_EMPTY_RESPONSE");
    }

    #[test]
    fn probe_rejects_broken_addresses() {
        let result = probe("bu bir adres değil");
        assert!(!result.online);
        assert!(result.host.is_empty());
        assert!(result.message.contains("okunamadı"));
    }

    #[test]
    fn page_config_carries_settings_and_urls() {
        let config = PageConfig {
            enabled: true,
            auto_recover: true,
            block_heavy: true,
            cache_assets: true,
            timeout_ms: TIMEOUT_MS,
            retry_ms: RETRY_MS,
            slow_ms: SLOW_MS,
            site_url: "https://ornek.com".into(),
            vault_url: None,
            archive_url: archive_url("https://ornek.com"),
        };
        let json = serde_json::to_string(&config).expect("json");
        assert!(json.contains("\"autoRecover\":true"));
        assert!(json.contains("web.archive.org"));
        let script = inject("var c = __CN_TURBO_CONFIG__;", &config);
        assert!(script.contains("\"siteUrl\":\"https://ornek.com\""));
        assert!(!script.contains("__CN_TURBO_CONFIG__"));
    }
}
