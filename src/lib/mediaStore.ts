/**
 * Ana sayfa arka planı için kalıcı medya deposu.
 *
 * **Masaüstünde** dosya hiç kopyalanmaz: `dialog` ile seçilen yol saklanır ve
 * `<video>` doğrudan `asset://` üzerinden diskten okur (bkz. `desktopMedia`).
 *
 * **Tarayıcı önizlemesinde** (Tauri yok) dosya yolu kullanılamadığı için ham
 * `File/Blob` **IndexedDB**'ye yazılır ve `URL.createObjectURL` ile oynatılır.
 * Base64/DataURL'e **asla** çevrilmez: gömülü metin `localStorage`'ı şişirip
 * uygulamayı donduruyordu.
 *
 * Depolama katmanı enjekte edilebilir (`BlobBackend`); böylece Node testleri
 * gerçek IndexedDB olmadan aynı sözleşmeyi doğrulayabilir.
 */

export type BlobBackend = {
  put(key: string, blob: Blob): Promise<void>;
  get(key: string): Promise<Blob | null>;
  delete(key: string): Promise<void>;
};

import { MAX_BROWSER_MEDIA_BYTES } from "./backgroundMedia.ts";

export const BACKGROUND_KEY = "home-background";

const DB_NAME = "cracknostu";
const DB_VERSION = 1;
const STORE = "media";

/** Test ve geri dönüş için bellek içi depo. */
export function createMemoryBackend(): BlobBackend {
  const map = new Map<string, Blob>();
  return {
    async put(key, blob) {
      map.set(key, blob);
    },
    async get(key) {
      return map.get(key) ?? null;
    },
    async delete(key) {
      map.delete(key);
    },
  };
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB açılamadı"));
  });
}

/** Gerçek IndexedDB tabanlı depo. */
export function createIndexedDbBackend(factory: IDBFactory): BlobBackend {
  const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) => {
    const db = await openDatabase(factory);
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("IndexedDB işlemi başarısız"));
      });
    } finally {
      db.close();
    }
  };

  return {
    async put(key, blob) {
      await run("readwrite", (store) => store.put(blob, key));
    },
    async get(key) {
      const value = await run<Blob | undefined>("readonly", (store) => store.get(key));
      return value ?? null;
    },
    async delete(key) {
      await run("readwrite", (store) => store.delete(key));
    },
  };
}

/** IndexedDB yoksa (ör. kısıtlı ortam) oturumluk bellek deposuna düşer. */
function defaultBackend(): BlobBackend {
  try {
    if (typeof indexedDB !== "undefined") return createIndexedDbBackend(indexedDB);
  } catch {
    /* yoksay */
  }
  return createMemoryBackend();
}

export type BackgroundStore = {
  save(blob: Blob): Promise<void>;
  load(): Promise<Blob | null>;
  clear(): Promise<void>;
};

/** Arka plan deposu; testlerde `backend` verilebilir. */
export function createBackgroundStore(backend: BlobBackend = defaultBackend()): BackgroundStore {
  return {
    async save(blob) {
      if (blob.size === 0) throw new Error("Dosya boş");
      await backend.put(BACKGROUND_KEY, blob);
    },
    async load() {
      try {
        return await backend.get(BACKGROUND_KEY);
      } catch {
        return null;
      }
    },
    async clear() {
      try {
        await backend.delete(BACKGROUND_KEY);
      } catch {
        /* yoksay */
      }
    },
  };
}

export const backgroundStore = createBackgroundStore();

/**
 * Tarayıcı önizlemesi için blob'u okur.
 *
 * Bozuk/eski kayıt (ör. 200 MB'lık bir video ya da yarıda kalmış yazma) varsa
 * depo temizlenir ve `null` döner: açılışta bellek şişmez.
 */
export async function loadWebBackground(): Promise<Blob | null> {
  const blob = await backgroundStore.load();
  if (!blob) return null;
  if (blob.size === 0 || blob.size > MAX_BROWSER_MEDIA_BYTES) {
    await backgroundStore.clear();
    return null;
  }
  return blob;
}

/** Blob'u gösterilebilir bir nesne adresine çevirir (temizleme çağrısı döner). */
export function blobUrl(blob: Blob): { url: string; revoke: () => void } {
  const url = URL.createObjectURL(blob);
  return { url, revoke: () => URL.revokeObjectURL(url) };
}
