//! Sayfa içinde bul: sekme belgelerine enjekte edilen betiğin kaynağı.
//!
//! Betik yalnızca `page_find` çağrıldığında sayfaya dokunur; normal gezinme
//! etkilenmez.

/// Sekme webview'lerine enjekte edilen arama betiği.
pub fn script() -> &'static str {
    include_str!("../scripts/find.js")
}
