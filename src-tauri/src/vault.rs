//! Çevrimdışı web kasası.
//!
//! Akış:
//! 1. Arayüz "Kasaya Kaydet" der → [`vault_save`] çağrılır.
//! 2. Rust, sekmenin webview'inde `scripts/vault_capture.js` betiğini çalıştırır.
//!    Betik; HTML'i, tüm CSS kurallarını ve görselleri tek bir belgede toplar
//!    (görseller `data:` URI, erişilemeyenler `__CN_ASSET_n__` işaretçisi).
//! 3. Sonuç base64 parçalar hâlinde Rust'a aktarılır (IPC/betik sonucu boyut
//!    sınırlarına takılmamak için).
//! 4. Kalan uzak görseller ve okunamayan stil dosyaları `reqwest` ile indirilir.
//! 5. Belge `app_data_dir()/vault/<id>/index.html` olarak yazılır, yanına
//!    `meta.json` konur.
//!
//! Sayfalar `vault://localhost/<id>/index.html` adresinden sunulur. Windows ve
//! Android'de Tauri özel protokolleri `http://<şema>.localhost/...` biçiminde
//! sunduğu için orada `http://vault.localhost/<id>/index.html` kullanılır.

use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use tauri::http::{Request, Response};
use tauri::{AppHandle, Emitter, Manager, Runtime, UriSchemeContext};

use crate::browser::MAIN_LABEL;
use crate::jsbridge;

/// Özel protokol şeması.
pub const SCHEME: &str = "vault";

/// Sayfada çalıştırılan yakalama betiği.
const CAPTURE_JS: &str = include_str!("../scripts/vault_capture.js");

/// İlerleme olayı (ana pencereye gönderilir).
const PROGRESS_EVENT: &str = "vault-progress";

/// Tek bir arşiv belgesi için üst sınır.
const MAX_HTML_BYTES: usize = 96 * 1024 * 1024;

/// Rust'ın indirmeye çalışacağı en fazla uzak görsel sayısı.
const MAX_REMOTE_ASSETS: usize = 160;

/// Rust'ın indirmeye çalışacağı en fazla uzak stil dosyası sayısı.
const MAX_REMOTE_SHEETS: usize = 24;

/// Betik sonucunu taşıyan parça boyutu (bayt).
const CHUNK_BYTES: usize = 256 * 1024;

/// Yakalama için toplam süre bütçesi.
const CAPTURE_BUDGET: Duration = Duration::from_secs(90);

const TRANSPARENT_PIXEL: &str =
    "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/// Arşivlenen belgeye uygulanan sıkı güvenlik politikası: arşiv statiktir,
/// hiçbir betik çalışmaz ve dışarıya istek yapılamaz.
const VAULT_CSP: &str = "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline' data:; \
font-src data:; media-src data: blob:; script-src 'none'; connect-src 'none'; frame-src 'none'; \
object-src 'none'; form-action 'none'; base-uri 'none'";

/// Kasada listelenen tek bir kayıt.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultEntry {
    /// Klasör adı (benzersiz).
    pub id: String,
    /// Kaydedilen sayfanın adresi.
    pub url: String,
    /// Sayfa başlığı.
    pub title: String,
    /// Alan adı (kartta gösterilir).
    pub host: String,
    /// Kayıt zamanı (ISO 8601).
    pub saved_at: String,
    /// Belge boyutu (bayt).
    pub bytes: u64,
    /// Yakalanan görsel sayısı.
    pub images: u32,
    /// Yakalanan stil bloğu sayısı.
    pub styles: u32,
}

/// `index.html` içine gömülen yakalama meta verisi.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct CaptureMeta {
    title: String,
    url: String,
    captured_at: String,
    styles: u32,
    inlined: u32,
    failed: u32,
    misses: Vec<String>,
    missed_sheets: Vec<String>,
}

/// Sayfadaki yakalama durumu.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
struct CaptureState {
    running: bool,
    ready: bool,
    error: String,
    progress: String,
}

/// Arayüze gönderilen ilerleme bilgisi.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct VaultProgressPayload {
    label: String,
    running: bool,
}

/* ------------------------------------------------------------------ */
/* Yollar                                                              */
/* ------------------------------------------------------------------ */

fn vault_root<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("vault"))
        .map_err(|error| format!("Uygulama veri klasörü bulunamadı: {error}"))
}

fn entry_dir<R: Runtime>(app: &AppHandle<R>, id: &str) -> Result<PathBuf, String> {
    if !is_safe_id(id) {
        return Err("Geçersiz kasa kaydı".to_string());
    }
    Ok(vault_root(app)?.join(id))
}

fn is_safe_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 96
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn is_safe_file(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 96
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && !name.contains("..")
}

/// Bir kasa kaydının çalışma zamanı adresi.
pub fn page_url(id: &str) -> String {
    if cfg!(any(windows, target_os = "android")) {
        format!("http://{SCHEME}.localhost/{id}/index.html")
    } else {
        format!("{SCHEME}://localhost/{id}/index.html")
    }
}

fn make_id(host: &str) -> String {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);

    let slug: String = host
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() {
                character.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    let slug = slug.trim_matches('-').to_string();
    let slug: String = if slug.is_empty() {
        "sayfa".to_string()
    } else {
        slug.chars().take(48).collect()
    };

    format!("{slug}-{stamp}")
}

/* ------------------------------------------------------------------ */
/* Yakalama                                                            */
/* ------------------------------------------------------------------ */

fn capture_bootstrap() -> String {
    const TEMPLATE: &str = r#"(function () {
  if (window.__cnVaultRunning) return;
  window.__cnVaultRunning = true;
  window.__cnVaultReady = false;
  window.__cnVaultError = null;
  window.__cnVaultMeta = null;
  window.__cnVaultHtml = null;
  window.__cnVaultHtmlB64 = null;
  /*__CAPTURE__*/
  window.__cnVaultProgress = { label: "Sayfa hazırlanıyor…" };
  try {
    window.__cnVaultCapture()
      .then(function (raw) {
        var data = JSON.parse(raw);
        var html = data.html || "";
        delete data.html;
        window.__cnVaultMeta = JSON.stringify(data);
        window.__cnVaultHtmlB64 = window.__cnVaultEncodeBase64(html);
        window.__cnVaultReady = true;
        window.__cnVaultProgress = { label: "Paket hazır" };
      })
      .catch(function (error) {
        window.__cnVaultError = String(error && error.message ? error.message : error);
      })
      .then(function () {
        window.__cnVaultRunning = false;
      });
  } catch (error) {
    window.__cnVaultError = String(error && error.message ? error.message : error);
    window.__cnVaultRunning = false;
  }
})();"#;

    TEMPLATE.replace("/*__CAPTURE__*/", CAPTURE_JS)
}

fn cleanup_script() -> &'static str {
    "window.__cnVaultReady = false; window.__cnVaultRunning = false; window.__cnVaultMeta = null; \
window.__cnVaultHtml = null; window.__cnVaultHtmlB64 = null; window.__cnVaultProgress = null;"
}

fn state_script() -> &'static str {
    "(function () { return JSON.stringify({ running: !!window.__cnVaultRunning, ready: !!window.__cnVaultReady, \
error: window.__cnVaultError || '', progress: (window.__cnVaultProgress && window.__cnVaultProgress.label) || '' }); })()"
}

fn emit_progress(app: &AppHandle, label: impl Into<String>, running: bool) {
    let _ = app.emit_to(
        MAIN_LABEL,
        PROGRESS_EVENT,
        VaultProgressPayload {
            label: label.into(),
            running,
        },
    );
}

/// Sayfayı yakalar ve arşivi diske yazar.
#[tauri::command]
pub async fn vault_save(app: AppHandle, label: String) -> Result<VaultEntry, String> {
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let current = webview.url().map_err(|error| error.to_string())?;
    if !matches!(current.scheme(), "http" | "https") || current.host_str().is_none() {
        return Err("Yalnızca açık web sayfaları kasaya kaydedilebilir".to_string());
    }

    emit_progress(&app, "Sayfa hazırlanıyor…", true);
    webview
        .eval(capture_bootstrap())
        .map_err(|error| format!("Yakalama başlatılamadı: {error}"))?;

    let started = Instant::now();
    let mut last_progress = String::new();
    let mut state = CaptureState::default();

    loop {
        if started.elapsed() > CAPTURE_BUDGET {
            let _ = webview.eval(cleanup_script());
            emit_progress(&app, "Kasa kaydı iptal edildi", false);
            return Err("Kasa kaydı zaman aşımına uğradı".to_string());
        }

        let raw = jsbridge::eval_json(&webview, state_script(), Duration::from_secs(4)).await;

        if let Ok(raw) = raw {
            let parsed = jsbridge::plain(&raw);
            if !parsed.is_empty() {
                state = serde_json::from_str(&parsed).unwrap_or_default();
            }
        }

        if !state.error.is_empty() {
            let _ = webview.eval(cleanup_script());
            emit_progress(&app, "Kasa kaydı başarısız", false);
            return Err(format!("Sayfa kaydedilemedi: {}", state.error));
        }

        if state.ready {
            break;
        }

        if !state.progress.is_empty() && state.progress != last_progress {
            last_progress = state.progress.clone();
            emit_progress(&app, last_progress.clone(), true);
        }

        tauri::async_runtime::spawn_blocking(|| {
            std::thread::sleep(Duration::from_millis(280));
        })
        .await
        .map_err(|error| error.to_string())?;
    }

    /* ---- Meta veri ---- */
    let meta_raw = jsbridge::eval_json(
        &webview,
        "window.__cnVaultMeta || ''",
        Duration::from_secs(6),
    )
    .await
    .unwrap_or_default();
    let meta_text = jsbridge::plain(&meta_raw);
    let meta: CaptureMeta = serde_json::from_str(&meta_text).unwrap_or_default();

    /* ---- Belge (parça parça) ---- */
    let length_raw = jsbridge::eval_json(
        &webview,
        "window.__cnVaultHtmlB64 ? window.__cnVaultHtmlB64.length : 0",
        Duration::from_secs(6),
    )
    .await
    .map_err(|error| format!("Arşiv boyutu okunamadı: {error}"))?;

    let total: usize = jsbridge::plain(&length_raw)
        .trim()
        .parse()
        .unwrap_or_default();

    if total == 0 {
        let _ = webview.eval(cleanup_script());
        emit_progress(&app, "Kasa kaydı başarısız", false);
        return Err("Sayfa içeriği okunamadı".to_string());
    }

    let mut encoded = String::with_capacity(total);
    let mut offset = 0;
    while offset < total {
        let end = (offset + CHUNK_BYTES).min(total);
        let script = format!("window.__cnVaultHtmlB64.slice({offset}, {end})");
        let piece = jsbridge::eval_json(&webview, &script, Duration::from_secs(10))
            .await
            .map_err(|error| format!("Arşiv aktarımı kesildi: {error}"))?;
        encoded.push_str(&jsbridge::plain(&piece));
        offset = end;
        emit_progress(
            &app,
            format!("Arşiv aktarılıyor… %{}", (offset * 100 / total).min(100)),
            true,
        );
    }

    let _ = webview.eval(cleanup_script());

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .map_err(|error| format!("Arşiv çözülemedi: {error}"))?;
    let mut html =
        String::from_utf8(bytes).map_err(|error| format!("Arşiv metni bozuk: {error}"))?;

    if html.len() > MAX_HTML_BYTES {
        emit_progress(&app, "Kasa kaydı başarısız", false);
        return Err("Sayfa arşiv için fazla büyük".to_string());
    }

    /* ---- Kalan uzak kaynaklar ---- */
    let client = http_client()?;

    if !meta.misses.is_empty() {
        emit_progress(&app, "Kalan görseller indiriliyor…", true);
        html = hydrate_assets(&client, html, &meta.misses).await;
    }

    if !meta.missed_sheets.is_empty() {
        emit_progress(&app, "Stil dosyaları indiriliyor…", true);
        html = append_remote_sheets(&client, html, &meta.missed_sheets).await;
    }

    /* ---- Diske yaz ---- */
    let host = current
        .host_str()
        .map(|value| value.trim_start_matches("www.").to_string())
        .unwrap_or_else(|| "sayfa".to_string());

    let root = vault_root(&app)?;
    let base_id = make_id(&host);
    let mut id = base_id.clone();
    let mut attempt = 1;
    while root.join(&id).exists() {
        attempt += 1;
        id = format!("{base_id}-{attempt}");
    }

    let saved_at = if meta.captured_at.is_empty() {
        iso_now()
    } else {
        meta.captured_at.clone()
    };

    let title = if meta.title.trim().is_empty() {
        host.clone()
    } else {
        meta.title.trim().to_string()
    };

    let entry = VaultEntry {
        id: id.clone(),
        url: if meta.url.is_empty() {
            current.to_string()
        } else {
            meta.url.clone()
        },
        title,
        host,
        saved_at,
        bytes: html.len() as u64,
        images: meta.inlined,
        styles: meta.styles,
    };

    let dir = root.join(&id);
    let document = html.into_bytes();
    let metadata = serde_json::to_vec_pretty(&entry)
        .map_err(|error| format!("Kayıt bilgisi hazırlanamadı: {error}"))?;

    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        fs::create_dir_all(&dir).map_err(|error| format!("Klasör oluşturulamadı: {error}"))?;
        fs::write(dir.join("index.html"), &document)
            .map_err(|error| format!("Belge yazılamadı: {error}"))?;
        fs::write(dir.join("meta.json"), &metadata)
            .map_err(|error| format!("Kayıt bilgisi yazılamadı: {error}"))?;
        Ok(())
    })
    .await
    .map_err(|error| format!("Arşiv yazılamadı: {error}"))??;

    emit_progress(&app, format!("Kasaya kaydedildi: {}", entry.title), false);
    Ok(entry)
}

fn iso_now() -> String {
    let seconds = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);

    // Yıl/ay/gün hesabı için sade tarih aritmetiği (kütüphane eklememek adına).
    let days = (seconds / 86_400) as i64;
    let remainder = seconds % 86_400;
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        remainder / 3600,
        (remainder % 3600) / 60,
        remainder % 60
    )
}

/// Howard Hinnant'ın gün → tarih algoritması.
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = (if z >= 0 { z } else { z - 146_096 }) / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let month = (if mp < 10 { mp + 3 } else { mp - 9 }) as u32;
    (if month <= 2 { year + 1 } else { year }, month, day)
}

/* ------------------------------------------------------------------ */
/* Uzak kaynaklar                                                      */
/* ------------------------------------------------------------------ */

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(14))
        .user_agent("Mozilla/5.0 (compatible; Cracknostu/0.1; offline-vault)")
        .build()
        .map_err(|error| format!("HTTP istemcisi kurulamadı: {error}"))
}

fn data_uri(mime: &str, bytes: &[u8]) -> String {
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    format!("data:{mime};base64,{encoded}")
}

fn guess_mime(url: &str) -> &'static str {
    let lower = url.split('?').next().unwrap_or(url).to_ascii_lowercase();
    let extension = lower.rsplit('.').next().unwrap_or_default();
    match extension {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "css" => "text/css",
        _ => "application/octet-stream",
    }
}

async fn fetch_binary(client: &reqwest::Client, url: &str) -> Option<(String, Vec<u8>)> {
    let response = client.get(url).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }

    let mime = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.split(';').next().unwrap_or(value).trim().to_string())
        .filter(|value| !value.is_empty() && !value.starts_with("text/html"))
        .unwrap_or_else(|| guess_mime(url).to_string());

    let bytes = response.bytes().await.ok()?;
    if bytes.is_empty() || bytes.len() > 16 * 1024 * 1024 {
        return None;
    }

    Some((mime, bytes.to_vec()))
}

async fn fetch_text(client: &reqwest::Client, url: &str) -> Option<String> {
    let response = client.get(url).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    let bytes = response.bytes().await.ok()?;
    if bytes.is_empty() || bytes.len() > 4 * 1024 * 1024 {
        return None;
    }
    Some(String::from_utf8_lossy(&bytes).to_string())
}

/// `__CN_ASSET_n__` işaretçilerini indirilen `data:` URI'lerle değiştirir.
async fn hydrate_assets(client: &reqwest::Client, mut html: String, misses: &[String]) -> String {
    for (index, url) in misses.iter().enumerate() {
        let needle = format!("__CN_ASSET_{index}__");
        if !html.contains(&needle) {
            continue;
        }

        let replacement = if index < MAX_REMOTE_ASSETS {
            match fetch_binary(client, url).await {
                Some((mime, bytes)) => data_uri(&mime, &bytes),
                None => TRANSPARENT_PIXEL.to_string(),
            }
        } else {
            TRANSPARENT_PIXEL.to_string()
        };

        html = html.replace(&needle, &replacement);
    }

    /* Kalan tanınmayan işaretçileri de temizle. */
    let mut index = misses.len();
    loop {
        let needle = format!("__CN_ASSET_{index}__");
        if !html.contains(&needle) {
            break;
        }
        html = html.replace(&needle, TRANSPARENT_PIXEL);
        index += 1;
    }

    html
}

/// Sayfadan okunamayan stil dosyalarını indirip `<head>` sonuna ekler.
async fn append_remote_sheets(client: &reqwest::Client, mut html: String, sheets: &[String]) -> String {
    let mut css = String::new();

    for url in sheets.iter().take(MAX_REMOTE_SHEETS) {
        if let Some(text) = fetch_text(client, url).await {
            css.push_str("/* ");
            css.push_str(url);
            css.push_str(" */\n");
            css.push_str(&text);
            css.push('\n');
        }
    }

    if css.trim().is_empty() {
        return html;
    }

    let block = format!("<style data-cracknostu-vault=\"remote\">\n{css}\n</style>");
    match html.rfind("</head>") {
        Some(position) => {
            html.insert_str(position, &block);
            html
        }
        None => {
            let mut output = block;
            output.push_str(&html);
            output
        }
    }
}

/* ------------------------------------------------------------------ */
/* Komutlar                                                            */
/* ------------------------------------------------------------------ */

/// Kayıtlı sayfaları yeniden eskiye doğru listeler.
#[tauri::command]
pub fn vault_list(app: AppHandle) -> Result<Vec<VaultEntry>, String> {
    let root = vault_root(&app)?;
    let Ok(entries) = fs::read_dir(&root) else {
        return Ok(Vec::new());
    };

    let mut items: Vec<VaultEntry> = entries
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .filter_map(|entry| {
            let meta = fs::read(entry.path().join("meta.json")).ok()?;
            serde_json::from_slice::<VaultEntry>(&meta).ok()
        })
        .collect();

    items.sort_by(|left, right| right.saved_at.cmp(&left.saved_at));

    Ok(items)
}

/// Bir kasa kaydını siler.
#[tauri::command]
pub fn vault_delete(app: AppHandle, id: String) -> Result<(), String> {
    let dir = entry_dir(&app, &id)?;
    if !dir.exists() {
        return Ok(());
    }
    fs::remove_dir_all(&dir).map_err(|error| format!("Kayıt silinemedi: {error}"))
}

/// Kasa kaydının açılabilir adresini döndürür.
#[tauri::command]
pub fn vault_page_url(app: AppHandle, id: String) -> Result<String, String> {
    let dir = entry_dir(&app, &id)?;
    if !dir.join("index.html").is_file() {
        return Err("Kasa kaydı bulunamadı".to_string());
    }
    Ok(page_url(&id))
}

/// URL'i birebir eşleşen kasa kaydının kimliği.
///
/// Akıllı kurtarma ekranının 1. seçeneği ("Çevrimdışı Kasadan Aç").
/// Sondaki eğik çizgi ve boşluklar yok sayılır; sıra tarama sırasına bağlı
/// olduğu için en eski kimlik kazanır (kararlı sonuç).
pub fn id_for_url<R: Runtime>(app: &AppHandle<R>, url: &str) -> Option<String> {
    let wanted = url.trim().trim_end_matches('/');
    if wanted.is_empty() {
        return None;
    }

    let mut hits: Vec<(String, String)> = fs::read_dir(vault_root(app).ok()?)
        .ok()?
        .flatten()
        .filter(|item| item.path().is_dir())
        .filter_map(|item| {
            let bytes = fs::read(item.path().join("meta.json")).ok()?;
            let entry = serde_json::from_slice::<VaultEntry>(&bytes).ok()?;
            if entry.url.trim().trim_end_matches('/') != wanted {
                return None;
            }
            Some((entry.saved_at, entry.id))
        })
        .collect();

    hits.sort();
    hits.into_iter().next().map(|(_, id)| id)
}

/// Tek bir kasa kaydını diskten okur.
pub fn entry<R: Runtime>(app: &AppHandle<R>, id: &str) -> Option<VaultEntry> {
    let bytes = fs::read(entry_dir(app, id).ok()?.join("meta.json")).ok()?;
    serde_json::from_slice::<VaultEntry>(&bytes).ok()
}

/* ------------------------------------------------------------------ */
/* Özel protokol                                                       */
/* ------------------------------------------------------------------ */

fn respond(status: u16, mime: &str, body: Vec<u8>) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(status)
        .header("Content-Type", mime)
        .header("Access-Control-Allow-Origin", "*")
        .header("Cache-Control", "no-store")
        .header("Content-Security-Policy", VAULT_CSP)
        .body(Cow::Owned(body))
        .unwrap_or_else(|_| {
            let mut fallback =
                Response::<Cow<'static, [u8]>>::new(Cow::Borrowed(b"error".as_slice()));
            *fallback.status_mut() = tauri::http::StatusCode::INTERNAL_SERVER_ERROR;
            fallback
        })
}

fn respond_text(status: u16, message: &str) -> Response<Cow<'static, [u8]>> {
    respond(
        status,
        "text/plain; charset=utf-8",
        message.as_bytes().to_vec(),
    )
}

/// `vault://localhost/<id>/<dosya>` isteklerini diskten karşılar.
pub fn serve<R: Runtime>(
    context: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
) -> Response<Cow<'static, [u8]>> {
    let app = context.app_handle();

    let uri = request.uri().clone();
    let mut segments: Vec<&str> = uri
        .path()
        .split('/')
        .filter(|segment| !segment.is_empty())
        .collect();

    if segments
        .first()
        .is_some_and(|segment| *segment == "localhost" || *segment == "vault.localhost")
    {
        segments.remove(0);
    }

    if segments.is_empty() {
        return respond_text(400, "Kasa isteği geçersiz");
    }

    let id = segments[0];
    let file = segments.get(1).copied().unwrap_or("index.html");

    if !is_safe_id(id) || !is_safe_file(file) {
        return respond_text(400, "Geçersiz kasa yolu");
    }

    let Ok(root) = vault_root(app) else {
        return respond_text(500, "Kasa klasörü bulunamadı");
    };

    let target = root.join(id).join(file);
    let Ok(canonical) = target.canonicalize() else {
        return respond_text(404, "Kasa kaydı bulunamadı");
    };

    if let Ok(canonical_root) = root.canonicalize() {
        if !canonical.starts_with(&canonical_root) {
            return respond_text(403, "Kasa dışına erişim engellendi");
        }
    }

    match fs::read(&canonical) {
        Ok(bytes) => {
            let mime = mime_for(&canonical);
            respond(200, mime, bytes)
        }
        Err(_) => respond_text(404, "Dosya okunamadı"),
    }
}

fn mime_for(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase()
        .as_str()
    {
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}

/// Sekmenin kasa adresi olup olmadığını söyler (test/teşhis amaçlı).
pub fn is_vault_url(url: &str) -> bool {
    url.starts_with(&format!("{SCHEME}://localhost/"))
        || url.starts_with(&format!("http://{SCHEME}.localhost/"))
        || url.starts_with(&format!("https://{SCHEME}.localhost/"))
}
