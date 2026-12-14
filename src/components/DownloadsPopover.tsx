import { Download, FolderOpen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { callCommand, isTauriRuntime, onEvent } from "../lib/bridge";
import { useOverlayLayer } from "../lib/overlay";
import { formatBytes, relativeTime } from "../lib/records";
import { cn } from "../lib/utils";

type DownloadItem = {
  id: string; name: string; size: number; received: number; started: number;
  durationMs: number; status: "progress" | "completed" | "cancelled" | "interrupted"; canReveal: boolean;
};

export function DownloadsPopover({ openUp, onHistory, privateWindow }: { openUp: boolean; onHistory: () => void; privateWindow: boolean }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<DownloadItem[]>([]);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useOverlayLayer("recent-downloads", open);
  useEffect(() => {
    if (!open) return;
    let active = true;
    let revision = 0;
    const refresh = () => {
      const current = ++revision;
      if (!isTauriRuntime || privateWindow) { setItems([]); setError(""); return; }
      const shell = (window as Window & { cracknostuShell?: { kind?: string } }).cracknostuShell;
      if (shell?.kind !== "electron") { setItems([]); setError("Son indirmeler bu kabukta desteklenmiyor. Geçmişi aşağıdan açabilirsiniz."); return; }
      void callCommand<DownloadItem[]>("recent_downloads").then((value) => {
        if (active && current === revision) { setItems(value); setError(""); }
      }).catch(() => { if (active && current === revision) setError("İndirmeler yüklenemedi."); });
    };
    refresh();
    const stop = onEvent("downloads-changed", refresh);
    const close = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", key, true);
    return () => { active = false; stop(); window.removeEventListener("pointerdown", close, true); window.removeEventListener("keydown", key, true); };
  }, [open, privateWindow]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" aria-label="İndirilenler" title="İndirilenler" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((value) => !value)} className={cn("grid h-9 w-8 place-items-center rounded-lg text-inkmuted hover:bg-ink/8 hover:text-ink", open && "bg-accent/12 text-accent")}>
        <Download size={16} strokeWidth={1.5} />
      </button>
      {open && <section role="dialog" aria-label="Son indirilenler" className={cn("absolute right-0 z-50 w-80 max-w-[90vw] rounded-xl bg-panel p-3 shadow-lift ring-1 ring-ink/10", openUp ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]")}>
        <h2 className="mb-2 text-sm font-semibold text-ink">Son indirilenler</h2>
        {error && <p role="alert" className="py-2 text-xs text-inkmuted">{error}</p>}
        {!error && items.length === 0 && <p className="py-2 text-xs text-inkmuted">{privateWindow ? "Özel pencerede indirme geçmişi gösterilmez." : "Henüz indirme yok."}</p>}
        <ul className="max-h-80 overflow-y-auto">
          {items.map((item) => <li key={item.id} className="flex items-center gap-2 border-b border-ink/5 py-2 last:border-0">
            <Download size={15} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
            <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-ink" title={item.name}>{item.name}</p>
              <p className="mt-1 text-[11px] text-inkmuted">{item.status === "progress" ? `${formatBytes(item.received)}${item.size ? ` / ${formatBytes(item.size)}` : ""} · İndiriliyor` : `${formatBytes(item.size || item.received)} · ${item.status === "completed" ? "Tamamlandı" : item.status === "cancelled" ? "İptal edildi" : "Kesildi"}`}{item.durationMs > 0 ? ` · ${Math.max(1, Math.round(item.durationMs / 1000))} sn` : ""}{item.started ? ` · ${relativeTime(new Date(item.started).toISOString())}` : ""}</p>
            </div>
            {item.canReveal && <button type="button" aria-label={`${item.name} klasöründe göster`} title="Klasörde göster" className="rounded p-1.5 text-inkmuted hover:bg-ink/8 hover:text-ink" onClick={() => void callCommand<boolean>("reveal_download", { id: item.id }).then((ok) => { if (!ok) setError("Dosya bulunamadı."); }).catch(() => setError("Klasör açılamadı."))}><FolderOpen size={15} strokeWidth={1.5} /></button>}
          </li>)}
        </ul>
        <button type="button" className="mt-2 w-full rounded-lg px-2 py-2 text-left text-xs font-medium text-accent hover:bg-accent/10" onClick={() => { setOpen(false); onHistory(); }}>Tüm indirme geçmişi</button>
      </section>}
    </div>
  );
}
