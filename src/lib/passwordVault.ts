/**
 * Cihaza Özgü Gizli Dil Şifre Kasası (AES-256-GCM).
 *
 * Şifreler tarayıcı/uygulama içinde Web Crypto API (AES-GCM 256-bit) ile
 * şifrelenerek saklanır; Ayarlar → Şifreler altında listelenir ve sonraki
 * girişlerde otomatik doldurma için sunulur.
 */

export type SavedCredential = {
  id: string;
  origin: string;
  username: string;
  /** AES-256-GCM ile şifrelenmiş base64 veri (iv + ciphertext). */
  encryptedPassword: string;
  createdAt: number;
};

const VAULT_STORAGE_KEY = "cracknostu.passwords.v1";
const DEVICE_KEY_STORAGE = "cracknostu.passwords.deviceKey.v1";

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function getDeviceAesKey(): Promise<CryptoKey> {
  let rawKeyB64 = "";
  try {
    rawKeyB64 = window.localStorage.getItem(DEVICE_KEY_STORAGE) ?? "";
  } catch {
    rawKeyB64 = "";
  }
  let rawBytes: Uint8Array;
  if (rawKeyB64) {
    rawBytes = fromBase64(rawKeyB64);
  } else {
    rawBytes = crypto.getRandomValues(new Uint8Array(32));
    try {
      window.localStorage.setItem(DEVICE_KEY_STORAGE, toBase64(rawBytes));
    } catch {
      /* ignore */
    }
  }
  return crypto.subtle.importKey(
    "raw",
    rawBytes.buffer as ArrayBuffer,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptPassword(plain: string): Promise<string> {
  const key = await getDeviceAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plain);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded,
  );
  const combined = new Uint8Array(iv.length + cipher.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipher), iv.length);
  return toBase64(combined);
}

export async function decryptPassword(payload: string): Promise<string> {
  const key = await getDeviceAesKey();
  const combined = fromBase64(payload);
  const iv = combined.slice(0, 12);
  const cipher = combined.slice(12);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    cipher,
  );
  return new TextDecoder().decode(plain);
}

export function loadSavedCredentials(): SavedCredential[] {
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCredential(
  origin: string,
  username: string,
  plainPassword: string,
): Promise<SavedCredential[]> {
  const encryptedPassword = await encryptPassword(plainPassword);
  const list = loadSavedCredentials().filter(
    (item) => !(item.origin === origin && item.username === username),
  );
  const next: SavedCredential[] = [
    {
      id: `pw-${Date.now().toString(36)}`,
      origin,
      username,
      encryptedPassword,
      createdAt: Date.now(),
    },
    ...list,
  ];
  try {
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function deleteCredential(id: string): SavedCredential[] {
  const next = loadSavedCredentials().filter((item) => item.id !== id);
  try {
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}
