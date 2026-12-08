//! Tarayıcı kimliği (User-Agent) — **doğal kimlik**, tek istisna google.com.
//!
//! ## Neden sahte Safari kimliği kaldırıldı?
//!
//! Önceki sürüm, YouTube'un H.264/MP4 akışı sunması için **her** siteye
//! `Macintosh; Intel Mac OS X … Version/17.x Safari/…` kimliği
//! veriyordu. Bu sahte kimlik YouTube'da ters tepti: “Safari” olarak görülen
//! WebKitGTK'ya YouTube **uyumsuz masaüstü akışı** gönderiyor, sayfa kendini
//! `?themeRefresh=1` adresine yönlendirip duruyor ve Shorts akışı donuyordu.
//!
//! Artık alt webview'ler **motorun kendi doğal sistem kimliğini** kullanır
//! (`WebviewBuilder::user_agent` hiç çağrılmaz). Sayfalar gerçekte oldukları
//! motoru görür; tarayıcı kimliği yalanı yoktur.
//!
//! Tek istisna **google.com**'dur: Google'ın “Chrome İndir” uyarısı ve Chrome
//! Web Store kısıtı yalnızca Chrome kimliğiyle kaybolur. `user_agent_override`
//! yalnızca bu alan adları için `Some(...)` döner; diğer tüm adreslerde `None`
//! döner ve motor kendi kimliğini kullanır.
//!
//! H.264/MP4 tercihi artık kimlik hilesiyle değil, **GStreamer kodek
//! sıralamasıyla** yapılır (bkz. `lib.rs` → `tune_graphics`, VP9/AV1 çözücüler
//! devre dışı, H.264 birincil).

/// Taklit edilen Chrome ana sürümü (yalnızca google.com için).
pub const CHROME_MAJOR: &str = "131";
/// Ortak motor parçası (Chrome kimliğinde aynen bulunur).
pub const ENGINE: &str = "AppleWebKit/537.36 (KHTML, like Gecko)";
/// Chrome kimliğinin kuyruğu (`Safari/537.36` standardın parçasıdır; Chrome
/// dışında hiçbir yerde kullanılmaz).
pub const CHROME_SUFFIX: &str = "Safari/537.36";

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
    // Linux ve diğer masaüstü hedefleri.
    "X11; Linux x86_64"
}

/// Mobil kimliklerde `Mobile` işareti bulunur (Google bu ayrımı denetler).
fn is_mobile() -> bool {
    cfg!(any(target_os = "android", target_os = "ios"))
}

/// Adresteki alan adını (küçük harf, port ve kullanıcı bilgisi olmadan) çıkarır.
fn host_of(url: &str) -> String {
    let after_scheme = url.split("://").nth(1).unwrap_or(url);
    let authority = after_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("");
    let without_user = authority.rsplit('@').next().unwrap_or(authority);
    let host = without_user.split(':').next().unwrap_or(without_user);
    host.trim_end_matches('.').to_ascii_lowercase()
}

/// `google.com` ya da alt alan adı mı? (yalnızca burada Chrome kimliği kullanılır)
pub fn is_google_host(url: &str) -> bool {
    let host = host_of(url);
    host == "google.com" || host.ends_with(".google.com")
}

/// Alt webview için kimlik **geçersiz kılması**.
///
/// * `None` → motorun kendi doğal sistem kimliği kullanılır (varsayılan yol).
/// * `Some(chrome)` → yalnızca google.com ve alt alan adlarında.
///
/// `browser.rs` bu değeri yalnızca `Some` olduğunda `user_agent(...)` ile
/// uygular; böylece sayfalar gerçek motorlarını görür.
pub fn user_agent_override(url: &str) -> Option<String> {
    if is_google_host(url) {
        Some(chrome_user_agent())
    } else {
        None
    }
}

/// Chrome kimliği (yalnızca google.com ve mağaza istekleri için).
///
/// Chrome Web Store ve Google bu kimliği güncel Chrome olarak görür; böylece
/// “Chrome İndir” uyarısı çıkmaz ve eklenti sayfası tam açılır.
pub fn chrome_user_agent() -> String {
    let mobile = if is_mobile() { " Mobile" } else { "" };
    // Tüm parçalar **açık adlandırılmış** argüman olarak verilir: örtük
    // yakalama ile sabit/fonksiyon karışması derleme sürprizi yaratmasın.
    format!(
        "Mozilla/5.0 ({platform}) {engine} Chrome/{major}.0.0.0{mobile} {suffix}",
        platform = platform(),
        engine = ENGINE,
        major = CHROME_MAJOR,
        mobile = mobile,
        suffix = CHROME_SUFFIX,
    )
}

/// Kimlik gerçekten Chrome gibi mi? (uygulama izi taşımamalı)
///
/// Yalnızca testlerde kullanılır; üretim derlemesinde yer almaz.
#[cfg(test)]
pub fn looks_like_chrome(user_agent: &str) -> bool {
    let has_version = user_agent.contains(&format!("Chrome/{}.", CHROME_MAJOR));
    let clean = !["Tauri", "Cracknostu", "WebKitGTK", "wry"]
        .iter()
        .any(|leak| user_agent.contains(leak));
    has_version && user_agent.contains(ENGINE) && user_agent.ends_with(CHROME_SUFFIX) && clean
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kimlik_chrome_gibi_gorunur() {
        let ua = chrome_user_agent();
        assert!(looks_like_chrome(&ua), "UA Chrome gibi görünmeli: {ua}");
        assert!(ua.contains(&format!("Chrome/{}.0.0.0", CHROME_MAJOR)));
    }

    #[test]
    fn kimlik_uygulama_izi_tasimaz() {
        let ua = chrome_user_agent();
        for leak in ["Tauri", "Cracknostu", "WebKitGTK", "wry"] {
            assert!(!ua.contains(leak), "{leak} sızmamalı");
        }
    }

    #[test]
    fn varsayilan_kimlik_gecersiz_kilma_yok() {
        // Sahte Safari kimliği tamamen kaldırıldı: bu adreslerde `None` döner ve
        // motor kendi doğal kimliğini kullanır.
        for url in [
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://www.youtube.com/shorts/abc123",
            "https://youtu.be/dQw4w9WgXcQ",
            "https://m.twitch.tv/",
            "https://example.com/",
            "https://notgoogle.com/",
            "https://google.com.evil.test/",
        ] {
            assert_eq!(
                user_agent_override(url),
                None,
                "doğal kimlik beklenirdi: {url}"
            );
        }
    }

    #[test]
    fn google_alinan_adinda_chrome_kimligi() {
        for url in [
            "https://google.com/",
            "https://www.google.com/search?q=cracknostu",
            "https://accounts.google.com/",
            "http://google.com:443/",
            "https://user@google.com/",
        ] {
            let ua = user_agent_override(url).expect("Chrome kimliği beklenirdi");
            assert!(
                ua.contains(&format!("Chrome/{}.", CHROME_MAJOR)),
                "Chrome beklenirdi: {url}"
            );
            assert!(!ua.contains("Version/17.6"));
        }
    }

    #[test]
    fn masaustu_ve_mobil_ayrimi() {
        let ua = chrome_user_agent();
        let mobile = ua.contains(" Mobile ");
        assert_eq!(mobile, is_mobile(), "mobil işareti platforma uygun olmalı");
    }
}
