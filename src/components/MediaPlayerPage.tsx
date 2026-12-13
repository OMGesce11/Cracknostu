import { ArrowLeftRight, FileAudio, FileUp, Film } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { csvToJson, jsonToCsv } from "../lib/tableConvert";
import { cn } from "../lib/utils";

/** A blob URL streams the selected file; no FileReader or ArrayBuffer is used for playback. */
export function MediaPlayerPage() {
  const [mode, setMode] = useState<"play" | "convert">("play");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);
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
    revision.current += 1;
    setFile(next);
    setResult(null);
    setError("");
  };
  const drop = (event: DragEvent) => { event.preventDefault(); select(event.dataTransfer.files[0] ?? null); };
  const convert = async () => {
    if (!file) return;
    const request = revision.current;
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error("Metin dönüştürme sınırı 8 MB.");
      const ext = file.name.toLowerCase().split(".").pop();
      const text = await file.text();
      if (ext !== "json" && ext !== "csv") throw new Error("Şu anda yalnızca JSON ve CSV dönüştürülür.");
      const output = ext === "json" ? jsonToCsv(text) : csvToJson(text);
      if (request !== revision.current) return;
      setResult({ blob: new Blob([output], { type: ext === "json" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8" }), name: file.name.replace(/\.[^.]+$/, "") + (ext === "json" ? ".csv" : ".json") });
      setError("");
    } catch (cause) { if (request === revision.current) setError(cause instanceof Error ? cause.message : "Dönüştürme başarısız."); }
  };
  const download = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const link = document.createElement("a");
    link.href = url; link.download = result.name; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section data-media-player className="h-full overflow-y-auto bg-content px-5 py-6 text-ink">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center gap-3"><Film size={24} strokeWidth={1.5} /><div><h1 className="text-xl font-semibold">Medya Oynatıcı</h1><p className="text-sm text-inkmuted">Yerel dosyaları cihazınızda açın.</p></div></div>
        <div className="flex gap-2" role="tablist" aria-label="Medya araçları">
          {(["play", "convert"] as const).map((item) => <button key={item} type="button" role="tab" aria-selected={mode === item} onClick={() => { setMode(item); select(null); }} className={cn("rounded-lg px-3 py-2 text-sm", mode === item ? "bg-accent text-surface" : "bg-ink/5 text-inkmuted")}>{item === "play" ? "Oynat" : "Dönüştür"}</button>)}
        </div>
        <div onDragOver={(event) => event.preventDefault()} onDrop={drop} className="grid min-h-36 place-items-center rounded-2xl border border-dashed border-ink/25 p-5 text-center">
          <div><FileUp className="mx-auto mb-2" size={22} strokeWidth={1.5} /><p className="text-sm">Dosyayı buraya bırakın veya seçin</p><button type="button" onClick={() => inputRef.current?.click()} className="mt-3 rounded-lg bg-accent/12 px-3 py-2 text-sm font-medium text-accent">Dosya seç</button><input ref={inputRef} type="file" className="sr-only" accept={mode === "play" ? "audio/*,video/*,.mkv,.avi,.mov,.flac,.aac,.m4a" : ".json,.csv,application/json,text/csv"} onChange={(event) => { select(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }} /></div>
        </div>
        {file && <p className="flex items-center gap-2 break-all text-sm"><FileAudio size={15} strokeWidth={1.5} />{file.name}</p>}
        {mode === "play" && file && (audio ? <audio ref={(node) => { mediaRef.current = node; }} controls className="w-full" onError={() => setError("Bu ses biçimi mevcut oynatıcı tarafından desteklenmiyor.")} /> : <video ref={(node) => { mediaRef.current = node; }} controls className="max-h-[55vh] w-full rounded-xl bg-black" onError={() => setError("Bu video biçimi veya codec mevcut oynatıcı tarafından desteklenmiyor.")} />)}
        {mode === "play" && <p className="text-xs text-inkmuted">Dosya belleğe bütünüyle yüklenmeden yerel kaynaktan okunur. Oynatılabilir biçimler işletim sistemi ve codec desteğine bağlıdır.</p>}
        {mode === "convert" && <div className="space-y-3"><p className="text-sm text-inkmuted">Şu anda düz JSON dizisi ile CSV arasında dönüştürme desteklenir. Ses, video, görsel ve PDF dönüştürme henüz kullanılamaz. Güvenilmeyen CSV dosyalarını elektronik tablo programında açarken formüllere dikkat edin.</p><button type="button" disabled={!file} onClick={() => void convert()} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm text-surface disabled:opacity-40"><ArrowLeftRight size={15} strokeWidth={1.5} /> Dönüştür</button>{result && <button type="button" onClick={download} className="ml-2 rounded-lg bg-ink/10 px-3 py-2 text-sm">{result.name} indir</button>}</div>}
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      </div>
    </section>
  );
}
