//! Kalıcı Element Zapper.
//!
//! Kullanıcı araç çubuğundan zapper'ı açar; sayfa bağlamındaki
//! `scripts/zapper.js` seçim moduna geçer. Tıklanan kutu DOM'dan kaldırılır ve
//! seçicisi **alan adı bazında** `app_data_dir/zapper.json` dosyasına yazılır.
//! Sonraki ziyaretlerde `apply_for` aynı seçicileri sayfaya uygular; böylece
//! çerez uyarısı, abone ol katmanı veya kayan banner kendiliğinden gizlenir.
//!
//! Sayfada Tauri IPC'si olmadığı için durum `eval_with_callback` ile yoklanır.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Webview};

use crate::jsbridge;

const STORE_FILE: &str = "zapper.json";

/// Sekme webview'lerine doküman başında enjekte edilen betik.
pub fn script() -> &'static str {
    include_str!("../scripts/zapper.js")
}

/// Kural dosyasına eşzamanlı erişimi serileştirir.
static STORE_LOCK: Mutex<()> = Mutex::new(());

/// Tek bir gizleme kuralı.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ZapRule {
    /// CSS seçici (örn. `body > div.cookie-banner`).
    pub selector: String,
    /// Kullanıcıya gösterilecek kısa etiket.
    pub label: String,
    /// ISO tarih.
    pub saved_at: String,
}

/// Zapper'ın o anki durumu.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZapperState {
    pub armed: bool,
    /// Kuralların ait olduğu alan adı.
    pub site: String,
    /// Bu sitede kayıtlı tüm kurallar.
    pub rules: Vec<ZapRule>,
    /// Bu yoklamada yeni kaydedilenler.
    pub saved: Vec<ZapRule>,
}

/// Sayfadan gelen yoklama yanıtı.
#[derive(Debug, Default, Deserialize)]
struct PageStatus {
    #[serde(default)]
    armed: bool,
    #[serde(default)]
    picks: Vec<PagePick>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct PagePick {
    selector: String,
    label: String,
}

type Store = BTreeMap<String, Vec<ZapRule>>;

fn store_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join(STORE_FILE))
}

fn load(app: &AppHandle) -> Store {
    let _guard = STORE_LOCK.lock();

    store_path(app)
        .filter(|path| path.exists())
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|raw| serde_json::from_str::<Store>(&raw).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, store: &Store) -> Result<(), String> {
    let _guard = STORE_LOCK.lock();

    let path = store_path(app).ok_or_else(|| "Uygulama veri klasörü bulunamadı".to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Klasör oluşturulamadı: {error}"))?;
    }

    let raw = serde_json::to_string_pretty(store)
        .map_err(|error| format!("Kurallar serileştirilemedi: {error}"))?;
    fs::write(&path, raw).map_err(|error| format!("Kurallar yazılamadı: {error}"))
}

/// Adresten kural anahtarı üretir (`www.` atılır, küçük harf).
pub fn site_of(url: &str) -> String {
    let parsed = match url.parse::<tauri::Url>() {
        Ok(url) => url,
        Err(_) => return String::new(),
    };

    let host = parsed.host_str().unwrap_or("").to_string();
    host.trim_start_matches("www.").to_lowercase()
}

fn selectors_of(rules: &[ZapRule]) -> Vec<String> {
    rules
        .iter()
        .map(|rule| rule.selector.clone())
        .filter(|selector| !selector.is_empty())
        .collect()
}

fn eval_apply(webview: &Webview, selectors: &[String]) {
    if selectors.is_empty() {
        return;
    }
    let list = serde_json::to_string(selectors).unwrap_or_else(|_| "[]".to_string());
    let _ = webview.eval(format!(
        "window.__cnZapper && window.__cnZapper.apply({list})"
    ));
}

/// Sayfa yüklendiğinde bu alan adına ait kayıtlı kuralları uygular.
pub fn apply_for(webview: &Webview, url: &str) {
    let site = site_of(url);
    if site.is_empty() {
        return;
    }

    let store = load(webview.app_handle());
    let Some(rules) = store.get(&site) else {
        return;
    };
    eval_apply(webview, &selectors_of(rules));
}

/// Zapper'ı bu sekme için açar; kayıtlı kuralları hemen uygular.
#[tauri::command]
pub async fn zapper_arm(app: AppHandle, label: String) -> Result<ZapperState, String> {
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let site = webview
        .url()
        .map(|url| site_of(url.as_str()))
        .unwrap_or_default();

    let rules = load(&app).get(&site).cloned().unwrap_or_default();
    eval_apply(&webview, &selectors_of(&rules));

    let _ = webview.eval(
        "window.__cnZapper && window.__cnZapper.arm()".to_string(),
    );

    Ok(ZapperState {
        armed: true,
        site,
        rules,
        saved: Vec::new(),
    })
}

/// Seçim modundan çıkar.
#[tauri::command]
pub async fn zapper_disarm(app: AppHandle, label: String) -> Result<(), String> {
    if let Some(webview) = app.get_webview(&label) {
        let _ = webview.eval("window.__cnZapper && window.__cnZapper.disarm()".to_string());
    }
    Ok(())
}

/// Sayfadaki durumu yoklar, yeni seçimleri kalıcı kurallara ekler.
#[tauri::command]
pub async fn zapper_poll(app: AppHandle, label: String) -> Result<ZapperState, String> {
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let site = webview
        .url()
        .map(|url| site_of(url.as_str()))
        .unwrap_or_default();

    let raw = jsbridge::eval_json(
        &webview,
        "window.__cnZapper ? window.__cnZapper.status() : 'null'",
        Duration::from_millis(900),
    )
    .await?;

    let text = jsbridge::plain(&raw);
    let status: PageStatus = serde_json::from_str(&text).unwrap_or_default();

    let mut saved: Vec<ZapRule> = Vec::new();

    if !status.picks.is_empty() && !site.is_empty() {
        let mut store = load(&app);
        let entry = store.entry(site.clone()).or_default();

        for pick in status.picks {
            if pick.selector.is_empty() {
                continue;
            }
            if entry.iter().any(|rule| rule.selector == pick.selector) {
                continue;
            }
            let rule = ZapRule {
                selector: pick.selector,
                label: pick.label,
                saved_at: now_iso(),
            };
            entry.push(rule.clone());
            saved.push(rule);
        }

        if !saved.is_empty() {
            save(&app, &store)?;
            // Kuyruğu sayfada boşalt; kayıt başarısızsa seçim kaybolmasın.
            let _ = webview.eval(
                "window.__cnZapper && window.__cnZapper.drain()".to_string(),
            );
        }
    }

    let rules = load(&app).get(&site).cloned().unwrap_or_default();

    Ok(ZapperState {
        armed: status.armed,
        site,
        rules,
        saved,
    })
}

/// Bir alan adının kurallarını döndürür.
#[tauri::command]
pub async fn zapper_rules(app: AppHandle, site: String) -> Result<Vec<ZapRule>, String> {
    Ok(load(&app).get(&site).cloned().unwrap_or_default())
}

/// Bir alan adının tüm kurallarını siler.
#[tauri::command]
pub async fn zapper_clear(app: AppHandle, site: String) -> Result<usize, String> {
    let mut store = load(&app);
    let removed = store.remove(&site).map(|list| list.len()).unwrap_or(0);
    save(&app, &store)?;

    // Açık sekmelerdeki gizli kutular bir sonraki yenilemede geri gelir.
    Ok(removed)
}

/// Tek bir kuralı siler (geri al).
#[tauri::command]
pub async fn zapper_forget(app: AppHandle, site: String, selector: String) -> Result<(), String> {
    let mut store = load(&app);
    if let Some(list) = store.get_mut(&site) {
        list.retain(|rule| rule.selector != selector);
    }
    save(&app, &store)
}

fn now_iso() -> String {
    // Tauri'nin zaman yardımcıları ek bağımlılık gerektirmez.
    use std::time::{SystemTime, UNIX_EPOCH};
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_secs())
        .unwrap_or(0);

    // Basit ISO-8601 (UTC) biçimi: 1970-01-01T00:00:00Z
    let days = seconds / 86_400;
    let remainder = seconds % 86_400;
    let (year, month, day) = civil_from_days(days as i64);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        remainder / 3600,
        (remainder % 3600) / 60,
        remainder % 60
    )
}

/// Gün sayısını (1970-01-01'den) takvim tarihine çevirir.
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let year = if m <= 2 { y + 1 } else { y };
    (year, m, d)
}
