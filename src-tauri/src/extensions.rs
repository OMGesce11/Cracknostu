//! Eklenti (extension) ve userscript yöneticisi.
//!
//! Üç parçadan oluşur:
//!
//! 1. **Hazır eklentiler** — Rust ikilisine gömülü JS betikleri
//!    (`scripts/extensions/*.js`): gece modu, YouTube reklam/sponsor atlama,
//!    otomatik çerez reddi, sayfa yakınlaştırma.
//! 2. **Özel betikler** — kullanıcının URL'den veya dosyadan eklediği
//!    Tampermonkey/Violentmonkey uyumlu `.user.js` dosyaları.
//! 3. **Enjeksiyon** — her sayfa yüklemesinde (`on_page_load`) o alan adıyla
//!    eşleşen **etkin** betikler sayfaya `eval` ile verilir.
//!
//! Durum `app_data_dir/extensions/` altında tutulur:
//!
//! ```text
//! extensions/
//!   extensions.json     # hangi eklenti açık + özel betik meta bilgileri
//!   scripts/<id>.js     # özel betiklerin kaynağı
//! ```
//!
//! Sayfalarda Tauri IPC'si yok (uzak içerik güvenlik gereği
//! `__TAURI_INTERNALS__` almaz); bu yüzden betikler sayfaya doğrudan yazılır.
//! Her betik kendi kimliğiyle bir kez çalışır (`window.__cnExt`), kapatıldığında
//! ise `window.__cnCleanup` üzerinden geri alınır.

// Mobilde alt webview olmadığı için enjeksiyon yolu kullanılmaz.
#![cfg_attr(mobile, allow(dead_code, unused_imports))]

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Webview};

/// Eklenti klasörü (`app_data_dir/extensions`).
const DIR: &str = "extensions";
/// Eklenti dizini dosyası.
const INDEX_FILE: &str = "extensions.json";
/// Özel betiklerin yazıldığı alt klasör.
const SCRIPT_DIR: &str = "scripts";

/// Hazır (dahili) bir eklenti.
struct Builtin {
    id: &'static str,
    name: &'static str,
    description: &'static str,
    /// Eşleşen alan adları; `*` hepsi demektir.
    matches: &'static [&'static str],
    /// Sayfaya enjekte edilecek kaynak.
    code: &'static str,
}

/// Kullanıcıya sunulan hazır eklentiler.
const BUILTINS: &[Builtin] = &[
    Builtin {
        id: "dark-mode",
        name: "Her Siteye Gece Modu",
        description: "Sayfayı koyu renklere çevirir, görselleri ters çevirmez.",
        matches: &["*"],
        code: include_str!("../scripts/extensions/dark_mode.js"),
    },
    Builtin {
        id: "youtube-clean",
        name: "YouTube Reklam ve Sponsor Atlama",
        description: "Reklamları atlar, sponsor bölümlerini SponsorBlock ile geçer.",
        matches: &["youtube.com", "youtu.be", "youtube-nocookie.com"],
        code: include_str!("../scripts/extensions/youtube_clean.js"),
    },
    Builtin {
        id: "cookie-decline",
        name: "Otomatik Çerez Reddedici",
        description: "Çerez bildirimlerinde “reddet / sadece gerekli” seçeneğine basar.",
        matches: &["*"],
        code: include_str!("../scripts/extensions/cookie_decline.js"),
    },
    Builtin {
        id: "zoom-boost",
        name: "Sayfa Yakınlaştırıcı ve Yazı Büyütücü",
        description: "Sayfayı %112 oranında büyütür, küçük yazıları okunur kılar.",
        matches: &["*"],
        code: include_str!("../scripts/extensions/zoom_boost.js"),
    },
];

/// Eklenti dizininin eşzamanlı erişimini serileştirir.
static STORE_LOCK: Mutex<()> = Mutex::new(());

/// Kullanıcının eklediği özel betik.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct UserScript {
    id: String,
    name: String,
    description: String,
    /// Eşleşen alan adları; `*` hepsi demektir.
    matches: Vec<String>,
    /// Betiğin geldiği yer (URL veya dosya adı).
    origin: String,
    enabled: bool,
    updated_at: String,
    /// `scripts/` altındaki dosya adı.
    file: String,
}

/// `extensions.json` içeriği.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Store {
    /// Açık olan hazır eklentilerin kimlikleri.
    enabled: Vec<String>,
    /// Özel betikler.
    scripts: Vec<UserScript>,
}

/// Arayüze dönen eklenti kaydı.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionState {
    pub id: String,
    pub name: String,
    pub description: String,
    /// `builtin` | `userscript`
    pub kind: String,
    pub enabled: bool,
    pub matches: Vec<String>,
    /// Hazır eklentilerde "Cracknostu", özel betiklerde URL/dosya adı.
    pub origin: String,
    pub updated_at: String,
}

/* ------------------------------------------------------------------ *
 * Depolama
 * ------------------------------------------------------------------ */

fn ext_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|dir| dir.join(DIR))
}

fn index_path(app: &AppHandle) -> Option<PathBuf> {
    ext_dir(app).map(|dir| dir.join(INDEX_FILE))
}

fn load(app: &AppHandle) -> Store {
    let _guard = STORE_LOCK.lock();

    index_path(app)
        .filter(|path| path.exists())
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|raw| serde_json::from_str::<Store>(&raw).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, store: &Store) -> Result<(), String> {
    let _guard = STORE_LOCK.lock();

    let path = index_path(app).ok_or_else(|| "Uygulama veri klasörü bulunamadı".to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Klasör oluşturulamadı: {error}"))?;
    }

    let raw = serde_json::to_string_pretty(store)
        .map_err(|error| format!("Eklenti listesi serileştirilemedi: {error}"))?;
    fs::write(&path, raw).map_err(|error| format!("Eklenti listesi yazılamadı: {error}"))
}

fn write_script(app: &AppHandle, file: &str, code: &str) -> Result<(), String> {
    let dir = ext_dir(app)
        .ok_or_else(|| "Uygulama veri klasörü bulunamadı".to_string())?
        .join(SCRIPT_DIR);
    fs::create_dir_all(&dir).map_err(|error| format!("Betik klasörü oluşturulamadı: {error}"))?;
    fs::write(dir.join(file), code).map_err(|error| format!("Betik yazılamadı: {error}"))
}

fn read_script(app: &AppHandle, file: &str) -> Option<String> {
    let dir = ext_dir(app)?.join(SCRIPT_DIR);
    fs::read_to_string(dir.join(file)).ok()
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|delta| delta.as_millis())
        .unwrap_or(0)
}

fn host_of(url: &str) -> String {
    match url.parse::<tauri::Url>() {
        Ok(parsed) => parsed
            .host_str()
            .unwrap_or("")
            .trim_start_matches("www.")
            .to_ascii_lowercase(),
        Err(_) => String::new(),
    }
}

/// Alan adı, eklentinin eşleşme listesine uyuyor mu?
fn host_matches(matches: &[String], host: &str) -> bool {
    if matches.is_empty() || host.is_empty() {
        return matches.iter().any(|item| item == "*");
    }

    matches.iter().any(|pattern| {
        let pattern = pattern.trim().trim_start_matches("*.").to_ascii_lowercase();
        pattern == "*" || host == pattern || host.ends_with(&format!(".{pattern}"))
    })
}

/// Sayfaya uygulanacak betikler: (kimlik, kaynak).
fn scripts_for(app: &AppHandle, host: &str) -> Vec<(String, String)> {
    let store = load(app);
    let mut out: Vec<(String, String)> = Vec::new();

    for builtin in BUILTINS {
        if !store.enabled.iter().any(|id| id == builtin.id) {
            continue;
        }
        let matches: Vec<String> = builtin.matches.iter().map(|item| item.to_string()).collect();
        if host_matches(&matches, host) {
            out.push((builtin.id.to_string(), builtin.code.to_string()));
        }
    }

    for script in &store.scripts {
        if !script.enabled || !host_matches(&script.matches, host) {
            continue;
        }
        if let Some(code) = read_script(app, &script.file) {
            out.push((script.id.clone(), code));
        }
    }

    out
}

/// Betiği sayfaya yazılacak sarmalayıcıya çevirir.
///
/// Sarmalayıcı üç iş yapar: aynı belgede ikinci kez çalışmayı engeller,
/// `onCleanup` geri alma kancası verir ve betik hatasını yutmaz (konsola yazar).
fn wrap(id: &str, code: &str) -> String {
    let id_json = serde_json::to_string(id).unwrap_or_else(|_| "\"\"".to_string());

    let template = r#"(function () {
  try {
    var __id = __CN_ID__;
    window.__cnExt = window.__cnExt || {};
    window.__cnCleanup = window.__cnCleanup || {};
    if (window.__cnExt[__id]) { return; }
    window.__cnExt[__id] = 1;
    var __cleanups = [];
    window.__cnCleanup[__id] = function () {
      for (var i = 0; i < __cleanups.length; i++) {
        try { __cleanups[i](); } catch (e) {}
      }
      delete window.__cnExt[__id];
      delete window.__cnCleanup[__id];
    };
    (function (onCleanup) {
__CN_CODE__
    })(function (fn) { if (typeof fn === "function") { __cleanups.push(fn); } });
  } catch (error) {
    console.warn("[cracknostu] eklenti çalıştırılamadı:", __CN_ID__, error);
  }
})();"#;

    template
        .replace("__CN_ID__", &id_json)
        .replace("__CN_CODE__", code)
}

/// Açık eklentileri verilen adrese enjekte eder.
///
/// Sayfa yüklemelerinde (`on_page_load`) çağrılır. Yapay zekâ paneli
/// (`ai-…`) ve kasa sayfaları hariç tutulur.
pub fn inject(webview: &Webview, url: &str) {
    let label = webview.label();
    if label.starts_with("ai-") {
        return;
    }

    let host = host_of(url);
    if host.is_empty() {
        return;
    }

    for (id, code) in scripts_for(webview.app_handle(), &host) {
        let _ = webview.eval(wrap(&id, &code));
    }
}

/* ------------------------------------------------------------------ *
 * Yorumlar
 * ------------------------------------------------------------------ */

fn list_inner(app: &AppHandle) -> Vec<ExtensionState> {
    let store = load(app);
    let mut out: Vec<ExtensionState> = Vec::with_capacity(BUILTINS.len() + store.scripts.len());

    for builtin in BUILTINS {
        out.push(ExtensionState {
            id: builtin.id.to_string(),
            name: builtin.name.to_string(),
            description: builtin.description.to_string(),
            kind: "builtin".to_string(),
            enabled: store.enabled.iter().any(|id| id == builtin.id),
            matches: builtin.matches.iter().map(|item| item.to_string()).collect(),
            origin: "Cracknostu".to_string(),
            updated_at: String::new(),
        });
    }

    for script in &store.scripts {
        out.push(ExtensionState {
            id: script.id.clone(),
            name: script.name.clone(),
            description: script.description.clone(),
            kind: "userscript".to_string(),
            enabled: script.enabled,
            matches: script.matches.clone(),
            origin: script.origin.clone(),
            updated_at: script.updated_at.clone(),
        });
    }

    out
}

#[tauri::command]
pub fn extensions_list(app: AppHandle) -> Vec<ExtensionState> {
    list_inner(&app)
}

#[tauri::command]
pub fn extensions_toggle(
    app: AppHandle,
    id: String,
    enabled: bool,
) -> Result<Vec<ExtensionState>, String> {
    let mut store = load(&app);

    if BUILTINS.iter().any(|builtin| builtin.id == id) {
        store.enabled.retain(|item| item != &id);
        if enabled {
            store.enabled.push(id);
        }
    } else if let Some(script) = store.scripts.iter_mut().find(|script| script.id == id) {
        script.enabled = enabled;
    } else {
        return Err("Eklenti bulunamadı".to_string());
    }

    save(&app, &store)?;
    Ok(list_inner(&app))
}

/// Özel bir betiği kaydeder (URL'den veya dosyadan).
///
/// Meta bilgiler (ad, eşleşmeler) arayüzde ayrıştırılır; Rust yalnızca saklar,
/// çünkü `.user.js` başlığı JavaScript tarafında tek yerde okunur.
#[tauri::command]
pub fn extensions_add(
    app: AppHandle,
    name: String,
    matches: Vec<String>,
    code: String,
    origin: String,
) -> Result<Vec<ExtensionState>, String> {
    let trimmed = code.trim();
    if trimmed.is_empty() {
        return Err("Betik boş olamaz".to_string());
    }

    let mut store = load(&app);

    let mut id = format!("user-{}", now_millis());
    while store.scripts.iter().any(|script| script.id == id) {
        id.push('x');
    }

    let file = format!("{id}.js");
    write_script(&app, &file, trimmed)?;

    let safe_name = if name.trim().is_empty() {
        "Adsız betik".to_string()
    } else {
        name.trim().to_string()
    };

    store.scripts.push(UserScript {
        id,
        description: format!("{} karakter · userscript", trimmed.chars().count()),
        name: safe_name,
        matches: if matches.is_empty() {
            vec!["*".to_string()]
        } else {
            matches
        },
        origin: if origin.trim().is_empty() {
            "Bilinmeyen kaynak".to_string()
        } else {
            origin.trim().to_string()
        },
        enabled: true,
        updated_at: now_millis().to_string(),
        file,
    });

    save(&app, &store)?;
    Ok(list_inner(&app))
}

#[tauri::command]
pub fn extensions_remove(app: AppHandle, id: String) -> Result<Vec<ExtensionState>, String> {
    let mut store = load(&app);
    let before = store.scripts.len();
    store.scripts.retain(|script| script.id != id);

    if store.scripts.len() == before {
        return Err("Özel betik bulunamadı".to_string());
    }

    if let Some(dir) = ext_dir(&app) {
        let _ = fs::remove_file(dir.join(SCRIPT_DIR).join(format!("{id}.js")));
    }

    save(&app, &store)?;
    Ok(list_inner(&app))
}

/// Etkin eklentileri **açık sayfaya** hemen uygular (yenileme beklemeden).
///
/// Önce tüm geri alma kancaları çalıştırılır (kapatılan eklentiler temizlenir),
/// sonra etkin olanlar yeniden enjekte edilir.
#[tauri::command]
pub fn extensions_apply(app: AppHandle, label: String, url: String) -> Result<(), String> {
    let Some(webview) = app.get_webview(&label) else {
        return Ok(());
    };

    let _ = webview.eval(
        "try { Object.keys(window.__cnCleanup || {}).forEach(function (key) { try { window.__cnCleanup[key](); } catch (e) {} }); } catch (e) {}"
            .to_string(),
    );

    inject(&webview, &url);
    Ok(())
}

/// Uzaktaki bir `.user.js` adresini indirir (CORS engeli olmadan).
#[tauri::command]
pub async fn extensions_fetch(url: String) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("Mozilla/5.0 (compatible; Cracknostu/1.0; userscript)")
        .build()
        .map_err(|error| format!("HTTP istemcisi kurulamadı: {error}"))?;

    let response = client
        .get(url.trim())
        .send()
        .await
        .map_err(|error| format!("İndirilemedi: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("Sunucu {} döndürdü", response.status()));
    }

    let text = response
        .text()
        .await
        .map_err(|error| format!("Yanıt okunamadı: {error}"))?;

    if text.trim().is_empty() {
        return Err("Dosya boş".to_string());
    }

    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joker_esleme_her_alan_adina_uyar() {
        assert!(host_matches(&["*".to_string()], "example.com"));
        assert!(host_matches(&["*".to_string()], "a.b.example.org"));
    }

    #[test]
    fn alt_alan_adlari_eslesir_ust_alan_adi_eslesmez() {
        let matches = vec!["youtube.com".to_string()];
        assert!(host_matches(&matches, "youtube.com"));
        assert!(host_matches(&matches, "m.youtube.com"));
        assert!(!host_matches(&matches, "notyoutube.com"));
        assert!(!host_matches(&matches, "google.com"));
    }

    #[test]
    fn yildiz_noktali_kaliplar_temizlenir() {
        assert!(host_matches(&["*.example.com".to_string()], "api.example.com"));
    }

    #[test]
    fn sarmalayici_kimlik_ve_kodu_gomer() {
        let wrapped = wrap("dark-mode", "var x = 1;");
        assert!(wrapped.contains("\"dark-mode\""));
        assert!(wrapped.contains("var x = 1;"));
        assert!(wrapped.contains("window.__cnCleanup"));
    }

    #[test]
    fn alan_adi_cozumlenir() {
        assert_eq!(host_of("https://www.Example.com/yol"), "example.com");
        assert_eq!(host_of("gecersiz"), "");
    }
}
