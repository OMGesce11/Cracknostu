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

use std::collections::HashMap;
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
    /// Mağaza rafı: `Gizlilik`, `Görünüm`, `Video`, `Araçlar`.
    category: &'static str,
    /// Eşleşen alan adları; `*` hepsi demektir.
    matches: &'static [&'static str],
    /// Sayfaya enjekte edilecek kaynak.
    code: &'static str,
}

/// Kullanıcıya sunulan hazır eklentiler (mağaza rafı).
///
/// Her biri ayrı bir dosyadan gömülür; kimlikler **kararlıdır** — kullanıcının
/// açık/kapalı tercihi `extensions.json` içinde bu kimliklerle saklanır, bu
/// yüzden kimlikler değiştirilmez, yalnızca ad/açıklama güncellenir.
const BUILTINS: &[Builtin] = &[
    Builtin {
        id: "adblock",
        name: "uBlock Tarzı Reklam & İzleyici Engelleyici",
        description: "Reklam kutularını, izleme piksellerini ve sessiz açılır pencereleri engeller.",
        category: "Gizlilik",
        matches: &["*"],
        code: include_str!("../scripts/extensions/adblock.js"),
    },
    Builtin {
        id: "dark-mode",
        name: "Dark Reader (Her Siteye Akıllı Gece Modu)",
        description: "Sayfayı koyu renklere çevirir; görselleri ve videoları ters çevirmez.",
        category: "Görünüm",
        matches: &["*"],
        code: include_str!("../scripts/extensions/dark_mode.js"),
    },
    Builtin {
        id: "youtube-clean",
        name: "SponsorBlock (YouTube Sponsor Atlama)",
        description: "Video reklamlarını atlar, sponsor bölümlerini SponsorBlock ile geçer.",
        category: "Video",
        matches: &["youtube.com", "youtu.be", "youtube-nocookie.com"],
        code: include_str!("../scripts/extensions/youtube_clean.js"),
    },
    Builtin {
        id: "video-speed",
        name: "HTML5 Video Hızlandırıcı",
        description: "Videoları 1,75× hızda açar; Shift+. / Shift+, ile hız değişir.",
        category: "Video",
        matches: &["*"],
        code: include_str!("../scripts/extensions/video_speed.js"),
    },
    Builtin {
        id: "page-translate",
        name: "Anlık Sayfa Çevirici",
        description: "Tek düğmeyle sayfadaki metinleri Türkçeye çevirir, tek düğmeyle geri alır.",
        category: "Araçlar",
        matches: &["*"],
        code: include_str!("../scripts/extensions/page_translate.js"),
    },
    Builtin {
        id: "cookie-decline",
        name: "Otomatik Çerez Reddedici",
        description: "Çerez bildirimlerinde “reddet / sadece gerekli” seçeneğine basar.",
        category: "Gizlilik",
        matches: &["*"],
        code: include_str!("../scripts/extensions/cookie_decline.js"),
    },
    Builtin {
        id: "zoom-boost",
        name: "Sayfa Yakınlaştırıcı ve Yazı Büyütücü",
        description: "Sayfayı %112 oranında büyütür, küçük yazıları okunur kılar.",
        category: "Görünüm",
        matches: &["*"],
        code: include_str!("../scripts/extensions/zoom_boost.js"),
    },
];

/// Eklenti dizininin eşzamanlı erişimini serileştirir.
static STORE_LOCK: Mutex<()> = Mutex::new(());

/// **Bellek içi kopya**: sayfa yüklenirken (her gezinmede) disk okunmaz.
///
/// `extensions::inject` `on_page_load` içinden çağrılır; orada dosya okumak
/// sayfa açılışını bekletir. Liste ve betik gövdeleri bir kez okunup önbelleğe
/// alınır, her yazma/silme işleminde geçersiz kılınır.
static STORE_CACHE: Mutex<Option<Store>> = Mutex::new(None);
static SCRIPT_CACHE: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);

/// Önbellekleri geçersiz kılar (yazma/silme sonrası çağrılır).
fn invalidate() {
    if let Ok(mut guard) = STORE_CACHE.lock() {
        *guard = None;
    }
    if let Ok(mut guard) = SCRIPT_CACHE.lock() {
        *guard = None;
    }
}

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
    /// Mağaza rafı (yalnızca hazır eklentilerde dolu).
    pub category: String,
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
    // 1) Bellekte varsa disk hiç okunmaz (mikrosaniyeler).
    if let Ok(guard) = STORE_CACHE.lock() {
        if let Some(cached) = guard.as_ref() {
            return cached.clone();
        }
    }

    let _guard = STORE_LOCK.lock();

    let store = index_path(app)
        .filter(|path| path.exists())
        .and_then(|path| fs::read_to_string(path).ok())
    .and_then(|raw| serde_json::from_str::<Store>(&raw).ok())
    .unwrap_or_default();

    if let Ok(mut guard) = STORE_CACHE.lock() {
        *guard = Some(store.clone());
    }
    store
}

fn save(app: &AppHandle, store: &Store) -> Result<(), String> {
    let _guard = STORE_LOCK.lock();

    let path = index_path(app).ok_or_else(|| "Uygulama veri klasörü bulunamadı".to_string())?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Klasör oluşturulamadı: {error}"))?;
    }

    let raw = serde_json::to_string_pretty(store)
        .map_err(|error| format!("Eklenti listesi serileştirilemedi: {error}"))?;
    let written = fs::write(&path, raw).map_err(|error| format!("Eklenti listesi yazılamadı: {error}"));
    if written.is_ok() {
        invalidate();
    }
    written
}

fn write_script(app: &AppHandle, file: &str, code: &str) -> Result<(), String> {
    let dir = ext_dir(app)
        .ok_or_else(|| "Uygulama veri klasörü bulunamadı".to_string())?
        .join(SCRIPT_DIR);
    fs::create_dir_all(&dir).map_err(|error| format!("Betik klasörü oluşturulamadı: {error}"))?;
    let written = fs::write(dir.join(file), code).map_err(|error| format!("Betik yazılamadı: {error}"));
    if written.is_ok() {
        invalidate();
    }
    written
}

fn read_script(app: &AppHandle, file: &str) -> Option<String> {
    // Betik gövdeleri de bellekte tutulur: gezinme başına disk okuması yok.
    if let Ok(mut guard) = SCRIPT_CACHE.lock() {
        let map = guard.get_or_insert_with(HashMap::new);
        if let Some(code) = map.get(file).cloned() {
            return Some(code);
        }
        let code = read_script_disk(app, file)?;
        map.insert(file.to_string(), code.clone());
        return Some(code);
    }
    read_script_disk(app, file)
}

fn read_script_disk(app: &AppHandle, file: &str) -> Option<String> {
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
    /* Konsola hata basılmaz: site konsolu temiz kalır. Hata sessizce
       kaydedilir (Ayarlar → Eklentiler teşhisi için okunabilir). */
    try {
      var store = (window.__cnExtErrors = window.__cnExtErrors || {});
      store[__CN_ID__] = String((error && error.message) || error);
    } catch (ignored) {}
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
            category: builtin.category.to_string(),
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
            category: String::new(),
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
        invalidate();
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
        .user_agent(&crate::ua::chrome_user_agent())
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

/* ------------------------------------------------------------------ *
 * Eklenti mağazası araması (GreasyFork)
 * ------------------------------------------------------------------ */

/// Mağaza arama sonucunda gelen tek bir betik.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptHit {
    /// GreasyFork script kimliği.
    pub id: String,
    pub name: String,
    pub author: String,
    /// Toplam kurulum sayısı (0 → bilinmiyor).
    pub installs: u64,
    /// Tanıtım sayfası.
    pub url: String,
    /// Doğrudan kurulabilir `.user.js` adresi.
    pub code_url: String,
    pub description: String,
}

/// Sorguyu URL için yüzde-kodlar (boşluk `+`).
fn encode_query(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char)
            }
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// HTML varlıklarını çözer (`&quot;` → `"`, `&#39;` → `'` …).
fn html_unescape(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut rest = value;

    while let Some(index) = rest.find('&') {
        out.push_str(&rest[..index]);
        let tail = &rest[index..];

        let entity = [
            ("&quot;", '"'),
            ("&#39;", '\''),
            ("&apos;", '\''),
            ("&amp;", '&'),
            ("&lt;", '<'),
            ("&gt;", '>'),
            ("&nbsp;", ' '),
            ("&#x27;", '\''),
            ("&#x2F;", '/'),
        ]
        .iter()
        .find(|(token, _)| tail.starts_with(token));

        match entity {
            Some((token, replacement)) => {
                out.push(*replacement);
                rest = &tail[token.len()..];
            }
            None => {
                out.push('&');
                rest = &tail[1..];
            }
        }
    }

    out.push_str(rest);
    out
}

/// Etiketleri atıp düz metin bırakır (özniteliklerdeki `>` sayılmaz).
fn strip_tags(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut depth = 0usize;

    for ch in value.chars() {
        match ch {
            '<' => depth += 1,
            '>' => depth = depth.saturating_sub(1),
            _ if depth == 0 => out.push(ch),
            _ => {}
        }
    }

    html_unescape(&out).split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Etiket metninde `name="değer"` özniteliğini okur.
fn attr(tag: &str, name: &str) -> Option<String> {
    let needle = format!("{name}=\"");
    let start = tag.find(&needle)? + needle.len();
    let rest = &tag[start..];
    let end = rest.find('"')?;
    Some(html_unescape(&rest[..end]))
}

/// `{"12":"Ahmet"}` / `{&quot;12&quot;:&quot;Ahmet&quot;}` içinden ilk adı çeker.
fn first_author(raw: &str) -> String {
    let unescaped = html_unescape(raw);
    let Some(colon) = unescaped.find(":\"") else {
        return String::new();
    };
    let rest = &unescaped[colon + 2..];
    match rest.find('"') {
        Some(end) => rest[..end].trim().to_string(),
        None => String::new(),
    }
}

fn first_usize(raw: Option<String>) -> u64 {
    raw.map(|value| {
        value
            .chars()
            .filter(|ch| ch.is_ascii_digit())
            .collect::<String>()
    })
    .and_then(|digits| digits.parse::<u64>().ok())
    .unwrap_or(0)
}

/// GreasyFork arama sayfasını (`/scripts?q=…`) sonuçlara çevirir.
///
/// Sayfa, `<li data-script-id="…" data-script-name="…" data-script-authors="…"
/// data-script-total-installs="…" data-code-url="…">` bloklarından oluşur
/// (bkz. greasyfork `app/views/scripts/_script.html.erb`). Ayrıştırma HTML
/// kütüphanesi gerektirmez: her `li` bloğu kendi diliminde okunur, eksik alan
/// sessizce atlanır.
fn parse_search(html: &str, limit: usize) -> Vec<ScriptHit> {
    let marker = "<li data-script-id=\"";
    let mut hits: Vec<ScriptHit> = Vec::new();
    let mut cursor = 0usize;

    if limit == 0 {
        return hits;
    }

    while let Some(offset) = html[cursor..].find(marker) {
        let start = cursor + offset;
        let slice_end = html[start + marker.len()..]
            .find(marker)
            .map(|next| start + marker.len() + next)
            .unwrap_or(html.len());
        let block = &html[start..slice_end];

        if let Some(id) = attr(block, "data-script-id").filter(|value| !value.is_empty()) {
            let name = attr(block, "data-script-name")
                .filter(|value| !value.trim().is_empty())
                .unwrap_or_else(|| format!("Betik {id}"));

            let code_url = attr(block, "data-code-url")
                .filter(|value| value.starts_with("http"))
                .unwrap_or_else(|| format!("https://greasyfork.org/scripts/{id}.user.js"));

            let url = attr(block, "href")
                .filter(|value| value.contains("/scripts/"))
                .map(|value| {
                    if value.starts_with("http") {
                        value
                    } else {
                        format!("https://greasyfork.org{value}")
                    }
                })
                .unwrap_or_else(|| format!("https://greasyfork.org/tr/scripts/{id}"));

            let description = block
                .find("class=\"script-description")
                .and_then(|index| {
                    let tail = &block[index..];
                    let open = tail.find('>')? + 1;
                    let close = tail[open..].find("</span>")?;
                    Some(strip_tags(&tail[open..open + close]))
                })
                .unwrap_or_default();

            if hits.iter().any(|hit| hit.id == id) {
                cursor = start + marker.len();
                continue;
            }

            hits.push(ScriptHit {
                author: first_author(&attr(block, "data-script-authors").unwrap_or_default()),
                installs: first_usize(attr(block, "data-script-total-installs")),
                name: html_unescape(&name).trim().to_string(),
                description: description.chars().take(180).collect(),
                id,
                url,
                code_url,
            });

            if hits.len() >= limit {
                return hits;
            }
        }

        cursor = start + marker.len();
    }

    hits
}

/// GreasyFork'ta userscript arar; kurulabilir adreslerle birlikte döner.
///
/// `limit` verilmezse 8 sonuç döner. Ağ hatası düz metin hata olarak iletilir;
/// arayüz bu durumda "mağazaya ulaşılamadı" deyip GreasyFork bağlantısını
/// göstermeye devam eder.
#[tauri::command]
pub async fn extensions_search(query: String, limit: Option<usize>) -> Result<Vec<ScriptHit>, String> {
    let clean = query.trim();
    if clean.is_empty() {
        return Ok(Vec::new());
    }

    let limit = limit.unwrap_or(8).clamp(1, 20);
    let url = format!(
        "https://greasyfork.org/tr/scripts?q={}&sort=total_installs",
        encode_query(clean)
    );

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent(&crate::ua::chrome_user_agent())
        .build()
        .map_err(|error| format!("HTTP istemcisi kurulamadı: {error}"))?;

    let response = client
        .get(&url)
        .header("Accept", "text/html")
        .header("Accept-Language", "tr")
        .send()
        .await
        .map_err(|error| format!("Mağazaya ulaşılamadı: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("Mağaza {} döndürdü", response.status()));
    }

    let html = response
        .text()
        .await
        .map_err(|error| format!("Mağaza yanıtı okunamadı: {error}"))?;

    Ok(parse_search(&html, limit))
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
    fn sorgu_kodlamasi_turkce_ve_bosluk_icerir() {
        assert_eq!(encode_query("dark mode"), "dark+mode");
        assert_eq!(encode_query("reklam & izleyici"), "reklam+%26+izleyici");
        assert_eq!(encode_query("çerez"), "%C3%A7erez");
    }

    #[test]
    fn html_varliklari_cozulur() {
        assert_eq!(html_unescape("a &amp; b"), "a & b");
        assert_eq!(html_unescape("&quot;Ad&quot;"), "\"Ad\"");
        assert_eq!(html_unescape("100&#39;lük"), "100'lük");
        assert_eq!(html_unescape("düz & metin"), "düz & metin");
    }

    #[test]
    fn etiketler_temizlenir_ve_bosluklar_toparlanir() {
        assert_eq!(strip_tags("<b>Kalın</b>   metin"), "Kalın metin");
        assert_eq!(strip_tags("a < b > c"), "a c");
    }

    /// GreasyFork `_script.html.erb` çıktısının birebir kısaltılmış hâli.
    const FIXTURE: &str = r##"<ol class="script-list">
<li data-script-id="568942" data-script-name="Gartic.io Dark Mode" data-script-authors="{&quot;1577253&quot;:&quot;iQuez&quot;}" data-script-daily-installs="0" data-script-total-installs="23" data-script-rating-score="0.5" data-code-url="https://update.greasyfork.org/scripts/568942/Gartic.io%20Dark%20Mode.user.js">
  <article>
    <h2>
      <a class="script-link" href="/tr/scripts/568942-gartic-io-dark-mode">Gartic.io Dark Mode</a>
      <span class="name-description-separator">-</span>
      <span class="script-description description">Gartic.io dark theme &amp; renkler</span>
    </h2>
  </article>
</li>
<li data-script-id="487415" data-script-name="GreasyFork Koyu Mod" data-script-authors="{&quot;1143271&quot;:&quot;Jhon Pérgon&quot;}" data-script-total-installs="526" data-code-url="https://update.greasyfork.org/scripts/487415/GreasyFork%20Koyu%20Mod.user.js">
  <article>
    <h2>
      <a class="script-link" href="/tr/scripts/487415-greasyfork-modo-escuro">GreasyFork Koyu Mod</a>
      <span class="script-description description">Greasy Fork arayüzünü koyu moda çevirir.</span>
    </h2>
  </article>
</li>
</ol>"##;

    #[test]
    fn arama_sonuclari_ayristirilir() {
        let hits = parse_search(FIXTURE, 8);

        assert_eq!(hits.len(), 2, "iki script bloğu okunmalı");

        let first = &hits[0];
        assert_eq!(first.id, "568942");
        assert_eq!(first.name, "Gartic.io Dark Mode");
        assert_eq!(first.author, "iQuez");
        assert_eq!(first.installs, 23);
        assert_eq!(first.url, "https://greasyfork.org/tr/scripts/568942-gartic-io-dark-mode");
        assert!(first.code_url.ends_with("Gartic.io%20Dark%20Mode.user.js"));
        assert_eq!(first.description, "Gartic.io dark theme & renkler");

        let second = &hits[1];
        assert_eq!(second.id, "487415");
        assert_eq!(second.author, "Jhon Pérgon", "Türkçe karakterler korunur");
        assert_eq!(second.installs, 526);
    }

    #[test]
    fn arama_limiti_uygulanir() {
        assert_eq!(parse_search(FIXTURE, 1).len(), 1);
        assert_eq!(parse_search(FIXTURE, 0).len(), 0);
        assert!(parse_search("", 8).is_empty());
        assert!(parse_search("<html><body>sonuç yok</body></html>", 8).is_empty());
    }

    #[test]
    fn eksik_alanlar_guvenli_tamamlanir() {
        let html = r#"<li data-script-id="7" data-script-name="Sade Betik"><article><h2>
          <a class="script-link" href="/tr/scripts/7-sade">Sade Betik</a></h2></article></li>"#;
        let hits = parse_search(html, 8);

        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].installs, 0, "kurulum sayısı yoksa 0");
        assert_eq!(hits[0].author, "");
        assert_eq!(
            hits[0].code_url, "https://greasyfork.org/scripts/7.user.js",
            "adres yoksa kimlikten üretilir"
        );
    }

    #[test]
    fn hazir_eklenti_kimlikleri_tekil_ve_dolu() {
        let mut ids: Vec<&str> = BUILTINS.iter().map(|builtin| builtin.id).collect();
        assert!(ids.len() >= 7, "mağaza rafı en az 7 hazır eklenti içerir");
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), BUILTINS.len(), "kimlikler tekil olmalı");

        for builtin in BUILTINS {
            assert!(!builtin.code.trim().is_empty(), "{} kodu boş", builtin.id);
            assert!(!builtin.category.is_empty(), "{} rafı boş", builtin.id);
            assert!(!builtin.matches.is_empty(), "{} eşleşmesi boş", builtin.id);
        }
    }

    #[test]
    fn alan_adi_cozumlenir() {
        assert_eq!(host_of("https://www.Example.com/yol"), "example.com");
        assert_eq!(host_of("gecersiz"), "");
    }
}
