import { FileAudio, FileUp, Film } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { UniversalConverter } from "./UniversalConverter";
import { cn } from "../lib/utils";

/** A blob URL streams the selected file; no FileReader or ArrayBuffer is used for playback. */
export function MediaPlayerPage() {
  const [mode, setMode] = useState<"play" | "convert">("play");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [conversionBusy, setConversionBusy] = useState(false);
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  useEffect(() => () => { revision.current += 1; }, []);
  const audio = Boolean(file && (/^audio\//.test(file.type) || /\.(mp3|wav|ogg|flac|aac|m4a)$/i.test(file.name)));

  useEffect(() => {
    if (mode !== "play" || !file || !mediaRef.current) return;
    const media = mediaRef.current;
    const url = URL.createObjectURL(file);
    media.src = url;
    media.load();
    return () => {
      media.pause();
      media.removeAttribute("src");
      media.load();
      URL.revokeObjectURL(url);
    };
  }, [file, mode]);

  const select = (next: File | null) => {
    if (conversionBusy) return;
    revision.current += 1;
    setFile(next);
    setError("");
  };
  const drop = (event: DragEvent) => { event.preventDefault(); select(event.dataTransfer.files[0] ?? null); };
  return (
    <section data-media-player className="h-full overflow-y-auto bg-content px-5 py-6 text-ink">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center gap-3"><Film size={24} strokeWidth={1.5} /><div><h1 className="text-xl font-semibold">Medya Oynatıcı</h1><p className="text-sm text-inkmuted">Yerel dosyaları cihazınızda açın.</p></div></div>
        <div className="flex gap-2" role="tablist" aria-label="Medya araçları">
          {(["play", "convert"] as const).map((item) => <button key={item} type="button" role="tab" disabled={conversionBusy} aria-selected={mode === item} onClick={() => { setMode(item); select(null); }} className={cn("rounded-lg px-3 py-2 text-sm", mode === item ? "bg-accent text-surface" : "bg-ink/5 text-inkmuted")}>{item === "play" ? "Oynat" : "Dönüştür"}</button>)}
        </div>
        <div onDragOver={(event) => event.preventDefault()} onDrop={drop} className="grid min-h-36 place-items-center rounded-2xl border border-dashed border-ink/25 p-5 text-center">
          <div><FileUp className="mx-auto mb-2" size={22} strokeWidth={1.5} /><p className="text-sm">Dosyayı buraya bırakın veya seçin</p><button type="button" disabled={conversionBusy} onClick={() => inputRef.current?.click()} className="mt-3 rounded-lg bg-accent/12 px-3 py-2 text-sm font-medium text-accent">Dosya seç</button><input ref={inputRef} disabled={conversionBusy} type="file" className="sr-only" accept={mode === "play" ? "audio/*,video/*,.mkv,.avi,.mov,.flac,.aac,.m4a" : ".json,.csv,.md,.markdown,.txt,.png,.jpg,.jpeg,.webp,.bmp,.ico,application/json,text/csv,image/*"} onChange={(event) => { select(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }} /></div>
        </div>
        {file && <p className="flex items-center gap-2 break-all text-sm"><FileAudio size={15} strokeWidth={1.5} />{file.name}</p>}
        {mode === "play" && file && (audio ? <audio data-media-title={file.name} ref={(node) => { mediaRef.current = node; }} controls className="w-full" onError={() => setError("Bu ses biçimi mevcut oynatıcı tarafından desteklenmiyor.")} /> : <video data-media-title={file.name} ref={(node) => { mediaRef.current = node; }} controls className="max-h-[55vh] w-full rounded-xl bg-black" onError={() => setError("Bu video biçimi veya codec mevcut oynatıcı tarafından desteklenmiyor.")} />)}
        {mode === "play" && <p className="text-xs text-inkmuted">Dosya belleğe bütünüyle yüklenmeden yerel kaynaktan okunur. Oynatılabilir biçimler işletim sistemi ve codec desteğine bağlıdır.</p>}
        {mode === "convert" && <UniversalConverter file={file} onBusyChange={setConversionBusy} />}
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      </div>
    </section>
  );
}
