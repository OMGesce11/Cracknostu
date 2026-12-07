//! Sayfa bağlamıyla konuşan küçük yardımcılar.
//!
//! Sekme webview'lerinde Tauri IPC'si yok (uzak sayfalar güvenlik gereği
//! `__TAURI_INTERNALS__` almaz). Bu yüzden sayfadan veri almak için
//! `eval_with_callback` kullanılır: betik bir değer döndürür, biz de onu
//! kanal üzerinden asenkron olarak bekleriz.

use std::time::Duration;

use tauri::Webview;

/// Sayfada bir ifade çalıştırır ve sonucu ham metin olarak döndürür.
///
/// `timeout` dolduğunda hata döner; böylece yanıt vermeyen bir sayfa
/// arayüzü kilitlemez.
pub async fn eval_json(
    webview: &Webview,
    script: &str,
    timeout: Duration,
) -> Result<String, String> {
    let (sender, receiver) = std::sync::mpsc::channel::<String>();

    webview
        .eval_with_callback(script.to_string(), move |value| {
            let _ = sender.send(value);
        })
        .map_err(|error| format!("Betik çalıştırılamadı: {error}"))?;

    tauri::async_runtime::spawn_blocking(move || match receiver.recv_timeout(timeout) {
        Ok(value) => Ok(value),
        Err(_) => Err("Sayfa yanıt vermedi".to_string()),
    })
    .await
    .map_err(|error| format!("Betik köprüsü kapandı: {error}"))?
}

/// Tauri'nin döndürdüğü değeri düz metne indirger (tırnaklanmışsa çözer).
pub fn plain(raw: &str) -> String {
    serde_json::from_str::<String>(raw).unwrap_or_else(|_| raw.to_string())
}
