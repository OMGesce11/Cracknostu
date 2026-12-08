//! Adres çubuğu senkronizasyonu — **yalnızca ana çerçeve**.
//!
//! Chrome/Brave davranışı üç kurala dayanır:
//!
//! 1. **Sadece ana pencere takip edilir.** Sayfaya enjekte edilen
//!    `scripts/location.js` ilk satırda `window.top !== window` denetimi yapar;
//!    reklam/izleme `<iframe>` çerçeveleri (googlesyndication, doubleclick…)
//!    adres çubuğuna ve sekme geçmişine **asla** dokunamaz.
//! 2. **Anlık güncelleme.** `history.pushState` / `replaceState`,
//!    `popstate` / `hashchange` ve `yt-navigate-finish` olayları sayfa
//!    içinde yakalanır; arayüz `tab_location` ile kısa aralıklarla okur ve
//!    adres çubuğunu sayfa yenilenmeden günceller.
//! 3. **Gerçek geçmiş.** Geri/İleri düğmeleri artık adresi yeniden yüklemez:
//!    `tab_history` komutu webview'in **kendi** geçmişinde gezinir
//!    (`history.back()` / `history.forward()`), SPA girdileri dâhil.
//!
//! Sayfaya Tauri IPC'si verilmez: betik yalnızca `window.__cnLocation.read()`
//! ile saf bir nesne döndürür, ağ isteği üretmez, DOM'a dokunmaz.

use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::jsbridge;

/// Sayfa bağlamındaki konum betiği (`initialization_script`).
pub const SCRIPT: &str = include_str!("../scripts/location.js");

/// Okuma köprüsünün zaman aşımı: adres güncellemesi arayüzü bekletmez.
const READ_TIMEOUT: Duration = Duration::from_millis(700);
/// Geri/ileri komutunun zaman aşımı.
const HISTORY_TIMEOUT: Duration = Duration::from_millis(600);

/// Sayfanın bildirdiği adres durumu.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageLocation {
    /// Ana çerçevenin **gerçek** adresi (`window.location.href`).
    pub href: String,
    /// `load` | `push` | `replace` | `pop`
    pub mode: String,
    /// Her değişimde artan sayaç (aynı adres tekrar okunmasın).
    pub seq: u64,
    /// Belge içi geçmiş imleci (-1: bilinmiyor).
    pub index: i64,
    /// Belge içi geçmiş uzunluğu (-1: bilinmiyor).
    pub length: i64,
    /// Belge kimliği; yeni belge yüklenince değişir (gecikmiş okumaları ayıklar).
    pub doc: String,
}

/// `window.__cnLocation.read()` çıktısını ayrıştırır.
///
/// Bozuk/eksik yükler `None` döner: adres çubuğu eski değerinde kalır, hiçbir
/// şey bozulmaz.
fn parse_location(text: &str) -> Option<PageLocation> {
    let value: serde_json::Value = serde_json::from_str(text).ok()?;

    let href = value.get("href")?.as_str()?.trim().to_string();
    if href.is_empty() {
        return None;
    }

    let mode = value
        .get("mode")
        .and_then(|mode| mode.as_str())
        .unwrap_or("load")
        .to_string();

    let seq = value.get("seq").and_then(|seq| seq.as_u64()).unwrap_or(0);
    let index = value.get("index").and_then(|index| index.as_i64()).unwrap_or(-1);
    let length = value.get("length").and_then(|length| length.as_i64()).unwrap_or(-1);
    let doc = value
        .get("doc")
        .and_then(|doc| doc.as_str())
        .unwrap_or("")
        .to_string();

    Some(PageLocation {
        href,
        mode,
        seq,
        index,
        length,
        doc,
    })
}

/// Etkin sekmenin gerçek adresini döndürür (SPA gezinmeleri dâhil).
///
/// Yalnızca **ana çerçeve** yanıt verir; betiğin çalışmadığı belgelerde
/// (ör. `about:blank`) `None` döner ve adres çubuğu değişmez.
#[tauri::command]
pub async fn tab_location(app: AppHandle, label: String) -> Option<PageLocation> {
    let webview = app.get_webview(&label)?;

    let script = "JSON.stringify(window.__cnLocation ? window.__cnLocation.read() : null)";
    let raw = jsbridge::eval_json(&webview, script, READ_TIMEOUT)
        .await
        .ok()?;

    parse_location(&jsbridge::plain(&raw))
}

/// Sekmenin **kendi** geçmişinde geri/ileri gider.
///
/// Adres yeniden yüklenmez: normal bir tarayıcıdaki ← / → düğmeleri gibi
/// çalışır (SPA `pushState` girdileri dâhil). Başarılıysa `true` döner;
/// webview yoksa arayüz kendi yerel yığını kullanır.
#[tauri::command]
pub async fn tab_history(app: AppHandle, label: String, direction: String) -> bool {
    let Some(webview) = app.get_webview(&label) else {
        return false;
    };

    let script = if direction.eq_ignore_ascii_case("forward") {
        "history.forward(); \"ok\""
    } else {
        "history.back(); \"ok\""
    };

    jsbridge::eval_json(&webview, script, HISTORY_TIMEOUT)
        .await
        .is_ok()
}

#[cfg(test)]
mod tests {
    use super::{parse_location, PageLocation, SCRIPT};

    #[test]
    fn parses_full_snapshot() {
        let text = r#"{"href":"https://www.youtube.com/watch?v=abc","mode":"push","seq":4,"index":2,"length":3,"doc":"abc12345"}"#;
        let parsed = parse_location(text).expect("ayrıştırılmalı");
        assert_eq!(
            parsed,
            PageLocation {
                href: "https://www.youtube.com/watch?v=abc".to_string(),
                mode: "push".to_string(),
                seq: 4,
                index: 2,
                length: 3,
                doc: "abc12345".to_string(),
            }
        );
    }

    #[test]
    fn defaults_missing_fields() {
        let parsed = parse_location(r#"{"href":"https://example.com/"}"#).expect("ayrıştırılmalı");
        assert_eq!(parsed.mode, "load");
        assert_eq!(parsed.seq, 0);
        assert_eq!(parsed.index, -1);
        assert_eq!(parsed.length, -1);
        assert_eq!(parsed.doc, "");
    }

    #[test]
    fn rejects_empty_or_broken_payloads() {
        for text in [
            "null",
            "",
            "{}",
            r#"{"href":""}"#,
            r#"{"href":"   "}"#,
            r#"{"href":42}"#,
            "bozuk json",
        ] {
            assert!(parse_location(text).is_none(), "None beklenirdi: {text:?}");
        }
    }

    #[test]
    fn script_only_runs_in_top_frame() {
        // İlk denetim: iframe'ler hiçbir şey yapmadan çıkar.
        assert!(SCRIPT.contains("window.top !== window"));
        assert!(SCRIPT.contains("if (window.top !== window) return;"));
        assert!(SCRIPT.contains("isTop: true"));
    }

    #[test]
    fn script_tracks_history_api_and_site_events() {
        for needle in [
            "history.pushState",
            "history.replaceState",
            "popstate",
            "hashchange",
            "yt-navigate-finish",
            "spfdone",
            "window.__cnLocation",
            "doc: DOC,",
        ] {
            assert!(SCRIPT.contains(needle), "eksik: {needle}");
        }
    }

    #[test]
    fn script_never_touches_players_or_network() {
        for forbidden in ["HTMLVideoElement", "MediaSource", "fetch(", "XMLHttpRequest"] {
            assert!(!SCRIPT.contains(forbidden), "olmamalı: {forbidden}");
        }
    }

    #[test]
    fn script_is_wrapped_in_try_catch() {
        assert!(SCRIPT.contains("try {"));
        assert!(SCRIPT.contains("} catch (error) {"));
    }
}
