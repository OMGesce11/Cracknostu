//! Canlı Web Sayfası Düzenleme Stüdyosu — **varsayılan olarak kapalı**.
//!
//! Araç çubuğundaki boya fırçası düğmesine basılmadıkça hiçbir sayfaya
//! dokunulmaz: `scripts/editor.js` yalnızca tanımı gereği enjekte edilir,
//! araç çubuğu ve olay dinleyicileri `open()` çağrılana kadar kurulmaz.
//!
//! Açıkken kullanıcı:
//!   • sayfa arka plan / yazı / bağlantı renklerini değiştirebilir,
//!   • başlık ve paragrafları `contentEditable` ile düzenleyip silebilir,
//!   • fotoğraf ve kutuları sürükleyip boyutlandırabilir, tek tıkla silebilir,
//!   • “Fotoğraf Ekle” ve “Metin Ekle” ile yeni öğe yerleştirebilir.
//!
//! **Kaydet** düzenlemeyi alan adı bazında `app_data_dir/editor.json` dosyasına
//! yazar. Sonraki ziyaretlerde `apply_for` aynı belgeyi sayfaya uygular; sayfa
//! yenilense veya uygulama yeniden açılsa da düzenleme korunur.
//! “Sayfayı Orijinaline Döndür” hem sayfayı hem kayıtlı belgeyi siler.
//!
//! Sayfada Tauri IPC'si yoktur; durum `jsbridge::eval_json` ile yoklanır ve
//! kaydetme isteği sayfadaki araç çubuğundan bu yoklamaya taşınır.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Webview};

use crate::jsbridge;
use crate::zapper::site_of;

const STORE_FILE: &str = "editor.json";

/// Tek bir belgenin üst sınırı (bozuk/şişmiş kayda karşı koruma).
const MAX_DOC_BYTES: usize = 768 * 1024;

/// Sekme webview'lerine enjekte edilen düzenleyici betiği.
pub fn script() -> &'static str {
    include_str!("../scripts/editor.js")
}

/// Belge dosyasına eşzamanlı erişimi serileştirir.
static STORE_LOCK: Mutex<()> = Mutex::new(());

/// Bir alan adı için kayıtlı düzenleme.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SiteEdit {
    /// Belgenin kaydedildiği adres.
    pub url: String,
    /// ISO tarih.
    pub saved_at: String,
    /// Kaç öğenin değiştirildiği (bilgi amaçlı).
    pub changes: usize,
    /// Sayfaya uygulanacak düzenleme belgesi (JSON metni).
    pub doc: String,
}

/// Arayüze dönen durum.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorStatus {
    /// Düzenleme modu açık mı?
    pub active: bool,
    /// Belgenin ait olduğu alan adı.
    pub site: String,
    /// Bu sitede kayıtlı düzenleme var mı?
    pub saved: bool,
    /// Kayıtlı belgenin tarihi (varsa).
    pub saved_at: String,
    /// Sayfadaki kaydedilmemiş değişiklik sayısı.
    pub changes: usize,
    /// Sayfadaki “Kaydet” düğmesine basıldı mı?
    pub save_requested: bool,
    /// Sayfadaki “Orijinaline Döndür” düğmesine basıldı mı?
    pub reset_requested: bool,
    /// Son işlemin sonucu (sayfada gösterilir).
    pub message: String,
}

/// Sayfadan gelen yoklama yanıtı.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct PageStatus {
    active: bool,
    changes: usize,
    save_requested: bool,
    reset_requested: bool,
}

type Store = BTreeMap<String, SiteEdit>;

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

fn persist(app: &AppHandle, store: &Store) -> Result<(), String> {
    let _guard = STORE_LOCK.lock();

    let path = store_path(app).ok_or_else(|| "Uygulama veri klasörü bulunamadı".to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Klasör oluşturulamadı: {error}"))?;
    }

    let raw = serde_json::to_string_pretty(store)
        .map_err(|error| format!("Düzenleme serileştirilemedi: {error}"))?;
    fs::write(&path, raw).map_err(|error| format!("Düzenleme yazılamadı: {error}"))
}

/// Belgenin geçerli JSON nesnesi ve sınırlar içinde olduğunu doğrular.
///
/// Sayfa betiği bizim kodumuz olsa da veri sayfa bağlamından gelir; bozuk bir
/// yanıtın diske yazılması sonraki ziyaretlerde sayfayı kilitlememeli.
pub fn valid_doc(doc: &str, changes: usize) -> bool {
    if doc.len() > MAX_DOC_BYTES || changes > 50_000 {
        return false;
    }
    matches!(
        serde_json::from_str::<serde_json::Value>(doc),
        Ok(serde_json::Value::Object(_))
    )
}

fn open_status(app: &AppHandle, site: &str, page: PageStatus) -> EditorStatus {
    let stored = load(app).get(site).cloned().unwrap_or_default();
    EditorStatus {
        active: page.active,
        site: site.to_string(),
        saved: !stored.doc.is_empty(),
        saved_at: stored.saved_at,
        changes: page.changes,
        save_requested: page.save_requested,
        reset_requested: page.reset_requested,
        message: String::new(),
    }
}

fn webview_site(webview: &Webview) -> String {
    webview
        .url()
        .map(|url| site_of(url.as_str()))
        .unwrap_or_default()
}

/// Kayıtlı düzenlemeyi sayfaya uygular (araç çubuğu açmadan).
///
/// Her sayfa yüklemesinde çağrılır; kayıt yoksa hiçbir şey yapmaz. Böylece
/// düzenleme modu kapalıyken bile kaydedilmiş sayfalar aynı görünür.
pub fn apply_for(webview: &Webview, url: &str) {
    let site = site_of(url);
    if site.is_empty() {
        return;
    }

    let Some(edit) = load(webview.app_handle()).get(&site).cloned() else {
        return;
    };
    if !valid_doc(&edit.doc, edit.changes) {
        return;
    }

    let _ = webview.eval(format!(
        "window.__cnEditor && window.__cnEditor.apply({});",
        edit.doc
    ));
}

/// “Sayfayı düzenle” modunu açar; kayıtlı belge varsa hemen uygular.
#[tauri::command]
pub async fn editor_open(app: AppHandle, label: String) -> Result<EditorStatus, String> {
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let site = webview_site(&webview);
    let stored = load(&app).get(&site).cloned().unwrap_or_default();
    let doc = if valid_doc(&stored.doc, stored.changes) {
        stored.doc
    } else {
        "null".to_string()
    };

    webview
        .eval(format!(
            "window.__cnEditor && window.__cnEditor.open({doc});"
        ))
        .map_err(|error| format!("Düzenleyici açılamadı: {error}"))?;

    Ok(open_status(
        &app,
        &site,
        PageStatus {
            active: true,
            ..Default::default()
        },
    ))
}

/// Düzenleme modunu kapatır (sayfadaki değişiklikler görünür kalır).
#[tauri::command]
pub async fn editor_close(app: AppHandle, label: String) -> Result<(), String> {
    if let Some(webview) = app.get_webview(&label) {
        let _ = webview.eval("window.__cnEditor && window.__cnEditor.close();".to_string());
    }
    Ok(())
}

/// Sayfadaki durumu (değişiklik sayısı, kaydet isteği) döndürür.
#[tauri::command]
pub async fn editor_status(app: AppHandle, label: String) -> Result<EditorStatus, String> {
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let site = webview_site(&webview);
    let raw = jsbridge::eval_json(
        &webview,
        "window.__cnEditor ? window.__cnEditor.status() : 'null'",
        Duration::from_millis(900),
    )
    .await?;

    let text = jsbridge::plain(&raw);
    let page: PageStatus = serde_json::from_str(&text).unwrap_or_default();

    Ok(open_status(&app, &site, page))
}

/// Belgeyi sayfadan alır ve alan adı bazında diske yazar.
#[tauri::command]
pub async fn editor_save(app: AppHandle, label: String) -> Result<EditorStatus, String> {
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let site = webview_site(&webview);
    if site.is_empty() {
        return Err("Bu sayfa kaydedilemez (yerel sayfa)".to_string());
    }

    let raw = jsbridge::eval_json(
        &webview,
        "window.__cnEditor ? window.__cnEditor.export() : 'null'",
        Duration::from_millis(1200),
    )
    .await?;

    let doc = jsbridge::plain(&raw);
    let changes = serde_json::from_str::<serde_json::Value>(&doc)
        .ok()
        .and_then(|value| {
            let nodes = value.get("nodes").and_then(|n| n.as_array()).map(Vec::len);
            let inserted = value
                .get("inserted")
                .and_then(|n| n.as_array())
                .map(Vec::len);
            match (nodes, inserted) {
                (Some(a), Some(b)) => Some(a + b),
                (Some(a), None) => Some(a),
                (None, Some(b)) => Some(b),
                _ => None,
            }
        })
        .unwrap_or(0);

    if !valid_doc(&doc, changes) {
        return Err("Düzenleme belgesi geçersiz".to_string());
    }

    let url = webview.url().map(|url| url.to_string()).unwrap_or_default();
    let mut store = load(&app);
    store.insert(
        site.clone(),
        SiteEdit {
            url,
            saved_at: now_iso(),
            changes,
            doc: doc.clone(),
        },
    );
    let message = if changes == 0 {
        // Boş belge = düzenleme yok; kayıt satırı silinir.
        store.remove(&site);
        persist(&app, &store)?;
        "Değişiklik yok; kayıt temizlendi".to_string()
    } else {
        persist(&app, &store)?;
        format!("{changes} değişiklik kaydedildi")
    };

    // Sayfadaki isteği temizle ve sonucu orada göster.
    let _ = webview.eval("window.__cnEditor && window.__cnEditor.ack('save');".to_string());

    let mut status = open_status(
        &app,
        &site,
        PageStatus {
            active: true,
            changes,
            ..Default::default()
        },
    );
    status.message = message;
    Ok(status)
}

/// Sayfayı orijinaline döndürür ve kayıtlı belgeyi siler.
#[tauri::command]
pub async fn editor_reset(app: AppHandle, label: String) -> Result<EditorStatus, String> {
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let site = webview_site(&webview);
    let mut store = load(&app);
    let removed = store.remove(&site).is_some();
    if removed {
        persist(&app, &store)?;
    }

    let _ = webview.eval("window.__cnEditor && window.__cnEditor.revert();".to_string());

    let mut status = open_status(
        &app,
        &site,
        PageStatus {
            active: true,
            ..Default::default()
        },
    );
    status.message = if removed {
        "Sayfa orijinaline döndürüldü".to_string()
    } else {
        "Zaten değişiklik yok".to_string()
    };
    Ok(status)
}

/// Bir alan adının kayıtlı düzenlemesini döndürür (arayüz listesi için).
#[tauri::command]
pub async fn editor_sites(app: AppHandle) -> Result<Vec<SiteEdit>, String> {
    Ok(load(&app).values().cloned().collect())
}

/// Bir alan adının düzenlemesini sessizce siler.
#[tauri::command]
pub async fn editor_forget(app: AppHandle, site: String) -> Result<bool, String> {
    let mut store = load(&app);
    let removed = store.remove(&site).is_some();
    if removed {
        persist(&app, &store)?;
    }
    Ok(removed)
}

fn now_iso() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};

    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_secs())
        .unwrap_or(0);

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gecerli_belge_kabul_edilir() {
        assert!(valid_doc(r#"{"version":1,"nodes":[],"inserted":[]}"#, 0));
        assert!(valid_doc(r#"{ "root": { "background": "#ffffff" } }"#, 3));
    }

    #[test]
    fn bozuk_belge_reddedilir() {
        assert!(!valid_doc("null", 0));
        assert!(!valid_doc("[1,2,3]", 0));
        assert!(!valid_doc("{bozuk", 0));
        assert!(!valid_doc("", 0));
    }

    #[test]
    fn asiri_belge_reddedilir() {
        let huge = format!("{{\"x\":\"{}\"}}", "a".repeat(MAX_DOC_BYTES));
        assert!(!valid_doc(&huge, 1));
        assert!(!valid_doc("{}", 60_000));
    }

    #[test]
    fn site_anahtari_sadelestirilir() {
        assert_eq!(site_of("https://www.ornek.com/a?b=1"), "ornek.com");
        assert_eq!(site_of("http://Haber.ORNEK.com/"), "haber.ornek.com");
        assert!(site_of("bozuk").is_empty());
    }
}
