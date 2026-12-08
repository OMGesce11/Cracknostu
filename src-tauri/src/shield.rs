//! Gizlilik kalkanı — bilinen reklam, izleyici ve zararlı alan adları.
//!
//! İki katman birlikte çalışır:
//!
//! 1. **Rust katmanı** (`on_navigation`): üst düzey gezinmelerde zararlı
//!    alan adlarına gidiş engellenir ve arayüze "blocked" olayı gönderilir.
//! 2. **Sayfa katmanı** (`scripts/shield_guard.js`): her sekme webview'ine
//!    doküman başında enjekte edilir; `fetch`, `XMLHttpRequest`,
//!    `sendBeacon`, `WebSocket`, `EventSource` ve DOM kaynaklarını
//!    (`script`, `img`, `iframe`, `link`) engeller, sayaç tutar.
//!
//! Sayaçlar sayfada tutulduğu için sekmeyle birlikte kendiliğinden sıfırlanır.
//! "Bu site için kalkanı kapat" tercihi sitenin kendi `localStorage`'ında
//! saklanır; böylece site bazlı ve gezinmeler arasında kalıcıdır.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::OnceLock;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::jsbridge;

const GUARD_JS: &str = include_str!("../scripts/shield_guard.js");

/// Alan adı ve kategori çiftleri. Bir alan adı, tüm alt alan adlarını kapsar.
///
/// Kategoriler: `reklam`, `izleyici`, `zararli`
const BLOCKLIST: &[(&str, &str)] = &[
    // ---- Reklam ağları ----
    ("doubleclick.net", "reklam"),
    ("googlesyndication.com", "reklam"),
    ("googleadservices.com", "reklam"),
    ("adservice.google.com", "reklam"),
    ("amazon-adsystem.com", "reklam"),
    ("adnxs.com", "reklam"),
    ("adsrvr.org", "reklam"),
    ("rubiconproject.com", "reklam"),
    ("pubmatic.com", "reklam"),
    ("openx.net", "reklam"),
    ("casalemedia.com", "reklam"),
    ("criteo.com", "reklam"),
    ("criteo.net", "reklam"),
    ("taboola.com", "reklam"),
    ("outbrain.com", "reklam"),
    ("zedo.com", "reklam"),
    ("adform.net", "reklam"),
    ("smartadserver.com", "reklam"),
    ("moatads.com", "reklam"),
    ("serving-sys.com", "reklam"),
    ("media.net", "reklam"),
    ("propellerads.com", "reklam"),
    ("popads.net", "reklam"),
    ("yieldmo.com", "reklam"),
    ("sharethrough.com", "reklam"),
    ("teads.tv", "reklam"),
    ("spotxchange.com", "reklam"),
    ("sekindo.com", "reklam"),
    ("revcontent.com", "reklam"),
    ("mgid.com", "reklam"),
    ("adroll.com", "reklam"),
    ("yieldlab.net", "reklam"),
    ("adition.com", "reklam"),
    ("gumgum.com", "reklam"),
    ("sizmek.com", "reklam"),
    ("flashtalking.com", "reklam"),
    ("innovid.com", "reklam"),
    ("undertone.com", "reklam"),
    ("tremorhub.com", "reklam"),
    ("nativo.com", "reklam"),
    ("plista.com", "reklam"),
    ("ligatus.com", "reklam"),
    ("360yield.com", "reklam"),
    ("bidswitch.net", "reklam"),
    ("smaato.net", "reklam"),
    ("unityads.unity3d.com", "reklam"),
    ("adcolony.com", "reklam"),
    ("applovin.com", "reklam"),
    ("vungle.com", "reklam"),
    ("chartboost.com", "reklam"),
    ("ironsrc.com", "reklam"),
    ("startappservice.com", "reklam"),
    // ---- İzleyiciler / analitik ----
    ("google-analytics.com", "izleyici"),
    ("analytics.google.com", "izleyici"),
    ("googletagmanager.com", "izleyici"),
    ("scorecardresearch.com", "izleyici"),
    ("quantserve.com", "izleyici"),
    ("quantcount.com", "izleyici"),
    ("chartbeat.com", "izleyici"),
    ("hotjar.com", "izleyici"),
    ("hotjar.io", "izleyici"),
    ("mixpanel.com", "izleyici"),
    ("segment.com", "izleyici"),
    ("segment.io", "izleyici"),
    ("amplitude.com", "izleyici"),
    ("fullstory.com", "izleyici"),
    ("mouseflow.com", "izleyici"),
    ("crazyegg.com", "izleyici"),
    ("newrelic.com", "izleyici"),
    ("nr-data.net", "izleyici"),
    ("bugsnag.com", "izleyici"),
    ("clarity.ms", "izleyici"),
    ("bat.bing.com", "izleyici"),
    ("connect.facebook.net", "izleyici"),
    ("facebook.net", "izleyici"),
    ("ads.linkedin.com", "izleyici"),
    ("px.ads.linkedin.com", "izleyici"),
    ("snap.licdn.com", "izleyici"),
    ("analytics.tiktok.com", "izleyici"),
    ("ads.tiktok.com", "izleyici"),
    ("business-api.tiktok.com", "izleyici"),
    ("ads.twitter.com", "izleyici"),
    ("static.ads-twitter.com", "izleyici"),
    ("analytics.twitter.com", "izleyici"),
    ("sc-static.net", "izleyici"),
    ("hs-analytics.net", "izleyici"),
    ("hs-scripts.com", "izleyici"),
    ("hubspot.net", "izleyici"),
    ("intercom.io", "izleyici"),
    ("intercomcdn.com", "izleyici"),
    ("heapanalytics.com", "izleyici"),
    ("kissmetrics.com", "izleyici"),
    ("statcounter.com", "izleyici"),
    ("matomo.cloud", "izleyici"),
    ("mc.yandex.ru", "izleyici"),
    ("smartlook.com", "izleyici"),
    ("logrocket.com", "izleyici"),
    ("lr-ingest.io", "izleyici"),
    ("demdex.net", "izleyici"),
    ("omtrdc.net", "izleyici"),
    ("2o7.net", "izleyici"),
    ("everesttech.net", "izleyici"),
    ("krxd.net", "izleyici"),
    ("bluekai.com", "izleyici"),
    ("exelator.com", "izleyici"),
    ("tapad.com", "izleyici"),
    ("adsymptotic.com", "izleyici"),
    ("agkn.com", "izleyici"),
    ("rlcdn.com", "izleyici"),
    ("crwdcntrl.net", "izleyici"),
    ("adsafeprotected.com", "izleyici"),
    ("moatpixel.com", "izleyici"),
    ("doubleverify.com", "izleyici"),
    // ---- Zararlı / istenmeyen ----
    ("coinhive.com", "zararli"),
    ("coin-hive.com", "zararli"),
    ("cryptoloot.pro", "zararli"),
    ("crypto-loot.com", "zararli"),
    ("webmine.cz", "zararli"),
    ("minero.cc", "zararli"),
    ("jsecoin.com", "zararli"),
    ("adf.ly", "zararli"),
    ("shorte.st", "zararli"),
    ("popcash.net", "zararli"),
    ("propellerpops.com", "zararli"),
    ("onclickads.net", "zararli"),
    ("clickadu.com", "zararli"),
    ("exoclick.com", "zararli"),
    ("juicyads.com", "zararli"),
    ("trafficjunky.net", "zararli"),
    ("popmyads.com", "zararli"),
    ("adcash.com", "zararli"),
    ("hilltopads.net", "zararli"),
    ("clickaine.com", "zararli"),
];

/// **Hiçbir koşulda engellenmeyen** alan adları.
///
/// Sitelerin kendi içerik ve medya API'leri: YouTube'un oynatıcısı
/// `youtubei.googleapis.com` (JSON API), `googlevideo.com` (medya akışı),
/// `ytimg.com` / `ggpht.com` (küçük resim), `gstatic.com` (statik varlık)
/// kullanır. Video akışları ayrıca büyük CDN'lerden (CloudFront, Akamai,
/// Fastly, Mux…) gelir; bu alan adları engel listesine **asla** girmez.
/// Liste, engel kararından önce O(1) karma aramasıyla denetlenir.
pub const PROTECTED_HOSTS: &[&str] = &[
    "youtube.com",
    "youtube-nocookie.com",
    "youtu.be",
    "ytimg.com",
    "ggpht.com",
    "googlevideo.com",
    "googleapis.com",
    "gstatic.com",
    "googleusercontent.com",
    "gvt1.com",
    "gvt2.com",
    // ---- Medya / akış CDN'leri ----
    "cloudfront.net",
    "akamaihd.net",
    "akamaized.net",
    "akamai.net",
    "fastly.net",
    "fastlylb.net",
    "b-cdn.net",
    "cdn77.org",
    "cloudflarestream.com",
    "videodelivery.net",
    "mux.com",
    "vimeocdn.com",
    "vimeo.com",
    "jwplatform.com",
    "jwplayer.com",
    "brightcove.net",
    "ttvnw.net",
    "twitch.tv",
    "scdn.co",
    "sndcdn.com",
    "spotifycdn.com",
    "soundcloud.com",
    "dailymotion.com",
    "dmcdn.net",
];

/// Akış/medya dosya uzantıları. Böyle bir adres **hiçbir zaman** engellenmez:
/// tek bir HLS/DASH parçasını kesmek oynatıcıyı sonsuz "hazırlanıyor"
/// ekranında bırakır.
pub const MEDIA_EXTENSIONS: &[&str] = &[
    "m3u8", "mpd", "m4s", "m4v", "mp4", "webm", "ogv", "ogg", "opus", "mkv", "mov", "m4a", "mp3",
    "aac", "flac", "wav", "vtt", "ts", "cmfv", "cmfa",
];

/// Alan adı → kategori tablosu. Uygulama ömründe **bir kez** kurulur; her
/// istekte dizi taraması yapılmaz (bkz. `category_for_host`).
fn rule_map() -> &'static HashMap<&'static str, &'static str> {
    static MAP: OnceLock<HashMap<&'static str, &'static str>> = OnceLock::new();
    MAP.get_or_init(|| BLOCKLIST.iter().copied().collect())
}

/// Korunan alan adları kümesi (bellek içi, bir kez kurulur).
fn protected_set() -> &'static HashSet<&'static str> {
    static SET: OnceLock<HashSet<&'static str>> = OnceLock::new();
    SET.get_or_init(|| PROTECTED_HOSTS.iter().copied().collect())
}

/// Alan adını ve üst etiketlerini üretir: `a.b.example.com` →
/// `a.b.example.com`, `b.example.com`, `example.com`, `com`.
fn suffixes(host: &str) -> impl Iterator<Item = &str> + '_ {
    std::iter::successors(Some(host), |rest| rest.split_once('.').map(|(_, tail)| tail))
}

/// Korunan bir alan adı mı? (alt alan adları dâhil, karma aramasıyla)
fn is_protected(host: &str) -> bool {
    let set = protected_set();
    suffixes(host).any(|candidate| set.contains(candidate))
}

/// Engellenen kural sayısı (arayüzde "N kural" olarak gösterilir).
pub fn rule_count() -> u32 {
    BLOCKLIST.len() as u32
}

fn normalize(host: &str) -> String {
    let lower = host.trim().trim_end_matches('.').to_ascii_lowercase();
    lower.strip_prefix("www.").unwrap_or(&lower).to_string()
}

/// Alan adının kategorisini döndürür (engelli değilse `None`).
///
/// Sıcak yol: `normalize` + en fazla birkaç `HashSet`/`HashMap` araması
/// (mikrosaniyeler). Ağ beklemesi, kilit, dosya okuma yok — istek yolunu
/// hiçbir zaman bloklamaz.
// `let_and_return`: yerel değişken burada **bilinçli** kullanılıyor; geçici
// iteratorü doğrudan döndürmek E0597 ("`host` does not live long enough")
// hatasına yol açıyordu (rustc'nin önerdiği düzeltme).
#[allow(clippy::let_and_return)]
pub fn category_for_host(host: &str) -> Option<&'static str> {
    let host = normalize(host);
    if host.is_empty() || is_protected(&host) {
        return None;
    }
    let map = rule_map();
    let found = suffixes(&host).find_map(|candidate| map.get(candidate).copied());
    found
}

/// Akış/medya dosyası mı? (`…/index.m3u8`, `…/seg-1.m4s?sig=…`)
pub fn is_media_url(url: &str) -> bool {
    let lower = url.trim().to_ascii_lowercase();
    let path = lower.split(['?', '#']).next().unwrap_or("");
    let extension = path.rsplit('.').next().unwrap_or("");
    MEDIA_EXTENSIONS.contains(&extension)
}

/// Yalnızca zararlı olarak işaretlenen alan adları için `true`.
pub fn is_malware_host(host: &str) -> bool {
    category_for_host(host) == Some("zararli")
}

/// Sekme webview'lerine enjekte edilecek koruma betiği (kural listesi gömülü).
pub fn guard_script() -> String {
    let mut list = String::with_capacity(BLOCKLIST.len() * 40);
    list.push('[');
    for (index, (domain, category)) in BLOCKLIST.iter().enumerate() {
        if index > 0 {
            list.push(',');
        }
        list.push_str("[\"");
        list.push_str(domain);
        list.push_str("\",\"");
        list.push_str(category);
        list.push_str("\"]");
    }
    list.push(']');

    let mut protected = String::with_capacity(PROTECTED_HOSTS.len() * 24);
    protected.push('[');
    for (index, domain) in PROTECTED_HOSTS.iter().enumerate() {
        if index > 0 {
            protected.push(',');
        }
        protected.push('"');
        protected.push_str(domain);
        protected.push('"');
    }
    protected.push(']');

    GUARD_JS
        .replace("__CN_BLOCKLIST__", &list)
        .replace("__CN_PROTECTED__", &protected)
}

/// Sayfadaki kalkan durumu ve sayaçları.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ShieldSnapshot {
    /// Engellenen toplam istek.
    pub total: u32,
    /// Bu site için kalkan duraklatıldı mı?
    pub paused: bool,
    /// Sayfanın alan adı.
    pub site: String,
    /// Yüklü kural sayısı.
    pub rules: u32,
    /// Kategoriye göre sayaçlar.
    pub by_category: BTreeMap<String, u32>,
    /// En çok engellenen alan adları.
    pub hosts: Vec<ShieldHit>,
}

/// Engellenen tek bir alan adı.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct ShieldHit {
    pub host: String,
    pub count: u32,
}

fn decode_snapshot(raw: &str) -> ShieldSnapshot {
    let inner = jsbridge::plain(raw);
    if inner.is_empty() || inner == "null" || inner == "undefined" {
        return ShieldSnapshot::default();
    }
    serde_json::from_str(&inner).unwrap_or_default()
}

/// Aktif sekmenin kalkan sayaçlarını okur.
#[tauri::command]
pub async fn shield_status(app: AppHandle, label: String) -> Result<ShieldSnapshot, String> {
    let Some(webview) = app.get_webview(&label) else {
        return Ok(ShieldSnapshot {
            rules: rule_count(),
            ..ShieldSnapshot::default()
        });
    };

    let raw = jsbridge::eval_json(
        &webview,
        "window.__cnShield ? window.__cnShield.snapshot() : 'null'",
        Duration::from_millis(1200),
    )
    .await?;

    let mut snapshot = decode_snapshot(&raw);
    snapshot.rules = rule_count();
    Ok(snapshot)
}

/// Kalkanı bu site için açar/kapatır ve güncel durumu döndürür.
#[tauri::command]
pub async fn shield_toggle(
    app: AppHandle,
    label: String,
    enabled: bool,
) -> Result<ShieldSnapshot, String> {
    if let Some(webview) = app.get_webview(&label) {
        let paused = if enabled { "false" } else { "true" };
        let _ = webview.eval(format!(
            "window.__cnShield && window.__cnShield.setPaused({paused})"
        ));
    }

    shield_status(app, label).await
}

#[cfg(test)]
mod tests {
    use super::{category_for_host, guard_script, is_media_url, PROTECTED_HOSTS, BLOCKLIST};

    #[test]
    fn youtube_media_hosts_are_never_blocked() {
        for host in [
            "youtube.com",
            "www.youtube.com",
            "m.youtube.com",
            "i.ytimg.com",
            "rr3---sn-abc.googlevideo.com",
            "youtubei.googleapis.com",
            "yt3.ggpht.com",
            "www.gstatic.com",
        ] {
            assert_eq!(category_for_host(host), None, "engellenmemeli: {host}");
        }
    }

    #[test]
    fn ads_are_still_blocked() {
        assert_eq!(category_for_host("ad.doubleclick.net"), Some("reklam"));
        assert_eq!(category_for_host("www.google-analytics.com"), Some("izleyici"));
    }

    #[test]
    fn protect_list_has_no_overlap() {
        for (domain, _) in BLOCKLIST {
            assert!(
                !PROTECTED_HOSTS.contains(domain),
                "korunan alan adı engel listesinde: {domain}"
            );
        }
    }

    #[test]
    fn media_cdns_are_protected() {
        for host in [
            "d111111abcdef8.cloudfront.net",
            "cdn.akamaihd.net",
            "stream.mux.com",
            "player.vimeo.com",
            "vod.akamaized.net",
            "static.fastly.net",
        ] {
            assert_eq!(category_for_host(host), None, "medya CDN'i engellenmemeli: {host}");
        }
    }

    #[test]
    fn media_urls_are_detected() {
        for url in [
            "https://cdn.example.com/hls/index.m3u8?token=1",
            "https://cdn.example.com/dash/manifest.mpd",
            "https://cdn.example.com/seg-0001.m4s",
            "https://cdn.example.com/clip.mp4#t=10",
            "https://cdn.example.com/clip.webm",
            "https://cdn.example.com/INDEX.M3U8",
        ] {
            assert!(is_media_url(url), "medya sayılmalı: {url}");
        }
        for url in [
            "https://example.com/article.html",
            "https://example.com/",
            "https://example.com/api.json?format=mp4x",
        ] {
            assert!(!is_media_url(url), "medya sayılmamalı: {url}");
        }
    }

    #[test]
    fn suffix_lookup_matches_subdomains_only() {
        // `notdoubleclick.net` engellenmez; `a.doubleclick.net` engellenir.
        assert_eq!(category_for_host("a.b.doubleclick.net"), Some("reklam"));
        assert_eq!(category_for_host("notdoubleclick.net"), None);
    }

    #[test]
    fn guard_script_carries_protected_list() {
        let script = guard_script();
        assert!(!script.contains("__CN_PROTECTED__"));
        assert!(script.contains("googlevideo.com"));
        assert!(script.contains("ytimg.com"));
    }
}
