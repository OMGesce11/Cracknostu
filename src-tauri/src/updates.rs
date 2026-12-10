//! Güncelleme metadatası ve akışlı paket indirme (Android / Tauri).
//! URL veya dosya yolu IPC argümanı değildir. Yalnızca sabit deponun denetlenmiş
//! yayınından seçilen asset kimliği kabul edilir; her paket SHA-256 ile doğrulanır.

use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::PathBuf,
    sync::{atomic::{AtomicBool, Ordering}, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager, State, Url, Webview};

const RELEASE_API: &str = "https://api.github.com/repos/OMGesce11/Cracknostu/releases/latest";
const MAX_PACKAGE_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_METADATA_BYTES: usize = 2 * 1024 * 1024;

#[derive(Clone)]
struct RemoteMetadata {
    release: Value,
    manifest: Option<Value>,
    checked_at: SystemTime,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedUpdate {
    path: String,
    name: String,
    sha256: String,
    size: u64,
}

#[derive(Default)]
pub struct UpdateState {
    metadata: Mutex<Option<RemoteMetadata>>,
    downloaded: Mutex<Option<DownloadedUpdate>>,
    busy: AtomicBool,
}

struct BusyGuard<'a>(&'a AtomicBool);
impl Drop for BusyGuard<'_> {
    fn drop(&mut self) { self.0.store(false, Ordering::Release); }
}
fn acquire(state: &UpdateState) -> Result<BusyGuard<'_>, String> {
    state.busy.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .map_err(|_| "Bir güncelleme işlemi zaten sürüyor".to_string())?;
    Ok(BusyGuard(&state.busy))
}

fn require_ui(webview: &Webview) -> Result<(), String> {
    let label = webview.label();
    let ui = label == "main" || label.strip_prefix('w')
        .is_some_and(|id| !id.is_empty() && id.bytes().all(|c| c.is_ascii_digit()));
    let url = webview.url().map_err(|e| e.to_string())?;
    let local = (url.scheme() == "tauri" && url.host_str() == Some("localhost")) ||
        (matches!(url.scheme(), "http" | "https") && url.host_str() == Some("tauri.localhost")) ||
        (cfg!(debug_assertions) && webview.app_handle().config().build.dev_url.as_ref()
            .is_some_and(|dev| dev.origin() == url.origin()));
    if ui && local { Ok(()) } else { Err("Güncelleme yalnızca uygulama arayüzünden kullanılabilir".into()) }
}

fn platform() -> &'static str {
    if cfg!(target_os = "android") { "android" }
    else if cfg!(target_arch = "x86_64") && cfg!(target_os = "windows") { "windows" }
    else if cfg!(target_arch = "x86_64") && cfg!(target_os = "linux") { "linux" }
    else { "unsupported" }
}

fn trusted_redirect(url: &Url) -> bool {
    url.scheme() == "https" && url.port().is_none() && url.username().is_empty() && url.password().is_none() &&
        matches!(url.host_str(), Some("github.com" | "api.github.com" | "release-assets.githubusercontent.com" |
            "objects.githubusercontent.com" | "github-releases.githubusercontent.com"))
}

fn safe_asset_url(raw: &str, name: &str) -> bool {
    let Ok(url) = Url::parse(raw) else { return false; };
    let parts: Vec<_> = url.path_segments().map(|s| s.collect()).unwrap_or_default();
    trusted_redirect(&url) && url.host_str() == Some("github.com") && url.query().is_none() && url.fragment().is_none() &&
        parts.len() == 6 && parts[..4] == ["OMGesce11", "Cracknostu", "releases", "download"] &&
        !parts[4].is_empty() && parts[5] == name
}

fn package_matches(name: &str, target: &str) -> bool {
    let suffix = match target {
        "windows" => "-setup.exe", "linux" => "-x86_64.AppImage", "android" => "-universal.apk", _ => return false,
    };
    let Some(version) = name.strip_prefix("Cracknostu-").and_then(|s| s.strip_suffix(suffix)) else { return false; };
    let core = version.split('-').next().unwrap_or_default();
    let parts: Vec<_> = core.split('.').collect();
    name.len() <= 160 && parts.len() == 3 && parts.iter().all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit())) &&
        version.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-'))
}

fn client(timeout: Duration) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("Cracknostu-Updater")
        .connect_timeout(Duration::from_secs(10))
        .read_timeout(Duration::from_secs(120))
        .timeout(timeout)
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() < 6 && trusted_redirect(attempt.url()) { attempt.follow() }
            else { attempt.error("Güvenilmeyen güncelleme yönlendirmesi") }
        }))
        .build().map_err(|e| e.to_string())
}

async fn response(client: &reqwest::Client, url: &str) -> Result<reqwest::Response, String> {
    let parsed = Url::parse(url).map_err(|e| e.to_string())?;
    if !trusted_redirect(&parsed) { return Err("Güvenilmeyen güncelleme adresi".into()); }
    client.get(url).header("Accept-Encoding", "identity")
        .send().await.map_err(|e| e.to_string())?
        .error_for_status().map_err(|e| e.to_string())
}

async fn small_file(client: &reqwest::Client, url: &str, limit: usize) -> Result<Vec<u8>, String> {
    let mut response = response(client, url).await?;
    if response.content_length().is_some_and(|len| len > limit as u64) { return Err("Yayın bilgisi fazla büyük".into()); }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if bytes.len() + chunk.len() > limit { return Err("Yayın bilgisi fazla büyük".into()); }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

fn assets(release: &Value) -> Result<&Vec<Value>, String> {
    release.get("assets").and_then(Value::as_array).ok_or_else(|| "Yayın paketleri okunamadı".into())
}
fn text<'a>(value: &'a Value, key: &str) -> Result<&'a str, String> {
    value.get(key).and_then(Value::as_str).ok_or_else(|| format!("Eksik yayın alanı: {key}"))
}
fn asset_url(asset: &Value, package: bool) -> Result<&str, String> {
    let name = text(asset, "name")?;
    let url = text(asset, "browser_download_url")?;
    let size = asset.get("size").and_then(Value::as_u64).unwrap_or(0);
    if asset.get("id").and_then(Value::as_u64).unwrap_or(0) == 0 ||
        text(asset, "state")? != "uploaded" || size == 0 || size > MAX_PACKAGE_BYTES ||
        !safe_asset_url(url, name) || (package && !package_matches(name, platform())) {
        return Err("Geçersiz veya desteklenmeyen yayın paketi".into());
    }
    Ok(url)
}

#[tauri::command]
pub async fn update_check(
    state: State<'_, UpdateState>, webview: Webview, force: Option<bool>,
) -> Result<Value, String> {
    require_ui(&webview)?;
    let _busy = acquire(&state)?;
    let cached = state.metadata.lock().map_err(|e| e.to_string())?.clone();
    let metadata = if let Some(cached) = cached.filter(|cached|
        !force.unwrap_or(false) && cached.checked_at.elapsed().unwrap_or(Duration::MAX) < Duration::from_secs(60)) {
        cached
    } else {
        let client = client(Duration::from_secs(20))?;
        let release: Value = serde_json::from_slice(&small_file(&client, RELEASE_API, MAX_METADATA_BYTES).await?).map_err(|e| e.to_string())?;
        if release.get("draft").and_then(Value::as_bool) != Some(false) ||
            release.get("prerelease").and_then(Value::as_bool) != Some(false) {
            return Err("Kararlı yayın bulunamadı".into());
        }
        text(&release, "tag_name")?;
        text(&release, "published_at")?;
        let manifest = if let Some(asset) = assets(&release)?.iter().find(|a| a.get("name").and_then(Value::as_str) == Some("update-manifest.json")) {
            Some(serde_json::from_slice::<Value>(&small_file(&client, asset_url(asset, false)?, 256 * 1024).await?).map_err(|e| e.to_string())?)
        } else { None };
        let metadata = RemoteMetadata { release, manifest, checked_at: SystemTime::now() };
        *state.metadata.lock().map_err(|e| e.to_string())? = Some(metadata.clone());
        metadata
    };
    Ok(serde_json::json!({ "platform": platform(), "arch": std::env::consts::ARCH,
        "primary": webview.label() == "main", "release": metadata.release, "manifest": metadata.manifest }))
}

fn valid_hash(hash: &str) -> bool {
    hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn checksum_from_list(list: &str, name: &str) -> Result<String, String> {
    let found: Vec<_> = list.lines().filter_map(|line| {
        let mut parts = line.split_whitespace();
        let hash = parts.next()?.to_ascii_lowercase();
        let file = parts.next()?.trim_start_matches('*');
        let file = file.strip_prefix("./").unwrap_or(file);
        (file == name && valid_hash(&hash) && parts.next().is_none()).then_some(hash)
    }).collect();
    if found.len() == 1 { Ok(found[0].clone()) } else { Err("Paket için tekil SHA-256 özeti bulunamadı".into()) }
}
async fn expected_hash(client: &reqwest::Client, asset: &Value, metadata: &RemoteMetadata) -> Result<String, String> {
    let name = text(asset, "name")?;
    let digest = asset.get("digest").and_then(Value::as_str).and_then(|s| s.strip_prefix("sha256:")).filter(|s| valid_hash(s));
    if let Some(manifest) = &metadata.manifest {
        let entry = manifest.get("assets").and_then(Value::as_array)
            .and_then(|all| all.iter().find(|entry| entry.get("name").and_then(Value::as_str) == Some(name)))
            .ok_or_else(|| "Yayın bildiriminde paket bulunamadı".to_string())?;
        let hash = text(entry, "sha256")?;
        if manifest.get("schema").and_then(Value::as_u64) != Some(1) || !valid_hash(hash) ||
            entry.get("size") != asset.get("size") || digest.is_some_and(|d| d != hash) {
            return Err("Yayın bildirimi paketle eşleşmiyor".into());
        }
        return Ok(hash.to_string());
    }
    if let Some(hash) = digest { return Ok(hash.to_string()); }
    let sums = assets(&metadata.release)?.iter().find(|a| a.get("name").and_then(Value::as_str) == Some("SHA256SUMS.txt"))
        .ok_or_else(|| "SHA-256 bilgisi olmayan paket indirilemez".to_string())?;
    let bytes = small_file(client, asset_url(sums, false)?, 64 * 1024).await?;
    checksum_from_list(&String::from_utf8_lossy(&bytes), name)
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress { asset_id: u64, received: u64, total: u64, phase: &'static str }
fn progress(app: &AppHandle, label: &str, asset_id: u64, received: u64, total: u64, phase: &'static str) {
    let _ = app.emit_to(label.to_string(), "update-progress", Progress { asset_id, received, total, phase });
}
fn update_root(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "android")]
    let base = app.path().app_cache_dir();
    #[cfg(not(target_os = "android"))]
    let base = app.path().download_dir();
    base.map(|dir| dir.join(if cfg!(target_os = "android") { "updates" } else { "CracknostuUpdates" })).map_err(|e| e.to_string())
}
struct PartialCleanup { folder: PathBuf, complete: bool }
impl Drop for PartialCleanup {
    fn drop(&mut self) { if !self.complete { let _ = fs::remove_dir_all(&self.folder); } }
}

#[tauri::command]
pub async fn update_download(
    app: AppHandle, state: State<'_, UpdateState>, webview: Webview, asset_id: u64,
) -> Result<DownloadedUpdate, String> {
    require_ui(&webview)?;
    let _busy = acquire(&state)?;
    let metadata = state.metadata.lock().map_err(|e| e.to_string())?.clone().ok_or_else(|| "Önce güncellemeleri denetleyin".to_string())?;
    let asset = assets(&metadata.release)?.iter().find(|a| a.get("id").and_then(Value::as_u64) == Some(asset_id))
        .ok_or_else(|| "Paket bu yayında bulunamadı".to_string())?;
    let url = asset_url(asset, true)?;
    let name = text(asset, "name")?.to_string();
    let size = asset.get("size").and_then(Value::as_u64).unwrap_or(0);
    *state.downloaded.lock().map_err(|e| e.to_string())? = None;
    let client = client(Duration::from_secs(30 * 60))?;
    let hash = expected_hash(&client, asset, &metadata).await?;
    let root = update_root(&app)?;
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let nonce = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_nanos();
    let folder = root.join(format!("package-{asset_id}-{nonce}"));
    fs::create_dir(&folder).map_err(|e| e.to_string())?;
    let mut cleanup = PartialCleanup { folder: folder.clone(), complete: false };
    let file = folder.join(&name);
    let partial = folder.join(format!("{name}.part"));
    let mut response = response(&client, url).await?;
    if response.content_length().is_some_and(|length| length != size) { return Err("Paket boyutu değişmiş".into()); }
    let mut output = OpenOptions::new().write(true).create_new(true).open(&partial).map_err(|e| e.to_string())?;
    let mut digest = Sha256::new();
    let mut received = 0_u64;
    let mut last_event = std::time::Instant::now();
    progress(&app, webview.label(), asset_id, 0, size, "downloading");
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        received += chunk.len() as u64;
        if received > size || received > MAX_PACKAGE_BYTES { return Err("Paket boyut sınırını aşıyor".into()); }
        output.write_all(&chunk).map_err(|e| e.to_string())?;
        digest.update(&chunk);
        if last_event.elapsed() >= Duration::from_millis(100) {
            progress(&app, webview.label(), asset_id, received, size, "downloading");
            last_event = std::time::Instant::now();
        }
    }
    progress(&app, webview.label(), asset_id, received, size, "verifying");
    if received != size || format!("{:x}", digest.finalize()) != hash { return Err("SHA-256 bütünlük doğrulaması başarısız".into()); }
    output.sync_all().map_err(|e| e.to_string())?;
    drop(output);
    fs::rename(&partial, &file).map_err(|e| e.to_string())?;
    let downloaded = DownloadedUpdate { path: file.to_string_lossy().into_owned(), name, sha256: hash, size };
    *state.downloaded.lock().map_err(|e| e.to_string())? = Some(downloaded.clone());
    cleanup.complete = true;
    Ok(downloaded)
}

fn verify_download(download: &DownloadedUpdate, root: PathBuf) -> Result<PathBuf, String> {
    let file = PathBuf::from(&download.path);
    let info = fs::symlink_metadata(&file).map_err(|e| e.to_string())?;
    let canonical = file.canonicalize().map_err(|e| e.to_string())?;
    if !info.is_file() || info.file_type().is_symlink() || info.len() != download.size ||
        !canonical.starts_with(root.canonicalize().map_err(|e| e.to_string())?) { return Err("İndirilen paket değişmiş".into()); }
    let mut input = File::open(&canonical).map_err(|e| e.to_string())?;
    let mut buffer = vec![0_u8; 256 * 1024];
    let mut digest = Sha256::new();
    loop {
        let read = input.read(&mut buffer).map_err(|e| e.to_string())?;
        if read == 0 { break; }
        digest.update(&buffer[..read]);
    }
    if format!("{:x}", digest.finalize()) != download.sha256 { return Err("İndirilen paket bütünlüğü değişmiş".into()); }
    Ok(canonical)
}

#[tauri::command]
pub async fn update_open(app: AppHandle, state: State<'_, UpdateState>, webview: Webview) -> Result<String, String> {
    require_ui(&webview)?;
    let _busy = acquire(&state)?;
    let download = state.downloaded.lock().map_err(|e| e.to_string())?.clone().ok_or_else(|| "Doğrulanmış indirme yok".to_string())?;
    let root = update_root(&app)?;
    let file = tauri::async_runtime::spawn_blocking(move || verify_download(&download, root)).await.map_err(|e| e.to_string())??;
    #[cfg(target_os = "android")]
    { tauri_plugin_update_installer::open_apk(&app, &file) }
    #[cfg(not(target_os = "android"))]
    {
        let folder = file.parent().ok_or_else(|| "Paket klasörü yok".to_string())?;
        #[cfg(target_os = "windows")]
        let program = "explorer.exe";
        #[cfg(not(target_os = "windows"))]
        let program = "xdg-open";
        std::process::Command::new(program).arg(folder).spawn().map_err(|e| e.to_string())?;
        Ok("revealed".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn repository_and_redirect_boundaries() {
        let name = "Cracknostu-1.0.0-universal.apk";
        assert!(safe_asset_url(&format!("https://github.com/OMGesce11/Cracknostu/releases/download/latest/{name}"), name));
        assert!(!safe_asset_url(&format!("https://github.com/other/repo/releases/download/latest/{name}"), name));
        assert!(!safe_asset_url("https://evil.test/a.apk", name));
        assert!(!trusted_redirect(&Url::parse("http://github.com/file").unwrap()));
        assert!(!trusted_redirect(&Url::parse("https://github.com.evil.test/file").unwrap()));
    }
    #[test]
    fn platform_and_checksum_boundaries() {
        assert!(package_matches("Cracknostu-1.0.0-universal.apk", "android"));
        assert!(!package_matches("../../Cracknostu-1.0.0-universal.apk", "android"));
        assert!(!package_matches("Cracknostu-1.0.0-setup.exe", "android"));
        let hash = "a".repeat(64);
        assert_eq!(checksum_from_list(&format!("{hash}  ./file.apk\n"), "file.apk").unwrap(), hash);
        assert!(checksum_from_list("", "file.apk").is_err());
        assert!(checksum_from_list(&format!("{hash}  file.apk\n{hash}  file.apk"), "file.apk").is_err());
    }
}
