/**
 * Sunucusuz **Cracknostu Kimliği**.
 *
 * Hiçbir e-posta, sunucu, veritabanı yok: kimlik tamamen kullanıcının
 * cihazında, Web Crypto API'siyle üretilir.
 *
 *  • **Anahtar çifti:** ECDSA P-256 (sign/verify). Özel anahtar cihazdan
 *    çıkmaz; paylaşılan tek şey **açık anahtar**tır.
 *  • **CRK kodu:** açık anahtarın SHA-256 özetinden türetilen, elle
 *    yazılabilir kısa kod → `CRK-XXXX-XXXX`. Aynı anahtar çifti her zaman aynı
 *    kodu üretir (deterministik), bu yüzden kurtarma anahtarıyla geri yüklenen
 *    kimlik aynı kodu taşır.
 *  • **Kurtarma anahtarı:** özel anahtarı içeren tek satırlık metin
 *    (`CRK1.<gövde>.<sağlama>`); dosya olarak dışa aktarılır, başka cihaza ya
 *    da `cracknostu.pages.dev` sitesine yapıştırılarak aynı kimlik geri gelir.
 *  • **İmza:** kimlik sahibi, ortak oturum el sıkışmasında kendi kodunu bu
 *    anahtarla imzalar; karşı taraf `verifySignature` ile doğrular.
 *
 * Dosya saf tutulur (DOM yok, `crypto.subtle` dışında bağımlılık yok) → Node
 * testleriyle gerçek ECDSA işlemleri üzerinden doğrulanabilir.
 */

/* ------------------------------------------------------------------ *
 * Sabitler
 * ------------------------------------------------------------------ */

/** Kod öneki. */
export const CRK_PREFIX = "CRK";
/** Kurtarma anahtarı sürüm öneki. */
export const RECOVERY_PREFIX = "CRK1";

/**
 * Kod alfabesi: 0/O, 1/I/L gibi karışan karakterler yok (32 karakter = 5 bit).
 * Ekrandan okuyup yazan arkadaşlar için seçildi.
 */
export const CRK_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** Koddaki bilgi karakteri sayısı (iki blok × 4). */
export const CRK_CODE_LENGTH = 8;

/** Kurtarma anahtarındaki sağlama karakteri sayısı. */
export const RECOVERY_CHECKSUM = 4;

/** CRK kodu kalıbı: `CRK-XXXX-XXXX`. */
export const CRK_CODE_PATTERN = /^CRK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;

/** Kurtarma anahtarı kalıbı (tek satır, boşluk yok). */
const RECOVERY_PATTERN = /CRK1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{4})/;

/* ------------------------------------------------------------------ *
 * Tipler
 * ------------------------------------------------------------------ */

/** ECDSA P-256 açık anahtarı (JWK). */
export type IdentityPublicKey = {
  kty: "EC";
  crv: "P-256";
  x: string;
  y: string;
};

/** ECDSA P-256 özel anahtarı (JWK) — **asla** paylaşılmaz. */
export type IdentityPrivateKey = IdentityPublicKey & { d: string };

export type CracknostuIdentity = {
  /** Herkese açık kısa kimlik kodu: `CRK-XXXX-XXXX`. */
  code: string;
  /** Oluşturma zamanı (ms). */
  createdAt: number;
  /** Kullanıcının verdiği ad (boşsa "Gezgin"). */
  label: string;
  publicJwk: IdentityPublicKey;
  privateJwk: IdentityPrivateKey;
};

/* ------------------------------------------------------------------ *
 * Kodlama yardımcıları
 * ------------------------------------------------------------------ */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function cryptoApi(): Crypto {
  const api = (globalThis as { crypto?: Crypto }).crypto;
  if (!api?.subtle) throw new Error("Web Crypto API bulunamadı (güvenli bağlam gerekir)");
  return api;
}

/** Rastgele bayt dizisi. */
export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  cryptoApi().getRandomValues(bytes);
  return bytes;
}

/** Node'da `btoa`/`atob` yoksa kullanılacak en küçük Buffer köprüsü. */
type NodeBufferLike = {
  from(input: string, encoding?: string): { toString(encoding: string): string; [index: number]: number; length: number };
  from(input: Uint8Array): { toString(encoding: string): string; [index: number]: number; length: number };
};

function nodeBuffer(): NodeBufferLike | null {
  const buffer = (globalThis as { Buffer?: NodeBufferLike }).Buffer;
  return buffer ?? null;
}

/** Baytları base64url metnine çevirir (`+/=` yok). */
export function toBase64Url(bytes: Uint8Array): string {
  let base64: string;
  if (typeof btoa === "function") {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    base64 = btoa(binary);
  } else {
    const buffer = nodeBuffer();
    if (!buffer) throw new Error("base64 kodlayıcı bulunamadı");
    base64 = buffer.from(bytes).toString("base64");
  }
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/** base64url metnini baytlara çevirir. */
export function fromBase64Url(text: string): Uint8Array {
  const clean = (text ?? "").trim().replace(/-/g, "+").replace(/_/g, "/");
  const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
  if (typeof atob === "function") {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }
  const buffer = nodeBuffer();
  if (!buffer) throw new Error("base64 çözücü bulunamadı");
  const binary = buffer.from(padded, "base64").toString("binary");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** SHA-256 özeti. */
export async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const digest = await cryptoApi().subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return new Uint8Array(digest);
}

/** Baytları 5 bitlik alfabe karakterlerine çevirir. */
export function encodeAlphabet(bytes: Uint8Array, length: number): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < length) {
      bits -= 5;
      out += CRK_ALPHABET[(buffer >> bits) & 31];
    }
    if (out.length >= length) break;
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * CRK kodu
 * ------------------------------------------------------------------ */

/** `CRK-XXXX-XXXX` biçiminde mi? */
export function isCrkCode(value: string): boolean {
  return CRK_CODE_PATTERN.test((value ?? "").trim().toUpperCase());
}

/** Kodun okunabilir biçimi (büyük harf, kısa çizgiler korunur). */
export function normalizeCrkCode(value: string): string {
  const raw = (value ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = raw.startsWith(CRK_PREFIX) ? raw.slice(CRK_PREFIX.length) : raw;
  if (body.length !== CRK_CODE_LENGTH) return "";
  return `${CRK_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
}

/**
 * Açık anahtardan kodu türetir.
 *
 * Kod **yalnızca** açık anahtara bağlıdır: aynı anahtar → aynı kod. Böylece
 * kurtarma anahtarıyla geri yüklenen kimlik aynı CRK kodunu taşır.
 */
export function deriveCodeFromJwk(publicJwk: IdentityPublicKey): string {
  const material = `${publicJwk.crv}:${publicJwk.x}:${publicJwk.y}`;
  // Senkron API yok: SHA-256 dijesti asenkron olduğu için imza tabanlı kısa
  // bir özet kullanıyoruz. Determinizm için FNV-1a + karakter dağıtımı yeterli
  // (bu kod güvenlik sırrı değil, kimliğin okunabilir etiketidir).
  const bytes = encoder.encode(material);
  let hash = 0x811c9dc5;
  const pool = new Uint8Array(16);
  for (let round = 0; round < 4; round += 1) {
    for (let index = 0; index < bytes.length; index += 1) {
      hash ^= bytes[index] + round * 131;
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    pool[round * 4] = (hash >>> 24) & 0xff;
    pool[round * 4 + 1] = (hash >>> 16) & 0xff;
    pool[round * 4 + 2] = (hash >>> 8) & 0xff;
    pool[round * 4 + 3] = hash & 0xff;
  }
  const body = encodeAlphabet(pool, CRK_CODE_LENGTH);
  return `${CRK_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
}

/* ------------------------------------------------------------------ *
 * Kimlik üretimi / imza
 * ------------------------------------------------------------------ */

export const IDENTITY_ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN_ALGORITHM = { name: "ECDSA", hash: "SHA-256" } as const;

/** Dosya/arayüz için varsayılan ad. */
export function defaultLabel(code: string): string {
  return `Gezgin ${code.slice(-4)}`;
}

export type CreateIdentityOptions = {
  /** Kullanıcının görünen adı. */
  label?: string;
  /** Oluşturma zamanı (testler için). */
  now?: number;
};

/** Yeni bir kimlik üretir (ECDSA P-256 + CRK kodu). */
export async function createIdentity(options: CreateIdentityOptions = {}): Promise<CracknostuIdentity> {
  const pair = await cryptoApi().subtle.generateKey(IDENTITY_ALGORITHM, true, ["sign", "verify"]);
  const publicJwk = (await cryptoApi().subtle.exportKey("jwk", pair.publicKey)) as IdentityPublicKey;
  const privateJwk = (await cryptoApi().subtle.exportKey("jwk", pair.privateKey)) as IdentityPrivateKey;

  const normalizedPublic: IdentityPublicKey = {
    kty: "EC",
    crv: "P-256",
    x: publicJwk.x,
    y: publicJwk.y,
  };
  const normalizedPrivate: IdentityPrivateKey = {
    ...normalizedPublic,
    d: privateJwk.d,
  };
  const code = deriveCodeFromJwk(normalizedPublic);
  const label = (options.label ?? "").trim() || defaultLabel(code);

  return {
    code,
    label,
    createdAt: options.now ?? Date.now(),
    publicJwk: normalizedPublic,
    privateJwk: normalizedPrivate,
  };
}

/** Kimlik anahtarıyla metni imzalar (base64url). */
export async function signWithIdentity(identity: CracknostuIdentity, message: string): Promise<string> {
  const key = await cryptoApi().subtle.importKey(
    "jwk",
    identity.privateJwk as unknown as JsonWebKey,
    IDENTITY_ALGORITHM,
    false,
    ["sign"],
  );
  const signature = await cryptoApi().subtle.sign(SIGN_ALGORITHM, key, encoder.encode(message));
  return toBase64Url(new Uint8Array(signature));
}

/** Açık anahtarla imzayı doğrular. */
export async function verifySignature(
  publicJwk: IdentityPublicKey,
  message: string,
  signature: string,
): Promise<boolean> {
  try {
    const key = await cryptoApi().subtle.importKey(
      "jwk",
      { kty: publicJwk.kty, crv: publicJwk.crv, x: publicJwk.x, y: publicJwk.y } as JsonWebKey,
      IDENTITY_ALGORITHM,
      false,
      ["verify"],
    );
    return await cryptoApi().subtle.verify(
      SIGN_ALGORITHM,
      key,
      fromBase64Url(signature) as unknown as BufferSource,
      encoder.encode(message),
    );
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * Kurtarma anahtarı (dışa/içe aktarma)
 * ------------------------------------------------------------------ */

type RecoveryBody = {
  v: 1;
  label: string;
  createdAt: number;
  x: string;
  y: string;
  d: string;
};

function recoveryChecksum(body: string): string {
  // Sağlama **güvenlik** amaçlı değil, yazım hatasını yakalamak için.
  let hash = 0x811c9dc5;
  for (let index = 0; index < body.length; index += 1) {
    hash ^= body.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return encodeAlphabet(new Uint8Array([(hash >>> 24) & 0xff, (hash >>> 16) & 0xff, (hash >>> 8) & 0xff, hash & 0xff]), RECOVERY_CHECKSUM);
}

/** Kimliği tek satırlık kurtarma anahtarına çevirir. */
export function exportRecoveryKey(identity: CracknostuIdentity): string {
  const body: RecoveryBody = {
    v: 1,
    label: identity.label,
    createdAt: identity.createdAt,
    x: identity.publicJwk.x,
    y: identity.publicJwk.y,
    d: identity.privateJwk.d,
  };
  const encoded = toBase64Url(encoder.encode(JSON.stringify(body)));
  return `${RECOVERY_PREFIX}.${encoded}.${recoveryChecksum(encoded)}`;
}

/** Kurtarma dosyasının tam metni (başlık + anahtar). */
export const RECOVERY_FILE_HEADER = [
  "# Cracknostu Kimliği — kurtarma anahtarı",
  "# Bu dosyayı kimseyle paylaşmayın: özel anahtarınız burada.",
  "# Başka bir cihazda ya da cracknostu.pages.dev üzerinde 'İçe aktar' ile geri yükleyin.",
  "",
].join("\n");

export function recoveryFileText(identity: CracknostuIdentity): string {
  const code = identity.code;
  return `${RECOVERY_FILE_HEADER}Kimlik: ${code}\nAd: ${identity.label}\nAnahtar: ${exportRecoveryKey(identity)}\n`;
}

/** Dosya adı: `cracknostu-CRK-XXXX-XXXX.crk`. */
export function recoveryFileName(identity: CracknostuIdentity): string {
  return `cracknostu-${identity.code}.crk`;
}

/**
 * Kurtarma anahtarını çözer.
 *
 * Metin içinde `CRK1.…` geçen her yer kabul edilir (dosya başlığı, boşluklar,
 * satır sonları). Bozuk/sağlaması tutmayan anahtar `null` döner.
 */
export function parseRecoveryKey(text: string): CracknostuIdentity | null {
  const match = (text ?? "").match(RECOVERY_PATTERN);
  if (!match) return null;

  const [, encoded, checksum] = match;
  if (recoveryChecksum(encoded) !== checksum.toUpperCase()) return null;

  try {
    const body = JSON.parse(decoder.decode(fromBase64Url(encoded))) as RecoveryBody;
    if (
      !body ||
      body.v !== 1 ||
      typeof body.x !== "string" ||
      typeof body.y !== "string" ||
      typeof body.d !== "string" ||
      !body.x ||
      !body.y ||
      !body.d
    ) {
      return null;
    }

    const publicJwk: IdentityPublicKey = { kty: "EC", crv: "P-256", x: body.x, y: body.y };
    const privateJwk: IdentityPrivateKey = { ...publicJwk, d: body.d };
    const code = deriveCodeFromJwk(publicJwk);

    return {
      code,
      label: typeof body.label === "string" && body.label.trim() ? body.label.trim() : defaultLabel(code),
      createdAt: typeof body.createdAt === "number" ? body.createdAt : Date.now(),
      publicJwk,
      privateJwk,
    };
  } catch {
    return null;
  }
}

/** Girdi bir kurtarma anahtarı mı, yoksa yalnızca CRK kodu mu? */
export function looksLikeRecoveryKey(text: string): boolean {
  return RECOVERY_PATTERN.test((text ?? "").trim());
}

/* ------------------------------------------------------------------ *
 * Doğrulama (depodan gelen kayıtlar için)
 * ------------------------------------------------------------------ */

function isPublicJwk(value: unknown): value is IdentityPublicKey {
  const key = value as Partial<IdentityPublicKey> | null;
  return (
    Boolean(key) &&
    key?.kty === "EC" &&
    key?.crv === "P-256" &&
    typeof key?.x === "string" &&
    typeof key?.y === "string" &&
    key!.x!.length > 20 &&
    key!.y!.length > 20
  );
}

/** Bilinmeyen değer gerçek bir kimlik mi? (depo/URL girdisi) */
export function isCracknostuIdentity(value: unknown): value is CracknostuIdentity {
  const identity = value as Partial<CracknostuIdentity> | null;
  if (!identity) return false;
  if (!isCrkCode(identity.code ?? "")) return false;
  if (!isPublicJwk(identity.publicJwk)) return false;
  const priv = identity.privateJwk as Partial<IdentityPrivateKey> | undefined;
  if (!priv || typeof priv.d !== "string" || priv.d.length < 20) return false;
  if (priv.x !== identity.publicJwk!.x || priv.y !== identity.publicJwk!.y) return false;
  return deriveCodeFromJwk(identity.publicJwk!) === identity.code;
}

/** Kimliğin kısa özeti (arayüzde doğrulama satırı). */
export function identityFingerprint(identity: CracknostuIdentity): string {
  return identity.code.replace(`${CRK_PREFIX}-`, "");
}
