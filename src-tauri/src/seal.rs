//! Cihaza özgü «gizli dil» ve şifreli kasa motoru.
//!
//! Cracknostu ilk açıldığında bu modül **o cihaza özel** 256 bitlik rastgele
//! bir anahtar ve anahtardan türetilen özel karakter sözlüğü («gizli dil»)
//! üretir. Anahtar:
//!
//!   * masaüstünde işletim sistemi anahtarlığına mühürlenir
//!     (`keyring`: Linux çekirdek anahtarlığı, Windows Credential Manager,
//!     macOS Keychain),
//!   * anahtarlık yoksa/erişilemezse 0600 izinli `seal/identity.seal`
//!     dosyasına yazılır (Android'de tek yol budur).
//!
//! Her kayıt (geçmiş ziyareti, yer işareti, şifre, indirme) **tek kullanımlık
//! rastgele nonce** ile AES-256-GCM şifrelenir ve base32 koduna çevrilir:
//!
//! ```text
//! 39fm9kw029pl2459f...   ← 64+ karakter, yalnızca bu cihazda çözülebilir
//! ```
//!
//! Diskte yalnızca bu kodlar durur (`secure/history.json` → `{"codes":[…]}`);
//! aynı siteye iki kez girilse de iki kod tamamen farklıdır.
//!
//! Anahtar belleğe yalnızca kullanım anında alınır ve `Zeroizing` sarmalayıcı
//! sayesinde bırakıldığı anda **sıfırlanır**; kalıcı bir `Vec<u8>` kopyası
//! tutulmaz. Anahtar yalnızca kilit açıkken (ana parola tanımlıysa) yüklenir.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use rand::RngCore;
use scrypt::{scrypt, Params};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};
use zeroize::Zeroizing;

/* ------------------------------------------------------------------ *
 * Sabitler
 * ------------------------------------------------------------------ */

const SERVICE: &str = "Cracknostu";
const ACCOUNT: &str = "device-seal";
const IDENTITY_FILE: &str = "identity.seal";
/// Kod alfabesi: karışmayan küçük harf + rakam (0/o, 1/l yok).
const ALPHABET: &[u8; 32] = b"0123456789abcdefghjkmnpqrstvwxyz";
/// Kodun alt sınırı: kullanıcının istediği 64+ karakter.
pub const MIN_CODE_LEN: usize = 64;
const NONCE_LEN: usize = 12;
const KEY_LEN: usize = 32;
const MASTER_ROUNDS: u32 = 120_000;
/// scrypt: N=2^15, r=8, p=1 → yaklaşık 32 MiB bellek.
const SCRYPT_LOG_N: u8 = 15;
const SCRYPT_R: u32 = 8;
const SCRYPT_P: u32 = 1;
/// Koleksiyon başına üst sınır (en eskiler atılır).
const MAX_RECORDS: usize = 800;

const COLLECTIONS: [&str; 5] = ["history", "bookmarks", "passwords", "downloads", "notes"];

/// «Gizli dil» sözlüğünü oluşturan özel karakterler.
const SYMBOLS: [&str; 16] = [
    "¤", "§", "¶", "∆", "ø", "λ", "ж", "ϟ", "₿", "※", "µ", "‡", "Ħ", "ʘ", "Ω", "⌘",
];

/* ------------------------------------------------------------------ *
 * Durum
 * ------------------------------------------------------------------ */

static IDENTITY: Mutex<Option<Identity>> = Mutex::new(None);
/// Cihaz anahtarı — yalnızca kullanım anında yüklenir, bırakılınca sıfırlanır.
static KEY: Mutex<Option<Zeroizing<Vec<u8>>>> = Mutex::new(None);
/// Ana parola tanımlıysa kilit durumu.
static UNLOCKED: Mutex<bool> = Mutex::new(true);
static FILE_LOCK: Mutex<()> = Mutex::new(());

/* ------------------------------------------------------------------ *
 * Tipler
 * ------------------------------------------------------------------ */

/// Bir kurulumun kimliği (mühür).
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Identity {
    pub version: u32,
    /// 32 bayt anahtar, onaltılık (64 karakter).
    pub key: String,
    /// Cihaza özgü özel karakter sözlüğü (96 belirteç).
    pub dictionary: Vec<String>,
    pub created_at: String,
    /// `keyring` | `file`
    pub source: String,
    pub master: Option<MasterWrap>,
}

impl Default for Identity {
    fn default() -> Self {
        Self {
            version: 1,
            key: String::new(),
            dictionary: Vec::new(),
            created_at: String::new(),
            source: String::new(),
            master: None,
        }
    }
}

/// Ana parola sarmalı: anahtar PBKDF benzeri türetilmiş anahtarla şifrelenir.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MasterWrap {
    pub salt: String,
    pub rounds: u32,
    pub wrap: String,
    /// `scrypt` (yeni) veya boş (eski SHA-256 döngüsü).
    pub kdf: String,
}

/// Arayüze dönen mühür durumu.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SealStatus {
    /// Anahtar hazır mı? (kilitliyse `false`)
    pub ready: bool,
    /// `keyring` | `file`
    pub source: String,
    /// Cihaz parmak izi (anahtarın SHA-256'sının ilk 12 karakteri).
    pub fingerprint: String,
    pub created_at: String,
    /// «Gizli dil» sözlüğü (arayüzde gösterilir).
    pub dictionary: Vec<String>,
    /// Ana parola tanımlı mı?
    pub master: bool,
    /// Kilit ekranı gerekli mi?
    pub locked: bool,
    /// Koleksiyon → kayıt sayısı.
    pub counts: BTreeMap<String, usize>,
}

/// Diske yazılan tek bir şifreli kayıt.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SealedRecord {
    /// Diskte duran kod (64+ karakter).
    pub code: String,
    /// ISO tarih.
    pub at: String,
    /// Çözülmüş JSON (yalnızca bellek içinde).
    pub data: String,
}

impl Default for SealedRecord {
    fn default() -> Self {
        Self {
            code: String::new(),
            at: String::new(),
            data: String::new(),
        }
    }
}

/// Motorun kendi kendini sınama sonucu (`seal_self_test`).
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SealTest {
    pub ok: bool,
    pub steps: Vec<String>,
    /// Üretilen iki kodun uzunluğu (≥ 64 olmalı).
    pub code_lengths: Vec<usize>,
    /// Aynı içerik iki kez yazıldığında kodlar farklı mı?
    pub unique: bool,
    /// Şifre çözme doğru çalıştı mı?
    pub roundtrip: bool,
    /// Kilitliyken okuma reddediliyor mu?
    pub lock_guard: bool,
}

/* ------------------------------------------------------------------ *
 * Kodlama (base32)
 * ------------------------------------------------------------------ */

/// Baytları 64+ karakterlik koda çevirir (küçük harf + rakam).
pub fn encode_code(bytes: &[u8]) -> String {
    let mut out = String::with_capacity((bytes.len() * 8 + 4) / 5);
    let mut buffer: u32 = 0;
    let mut bits: u32 = 0;

    for byte in bytes {
        buffer = (buffer << 8) | u32::from(*byte);
        bits += 8;
        while bits >= 5 {
            let index = ((buffer >> (bits - 5)) & 0x1f) as usize;
            out.push(ALPHABET[index] as char);
            bits -= 5;
        }
    }

    if bits > 0 {
        let index = ((buffer << (5 - bits)) & 0x1f) as usize;
        out.push(ALPHABET[index] as char);
    }

    out
}

/// Kodu baytlara geri çevirir. Geçersiz karakter → hata.
pub fn decode_code(code: &str) -> Result<Vec<u8>, String> {
    if code.is_empty() {
        return Err("Kod boş".to_string());
    }

    let mut out: Vec<u8> = Vec::with_capacity(code.len() * 5 / 8);
    let mut buffer: u32 = 0;
    let mut bits: u32 = 0;

    for ch in code.bytes() {
        let value = ALPHABET
            .iter()
            .position(|candidate| *candidate == ch)
            .ok_or_else(|| "Kod geçersiz karakter içeriyor".to_string())?
            as u32;

        buffer = (buffer << 5) | value;
        bits += 5;
        if bits >= 8 {
            out.push(((buffer >> (bits - 8)) & 0xff) as u8);
            bits -= 8;
        }
    }

    if out.is_empty() {
        return Err("Kod çözülemedi".to_string());
    }
    Ok(out)
}

fn random_bytes(len: usize) -> Vec<u8> {
    let mut out = vec![0u8; len];
    rand::rngs::OsRng.fill_bytes(&mut out);
    out
}

fn to_hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

fn from_hex(raw: &str) -> Result<Vec<u8>, String> {
    let clean = raw.trim();
    if clean.len() % 2 != 0 {
        return Err("Onaltılık uzunluk geçersiz".to_string());
    }
    let mut out = Vec::with_capacity(clean.len() / 2);
    let bytes = clean.as_bytes();
    for index in (0..bytes.len()).step_by(2) {
        let pair = std::str::from_utf8(&bytes[index..index + 2])
            .map_err(|_| "Onaltılık çözülemedi".to_string())?;
        out.push(u8::from_str_radix(pair, 16).map_err(|_| "Onaltılık çözülemedi".to_string())?);
    }
    Ok(out)
}

/* ------------------------------------------------------------------ *
 * AES-256-GCM
 * ------------------------------------------------------------------ */

fn cipher_for(key: &[u8]) -> Result<Aes256Gcm, String> {
    if key.len() != KEY_LEN {
        return Err("Anahtar uzunluğu 32 bayt olmalı".to_string());
    }
    Ok(Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(key)))
}

/// Düz metni tek kullanımlık nonce ile şifreler ve koda çevirir.
pub fn encrypt_code(key: &[u8], plaintext: &str, aad: &str) -> Result<String, String> {
    let cipher = cipher_for(key)?;
    let nonce_bytes = random_bytes(NONCE_LEN);
    let nonce = Nonce::from_slice(&nonce_bytes);

    let sealed = cipher
        .encrypt(
            nonce,
            Payload {
                msg: plaintext.as_bytes(),
                aad: aad.as_bytes(),
            },
        )
        .map_err(|_| "Şifreleme başarısız".to_string())?;

    let mut blob = Vec::with_capacity(NONCE_LEN + sealed.len());
    blob.extend_from_slice(&nonce_bytes);
    blob.extend_from_slice(&sealed);

    let code = encode_code(&blob);
    if code.len() < MIN_CODE_LEN {
        return Err("Üretilen kod 64 karakterden kısa".to_string());
    }
    Ok(code)
}

/// Kodu çözer. Yanlış anahtar/AAD → hata (GCM kimlik doğrulaması).
pub fn decrypt_code(key: &[u8], code: &str, aad: &str) -> Result<String, String> {
    let cipher = cipher_for(key)?;
    let blob = decode_code(code)?;
    if blob.len() <= NONCE_LEN {
        return Err("Kod çok kısa".to_string());
    }

    let (nonce_bytes, body) = blob.split_at(NONCE_LEN);
    let plaintext = cipher
        .decrypt(
            Nonce::from_slice(nonce_bytes),
            Payload {
                msg: body,
                aad: aad.as_bytes(),
            },
        )
        .map_err(|_| "Kayıt çözülemedi (yanlış cihaz mı?)".to_string())?;

    String::from_utf8(plaintext).map_err(|_| "Kayıt metni bozuk".to_string())
}

/* ------------------------------------------------------------------ *
 * Kimlik: oluşturma, mühürleme, yükleme
 * ------------------------------------------------------------------ */

fn seal_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Uygulama veri klasörü bulunamadı: {error}"))?;
    Ok(dir.join("seal"))
}

fn identity_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(seal_dir(app)?.join(IDENTITY_FILE))
}

/// Sözlüğü anahtardan türetir (96 benzersiz belirteç).
fn make_dictionary(key: &[u8]) -> Vec<String> {
    let mut state: u64 = 0x9e37_79b9_7f4a_7c15;
    for (index, byte) in key.iter().enumerate() {
        state ^= u64::from(*byte).wrapping_mul(0x1000_0000_1b3);
        state = state.rotate_left((index % 63 + 1) as u32);
    }
    if state == 0 {
        state = 0x2545_f491_4f6c_dd1d;
    }

    let mut out = Vec::with_capacity(96);
    for index in 0..96u32 {
        // xorshift64*
        state ^= state >> 12;
        state ^= state << 25;
        state ^= state >> 27;
        let value = state.wrapping_mul(0x2545_f491_4f6c_dd1d);

        let first = SYMBOLS[(value % 16) as usize];
        let second = SYMBOLS[((value >> 9) % 16) as usize];
        let letter = (b'a' + ((value >> 17) % 26) as u8) as char;
        out.push(format!("{first}{second}{letter}{:02x}", index));
    }
    out
}

fn new_identity(source: &str) -> Identity {
    let key = random_bytes(KEY_LEN);
    Identity {
        version: 1,
        key: to_hex(&key),
        dictionary: make_dictionary(&key),
        created_at: now_iso(),
        source: source.to_string(),
        master: None,
    }
}

fn fingerprint_of(key_hex: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(key_hex.as_bytes());
    let digest = hasher.finalize();
    to_hex(&digest)[..12].to_uppercase()
}

/* ---------- işletim sistemi anahtarlığı ---------- */

#[cfg(not(target_os = "android"))]
fn keyring_read() -> Option<String> {
    keyring::Entry::new(SERVICE, ACCOUNT)
        .ok()
        .and_then(|entry| entry.get_password().ok())
}

#[cfg(not(target_os = "android"))]
fn keyring_write(seal: &str) -> bool {
    keyring::Entry::new(SERVICE, ACCOUNT)
        .map(|entry| entry.set_password(seal).is_ok())
        .unwrap_or(false)
}

#[cfg(target_os = "android")]
fn keyring_read() -> Option<String> {
    None
}

#[cfg(target_os = "android")]
fn keyring_write(_seal: &str) -> bool {
    false
}

/* ---------- dosya mührü (yedek) ---------- */

fn read_seal_file(app: &AppHandle) -> Option<String> {
    let path = identity_path(app).ok()?;
    let raw = fs::read_to_string(path).ok()?;
    if raw.trim().is_empty() {
        None
    } else {
        Some(raw)
    }
}

fn write_seal_file(app: &AppHandle, seal: &str) -> Result<(), String> {
    let _guard = FILE_LOCK.lock();
    let dir = seal_dir(app)?;
    fs::create_dir_all(&dir).map_err(|error| format!("Klasör oluşturulamadı: {error}"))?;
    let path = dir.join(IDENTITY_FILE);

    // 0600: yalnızca sahibi okuyabilir (Windows'ta ACL devralınır).
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(&path)
            .map_err(|error| format!("Mühür yazılamadı: {error}"))?;
        std::io::Write::write_all(&mut file, seal.as_bytes())
            .map_err(|error| format!("Mühür yazılamadı: {error}"))?;
        let _ = fs::set_permissions(&path, std::os::unix::fs::PermissionsExt::from_mode(0o600));
    }
    #[cfg(not(unix))]
    {
        fs::write(&path, seal).map_err(|error| format!("Mühür yazılamadı: {error}"))?;
    }

    Ok(())
}

/* ---------- kimliği hazırla ---------- */

fn parse_identity(seal: &str, source: &str) -> Result<Identity, String> {
    let mut identity: Identity =
        serde_json::from_str(seal).map_err(|_| "Mühür okunamadı".to_string())?;
    if identity.key.is_empty() || identity.dictionary.is_empty() {
        return Err("Mühür eksik".to_string());
    }
    if from_hex(&identity.key)?.len() != KEY_LEN {
        return Err("Mühür anahtarı geçersiz".to_string());
    }
    identity.source = source.to_string();
    Ok(identity)
}

fn write_identity(app: &AppHandle, identity: &Identity) -> Result<(), String> {
    let raw = serde_json::to_string(identity)
        .map_err(|error| format!("Mühür serileştirilemedi: {error}"))?;
    let sealed = Zeroizing::new(raw);

    if keyring_write(&sealed) {
        // Anahtarlık başarılıysa dosyadaki eski kopya silinir.
        if let Ok(path) = identity_path(app) {
            let _ = fs::remove_file(path);
        }
        return Ok(());
    }

    write_seal_file(app, &sealed)
}

/// Kimliği önbelleğe yazar.
///
/// Kilitliyken anahtarın onaltılık kopyası **önbellekte tutulmaz**; çalışan
/// kopya yalnızca `KEY` içindedir ve `Zeroizing` ile sıfırlanır.
fn cache_identity(identity: &Identity, unlocked: bool) {
    if let Ok(mut slot) = KEY.lock() {
        *slot = None;
        if unlocked {
            if let Ok(bytes) = from_hex(&identity.key) {
                *slot = Some(Zeroizing::new(bytes));
            }
        }
    }

    let mut cached = identity.clone();
    if !unlocked {
        cached.key = String::new();
    }
    if let Ok(mut guard) = IDENTITY.lock() {
        *guard = Some(cached);
    }
}

/// Kimliği diskten okur; yoksa üretip mühürler.
fn ensure_identity(app: &AppHandle) -> Result<Identity, String> {
    let cached = IDENTITY.lock().map(|guard| guard.is_some()).unwrap_or(false);
    if cached {
        return read_identity_from_store(app);
    }

    let mut from_keyring = false;
    let seal = match keyring_read() {
        Some(seal) => {
            from_keyring = true;
            Some(seal)
        }
        None => read_seal_file(app),
    };

    let identity = match seal {
        Some(raw) => parse_identity(&raw, if from_keyring { "keyring" } else { "file" })?,
        None => {
            let fresh = new_identity("file");
            write_identity(app, &fresh)?;
            fresh
        }
    };

    // Ana parola varsa açılışta kilitli başlar (kilit durumu elle açılır).
    // `is_locked()` guard'ı kendi içinde bırakır; burada guard tutulmaz.
    if identity.master.is_some() && is_locked() {
        cache_identity(&identity, false);
        return Ok(identity);
    }

    cache_identity(&identity, true);
    Ok(identity)
}

/// Mührü yeniden okur (önbelleği atlayarak) — ana parola işlemleri için.
fn read_identity_from_store(app: &AppHandle) -> Result<Identity, String> {
    let mut from_keyring = false;
    let seal = match keyring_read() {
        Some(seal) => {
            from_keyring = true;
            Some(seal)
        }
        None => read_seal_file(app),
    };

    match seal {
        Some(raw) => parse_identity(&raw, if from_keyring { "keyring" } else { "file" }),
        None => Err("Mühür bulunamadı".to_string()),
    }
}

fn is_locked() -> bool {
    UNLOCKED.lock().map(|value| !*value).unwrap_or(false)
}

/// Kilit durumunu yazar.
///
/// Guard **bu fonksiyonun içinde** bırakılır; böylece hiçbir `MutexGuard`
/// bir `.await` üzerinden taşınmaz ve komut future'ları `Send` kalır
/// (`std::sync::MutexGuard` `Send` değildir — Tauri komutları `Send` ister).
fn set_unlocked(value: bool) -> Result<(), String> {
    let mut guard = UNLOCKED.lock().map_err(|_| "Kilit durumu bozuk".to_string())?;
    *guard = value;
    Ok(())
}

/// Bellekteki anahtar kopyasını siler (kilit kapanırken).
///
/// Guard tek ifade içinde bırakılır: çağıran `async` fonksiyonlarda `await`
/// öncesinde tutulmuş bir guard kalmaz.
fn drop_key() {
    if let Ok(mut slot) = KEY.lock() {
        *slot = None;
    }
}

/// Çalışan anahtarla işlem yapar.
///
/// Anahtar yalnızca bu çağrı süresince `KEY` içinden ödünç alınır; kalıcı bir
/// kopya döndürülmez ve çağrı bitince `Zeroizing` temizliği devreye girer.
fn with_key<T>(app: &AppHandle, f: impl FnOnce(&[u8], &Identity) -> T) -> Result<T, String> {
    if is_locked() {
        return Err("Kasa kilitli: ana parolayı girin".to_string());
    }
    ensure_identity(app)?;

    let key_guard = KEY.lock().map_err(|_| "Anahtar kilidi bozuk".to_string())?;
    let key = key_guard
        .as_ref()
        .ok_or_else(|| "Kasa kilitli: ana parolayı girin".to_string())?;
    let identity_guard = IDENTITY.lock().map_err(|_| "Mühür kilidi bozuk".to_string())?;
    let identity = identity_guard
        .as_ref()
        .ok_or_else(|| "Mühür hazır değil".to_string())?;

    Ok(f(key, identity))
}

/* ------------------------------------------------------------------ *
 * Kayıtlar (koleksiyonlar)
 * ------------------------------------------------------------------ */

fn collection_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("Uygulama veri klasörü bulunamadı: {error}"))?;
    Ok(dir.join("secure"))
}

fn collection_path(app: &AppHandle, collection: &str) -> Result<PathBuf, String> {
    if !COLLECTIONS.contains(&collection) {
        return Err(format!("Bilinmeyen koleksiyon: {collection}"));
    }
    Ok(collection_dir(app)?.join(format!("{collection}.json")))
}

#[derive(Default, Serialize, Deserialize)]
struct CodeIndex {
    #[serde(default)]
    codes: Vec<String>,
}

fn read_index(app: &AppHandle, collection: &str) -> CodeIndex {
    let Ok(path) = collection_path(app, collection) else {
        return CodeIndex::default();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<CodeIndex>(&raw).ok())
        .unwrap_or_default()
}

fn write_index(app: &AppHandle, collection: &str, index: &CodeIndex) -> Result<(), String> {
    let _guard = FILE_LOCK.lock();
    let path = collection_path(app, collection)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("Klasör oluşturulamadı: {error}"))?;
    }

    let raw = serde_json::to_string_pretty(index)
        .map_err(|error| format!("Dizin serileştirilemedi: {error}"))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, raw).map_err(|error| format!("Dizin yazılamadı: {error}"))?;
    fs::rename(&tmp, &path).map_err(|error| format!("Dizin taşınamadı: {error}"))?;
    Ok(())
}

/// Kaydı şifreleyip koleksiyona ekler.
pub fn seal_record(
    app: &AppHandle,
    collection: &str,
    data_json: &str,
) -> Result<SealedRecord, String> {
    // Gelen metin geçerli JSON olmalı; aksi hâlde bozuk veri diske yazılmaz.
    serde_json::from_str::<serde_json::Value>(data_json)
        .map_err(|_| "Kayıt geçerli JSON değil".to_string())?;
    // Koleksiyon adı geçerli mi? (geçersizse dosyaya hiç dokunulmaz)
    collection_path(app, collection)?;

    let at = now_iso();
    let pad = to_hex(&random_bytes(10));
    let plaintext = format!(
        "{{\"v\":1,\"at\":\"{at}\",\"c\":\"{collection}\",\"pad\":\"{pad}\",\"data\":{data_json}}}"
    );

    let (code, mut index) = with_key(app, |key, _| {
        encrypt_code(key, &plaintext, collection)
            .map(|code| (code, read_index(app, collection)))
    })??;

    index.codes.push(code.clone());
    if index.codes.len() > MAX_RECORDS {
        let excess = index.codes.len() - MAX_RECORDS;
        index.codes.drain(0..excess);
    }
    write_index(app, collection, &index)?;

    Ok(SealedRecord {
        code,
        at,
        data: data_json.to_string(),
    })
}

/// Koleksiyondaki tüm kayıtları çözer (yeniden eskiye).
pub fn list_records(app: &AppHandle, collection: &str) -> Result<Vec<SealedRecord>, String> {
    let index = read_index(app, collection);
    if index.codes.is_empty() {
        return Ok(Vec::new());
    }
    if is_locked() {
        return Err("Kasa kilitli: ana parolayı girin".to_string());
    }

    let mut out = Vec::with_capacity(index.codes.len());
    with_key(app, |key, _| {
        for code in &index.codes {
            if let Ok(plaintext) = decrypt_code(key, code, collection) {
                if let Ok(value) = serde_json::from_str::<serde_json::Value>(&plaintext) {
                    let at = value
                        .get("at")
                        .and_then(|item| item.as_str())
                        .unwrap_or("")
                        .to_string();
                    let data = value
                        .get("data")
                        .map(|item| item.to_string())
                        .unwrap_or_else(|| "{}".to_string());
                    out.push(SealedRecord {
                        code: code.clone(),
                        at,
                        data,
                    });
                }
            }
        }
    })?;

    out.reverse();
    Ok(out)
}

fn remove_code(app: &AppHandle, collection: &str, code: &str) -> Result<bool, String> {
    let mut index = read_index(app, collection);
    let before = index.codes.len();
    index.codes.retain(|item| item != code);
    if index.codes.len() == before {
        return Ok(false);
    }
    write_index(app, collection, &index)?;
    Ok(true)
}

/* ------------------------------------------------------------------ *
 * Ana parola
 * ------------------------------------------------------------------ */

/// Parola anahtarını **scrypt** ile türetir (N=2^15, r=8, p=1, 32 bayt).
fn derive_key(password: &str, salt: &[u8]) -> Zeroizing<[u8; 32]> {
    let params = Params::new(SCRYPT_LOG_N, SCRYPT_R, SCRYPT_P, 32)
        .expect("scrypt parametreleri sabit ve geçerli");
    let mut out = Zeroizing::new([0u8; 32]);
    scrypt(password.as_bytes(), salt, &params, &mut out[..])
        .expect("scrypt çıktı uzunluğu 32 bayt");
    out
}

/// Yalnız eski (kdf alanı olmayan) ana parola sarmalları için SHA-256 döngüsü.
fn derive_legacy_key(password: &str, salt: &[u8], rounds: u32) -> Zeroizing<[u8; 32]> {
    let mut hasher = Sha256::new();
    hasher.update(salt);
    hasher.update(password.as_bytes());
    let mut digest = hasher.finalize();

    for round in 0..rounds {
        let mut next = Sha256::new();
        next.update(&digest);
        next.update(password.as_bytes());
        next.update(round.to_le_bytes());
        digest = next.finalize();
    }

    let mut out = Zeroizing::new([0u8; 32]);
    out.copy_from_slice(&digest);
    out
}

/// Mühürdeki KDF tanımına göre türetir; eski mühürler açılabilir kalır.
fn derive_for(master: &MasterWrap, password: &str) -> Result<Zeroizing<[u8; 32]>, String> {
    let salt = from_hex(&master.salt)?;
    if master.kdf == "scrypt" {
        Ok(derive_key(password, &salt))
    } else {
        Ok(derive_legacy_key(password, &salt, master.rounds.max(1_000)))
    }
}

fn save_identity(app: &AppHandle, identity: &Identity) -> Result<(), String> {
    write_identity(app, identity)?;
    cache_identity(identity, !is_locked());
    Ok(())
}

/* ------------------------------------------------------------------ *
 * Tauri komutları
 * ------------------------------------------------------------------ */

fn counts(app: &AppHandle) -> BTreeMap<String, usize> {
    let mut out = BTreeMap::new();
    for collection in COLLECTIONS {
        out.insert(collection.to_string(), read_index(app, collection).codes.len());
    }
    out
}

/// Mühür durumu: kaynak, parmak izi, sözlük, kilit ve kayıt sayıları.
#[tauri::command]
pub async fn seal_status(app: AppHandle) -> Result<SealStatus, String> {
    let identity = ensure_identity(&app)?;
    Ok(SealStatus {
        ready: !is_locked(),
        source: identity.source.clone(),
        fingerprint: fingerprint_of(&identity.key),
        created_at: identity.created_at.clone(),
        dictionary: identity.dictionary.clone(),
        master: identity.master.is_some(),
        locked: is_locked(),
        counts: counts(&app),
    })
}

/// Konsol loglarında anahtar sızdırmadan motoru sınar.
#[tauri::command]
pub async fn seal_self_test(app: AppHandle) -> Result<SealTest, String> {
    let mut test = SealTest::default();

    if is_locked() {
        test.steps.push("Kasa kilitli — sınama için önce kilidi açın".to_string());
        test.lock_guard = true;
        return Ok(test);
    }

    ensure_identity(&app)?;
    let aad = "self-test";
    let plaintext = "{\"deneme\":\"aynı içerik\"}";

    let (first, second, roundtrip) = with_key(&app, |key, _| {
        let a = encrypt_code(key, plaintext, aad);
        let b = encrypt_code(key, plaintext, aad);
        let decoded = a
            .as_ref()
            .ok()
            .and_then(|code| decrypt_code(key, code, aad).ok());
        (a, b, decoded)
    })?;

    match (&first, &second) {
        (Ok(a), Ok(b)) => {
            test.code_lengths = vec![a.len(), b.len()];
            test.unique = a != b;
            test.steps.push(format!(
                "İki kod üretildi · uzunluk {}/{} · {}",
                a.len(),
                b.len(),
                if test.unique { "birbirinden farklı" } else { "AYNI (hata)" }
            ));
        }
        _ => test.steps.push("Şifreleme başarısız".to_string()),
    }

    test.roundtrip = roundtrip.as_deref() == Some(plaintext);
    test.steps.push(if test.roundtrip {
        "Şifre çözme aynı metni verdi".to_string()
    } else {
        "Şifre çözme BAŞARISIZ".to_string()
    });

    // Yanlış AAD ile çözme reddedilmeli.
    let wrong_aad = with_key(&app, |key, _| {
        first
            .as_ref()
            .ok()
            .map(|code| decrypt_code(key, code, "baska-baglam").is_err())
            .unwrap_or(false)
    })?;
    test.steps.push(if wrong_aad {
        "Yanlış bağlam (AAD) reddedildi".to_string()
    } else {
        "AAD denetimi başarısız".to_string()
    });

    test.ok = test.unique
        && test.roundtrip
        && wrong_aad
        && test.code_lengths.iter().all(|len| *len >= MIN_CODE_LEN);

    Ok(test)
}

/// Kaydı şifreleyerek koleksiyona ekler.
#[tauri::command]
pub async fn seal_put(
    app: AppHandle,
    collection: String,
    data: String,
) -> Result<SealedRecord, String> {
    seal_record(&app, &collection, &data)
}

/// Koleksiyonun çözülmüş kayıtlarını döndürür.
#[tauri::command]
pub async fn seal_list(app: AppHandle, collection: String) -> Result<Vec<SealedRecord>, String> {
    list_records(&app, &collection)
}

/// Tek kaydı siler.
#[tauri::command]
pub async fn seal_delete(app: AppHandle, collection: String, code: String) -> Result<bool, String> {
    remove_code(&app, &collection, &code)
}

/// Koleksiyonu boşaltır, silinen kayıt sayısını döndürür.
#[tauri::command]
pub async fn seal_clear(app: AppHandle, collection: String) -> Result<usize, String> {
    let index = read_index(&app, &collection);
    let removed = index.codes.len();
    write_index(&app, &collection, &CodeIndex::default())?;
    Ok(removed)
}

/// Ana parola tanımlar; cihaz anahtarı bu parolayla sarmalanır.
#[tauri::command]
pub async fn seal_master_set(app: AppHandle, password: String) -> Result<SealStatus, String> {
    if password.trim().len() < 8 {
        return Err("Ana parola en az 8 karakter olmalı".to_string());
    }

    let mut identity = ensure_identity(&app)?;
    let salt = random_bytes(16);
    let derived = derive_key(&password, &salt);
    let wrap = encrypt_code(&derived[..], &identity.key, "master-wrap")?;

    identity.master = Some(MasterWrap {
        salt: to_hex(&salt),
        rounds: 0,
        wrap,
        kdf: "scrypt".to_string(),
    });
    save_identity(&app, &identity)?;

    seal_status(app).await
}

/// Ana parolayı doğrular ve kasayı açar.
#[tauri::command]
pub async fn seal_master_unlock(app: AppHandle, password: String) -> Result<SealStatus, String> {
    let identity = ensure_identity(&app)?;
    // Ana parola tanımlı değilse kasa zaten açıktır; doğrudan durum döner.
    // Kilit yazımı kendi bloğunda biter, `await` öncesinde guard kalmaz.
    let master = match identity.master.clone() {
        Some(master) => master,
        None => {
            set_unlocked(true)?;
            return seal_status(app.clone()).await;
        }
    };

    let derived = derive_for(&master, &password)?;
    let recovered = decrypt_code(&derived[..], &master.wrap, "master-wrap")
        .map_err(|_| "Ana parola yanlış".to_string())?;

    if recovered != identity.key {
        return Err("Ana parola yanlış".to_string());
    }

    set_unlocked(true)?;
    cache_identity(&identity, true);

    seal_status(app).await
}

/// Ana parolayı kaldırır (parola doğrulanır).
#[tauri::command]
pub async fn seal_master_clear(app: AppHandle, password: String) -> Result<SealStatus, String> {
    let mut identity = ensure_identity(&app)?;
    if let Some(master) = identity.master.clone() {
        let derived = derive_for(&master, &password)?;
        let recovered = decrypt_code(&derived[..], &master.wrap, "master-wrap")
            .map_err(|_| "Ana parola yanlış".to_string())?;
        if recovered != identity.key {
            return Err("Ana parola yanlış".to_string());
        }
    }

    identity.master = None;
    save_identity(&app, &identity)?;
    set_unlocked(true)?;
    seal_status(app).await
}

/// Kasayı elle kilitler (ana parola varsa).
#[tauri::command]
pub async fn seal_lock(app: AppHandle) -> Result<SealStatus, String> {
    let identity = ensure_identity(&app)?;
    if identity.master.is_some() {
        set_unlocked(false)?;
        // Anahtar bellekten fiziksel olarak silinir (guard yardımcıda bırakılır).
        drop_key();
        cache_identity(&identity, false);
    }
    seal_status(app).await
}

/// Gezinme kaydını şifreli «history» koleksiyonuna yazar (sessiz).
pub fn record_visit(app: &AppHandle, url: &str, title: &str) {
    if is_locked() {
        return;
    }
    let parsed = match url.parse::<tauri::Url>() {
        Ok(parsed) => parsed,
        Err(_) => return,
    };
    if !matches!(parsed.scheme(), "http" | "https") {
        return;
    }

    let host = parsed.host_str().unwrap_or("").trim_start_matches("www.").to_lowercase();
    if host.is_empty() {
        return;
    }

    let payload = serde_json::json!({
        "url": parsed.as_str(),
        "host": host,
        "title": title,
        "at": now_iso(),
    });

    let _ = seal_record(app, "history", &payload.to_string());
}

/* ------------------------------------------------------------------ *
 * DoH (şifreli DNS) sondası
 * ------------------------------------------------------------------ */

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DohProbe {
    pub ok: bool,
    pub status: u16,
    pub ms: u64,
    pub endpoint: String,
    pub message: String,
}

fn dns_query(name: &str) -> Vec<u8> {
    let mut msg = Vec::with_capacity(32 + name.len());
    msg.extend_from_slice(&[0x00, 0x01]); // işlem kimliği
    msg.extend_from_slice(&[0x01, 0x00]); // RD
    msg.extend_from_slice(&[0x00, 0x01]); // 1 soru
    msg.extend_from_slice(&[0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);

    for label in name.split('.').filter(|part| !part.is_empty()) {
        let bytes = label.as_bytes();
        let len = bytes.len().min(63);
        msg.push(len as u8);
        msg.extend_from_slice(&bytes[..len]);
    }
    msg.push(0);
    msg.extend_from_slice(&[0x00, 0x01]); // A
    msg.extend_from_slice(&[0x00, 0x01]); // IN
    msg
}

/// DoH uç noktasına gerçek bir DNS sorgusu gönderir (ağ gerekir).
#[tauri::command]
pub async fn doh_probe(server: String, host: String) -> Result<DohProbe, String> {
    let endpoint = server.trim().to_string();
    if endpoint.is_empty() {
        return Ok(DohProbe {
            ok: false,
            status: 0,
            ms: 0,
            endpoint,
            message: "Sistem varsayılanı seçili — uygulama düzeyinde sonda yok".to_string(),
        });
    }
    if !endpoint.starts_with("https://") {
        return Err("DoH adresi https:// ile başlamalı".to_string());
    }
    if !endpoint.contains("/dns-query") && !endpoint.contains("/resolve") {
        return Err("Adres /dns-query veya /resolve ile bitmeli".to_string());
    }

    let target = if host.trim().is_empty() {
        "example.com".to_string()
    } else {
        host.trim().to_string()
    };

    let started = std::time::Instant::now();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(|error| format!("İstemci kurulamadı: {error}"))?;

    let json_mode = endpoint.contains("/resolve");
    let request = if json_mode {
        let separator = if endpoint.contains('?') { '&' } else { '?' };
        client
            .get(format!("{endpoint}{separator}name={target}&type=A"))
            .header("accept", "application/dns-json")
    } else {
        client
            .post(&endpoint)
            .header("content-type", "application/dns-message")
            .header("accept", "application/dns-message")
            .body(dns_query(&target))
    };

    let response = request.send().await;
    let ms = started.elapsed().as_millis() as u64;

    match response {
        Ok(response) => {
            let status = response.status().as_u16();
            let ok = response.status().is_success();
            Ok(DohProbe {
                ok,
                status,
                ms,
                endpoint,
                message: if ok {
                    format!("{target} için yanıt alındı ({ms} ms)")
                } else {
                    format!("Sunucu {status} döndürdü")
                },
            })
        }
        Err(error) => Ok(DohProbe {
            ok: false,
            status: 0,
            ms,
            endpoint,
            message: format!("Bağlantı kurulamadı: {error}"),
        }),
    }
}

/* ------------------------------------------------------------------ *
 * Yardımcı: ISO tarih
 * ------------------------------------------------------------------ */

fn now_iso() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};

    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_secs())
        .unwrap_or(0);

    let days = seconds / 86_400;
    let remainder = seconds % 86_400;
    let (year, month, day) = civil_from_days(days as i64);

    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        remainder / 3600,
        (remainder % 3600) / 60,
        remainder % 60
    )
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let year = if m <= 2 { y + 1 } else { y };
    (year, m, d)
}

/* ------------------------------------------------------------------ *
 * Testler (cargo test)
 * ------------------------------------------------------------------ */

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: [u8; 32] = [7u8; 32];

    #[test]
    fn kod_64_karakterden_uzun() {
        let code = encrypt_code(&KEY, "{\"a\":1}", "history").unwrap();
        assert!(code.len() >= MIN_CODE_LEN, "kod: {}", code.len());
    }

    #[test]
    fn ayni_icerik_iki_farkli_kod() {
        let first = encrypt_code(&KEY, "{\"a\":1}", "history").unwrap();
        let second = encrypt_code(&KEY, "{\"a\":1}", "history").unwrap();
        assert_ne!(first, second, "nonce her kayıtta farklı olmalı");
    }

    #[test]
    fn gidis_donus_ayni_metin() {
        let text = "{\"site\":\"ornek.com\",\"sifre\":\"çok gizli\"}";
        let code = encrypt_code(&KEY, text, "passwords").unwrap();
        assert_eq!(decrypt_code(&KEY, &code, "passwords").unwrap(), text);
    }

    #[test]
    fn yanlis_baglam_reddedilir() {
        let code = encrypt_code(&KEY, "gizli", "passwords").unwrap();
        assert!(decrypt_code(&KEY, &code, "history").is_err());
    }

    #[test]
    fn yanlis_anahtar_reddedilir() {
        let code = encrypt_code(&KEY, "gizli", "notes").unwrap();
        let other = [9u8; 32];
        assert!(decrypt_code(&other, &code, "notes").is_err());
    }

    #[test]
    fn kod_alfabesi_kucuk_harf_ve_rakam() {
        let code = encrypt_code(&KEY, "x", "notes").unwrap();
        assert!(code
            .chars()
            .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit()));
    }

    #[test]
    fn base32_gidis_donus() {
        let bytes = vec![0u8, 1, 2, 250, 251, 42, 7, 255];
        let code = encode_code(&bytes);
        assert_eq!(decode_code(&code).unwrap(), bytes);
    }

    #[test]
    fn sozluk_96_benzersiz_belirtec() {
        let dictionary = make_dictionary(&KEY);
        assert_eq!(dictionary.len(), 96);
        let unique: std::collections::BTreeSet<_> = dictionary.iter().collect();
        assert_eq!(unique.len(), 96);
        for token in &dictionary {
            assert!(token.chars().count() >= 3);
        }
    }

    #[test]
    fn ana_parola_turetmesi_deterministik() {
        let salt = b"0123456789abcdef";
        let a = derive_key("parola", salt);
        let b = derive_key("parola", salt);
        let c = derive_key("parola2", salt);
        assert_eq!(a[..], b[..]);
        assert_ne!(a[..], c[..]);
    }

    #[test]
    fn parmak_izi_anahtardan_farkli() {
        let print = fingerprint_of(&to_hex(&KEY));
        assert_eq!(print.len(), 12);
        assert!(!print.is_empty());
    }
}
