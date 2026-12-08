/**
 * Cracknostu Kimliği'nin cihazda saklanması ve dışa/içe aktarılması.
 *
 * Kimlik `localStorage`'da küçük bir JSON olarak durur (anahtar çifti ~300
 * bayt). Sunucu yok; kayıt yalnızca bu cihazda yaşar. Kullanıcı isterse
 * kurtarma anahtarını dosya olarak dışa aktarır ve başka bir cihazda/sitede
 * içe aktarır.
 *
 * Depo erişimi enjekte edilebilir (`StorageLike`) → Node testleriyle
 * doğrulanabilir.
 */

import {
  isCracknostuIdentity,
  looksLikeRecoveryKey,
  normalizeCrkCode,
  parseRecoveryKey,
  type CracknostuIdentity,
} from "./identity.ts";

export const IDENTITY_STORAGE_KEY = "cracknostu.identity.v1";
/** Son kullanılan görünen ad (kimlik oluşturmadan önce). */
export const IDENTITY_LABEL_KEY = "cracknostu.identity.label.v1";

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

/** Tarayıcı/`localStorage` yoksa sessizce `null` dönen güvenli depo. */
export function browserStorage(): StorageLike | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Kayıtlı kimliği okur; bozuksa kaydı siler ve `null` döner. */
export function loadIdentity(storage: StorageLike | null): CracknostuIdentity | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(IDENTITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isCracknostuIdentity(parsed)) {
      storage.removeItem(IDENTITY_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    try {
      storage.removeItem(IDENTITY_STORAGE_KEY);
    } catch {
      /* depo kilitli: yine de devam */
    }
    return null;
  }
}

/** Kimliği kaydeder (üzerine yazar). */
export function saveIdentity(storage: StorageLike | null, identity: CracknostuIdentity): boolean {
  if (!storage) return false;
  try {
    storage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(identity));
    return true;
  } catch {
    return false;
  }
}

/** Kimliği cihazdan siler (özel anahtar da gider). */
export function clearIdentity(storage: StorageLike | null): void {
  try {
    storage?.removeItem(IDENTITY_STORAGE_KEY);
  } catch {
    /* yok sayılır */
  }
}

/** Son kullanılan görünen ad. */
export function loadIdentityLabel(storage: StorageLike | null): string {
  try {
    return (storage?.getItem(IDENTITY_LABEL_KEY) ?? "").trim();
  } catch {
    return "";
  }
}

export function saveIdentityLabel(storage: StorageLike | null, label: string): void {
  try {
    storage?.setItem(IDENTITY_LABEL_KEY, (label ?? "").trim());
  } catch {
    /* yok sayılır */
  }
}

export type ImportResult =
  | { ok: true; identity: CracknostuIdentity }
  | { ok: false; error: string };

/**
 * Metinden kimlik içe aktarır: kurtarma anahtarı (`CRK1.…`) ya da tam dosya
 * metni kabul edilir. Yalnızca **CRK kodu** verilirse içe aktarma yapılamaz
 * (kod açık anahtarın etiketidir, özel anahtarı taşımaz) — bu durumda anlaşılır
 * bir hata döner.
 */
export function importIdentityFromText(
  storage: StorageLike | null,
  text: string,
): ImportResult {
  const raw = (text ?? "").trim();
  if (!raw) return { ok: false, error: "Kurtarma anahtarı boş" };

  const identity = parseRecoveryKey(raw);
  if (!identity) {
    // Yalnızca CRK kodu yapıştırıldıysa: kod açık anahtarın etiketidir,
    // özel anahtarı taşımaz → giriş yapılamaz.
    if (normalizeCrkCode(raw) && !looksLikeRecoveryKey(raw)) {
      return {
        ok: false,
        error: "Bu yalnızca bir kimlik kodu (CRK-…); giriş için kurtarma anahtarı gerekir.",
      };
    }
    if (looksLikeRecoveryKey(raw)) {
      return {
        ok: false,
        error: "Kurtarma anahtarı bozuk ya da eksik. Dosyanın tamamını yapıştırın (CRK1.…).",
      };
    }
    return { ok: false, error: "Kurtarma anahtarı bulunamadı (CRK1.… biçiminde olmalı)" };
  }

  if (!saveIdentity(storage, identity)) {
    return { ok: false, error: "Kimlik bu cihaza kaydedilemedi (depo kilitli)" };
  }
  return { ok: true, identity };
}
