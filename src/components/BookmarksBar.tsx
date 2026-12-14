import { Bookmark, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { BookmarkItem } from "../hooks/useBookmarks";
import { hostOf } from "../lib/utils";
import { cn } from "../lib/utils";
import { Favicon } from "./Favicon";

type BookmarksBarProps = {
  items: BookmarkItem[];
  onOpen: (url: string) => void;
  onRemove: (code: string) => void;
  onUpdate: (code: string, patch: { url: string; title: string }) => Promise<boolean> | void;
  onManage: () => void;
  onHide: () => void;
  openUp?: boolean;
};

/**
 * **Kompakt yer imleri çubuğu** — adres çubuğunun hemen altında.
 *
 * Chrome/Brave'deki gibi tek satır: en fazla 28 px yüksekliğinde, yatay
 * kaydırılabilir çipler. Sağ tık → **Düzenle / Sil**; düzenleme küçük bir
 * açılır formda yapılır (tarayıcı `prompt` penceresi yok). Görünürlük
 * `Ctrl+Shift+B` ile değişir ve tercihlerde saklanır.
 */
export function BookmarksBar({ items, onOpen, onRemove, onUpdate, onManage, onHide, openUp = false }: BookmarksBarProps) {
  const [menu, setMenu] = useState<{ code: string; x: number; y: number } | null>(null);
  const [editing, setEditing] = useState<{ code: string; title: string; url: string } | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("pointerdown", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("blur", close);
    };
  }, [menu]);

  useEffect(() => {
    if (!editing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEditing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing]);

  return (
    <div
      data-bookmarks-bar
      data-layer="bookmarks"
      className="relative z-30 flex h-7 min-w-0 items-center gap-1 border-b border-ink/6 px-2.5 pb-1"
    >
      <button
        type="button"
        onClick={onManage}
        title="Tüm yer imleri (kitaplık)"
        aria-label="Yer imleri kitaplığı"
        className="grid h-5 w-5 shrink-0 place-items-center rounded text-inkmuted transition hover:bg-ink/8 hover:text-ink"
      >
        <Bookmark size={12} strokeWidth={1.6} />
      </button>

      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
        {items.length === 0 ? (
          <span className="truncate px-1 text-[calc(9.5px*var(--cn-text))] text-inkmuted/70">
            Yer imleri boş — adres çubuğundaki ☆ ile ekleyin
          </span>
        ) : (
          items.map((item) => (
            <button
              key={item.code}
              type="button"
              data-bookmark={item.code}
              onClick={() => onOpen(item.url)}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ code: item.code, x: event.clientX, y: event.clientY });
              }}
              title={`${item.title} — ${item.url}`}
              className={cn(
                "flex h-5 max-w-[170px] shrink-0 items-center gap-1 rounded px-1.5",
                "text-[calc(10px*var(--cn-text))] text-ink/85 transition hover:bg-ink/8 hover:text-ink",
              )}
            >
              <Favicon url={item.url} size={11} />
              <span className="truncate">{item.title || hostOf(item.url)}</span>
            </button>
          ))
        )}
      </div>

      <button
        type="button"
        onClick={onHide}
        title="Yer imleri çubuğunu gizle (Ctrl+Shift+B)"
        aria-label="Yer imleri çubuğunu gizle"
        className="grid h-5 w-5 shrink-0 place-items-center rounded text-inkmuted/70 transition hover:bg-ink/8 hover:text-ink"
      >
        <X size={11} strokeWidth={1.6} />
      </button>

      {menu && (
        <div
          role="menu"
          data-bookmark-menu
          className="fixed z-[75] w-40 animate-pop overflow-hidden rounded-lg bg-panel p-1 shadow-lift ring-1 ring-ink/10"
          style={{ left: Math.min(menu.x, window.innerWidth - 176), top: Math.min(menu.y, window.innerHeight - 100) }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const item = items.find((entry) => entry.code === menu.code);
              if (item) setEditing({ code: item.code, title: item.title, url: item.url });
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[calc(11px*var(--cn-text))] font-medium text-ink transition hover:bg-accent/10"
          >
            <Pencil size={11} strokeWidth={1.6} />
            Düzenle
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRemove(menu.code);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[calc(11px*var(--cn-text))] font-medium text-rose-600 transition hover:bg-rose-500/10"
          >
            <Trash2 size={11} strokeWidth={1.6} />
            Sil
          </button>
        </div>
      )}

      {editing && (
        <div
          ref={formRef}
          data-bookmark-edit
          className={cn("absolute left-2 right-2 z-[75] max-h-[70vh] overflow-y-auto animate-pop rounded-xl bg-panel p-2.5 shadow-lift ring-1 ring-ink/10", openUp ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]")}
        >
          <div className="flex items-center justify-between pb-1.5">
            <span className="text-[calc(10px*var(--cn-text))] font-semibold uppercase tracking-[0.1em] text-inkmuted/70">
              Yer imini düzenle
            </span>
            <button
              type="button"
              onClick={() => setEditing(null)}
              aria-label="Kapat"
              className="grid h-5 w-5 place-items-center rounded text-inkmuted hover:bg-ink/8 hover:text-ink"
            >
              <X size={11} strokeWidth={1.6} />
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              value={editing.title}
              onChange={(event) => setEditing({ ...editing, title: event.target.value })}
              placeholder="Başlık"
              aria-label="Yer imi başlığı"
              className="h-7 min-w-0 flex-1 rounded-md bg-surface px-2 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-line/70 focus:ring-accent/45"
            />
            <input
              value={editing.url}
              onChange={(event) => setEditing({ ...editing, url: event.target.value })}
              placeholder="https://"
              aria-label="Yer imi adresi"
              className="h-7 min-w-0 flex-[1.4] rounded-md bg-surface px-2 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-line/70 focus:ring-accent/45"
            />
            <button
              type="button"
              onClick={async () => {
                const url = editing.url.trim();
                if (!/^https?:\/\//i.test(url)) return;
                await onUpdate(editing.code, { url, title: editing.title.trim() || hostOf(url) });
                setEditing(null);
              }}
              className="h-7 shrink-0 rounded-md bg-accent px-3 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:brightness-110"
            >
              Kaydet
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
