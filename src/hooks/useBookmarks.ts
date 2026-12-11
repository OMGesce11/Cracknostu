import { useCallback, useEffect, useMemo, useState } from "react";
import { parseData, type BookmarkData } from "../lib/records";
import { sealDelete, sealList, sealPut } from "../lib/seal";

/** Yer imi çubuğunda gösterilen tek kayıt. */
export type BookmarkItem = {
  /** Mühür kaydının tek kullanımlık kodu (`seal_delete` bunu ister). */
  code: string;
  url: string;
  title: string;
  created: string;
};

/**
 * Yer imleri — **aynı** `bookmarks` mühür koleksiyonu.
 *
 * Kitaplık paneli, `Ctrl+D`, adres çubuğundaki ☆ ve kompakt yer imleri
 * çubuğu tek kaynağı paylaşır: AES-256-GCM ile şifreli kayıtlar. Çubuk ve yıldız
 * aynı listeyi okur; bir yerde eklenen/silinen kayıt diğerinde anında görünür.
 *
 * @param ready Mühür hazır ve kilit açık mı? (`seal.ready && !seal.locked`)
 */
export function useBookmarks(ready: boolean) {
  const [items, setItems] = useState<BookmarkItem[]>([]);
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    if (!ready) {
      setItems([]);
      return;
    }
    setLoading(true);
    const records = await sealList("bookmarks");
    const parsed: BookmarkItem[] = [];
    for (const record of records) {
      const data = parseData<BookmarkData>(record.data);
      if (!data?.url) continue;
      parsed.push({
        code: record.code,
        url: data.url,
        title: data.title || data.url,
        created: data.created || "",
      });
    }
    // En yeni kayıt solda.
    parsed.sort((a, b) => String(b.created).localeCompare(String(a.created)));
    setItems(parsed);
    setLoading(false);
  }, [ready]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const add = useCallback(
    async (url: string, title: string) => {
      if (!url) return false;
      const existing = items.find((item) => item.url === url);
      if (existing) return true;
      const saved = await sealPut("bookmarks", {
        url,
        title: title || url,
        created: new Date().toISOString(),
      });
      if (saved) await reload();
      return Boolean(saved);
    },
    [items, reload],
  );

  const remove = useCallback(
    async (code: string) => {
      const removed = await sealDelete("bookmarks", code);
      if (removed) await reload();
      return removed;
    },
    [reload],
  );

  /**
   * Kaydı düzenler. Mühür koleksiyonu **değiştirilemez** kayıtlardan oluşur:
   * yeni veri yeni kodla yazılır, eski kod silinir. Böylece tek bir kod bile
   * iki farklı içeriği göstermez.
   */
  const update = useCallback(
    async (code: string, patch: { url: string; title: string }) => {
      const saved = await sealPut("bookmarks", {
        url: patch.url,
        title: patch.title || patch.url,
        created: new Date().toISOString(),
      });
      if (!saved) return false;
      await sealDelete("bookmarks", code);
      await reload();
      return true;
    },
    [reload],
  );

  const byUrl = useMemo(() => new Map(items.map((item) => [item.url, item])), [items]);

  return { items, loading, reload, add, remove, update, byUrl };
}
