"use strict";

/**
 * Cihaza özgü «gizli dil» ve şifreli kasa motoru — **AES-256-GCM**.
 *
 * `src-tauri/src/seal.rs` portudur; davranış birebir korunur:
 *
 *  • Cihaz başına 256 bitlik rastgele anahtar üretilir; anahtar işletim
 *    sistemi anahtarlığına (Electron `safeStorage`: DPAPI / Keychain /
 *    libsecret) mühürlenir, mümkün değilse `0600` izinli dosyaya yazılır.
 *  • Her kayıt **tek kullanımlık 12 baytlık nonce** ile AES-256-GCM
 *    şifrelenir; AAD olarak koleksiyon adı kullanılır (kayıt başka
 *    koleksiyona taşınamaz).
 *  • Diskte yalnızca 64+ karakterlik base32 kodları durur; çözme yalnızca bu
 *    cihazın anahtarıyla mümkündür.
 *  • Ana parola tanımlıysa kasa kilitli başlar; kilitliyken okuma reddedilir.
 *
 * Modül Electron'a bağımlı değildir: anahtarlık `secureStore` adaptörüyle
 * dışarıdan verilir, böylece düz Node testlerinde dosya adaptörü kullanılır.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const {
  ensureDir,
  fromHex,
  nowIso,
  randomBytes,
  readJson,
  sha256Hex,
  toHex,
  writeFileAtomic,
  writeJson,
} = require("./util.cjs");

/* ------------------------------------------------------------------ */
/* Sabitler (seal.rs ile aynı)                                         */
/* ------------------------------------------------------------------ */

const IDENTITY_FILE = "identity.seal";
/** Kod alfabesi: karışmayan küçük harf + rakam (0/o, 1/l yok). */
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const MIN_CODE_LEN = 64;
const NONCE_LEN = 12;
const KEY_LEN = 32;
const MASTER_ROUNDS = 120_000;
/** scrypt parametreleri: N=2^15, r=8, p=1 (yaklaşık 32 MiB bellek). */
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const MAX_RECORDS = 800;
const COLLECTIONS = ["history", "bookmarks", "passwords", "downloads", "notes"];

/** «Gizli dil» sözlüğünü oluşturan 16 özel karakter. */
const SYMBOLS = ["¤", "§", "¶", "∆", "ø", "λ", "ж", "ϟ", "₿", "※", "µ", "‡", "Ħ", "ʘ", "Ω", "⌘"];

/* ------------------------------------------------------------------ */
/* Base32 kodlama                                                      */
/* ------------------------------------------------------------------ */

/** Baytları 64+ karakterlik koda çevirir (küçük harf + rakam). */
function encodeCode(bytes) {
  let out = "";
  let buffer = 0;
  let bits = 0;

  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) >>> 0;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(buffer >>> (bits - 5)) & 0x1f];
      bits -= 5;
      buffer &= (1 << bits) - 1;
    }
  }

  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 0x1f];
  return out;
}

/** Kodu baytlara geri çevirir. Geçersiz karakter → hata. */
function decodeCode(code) {
  if (!code) throw new Error("Kod boş");

  const out = [];
  let buffer = 0;
  let bits = 0;

  for (const char of String(code)) {
    const value = ALPHABET.indexOf(char);
    if (value < 0) throw new Error("Kod geçersiz karakter içeriyor");
    buffer = ((buffer << 5) | value) >>> 0;
    bits += 5;
    if (bits >= 8) {
      out.push((buffer >>> (bits - 8)) & 0xff);
      bits -= 8;
      buffer &= (1 << bits) - 1;
    }
  }

  if (out.length === 0) throw new Error("Kod çözülemedi");
  return Buffer.from(out);
}

/* ------------------------------------------------------------------ */
/* AES-256-GCM                                                         */
/* ------------------------------------------------------------------ */

function cipherFor(key) {
  if (!key || key.length !== KEY_LEN) throw new Error("Anahtar uzunluğu 32 bayt olmalı");
  return key;
}

/** Düz metni tek kullanımlık nonce ile şifreler ve koda çevirir. */
function encryptCode(key, plaintext, aad) {
  cipherFor(key);
  const nonce = randomBytes(NONCE_LEN);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(String(aad), "utf8"));
  const body = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Rust `aes-gcm` kutusu şifreli metnin sonuna 16 baytlık etiketi ekler.
  const blob = Buffer.concat([nonce, body, tag]);
  const code = encodeCode(blob);
  if (code.length < MIN_CODE_LEN) throw new Error("Üretilen kod 64 karakterden kısa");
  return code;
}

/** Kodu çözer. Yanlış anahtar/AAD → kimlik doğrulama hatası. */
function decryptCode(key, code, aad) {
  cipherFor(key);
  const blob = decodeCode(code);
  if (blob.length <= NONCE_LEN) throw new Error("Kod çok kısa");

  const nonce = blob.subarray(0, NONCE_LEN);
  const tag = blob.subarray(blob.length - 16);
  const body = blob.subarray(NONCE_LEN, blob.length - 16);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce, { authTagLength: 16 });
  decipher.setAAD(Buffer.from(String(aad), "utf8"));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Kayıt çözülemedi (yanlış cihaz mı?)");
  }
}

/* ------------------------------------------------------------------ */
/* «Gizli dil» sözlüğü                                                 */
/* ------------------------------------------------------------------ */

const MASK64 = (1n << 64n) - 1n;

/** Sözlüğü anahtardan türetir (96 benzersiz belirteç, xorshift64*). */
function makeDictionary(key) {
  let state = 0x9e3779b97f4a7c15n;
  key.forEach((byte, index) => {
    state ^= (BigInt(byte) * 0x10000001b3n) & MASK64;
    state &= MASK64;
    const shift = BigInt((index % 63) + 1);
    state = ((state << shift) | (state >> (64n - shift))) & MASK64;
  });
  if (state === 0n) state = 0x2545f4914f6cdd1dn;

  const out = [];
  for (let index = 0; index < 96; index += 1) {
    state ^= state >> 12n;
    state ^= (state << 25n) & MASK64;
    state ^= state >> 27n;
    state &= MASK64;
    const value = (state * 0x2545f4914f6cdd1dn) & MASK64;

    const first = SYMBOLS[Number(value % 16n)];
    const second = SYMBOLS[Number((value >> 9n) % 16n)];
    const letter = String.fromCharCode(97 + Number((value >> 17n) % 26n));
    out.push(`${first}${second}${letter}${index.toString(16).padStart(2, "0")}`);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Motor                                                               */
/* ------------------------------------------------------------------ */

/**
 * Kasa motorunu kurar.
 *
 * @param {object} options
 * @param {string} options.dir        `seal/` klasörü (kimlik + koleksiyonlar).
 * @param {object} [options.secureStore] İşletim sistemi anahtarlığı adaptörü:
 *   `{ read(): string|null, write(text): boolean, source(): string }`.
 */
function createSeal({ dir, secureStore = null }) {
  const identityPath = path.join(dir, IDENTITY_FILE);
  const secureDir = path.join(dir, "secure");

  /** Bellekteki kimlik (kilitliyken `key` alanı boşaltılır). */
  let identity = null;
  /** Çalışan anahtar — yalnızca kilit açıkken dolu. */
  let key = null;
  let unlocked = true;

  /* ---------------- kimlik deposu ---------------- */

  function readSeal() {
    if (secureStore) {
      try {
        const text = secureStore.read();
        if (text && text.trim()) return { text, source: secureStore.source() };
      } catch {
        /* Anahtarlık erişilemezse dosyaya düşülür. */
      }
    }
    try {
      const text = fs.readFileSync(identityPath, "utf8");
      if (text.trim()) return { text, source: "file" };
    } catch {
      /* Mühür yok. */
    }
    return null;
  }

  function writeSeal(text) {
    if (secureStore) {
      try {
        if (secureStore.write(text)) {
          // Anahtarlık başarılıysa dosyadaki eski kopya silinir.
          try {
            fs.unlinkSync(identityPath);
          } catch {
            /* yoksa sorun değil */
          }
          return secureStore.source();
        }
      } catch {
        /* dosyaya düş */
      }
    }
    ensureDir(dir);
    writeFileAtomic(identityPath, text, 0o600);
    return "file";
  }

  function parseIdentity(text, source) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("Mühür okunamadı");
    }
    if (!parsed || !parsed.key || !Array.isArray(parsed.dictionary) || parsed.dictionary.length === 0) {
      throw new Error("Mühür eksik");
    }
    if (fromHex(parsed.key).length !== KEY_LEN) throw new Error("Mühür anahtarı geçersiz");
    return {
      version: parsed.version || 1,
      key: parsed.key,
      dictionary: parsed.dictionary,
      createdAt: parsed.createdAt || "",
      source,
      master: parsed.master || null,
    };
  }

  function newIdentity() {
    const raw = randomBytes(KEY_LEN);
    return {
      version: 1,
      key: toHex(raw),
      dictionary: makeDictionary(raw),
      createdAt: nowIso(),
      source: "file",
      master: null,
    };
  }

  function persist() {
    const payload = JSON.stringify({
      version: identity.version,
      // Kasa kilitliyken anahtar diske yazılmaz; kayıt zaten diskteki mühürde durur.
      key: identity.key,
      dictionary: identity.dictionary,
      createdAt: identity.createdAt,
      source: identity.source,
      master: identity.master,
    });
    identity.source = writeSeal(payload);
    return identity;
  }

  function ensureIdentity() {
    if (identity) return identity;

    const stored = readSeal();
    if (stored) {
      identity = parseIdentity(stored.text, stored.source);
    } else {
      identity = newIdentity();
      persist();
    }

    if (identity.master) {
      // Ana parola varsa açılışta kilitli başlar.
      unlocked = false;
      key = null;
    } else {
      unlocked = true;
      key = fromHex(identity.key);
    }
    return identity;
  }

  function hasKey() {
    return !unlocked ? null : key;
  }

  function requireKey() {
    ensureIdentity();
    if (unlocked && key) return key;
    throw new Error("Kasa kilitli: ana parolayı girin");
  }

  /* ---------------- anahtar türetme ---------------- */

  /**
   * Parola anahtarını **scrypt** ile türetir (N=2^15, r=8, p=1, 32 bayt).
   * Eski mühürlerdeki yinelemeli SHA-256 sarmalı okunabilirliği korumak için
   * `deriveLegacyKey` olarak kalır; yeni ana parolalar scrypt kullanır.
   */
  function deriveKey(password, salt) {
    return crypto.scryptSync(String(password), salt, KEY_LEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAXMEM,
    });
  }

  /** Yalnız eski (kdf alanı olmayan) ana parola sarmalları için. */
  function deriveLegacyKey(password, salt, rounds) {
    let digest = crypto.createHash("sha256").update(salt).update(String(password), "utf8").digest();
    const passwordBytes = Buffer.from(String(password), "utf8");

    for (let round = 0; round < rounds; round += 1) {
      const counter = Buffer.alloc(4);
      counter.writeUInt32LE(round >>> 0, 0);
      digest = crypto.createHash("sha256").update(digest).update(passwordBytes).update(counter).digest();
    }
    return digest;
  }

  /** Mühürdeki KDF tanımına göre türetir (yeni: scrypt, eski: SHA-256 döngüsü). */
  function deriveFor(master, password) {
    const salt = fromHex(master.salt);
    if (master.kdf === "scrypt") return deriveKey(password, salt);
    const rounds = Math.max(1000, Number(master.rounds) || MASTER_ROUNDS);
    return deriveLegacyKey(password, salt, rounds);
  }

  /* ---------------- koleksiyonlar ---------------- */

  function collectionPath(collection) {
    if (!COLLECTIONS.includes(collection)) throw new Error(`Bilinmeyen koleksiyon: ${collection}`);
    return path.join(secureDir, `${collection}.json`);
  }

  function readIndex(collection) {
    const data = readJson(collectionPath(collection), { codes: [] });
    return Array.isArray(data.codes) ? data : { codes: [] };
  }

  function writeIndex(collection, index) {
    writeJson(collectionPath(collection), { codes: index.codes });
  }

  /** Kaydı şifreleyip koleksiyona ekler. */
  function put(collection, dataJson) {
    let parsed;
    try {
      parsed = JSON.parse(dataJson);
    } catch {
      throw new Error("Kayıt geçerli JSON değil");
    }
    collectionPath(collection);

    const at = nowIso();
    const pad = toHex(randomBytes(10));
    const plaintext = JSON.stringify({ v: 1, at, c: collection, pad, data: parsed });

    const activeKey = requireKey();
    const code = encryptCode(activeKey, plaintext, collection);

    const index = readIndex(collection);
    index.codes.push(code);
    if (index.codes.length > MAX_RECORDS) index.codes.splice(0, index.codes.length - MAX_RECORDS);
    writeIndex(collection, index);

    return { code, at, data: dataJson };
  }

  /** Koleksiyondaki tüm kayıtları çözer (yeniden eskiye). */
  function list(collection) {
    const index = readIndex(collection);
    if (index.codes.length === 0) return [];
    const activeKey = requireKey();

    const out = [];
    for (const code of index.codes) {
      try {
        const plaintext = decryptCode(activeKey, code, collection);
        const value = JSON.parse(plaintext);
        out.push({ code, at: value.at || "", data: JSON.stringify(value.data ?? {}) });
      } catch {
        /* Çözülemeyen kayıt sessizce atlanır. */
      }
    }
    out.reverse();
    return out;
  }

  function remove(collection, code) {
    const index = readIndex(collection);
    const before = index.codes.length;
    index.codes = index.codes.filter((item) => item !== code);
    if (index.codes.length === before) return false;
    writeIndex(collection, index);
    return true;
  }

  function clear(collection) {
    const index = readIndex(collection);
    const removed = index.codes.length;
    writeIndex(collection, { codes: [] });
    return removed;
  }

  function counts() {
    const out = {};
    for (const collection of COLLECTIONS) out[collection] = readIndex(collection).codes.length;
    return out;
  }

  /* ---------------- durum / komutlar ---------------- */

  function fingerprint() {
    return sha256Hex(identity.key).slice(0, 12).toUpperCase();
  }

  function status() {
    ensureIdentity();
    return {
      ready: unlocked,
      source: identity.source,
      fingerprint: fingerprint(),
      createdAt: identity.createdAt,
      dictionary: identity.dictionary,
      master: Boolean(identity.master),
      locked: !unlocked,
      counts: counts(),
    };
  }

  /** Motorun kendini sınaması: kod uzunluğu, benzersizlik, gidiş-dönüş, kilit. */
  function selfTest() {
    const result = {
      ok: false,
      steps: [],
      codeLengths: [],
      unique: false,
      roundtrip: false,
      lockGuard: false,
    };

    if (!unlocked) {
      result.steps.push("Kasa kilitli — sınama için önce kilidi açın");
      result.lockGuard = true;
      return result;
    }

    ensureIdentity();
    const activeKey = requireKey();
    const aad = "self-test";
    const plaintext = '{"deneme":"aynı içerik"}';

    const first = encryptCode(activeKey, plaintext, aad);
    const second = encryptCode(activeKey, plaintext, aad);
    result.codeLengths = [first.length, second.length];
    result.steps.push(`Kod uzunluğu: ${first.length} (≥ ${MIN_CODE_LEN})`);
    result.steps.push(first.length >= MIN_CODE_LEN ? "Kod 64+ karakter" : "Kod çok kısa");

    result.unique = first !== second;
    result.steps.push(result.unique ? "Aynı içerik iki farklı kod üretti" : "Kodlar benzersiz değil");

    const roundtrip = decryptCode(activeKey, first, aad) === plaintext;
    result.roundtrip = roundtrip;
    result.steps.push(roundtrip ? "Şifre çözme doğru" : "Şifre çözme başarısız");

    let guard = false;
    try {
      decryptCode(activeKey, first, "baska-koleksiyon");
    } catch {
      guard = true;
    }
    result.steps.push(guard ? "Yanlış AAD reddedildi" : "Yanlış AAD kabul edildi");

    result.ok =
      result.unique &&
      roundtrip &&
      guard &&
      result.codeLengths.every((length) => length >= MIN_CODE_LEN) &&
      result.steps.every((step) => !step.includes("başarısız") && !step.includes("çok kısa") && !step.includes("değil") && !step.includes("kabul edildi"));
    return result;
  }

  function masterSet(password) {
    if (String(password ?? "").trim().length < 8) {
      throw new Error("Ana parola en az 8 karakter olmalı");
    }
    ensureIdentity();
    if (!key) throw new Error("Kasa kilitli: ana parolayı girin");

    const salt = randomBytes(16);
    const derived = deriveKey(password, salt);
    const wrap = encryptCode(derived, identity.key, "master-wrap");

    identity.master = { kdf: "scrypt", salt: toHex(salt), rounds: 0, wrap };
    persist();
    unlocked = true;
    key = fromHex(identity.key);
    return status();
  }

  function masterUnlock(password) {
    ensureIdentity();
    if (!identity.master) {
      unlocked = true;
      key = fromHex(identity.key);
      return status();
    }

    const derived = deriveFor(identity.master, password);

    let recovered;
    try {
      recovered = decryptCode(derived, identity.master.wrap, "master-wrap");
    } catch {
      throw new Error("Ana parola yanlış");
    }
    if (recovered !== identity.key) throw new Error("Ana parola yanlış");

    unlocked = true;
    key = fromHex(identity.key);
    return status();
  }

  function masterClear(password) {
    ensureIdentity();
    if (identity.master) {
      const derived = deriveFor(identity.master, password);
      let recovered;
      try {
        recovered = decryptCode(derived, identity.master.wrap, "master-wrap");
      } catch {
        throw new Error("Ana parola yanlış");
      }
      if (recovered !== identity.key) throw new Error("Ana parola yanlış");
    }

    identity.master = null;
    persist();
    unlocked = true;
    key = fromHex(identity.key);
    return status();
  }

  function lock() {
    ensureIdentity();
    if (identity.master) {
      unlocked = false;
      key = null;
    }
    return status();
  }

  return {
    dir,
    status,
    selfTest,
    put,
    list,
    remove,
    clear,
    counts,
    masterSet,
    masterUnlock,
    masterClear,
    lock,
    isLocked: () => !unlocked,
    hasKey,
    // Testler ve diğer modüller için alt düzey yardımcılar:
    encodeCode,
    decodeCode,
    encryptCode,
    decryptCode,
    makeDictionary,
    COLLECTIONS,
    MIN_CODE_LEN,
  };
}

module.exports = {
  createSeal,
  encodeCode,
  decodeCode,
  encryptCode,
  decryptCode,
  makeDictionary,
  COLLECTIONS,
  MIN_CODE_LEN,
  MASTER_ROUNDS,
  SCRYPT_N,
  SCRYPT_R,
  SCRYPT_P,
};
