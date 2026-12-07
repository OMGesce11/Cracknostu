//! Ana sayfa arka planı için güvenli dosya erişimi.
//!
//! Arka plan videosu **base64 olarak saklanmaz** (gigabaytlık metin uygulamayı
//! donduruyordu). Bunun yerine seçilen dosyanın yolu saklanır ve `<video>`
//! onu `asset://` protokolüyle doğrudan diskten okur.
//!
//! `asset://` istekleri Tauri'nin **fs scope**'undan geçer. `dialog` eklentisi
//! seçilen yolu o an için kapsama ekler ama bu değişiklik **kalıcı değildir**;
//! uygulama yeniden açıldığında kaybolur. Bu yüzden arayüz, saklanan yolu
//! açılışta `background_asset_allow` ile yeniden izinler.
//!
//! Komut yolu doğrular: boş olamaz, aşırı uzun olamaz, izinli bir medya
//! uzantısı taşır ve gerçekten var olan bir dosyadır. Böylece arayüzden gelen
//! rastgele bir yol (ör. `data:` metni) kapsama sokulamaz.

use std::path::Path;

use tauri::{AppHandle, Manager};

/// Arka plan olarak kabul edilen uzantılar (küçük harf).
const MEDIA_EXTENSIONS: [&str; 11] = [
    "mp4", "webm", "ogv", "mov", "m4v", "gif", "png", "jpg", "jpeg", "webp", "avif",
];

/// Yolun uzantısı izinli mi? Uzantısız/gizli dosyalar reddedilir.
pub fn is_media_path(path: &str) -> bool {
    let lower = path.trim().to_ascii_lowercase();
    if lower.is_empty() || lower.len() > 4096 {
        return false;
    }
    // Gömülü medya (base64/DataURL) yol değildir.
    if lower.starts_with("data:") || lower.contains(";base64,") {
        return false;
    }
    match Path::new(&lower).extension().and_then(|ext| ext.to_str()) {
        Some(ext) => MEDIA_EXTENSIONS.contains(&ext),
        None => false,
    }
}

/// Diskteki bir medya dosyasını `asset://` kapsamına ekler.
///
/// Döndürülen değer temizlenmiş yoldur; arayüz bu yolu `<video src>` için
/// `convertFileSrc` ile adrese çevirir.
#[tauri::command]
pub async fn background_asset_allow(app: AppHandle, path: String) -> Result<String, String> {
    let clean = path.trim().to_string();
    if clean.is_empty() {
        return Err("Dosya yolu boş".to_string());
    }
    if !is_media_path(&clean) {
        return Err("Yalnızca video, GIF veya fotoğraf dosyaları arka plan olabilir".to_string());
    }

    // Yol gerçekten var olan bir dosyayı göstermeli (klasör/boş yol reddedilir).
    // Disk kontrolü engelleyici havuzda yapılır: arayüz beklemez.
    let probe = clean.clone();
    let meta = tauri::async_runtime::spawn_blocking(move || std::fs::metadata(probe))
        .await
        .map_err(|error| format!("Dosya kontrol edilemedi: {error}"))?
        .map_err(|_| "Dosya bulunamadı ya da erişilemiyor".to_string())?;
    if !meta.is_file() {
        return Err("Seçilen yol bir dosya değil".to_string());
    }

    // `protocol-asset` özelliği açık olmalı (bkz. Cargo.toml, tauri.conf.json).
    app.asset_protocol_scope()
        .allow_file(&clean)
        .map_err(|error| format!("Dosya izni verilemedi: {error}"))?;

    Ok(clean)
}

#[cfg(test)]
mod tests {
    use super::is_media_path;

    #[test]
    fn accepts_media_extensions() {
        assert!(is_media_path("/home/ali/video.mp4"));
        assert!(is_media_path(r"C:\Klipler\deneme.WEBM"));
        assert!(is_media_path("/tmp/foto.JPG"));
    }

    #[test]
    fn rejects_non_media() {
        assert!(!is_media_path(""));
        assert!(!is_media_path("/home/ali/notlar.txt"));
        assert!(!is_media_path("/home/ali/arsiv"));
        assert!(!is_media_path("data:video/mp4;base64,AAAA"));
        assert!(!is_media_path(&"a".repeat(5000)));
    }
}
