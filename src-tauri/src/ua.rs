//! Tarayıcı kimliği (User-Agent) — Chrome Web Store uyumluluğu.
//!
//! Alt webview'ler (sekme sayfaları) varsayılan WebKitGTK kimliğiyle açılınca
//! Google'ın özellik denetimi “tarayıcınız güncel değil / Chrome İndir”
//! uyarısı gösteriyor, Chrome Web Store ise eklenti sayfasını kısıtlıyordu.
//! Bu modül platforma uygun **güncel masaüstü Chrome** kimliğini üretir;
//! `browser.rs` her alt webview'i bu kimlikle oluşturur.
//!
//! Kimlik tek yerden yönetilir: `CHROME_MAJOR` güncellenince tüm platformlar
//! aynı sürümü bildirir. Kimlikte “Tauri”, “Cracknostu” veya “WebKitGTK” gibi
//! uygulamaya özgü iz kalmaz; siteler tarayıcıyı tam uyumlu Chrome görür.
//!
//! Örnek (Linux):
//! `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`

/// Taklit edilen Chrome ana sürümü.
pub const CHROME_MAJOR: &str = "131";
/// Ortak motor parçası (tüm Chrome kimliklerinde aynı).
pub const ENGINE: &str = "AppleWebKit/537.36 (KHTML, like Gecko)";
/// Masaüstü kimliğinin kuyruğu.
pub const SAFARI: &str = "Safari/537.36";

/// İşletim sistemi parçası: `X11; Linux x86_64`, `Windows NT 10.0; Win64; x64`…
#[cfg(target_os = "windows")]
fn platform() -> &'static str {
    "Windows NT 10.0; Win64; x64"
}

#[cfg(target_os = "macos")]
fn platform() -> &'static str {
    "Macintosh; Intel Mac OS X 10_15_7"
}

#[cfg(target_os = "android")]
fn platform() -> &'static str {
    "Linux; Android 14; Pixel 8"
}

#[cfg(target_os = "ios")]
fn platform() -> &'static str {
    "iPhone; CPU iPhone OS 18_0 like Mac OS X"
}

#[cfg(not(any(
    target_os = "windows",
    target_os = "macos",
    target_os = "android",
    target_os = "ios"
)))]
fn platform() -> &'static str {
    // Linux ve diğer masaüstü hedefleri (X11 kimliği en uyumlu olanıdır).
    "X11; Linux x86_64"
}

/// Mobil kimliklerde `Mobile` işareti bulunur (Google bu ayrımı denetler).
fn is_mobile() -> bool {
    cfg!(any(target_os = "android", target_os = "ios"))
}

/// Alt webview'lere verilecek kullanıcı kimliği.
///
/// Chrome Web Store ve Google bu kimliği güncel Chrome olarak görür; böylece
/// “Chrome İndir” uyarısı çıkmaz ve eklenti sayfası tam açılır.
pub fn chrome_user_agent() -> String {
    let mobile = if is_mobile() { " Mobile" } else { "" };
    // Tüm parçalar **açık adlandırılmış** argüman olarak verilir: örtük
    // yakalama ile sabit/fonksiyon karışması derleme sürprizi yaratmasın.
    format!(
        "Mozilla/5.0 ({platform}) {engine} Chrome/{major}.0.0.0{mobile} {safari}",
        platform = platform(),
        engine = ENGINE,
        major = CHROME_MAJOR,
        mobile = mobile,
        safari = SAFARI,
    )
}

/// Kimlik gerçekten Chrome gibi mi? (uygulama izi taşımamalı)
///
/// Yalnızca testlerde kullanılır; üretim derlemesinde yer almaz.
#[cfg(test)]
pub fn looks_like_chrome(user_agent: &str) -> bool {
    let has_version = user_agent.contains(&format!("Chrome/{CHROME_MAJOR}."));
    let clean = !["Tauri", "Cracknostu", "WebKitGTK", "wry"]
        .iter()
        .any(|leak| user_agent.contains(leak));
    has_version && user_agent.contains(ENGINE) && user_agent.ends_with(SAFARI) && clean
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kimlik_chrome_gibi_gorunur() {
        let ua = chrome_user_agent();
        assert!(looks_like_chrome(&ua), "UA Chrome gibi görünmeli: {ua}");
        assert!(ua.contains(&format!("Chrome/{CHROME_MAJOR}.0.0.0")));
    }

    #[test]
    fn kimlik_uygulama_izi_tasimaz() {
        let ua = chrome_user_agent();
        for leak in ["Tauri", "Cracknostu", "WebKitGTK", "wry"] {
            assert!(!ua.contains(leak), "{leak} sızmamalı");
        }
    }

    #[test]
    fn masaustu_ve_mobil_ayrimi() {
        let ua = chrome_user_agent();
        let mobile = ua.contains(" Mobile ");
        assert_eq!(mobile, is_mobile(), "mobil işareti platforma uygun olmalı");
    }
}
