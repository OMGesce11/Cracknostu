//! Temiz okuma çıktısı (Akıllı PDF).
//!
//! `scripts/reader.js` sayfadan yalnızca ana içeriği çıkarır; bu modül sonucu
//! arayüze taşır, arayüz de sade bir PDF üretip `pdf_save` ile diske yazar.
//!
//! PDF üretimi arayüzde yapılır (pdf-lib + gömülü alt küme fontlar), çünkü
//! Türkçe karakterleri doğru basan bir PDF motorunu Rust tarafına eklemek
//! gereksiz bir bağımlılık yığını olurdu.

use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use base64::Engine as _;
use tauri::{AppHandle, Manager};

use crate::jsbridge;

/// Sekme webview'lerine enjekte edilen içerik çıkarıcı.
pub fn script() -> &'static str {
    include_str!("../scripts/reader.js")
}

/// Sayfa içeriğini çıkarır; başarısız olursa okunabilir bir hata döner.
#[tauri::command]
pub async fn reader_extract(app: AppHandle, label: String) -> Result<serde_json::Value, String> {
    let webview = app
        .get_webview(&label)
        .ok_or_else(|| "Sekme bulunamadı".to_string())?;

    let raw = jsbridge::eval_json(
        &webview,
        "window.__cnReader ? window.__cnReader.extract() : 'null'",
        Duration::from_millis(4000),
    )
    .await?;

    let text = jsbridge::plain(&raw);
    if text.trim().is_empty() || text.trim() == "null" {
        return Err("Sayfa içeriği okunamadı".to_string());
    }

    let value: serde_json::Value = serde_json::from_str(&text)
        .map_err(|error| format!("İçerik çözümlenemedi: {error}"))?;

    if value.get("ok").and_then(|flag| flag.as_bool()) == Some(false) {
        return Err("Bu sayfada okunacak bir metin bulunamadı".to_string());
    }

    Ok(value)
}

/// PDF dosyasını İndirilenler klasörüne yazar, tam yolu döndürür.
///
/// `data` base64 kodlanmış PDF baytlarıdır (farklı süreç/kanal boyut sınırı
/// nedeniyle metin olarak taşınır).
#[tauri::command]
pub async fn pdf_save(app: AppHandle, filename: String, data: String) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.trim())
        .map_err(|error| format!("PDF verisi çözülemedi: {error}"))?;

    if bytes.len() < 800 || !bytes.starts_with(b"%PDF") {
        return Err("Geçersiz PDF çıktısı".to_string());
    }

    let name = sanitize_filename(&filename);
    let dir = download_dir(&app);
    fs::create_dir_all(&dir).map_err(|error| format!("Klasör oluşturulamadı: {error}"))?;

    let path = unique_path(&dir, &name);
    fs::write(&path, &bytes).map_err(|error| format!("PDF yazılamadı: {error}"))?;

    Ok(path.to_string_lossy().to_string())
}

fn download_dir(app: &AppHandle) -> PathBuf {
    if let Ok(dir) = app.path().download_dir() {
        if dir.exists() {
            return dir;
        }
    }
    app.path()
        .document_dir()
        .unwrap_or_else(|_| std::env::temp_dir())
}

/// Dosya adını güvenli hâle getirir; uzantıyı `.pdf` olarak sabitler.
pub fn sanitize_filename(raw: &str) -> String {
    let forbidden = ['/', '\\', ':', '*', '?', '"', '<', '>', '|', '\n', '\r', '\t', '\0'];

    let mut cleaned: String = raw
        .chars()
        .map(|ch| if forbidden.contains(&ch) { '-' } else { ch })
        .filter(|ch| !ch.is_control())
        .collect();

    cleaned = cleaned.trim().trim_matches('.').to_string();

    // Bayt yerine karakter sayısıyla kes: çok baytlı harfler bölünmesin.
    if cleaned.chars().count() > 90 {
        cleaned = cleaned.chars().take(90).collect::<String>();
        cleaned = cleaned.trim_end().to_string();
    }

    if cleaned.is_empty() {
        cleaned = "Cracknostu okuma".to_string();
    }

    if cleaned.to_lowercase().ends_with(".pdf") {
        cleaned
    } else {
        format!("{cleaned}.pdf")
    }
}

/// Aynı adlı dosya varsa `(2)`, `(3)`… ekler.
fn unique_path(dir: &PathBuf, name: &str) -> PathBuf {
    let candidate = dir.join(name);
    if !candidate.exists() {
        return candidate;
    }

    let stem = name.trim_end_matches(".pdf");
    for index in 2..1000 {
        let next = dir.join(format!("{stem} ({index}).pdf"));
        if !next.exists() {
            return next;
        }
    }
    candidate
}
