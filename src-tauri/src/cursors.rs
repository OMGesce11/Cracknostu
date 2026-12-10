//! Ortak oturum imleçleri — sayfa içine çizim köprüsü.
//!
//! Alt webview'ler arayüzün **üstünde** çizildiği için başka katılımcıların
//! fare imleçleri kabukta (ana webview) çizilseydi açık sayfanın altında
//! kalırdı. Bu modül, her sekme webview'ine enjekte edilen `cursors.js`
//! katmanına veri iter; imleçler sayfanın kendi DOM'unda, tıklamayı engellemeyen
//! bir katmanda görünür.
//!
//! Veri akışı: arayüz (`WebRTC` veri kanalı) → `co_cursor_push` → `webview.eval`
//! → `window.__cnCursors.bulk([…])`. Hiçbir ağ isteği yapılmaz, hiçbir veri
//! diske yazılmaz.

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

/// Sayfaya enjekte edilen imleç katmanı betiği.
pub fn script() -> &'static str {
    include_str!("../scripts/cursors.js")
}

/// Tek bir imleç konumu (oran: 0–1).
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct CursorSpot {
    /// Katılımcı kimliği (peer id).
    pub id: String,
    /// Görünen ad.
    pub name: String,
    /// `#rrggbb` renk.
    pub color: String,
    /// Yatay oran (0–1).
    pub x: f64,
    /// Dikey oran (0–1).
    pub y: f64,
}

/// Değeri 0–1 aralığına sıkıştırır (bozuk JSON değerlerine karşı).
fn clamp_unit(value: f64) -> f64 {
    if !value.is_finite() {
        return 0.0;
    }
    value.clamp(0.0, 1.0)
}

/// Rengi `#rrggbb`/`#rgb` biçimine indirger; geçersizse güvenli varsayılan.
fn sanitize_color(value: &str) -> String {
    let text = value.trim();
    let valid = text.len() >= 4
        && text.len() <= 9
        && text.starts_with('#')
        && text[1..].chars().all(|ch| ch.is_ascii_hexdigit());
    if valid {
        text.to_string()
    } else {
        "#1f5ea8".to_string()
    }
}

/// Adı kısaltır (etiket taşmasın).
fn sanitize_name(value: &str) -> String {
    let text: String = value.trim().chars().take(24).collect();
    if text.is_empty() {
        "Misafir".to_string()
    } else {
        text
    }
}

/// İstemciden gelen listeyi güvenli hâle getirir (en fazla 50 imleç).
pub fn sanitize(spots: &[CursorSpot]) -> Vec<CursorSpot> {
    spots
        .iter()
        .take(50)
        .filter(|spot| !spot.id.is_empty() && spot.id.len() <= 64)
        .map(|spot| CursorSpot {
            id: spot.id.clone(),
            name: sanitize_name(&spot.name),
            color: sanitize_color(&spot.color),
            x: clamp_unit(spot.x),
            y: clamp_unit(spot.y),
        })
        .collect()
}

/// Görünen tüm panellere imleç listesini iter.
///
/// `labels` boşsa hiçbir şey yapılmaz. Bilinmeyen/kapanmış webview'ler
/// sessizce atlanır (yarış koşulları hata üretmez).
#[tauri::command]
pub async fn co_cursor_push(
    app: AppHandle,
    labels: Vec<String>,
    cursors: Vec<CursorSpot>,
) -> Result<usize, String> {
    if labels.is_empty() {
        return Ok(0);
    }
    let payload = serde_json::to_string(&sanitize(&cursors)).map_err(|error| error.to_string())?;
    let mut pushed = 0usize;

    for label in labels.iter().take(8) {
        if let Some(webview) = app.get_webview(label) {
            // `bulk` yoksa (betik henüz yüklenmediyse) sessizce yok sayılır.
            let script = format!("window.__cnCursors&&window.__cnCursors.bulk({payload})");
            if webview.eval(&script).is_ok() {
                pushed += 1;
            }
        }
    }

    Ok(pushed)
}

/// Uzaktan kontrol eylemi türü.
fn sanitize_action(action: &str) -> Option<&'static str> {
    match action {
        "click" => Some("click"),
        "scroll" => Some("scroll"),
        "move" => Some("move"),
        _ => None,
    }
}

/// Konuğun tıklama/kaydırma eylemini sayfaya uygular.
///
/// Yalnızca oda sahibi "Ortak Kullanım" iznini açtığında arayüz tarafından
/// çağrılır; başka bir yol yoktur. Değerler sayısal olarak sınırlanır ve
/// betiğe **değişken** olarak gömülür (dize enjeksiyonu imkânsız).
#[tauri::command]
pub async fn co_page_action(
    app: AppHandle,
    label: String,
    action: String,
    x: f64,
    y: f64,
    dy: f64,
) -> Result<bool, String> {
    let Some(kind) = sanitize_action(&action) else {
        return Ok(false);
    };
    let Some(webview) = app.get_webview(&label) else {
        return Ok(false);
    };
    let px = clamp_unit(x);
    let py = clamp_unit(y);
    let scroll = if dy.is_finite() { dy.clamp(-4000.0, 4000.0) } else { 0.0 };
    let script = format!(
        "window.__cnCursors&&window.__cnCursors.action('{kind}',{px},{py},{scroll})"
    );
    Ok(webview.eval(&script).is_ok())
}

/// Native sayfa odağındayken kabuğun alamadığı son pointermove.
#[tauri::command]
pub async fn co_cursor_read(app: AppHandle, webview: tauri::Webview, state: tauri::State<'_, crate::state::AppState>, label: String) -> Result<serde_json::Value, String> {
    if !state.owned_webviews(webview.label()).contains(&label) { return Ok(serde_json::Value::Null); }
    let Some(page) = app.get_webview(&label) else { return Ok(serde_json::Value::Null); };
    let raw = crate::jsbridge::eval_json(&page, "JSON.stringify(window.__cnCursors?.position?.() ?? null)", std::time::Duration::from_millis(600)).await?;
    Ok(serde_json::from_str(&crate::jsbridge::plain(&raw)).unwrap_or(serde_json::Value::Null))
}

/// Sayfadaki imleçleri temizler (oturum kapanınca).
#[tauri::command]
pub async fn co_cursor_clear(app: AppHandle, labels: Vec<String>) -> Result<(), String> {
    for label in labels.iter().take(8) {
        if let Some(webview) = app.get_webview(label) {
            let _ = webview.eval("window.__cnCursors&&window.__cnCursors.clear()");
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{clamp_unit, sanitize, sanitize_color, sanitize_name, CursorSpot};

    fn spot(id: &str, x: f64, y: f64) -> CursorSpot {
        CursorSpot {
            id: id.to_string(),
            name: "  Ada  ".to_string(),
            color: "#d9534f".to_string(),
            x,
            y,
        }
    }

    #[test]
    fn clamps_coordinates() {
        assert_eq!(clamp_unit(0.5), 0.5);
        assert_eq!(clamp_unit(-3.0), 0.0);
        assert_eq!(clamp_unit(9.0), 1.0);
        assert_eq!(clamp_unit(f64::NAN), 0.0);
    }

    #[test]
    fn sanitizes_colors_and_names() {
        assert_eq!(sanitize_color("#D9534F"), "#D9534F");
        assert_eq!(sanitize_color("red"), "#1f5ea8");
        assert_eq!(sanitize_color("javascript:alert(1)"), "#1f5ea8");
        assert_eq!(sanitize_name("  Ada  "), "Ada");
        assert_eq!(sanitize_name(""), "Misafir");
    }

    #[test]
    fn accepts_only_known_actions() {
        assert_eq!(super::sanitize_action("click"), Some("click"));
        assert_eq!(super::sanitize_action("scroll"), Some("scroll"));
        assert_eq!(super::sanitize_action("move"), Some("move"));
        assert_eq!(super::sanitize_action("eval"), None);
        assert_eq!(super::sanitize_action(""), None);
    }

    #[test]
    fn filters_and_limits() {
        let mut spots: Vec<CursorSpot> = (0..80).map(|index| spot(&format!("p{index}"), 0.1, 0.2)).collect();
        spots.push(spot("", 0.5, 0.5));
        let cleaned = sanitize(&spots);
        assert_eq!(cleaned.len(), 50);
        assert!(cleaned.iter().all(|item| !item.id.is_empty()));
        assert_eq!(cleaned[0].name, "Ada");
    }
}
