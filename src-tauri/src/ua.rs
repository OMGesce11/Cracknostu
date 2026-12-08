//! Tarayıcı kimliği (User-Agent) — medya uyumluluğu + mağaza uyumluluğu.
//!
//! **Varsayılan kimlik artık macOS Safari/WebKit'tir.** WebKitGTK, Chromium'un
//! aksine H.264/MP4 akışını sistem GStreamer eklentileriyle oynatır. YouTube,
//! kendisini Chrome sanan bir tarayıcıya VP9/AV1 (WebM) akışı gönderir; bu
//! kodekler her dağıtımda hazır olmadığı için video “sonsuz yükleniyor”
//! durumunda kalabiliyordu. Safari kimliğiyle YouTube **standart H.264/MP4**
//! akışı sunar ve video kutudan çıktığı gibi oynar (Arch Linux dâhil, ek
//! `gstreamer` paketi kurmadan).
//!
//! Tek istisna **google.com**'dur: Google'ın “Chrome İndir” uyarısı ve Chrome
//! Web Store kısıtı yalnızca Chrome kimliğiyle kaybolur; bu yüzden google.com
//! ve alt alan adlarında Chrome kimliği kullanılır (`user_agent_for`).
//!
//! Her iki kimlik de tek yerden yönetilir (`CHROME_MAJOR`, `SAFARI_IDENTITY`);
//! “Tauri”, “Cracknostu”, “WebKitGTK” gibi uygulama izleri taşımaz.
//!
//! Örnekler:
//! - varsayılan: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15`
//! - google.com: `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`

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

/// Standart **macOS Safari / WebKit** kimliği.
///
/// YouTube bu kimliği görünce H.264/MP4 (`video/mp4; codecs="avc1…"`) sunar;
/// VP9/AV1 (WebM) yolu hiç denenmez, dolayısıyla eksik kodek sorunu çıkmaz.
pub const SAFARI_IDENTITY: &str =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15";

/// Safari kimliği (sahiplik gerekmesin diye `String`).
pub fn safari_user_agent() -> String {
    SAFARI_IDENTITY.to_string()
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

/// Adrese göre kimlik: **google.com → Chrome**, diğer her yer → Safari.
///
/// Alt webview oluşturulurken `browser.rs` bu fonksiyonu çağırır; böylece
/// YouTube/HLS siteleri Safari kimliğiyle H.264 alır, Google servisleri ise
/// “tarayıcınız güncel değil” uyarısı göstermez.
pub fn user_agent_for(url: &str) -> String {
    if is_google_host(url) {
        chrome_user_agent()
    } else {
        safari_user_agent()
    }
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
    fn safari_kimligi_birebir_istenen_dize() {
        assert_eq!(
            safari_user_agent(),
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15"
        );
        let ua = safari_user_agent();
        assert!(ua.starts_with("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"));
        assert!(ua.contains("Version/17.6"));
        assert!(!ua.contains("Chrome/"), "Safari kimliğinde Chrome izi olmamalı");
    }

    #[test]
    fn varsayilan_kimlik_safari() {
        for url in [
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://youtu.be/dQw4w9WgXcQ",
            "https://m.twitch.tv/",
            "https://example.com/",
            "https://notgoogle.com/",
            "https://google.com.evil.test/",
        ] {
            assert_eq!(user_agent_for(url), safari_user_agent(), "Safari beklenirdi: {url}");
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
            let ua = user_agent_for(url);
            assert!(ua.contains(&format!("Chrome/{CHROME_MAJOR}.")), "Chrome beklenirdi: {url}");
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
