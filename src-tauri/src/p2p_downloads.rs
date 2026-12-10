//! Arkadaş dosyaları için bağımsız, pencereye bağlı akışlı Downloads köprüsü.
//! JS/karşı taraf yol veya Android URI'si veremez; her yazım en fazla 64 KiB.
use base64::Engine;
use tauri::{AppHandle, Manager, Webview};

#[cfg(not(target_os = "android"))]
use std::{collections::HashMap, fs::{self, File, OpenOptions}, io::Write, path::PathBuf, sync::{Arc, Mutex}};

#[cfg(not(target_os = "android"))]
struct Download {
    owner: String,
    name: String,
    partial: PathBuf,
    output: Option<File>,
    expected: u64,
    offset: u64,
    completed: bool,
    aborted: bool,
}
#[cfg(not(target_os = "android"))]
impl Drop for Download {
    fn drop(&mut self) {
        self.output.take();
        if !self.completed { let _ = fs::remove_file(&self.partial); }
    }
}
#[derive(Default)]
pub struct P2PDownloadState {
    #[cfg(not(target_os = "android"))]
    entries: Mutex<HashMap<String, Arc<Mutex<Download>>>>>,
}

fn require_ui(webview: &Webview) -> Result<String, String> {
    let label = webview.label();
    let ui = label == "main" || label.strip_prefix('w').is_some_and(|id| !id.is_empty() && id.bytes().all(|c| c.is_ascii_digit()));
    let url = webview.url().map_err(|e| e.to_string())?;
    let packaged = ((url.scheme() == "tauri" && url.host_str() == Some("localhost")) ||
        (matches!(url.scheme(), "http" | "https") && url.host_str() == Some("tauri.localhost"))) &&
        matches!(url.path(), "/" | "/index.html");
    let dev = cfg!(debug_assertions) && webview.app_handle().config().build.dev_url.as_ref()
        .is_some_and(|dev| dev.origin() == url.origin() && dev.path() == url.path());
    if ui && (packaged || dev) && url.username().is_empty() && url.password().is_none() { Ok(label.to_string()) }
    else { Err("P2P dosya kaydı yalnızca uygulama arayüzünden kullanılabilir".into()) }
}

fn safe_name(raw: &str) -> Result<String, String> {
    if raw.chars().count() > 1024 { return Err("Dosya adı çok uzun".into()); }
    let clean: String = raw.chars().map(|c| if c.is_control() || "\\/:*?\"<>|".contains(c) || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}') { '-' } else { c }).collect();
    let mut name = clean.trim_matches(['.', ' ']).to_string();
    if name.is_empty() { name = "dosya".into(); }
    let ext = name.rsplit_once('.').filter(|(_, e)| !e.is_empty() && e.len() <= 16 && e.chars().all(char::is_alphanumeric))
        .map(|(_, e)| format!(".{e}")).unwrap_or_default();
    let mut stem = name[..name.len() - ext.len()].to_string();
    while stem.len() + ext.len() > 200 { stem.pop(); }
    name = stem + &ext;
    let base = name.split('.').next().unwrap_or_default().to_ascii_uppercase();
    if matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL") ||
        (base.len() == 4 && (base.starts_with("COM") || base.starts_with("LPT")) && matches!(base.as_bytes()[3], b'1'..=b'9')) { name.insert(0, '_'); }
    Ok(name)
}
#[cfg(not(target_os = "android"))]
fn entry(app: &AppHandle, owner: &str, token: &str) -> Result<Arc<Mutex<Download>>, String> {
    let state = app.state::<P2PDownloadState>();
    let entries = state.entries.lock().map_err(|e| e.to_string())?;
    let item = entries.get(token).ok_or("Geçersiz dosya yetkisi")?.clone();
    { let file = item.try_lock().map_err(|_| "Önceki disk yazımı tamamlanmadı")?;
      if file.owner != owner || file.aborted || file.completed { return Err("Dosya yetkisi geçersiz".into()); } }
    Ok(item)
}
#[cfg(target_os = "android")]
fn mobile(app: &AppHandle, command: &str, args: serde_json::Value, field: &str) -> Result<String, String> {
    let value = tauri_plugin_p2p_downloads::call(app, command, args)?;
    if field.is_empty() { return Ok(String::new()); }
    value.get(field).and_then(serde_json::Value::as_str).map(str::to_string).ok_or_else(|| "Android dosya yazıcısı yanıt vermedi".into())
}

#[tauri::command]
pub async fn p2p_download_begin(app: AppHandle, webview: Webview, file_name: String, file_size: u64) -> Result<String, String> {
    let owner = require_ui(&webview)?;
    let name = safe_name(&file_name)?;
    if file_size > 9_007_199_254_740_991 { return Err("Dosya boyutu okunamıyor".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "android")]
        { mobile(&app, "begin", serde_json::json!({ "owner": owner, "fileName": name, "fileSize": file_size }), "token") }
        #[cfg(not(target_os = "android"))]
        {
            use rand::RngCore;
            let mut random = [0_u8; 24]; rand::rngs::OsRng.fill_bytes(&mut random);
            let token = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(random);
            let state = app.state::<P2PDownloadState>();
            let mut entries = state.entries.lock().map_err(|e| e.to_string())?;
            if entries.len() >= 32 || entries.values().filter(|item| item.lock().is_ok_and(|file| file.owner == owner)).count() >= 8 { return Err("Çok fazla açık dosya".into()); }
            let root = app.path().download_dir().map_err(|e| e.to_string())?;
            fs::create_dir_all(&root).map_err(|e| e.to_string())?;
            let partial = root.join(format!(".cracknostu-{token}.part"));
            let mut options = OpenOptions::new(); options.write(true).create_new(true);
            #[cfg(unix)]
            { use std::os::unix::fs::OpenOptionsExt; options.mode(0o600); }
            let output = options.open(&partial).map_err(|e| e.to_string())?;
            entries.insert(token.clone(), Arc::new(Mutex::new(Download { owner, name, partial, output: Some(output), expected: file_size, offset: 0, completed: false, aborted: false })));
            Ok(token)
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn p2p_download_write(app: AppHandle, webview: Webview, token: String, offset: u64, data: String) -> Result<(), String> {
    let owner = require_ui(&webview)?;
    if data.len() > 87_384 { return Err("Parça 64 KiB sınırını aşıyor".into()); }
    let bytes = base64::engine::general_purpose::STANDARD.decode(&data).map_err(|_| "Geçersiz dosya parçası")?;
    if bytes.is_empty() || bytes.len() > 65_536 { return Err("Geçersiz dosya parçası".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "android")]
        { mobile(&app, "write", serde_json::json!({ "owner": owner, "token": token, "offset": offset, "data": data }), "").map(|_| ()) }
        #[cfg(not(target_os = "android"))]
        {
            let item = entry(&app, &owner, &token)?;
            let mut file = item.try_lock().map_err(|_| "Önceki disk yazımı tamamlanmadı")?;
            if file.aborted || offset != file.offset || offset.checked_add(bytes.len() as u64).is_none_or(|n| n > file.expected) { return Err("Dosya boyutu veya parça sırası geçersiz".into()); }
            file.output.as_mut().ok_or("Dosya kapalı")?.write_all(&bytes).map_err(|e| e.to_string())?;
            file.offset += bytes.len() as u64;
            Ok(())
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn p2p_download_finish(app: AppHandle, webview: Webview, token: String) -> Result<String, String> {
    let owner = require_ui(&webview)?;
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "android")]
        { mobile(&app, "finish", serde_json::json!({ "owner": owner, "token": token }), "path") }
        #[cfg(not(target_os = "android"))]
        {
            let item = entry(&app, &owner, &token)?;
            let target = {
                let mut file = item.try_lock().map_err(|_| "Önceki disk yazımı tamamlanmadı")?;
                if file.aborted || file.offset != file.expected { return Err("Eksik dosya tamamlanamaz".into()); }
                file.output.as_ref().ok_or("Dosya kapalı")?.sync_all().map_err(|e| e.to_string())?;
                file.output.take();
                let root = file.partial.parent().ok_or("İndirilenler bulunamadı")?;
                let ext = std::path::Path::new(&file.name).extension().and_then(|s| s.to_str()).map(|s| format!(".{s}")).unwrap_or_default();
                let stem = &file.name[..file.name.len() - ext.len()];
                let mut suffix = 0_u64;
                let target = loop {
                    let candidate = root.join(if suffix == 0 { file.name.clone() } else { format!("{stem} ({suffix}){ext}") });
                    match fs::hard_link(&file.partial, &candidate) {
                        Ok(()) => break candidate,
                        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => { suffix += 1; }
                        Err(error) => return Err(error.to_string()),
                    }
                };
                fs::remove_file(&file.partial).map_err(|e| e.to_string())?;
                file.completed = true;
                target
            };
            app.state::<P2PDownloadState>().entries.lock().map_err(|e| e.to_string())?.remove(&token);
            Ok(target.to_string_lossy().into_owned())
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn p2p_download_abort(app: AppHandle, webview: Webview, token: String) -> Result<(), String> {
    let owner = require_ui(&webview)?;
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "android")]
        { mobile(&app, "abort", serde_json::json!({ "owner": owner, "token": token }), "").map(|_| ()) }
        #[cfg(not(target_os = "android"))]
        {
            let state = app.state::<P2PDownloadState>();
            let mut entries = state.entries.lock().map_err(|e| e.to_string())?;
            if let Some(item) = entries.get(&token) {
                let mut file = item.lock().map_err(|e| e.to_string())?;
                if file.owner != owner { return Err("Dosya başka pencereye ait".into()); }
                file.aborted = true;
            }
            entries.remove(&token);
            Ok(())
        }
    }).await.map_err(|e| e.to_string())?
}

pub fn abort_owner(app: AppHandle, owner: String) {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "android")]
        { let _ = mobile(&app, "abortOwner", serde_json::json!({ "owner": owner }), ""); }
        #[cfg(not(target_os = "android"))]
        if let Ok(mut entries) = app.state::<P2PDownloadState>().entries.lock() {
            entries.retain(|_, item| {
                if let Ok(mut file) = item.lock() { if file.owner == owner { file.aborted = true; return false; } }
                true
            });
        }
    });
}
