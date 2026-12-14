import { FastForward, Music2, Pause, PictureInPicture2, Play, Rewind } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { callCommand, isTauriRuntime } from "../lib/bridge";
import { useOverlayLayer } from "../lib/overlay";
import { cn } from "../lib/utils";

type Capabilities = { play: boolean; pause: boolean; back: boolean; forward: boolean; pip: boolean };
type Media = { id: string; title: string; source: string; playing: boolean; pip: boolean; capabilities: Capabilities };
export function MediaControlsPopover({ openUp }: { openUp: boolean }) {
  const [items, setItems] = useState<Media[]>([]);
  const [localItems, setLocalItems] = useState<Media[]>([]);
  const localRefs = useRef(new Map<string, HTMLMediaElement>());
  const localIds = useRef(new WeakMap<HTMLMediaElement, string>());
  const localPaused = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const allItems = [...localItems, ...items];
  useOverlayLayer("media-controls", open && allItems.length > 0);
  useEffect(() => {
    const poll = () => {
      const next: Media[] = [], refs = new Map<string, HTMLMediaElement>();
      document.querySelectorAll<HTMLMediaElement>("[data-media-player] audio, [data-media-player] video").forEach((element) => {
        let id = localIds.current.get(element);
        if (!id) { id = `local-${Math.random().toString(36).slice(2)}`; localIds.current.set(element, id); }
        const playing = !element.paused && !element.ended && element.readyState > 1;
        if (!playing && !(localPaused.current === id && element.paused)) return;
        refs.set(id, element);
        const pip = element instanceof HTMLVideoElement && document.pictureInPictureEnabled && !element.disablePictureInPicture;
        next.push({ id, title: element.dataset.mediaTitle || "Yerel medya", source: "Yerel dosya", playing, pip, capabilities: { play: true, pause: true, back: true, forward: true, pip } });
      });
      localRefs.current = refs;
      if (localPaused.current && !refs.has(localPaused.current)) localPaused.current = null;
      setLocalItems(next);
    };
    poll(); const timer = window.setInterval(poll, 1000);
    document.addEventListener("play", poll, true); document.addEventListener("pause", poll, true);
    return () => { clearInterval(timer); document.removeEventListener("play", poll, true); document.removeEventListener("pause", poll, true); };
  }, []);
  useEffect(() => {
    const shell = (window as Window & { cracknostuShell?: { kind?: string } }).cracknostuShell;
    if (!isTauriRuntime || shell?.kind !== "electron") return;
    let live = true, busy = false;
    const poll = async () => {
      if (busy) return; busy = true;
      try { const result = await callCommand<Media[]>("media_controls_list"); if (live) setItems(result); } catch { if (live) setItems([]); } finally { busy = false; }
    };
    void poll(); const timer = window.setInterval(() => void poll(), 2000);
    return () => { live = false; clearInterval(timer); };
  }, []);
  useEffect(() => { if (!items.length && !localItems.length) setOpen(false); }, [items.length, localItems.length]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", outside, true); window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("pointerdown", outside, true); window.removeEventListener("keydown", key, true); };
  }, [open]);
  const action = (id: string, command: string) => {
    setError("");
    const local = localRefs.current.get(id);
    if (local) {
      try {
        if (command === "back") local.currentTime = Math.max(0, local.currentTime - 10);
        else if (command === "forward") local.currentTime = Math.min(Number.isFinite(local.duration) ? local.duration : Infinity, local.currentTime + 10);
        else if (command === "toggle") {
          if (local.paused) { localPaused.current = null; void local.play().catch(() => setError("Medya oynatılamadı.")); }
          else { localPaused.current = id; local.pause(); }
        } else if (command === "pip" && local instanceof HTMLVideoElement) {
          void (document.pictureInPictureElement === local ? document.exitPictureInPicture() : local.requestPictureInPicture()).catch(() => setError("Resim içinde resim açılamadı."));
        }
      } catch { setError("Medya denetimi gerçekleştirilemedi."); }
      return;
    }
    void callCommand("media_controls_action", { id, action: command }).then(() => callCommand<Media[]>("media_controls_list")).then(setItems).catch(() => setError("Medya denetimi gerçekleştirilemedi."));
  };
  if (!allItems.length) return null;
  return <div className="relative" ref={ref}>
    <button type="button" aria-label="Medya Kontrol" title="Medya Kontrol" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((value) => !value)} className={cn("grid h-9 w-8 place-items-center rounded-lg text-inkmuted hover:bg-ink/8 hover:text-ink", open && "bg-accent/12 text-accent")}><Music2 size={16} strokeWidth={1.5} /></button>
    {open && <section role="dialog" aria-label="Medya Kontrol" className={cn("absolute right-0 z-50 w-80 max-w-[90vw] rounded-xl bg-panel p-3 shadow-lift ring-1 ring-ink/10", openUp ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]")}>
      <h2 className="mb-2 text-sm font-semibold">Medya Kontrol</h2>
      <div className="max-h-80 overflow-y-auto">{allItems.map((m) => <div key={m.id} className="border-b border-ink/5 py-2 last:border-0"><p className="truncate text-xs font-medium" title={m.title}>{m.title}</p><p className="truncate text-[11px] text-inkmuted">{m.source}</p><div className="mt-2 flex items-center justify-center gap-3">
        {([{ id: "back", label: "10 saniye geri", Icon: Rewind }, { id: "toggle", label: m.playing ? "Duraklat" : "Oynat", Icon: m.playing ? Pause : Play }, { id: "forward", label: "10 saniye ileri", Icon: FastForward }, { id: "pip", label: "Resim içinde resim", Icon: PictureInPicture2 }] as const).map(({ id, label, Icon }) => <button key={id} type="button" aria-label={label} title={label} disabled={id === "toggle" ? !m.capabilities?.[m.playing ? "pause" : "play"] : !m.capabilities?.[id]} onClick={() => action(m.id, id)} className="rounded-lg p-2 text-inkmuted hover:bg-ink/8 hover:text-ink disabled:opacity-30"><Icon size={16} strokeWidth={1.5} /></button>)}
      </div>{!Object.values(m.capabilities || {}).some(Boolean) && <p className="text-center text-[10px] text-inkmuted">Bu sekme ses üretiyor; kontrol desteği bildirmiyor.</p>}</div>)}</div>{error && <p role="alert" className="mt-2 text-xs text-rose-600">{error}</p>}
    </section>}
  </div>;
}
