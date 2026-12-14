import { FileUp, Film, ListMusic, Maximize, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { UniversalConverter } from "./UniversalConverter";
import { LOGO_INK } from "../lib/brand";
import { cn } from "../lib/utils";
import { callCommand, isTauriRuntime } from "../lib/bridge";

type LoopMode = "off" | "all" | "one";
const audioFile = (file: File) => !/^video\//.test(file.type) && (/^audio\//.test(file.type) || /\.(mp3|wav|ogg|flac|aac|m4a|opus|wma|aiff)$/i.test(file.name));
const mediaFile = (file: File) => /^(audio|video)\//.test(file.type) || /\.(mp3|wav|ogg|flac|aac|m4a|opus|wma|aiff|mp4|webm|mkv|mov|avi|m4v|wmv|flv|3gp)$/i.test(file.name);
function formatTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "00:00";
  const seconds = Math.floor(value), hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours}:` : ""}${String(minutes).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
const iconButton = "grid h-10 w-10 shrink-0 place-items-center rounded-full text-white/75 transition hover:bg-white/10 hover:text-white disabled:opacity-30";

/** Local File objects are retained in the playlist; only the active item gets a blob URL. */
export function MediaPlayerPage() {
  const [mode, setMode] = useState<"play" | "convert">("play");
  const [files, setFiles] = useState<File[]>([]);
  const [index, setIndex] = useState(0);
  const [conversionFile, setConversionFile] = useState<File | null>(null);
  const [conversionMedia, setConversionMedia] = useState<{ id: string; name: string; formats: string[] } | null>(null);
  const [error, setError] = useState("");
  const [conversionBusy, setConversionBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [shuffle, setShuffle] = useState(false);
  const [loop, setLoop] = useState<LoopMode>("off");
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const autoPlay = useRef(false);
  const history = useRef<number[]>([]);
  const current = files[index] ?? null;
  const audio = current ? audioFile(current) : false;

  useEffect(() => {
    if (mode !== "play" || !current || !mediaRef.current) return;
    const media = mediaRef.current;
    const url = URL.createObjectURL(current);
    media.src = url;
    media.volume = volume; media.muted = muted; media.playbackRate = speed;
    media.load();
    setTime(0); setDuration(0); setPlaying(false);
    if (autoPlay.current) {
      autoPlay.current = false;
      void media.play().catch(() => setError("Medya oynatılamadı. Oynat düğmesiyle yeniden deneyin."));
    }
    return () => {
      media.pause(); media.removeAttribute("src"); media.load(); URL.revokeObjectURL(url);
    };
    // Volume/rate are applied separately without replacing the current stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, mode, audio]);
  useEffect(() => { if (mediaRef.current) { mediaRef.current.volume = volume; mediaRef.current.muted = muted; } }, [volume, muted, current]);
  useEffect(() => { if (mediaRef.current) mediaRef.current.playbackRate = speed; }, [speed, current]);

  const select = (next: File[]) => {
    if (conversionBusy || next.length === 0) return;
    setError("");
    if (mode === "convert") { setConversionMedia(null); setConversionFile(next[0]); return; }
    const supported = next.filter(mediaFile);
    if (!supported.length) { setError("Desteklenen bir ses veya video dosyası seçin."); return; }
    autoPlay.current = false; history.current = []; setFiles(supported); setIndex(0);
  };
  const chooseFile = async () => {
    if (conversionBusy) return;
    const shell = (window as Window & { cracknostuShell?: { kind?: string } }).cracknostuShell;
    if (mode !== "convert" || !isTauriRuntime || shell?.kind !== "electron") { inputRef.current?.click(); return; }
    try {
      const chosen = await callCommand<{ id?: string; name: string; formats?: string[]; base64?: string } | null>("converter_choose_media");
      if (!chosen) return;
      setError("");
      if (chosen.id && Array.isArray(chosen.formats)) { setConversionFile(null); setConversionMedia({ id: chosen.id, name: chosen.name, formats: chosen.formats }); }
      else if (typeof chosen.base64 === "string") {
        const binary = atob(chosen.base64), bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        setConversionMedia(null); setConversionFile(new File([bytes], chosen.name));
      }
    } catch (error) { setError(error instanceof Error ? error.message : "Dosya seçilemedi."); }
  };
  const drop = (event: DragEvent) => { event.preventDefault(); select(Array.from(event.dataTransfer.files)); };
  const go = (next: number, autoplay = true, remember = true) => {
    if (next < 0 || next >= files.length) return;
    if (next === index) {
      if (mediaRef.current) { mediaRef.current.currentTime = 0; if (autoplay) void mediaRef.current.play().catch(() => setError("Medya oynatılamadı.")); }
      return;
    }
    if (remember) history.current.push(index);
    autoPlay.current = autoplay; setError(""); setIndex(next);
  };
  const next = (ended = false) => {
    if (!files.length) return;
    if (ended && loop === "one") { go(index); return; }
    if (shuffle && files.length > 1) {
      const choice = Math.floor(Math.random() * (files.length - 1));
      go(choice >= index ? choice + 1 : choice); return;
    }
    if (index + 1 < files.length) go(index + 1);
    else if (loop === "all") go(0);
    else if (!ended && mediaRef.current) mediaRef.current.currentTime = 0;
  };
  const previous = () => {
    const last = shuffle ? history.current.pop() : undefined;
    if (last !== undefined) go(last, true, false);
    else if (index > 0) go(index - 1, true, false);
    else if (loop === "all" && files.length > 1) go(files.length - 1, true, false);
    else if (mediaRef.current) mediaRef.current.currentTime = 0;
  };
  const toggle = () => {
    const media = mediaRef.current; if (!media) return;
    if (media.paused) void media.play().catch(() => setError("Medya oynatılamadı."));
    else media.pause();
  };
  const loopLabel = loop === "off" ? "Döngü kapalı" : loop === "all" ? "Tüm liste döngüsü" : "Tek parça döngüsü";
  const mediaProps = {
    "data-media-title": current?.name,
    ref: (node: HTMLMediaElement | null) => { mediaRef.current = node; },
    preload: "metadata" as const,
    onPlay: () => setPlaying(true), onPause: () => setPlaying(false),
    onTimeUpdate: (event: React.SyntheticEvent<HTMLMediaElement>) => setTime(event.currentTarget.currentTime || 0),
    onDurationChange: (event: React.SyntheticEvent<HTMLMediaElement>) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0),
    onEnded: () => { setPlaying(false); next(true); },
    onError: () => setError("Bu medya biçimi veya codec mevcut oynatıcı tarafından desteklenmiyor."),
  };
  return <section data-media-player className="h-full overflow-y-auto bg-content px-4 py-6 text-ink" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center gap-3"><Film size={24} strokeWidth={1.5} /><div><h1 className="text-xl font-semibold">Medya Oynatıcı</h1><p className="text-sm text-inkmuted">Yerel dosyaları cihazınızda açın.</p></div></div>
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Medya araçları">
        {(["play", "convert"] as const).map((item) => <button key={item} type="button" role="tab" disabled={conversionBusy} aria-selected={mode === item} onClick={() => { if (item !== mode) { setMode(item); setConversionFile(null); setConversionMedia(null); setError(""); } }} className={cn("rounded-lg px-3 py-2 text-sm", mode === item ? "bg-accent text-surface" : "bg-ink/5 text-inkmuted")}>{item === "play" ? "Oynat" : "Dönüştür"}</button>)}
      </div>
      <button type="button" disabled={conversionBusy} onClick={() => void chooseFile()} className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-dashed border-ink/25 px-4 py-3 text-left disabled:opacity-50"><FileUp size={20} strokeWidth={1.5} /><span className="flex-1 text-sm">Dosyaları buraya bırakın veya seçin</span></button>
      <input ref={inputRef} disabled={conversionBusy} type="file" multiple={mode === "play"} className="sr-only" accept={mode === "play" ? "audio/*,video/*,.mkv,.avi,.mov,.flac,.aac,.m4a,.opus,.wma,.aiff" : undefined} aria-label="Dosya seç" onChange={(event) => { select(Array.from(event.target.files ?? [])); event.currentTarget.value = ""; }} />
      {mode === "play" && current && <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div ref={screenRef} className="overflow-hidden rounded-2xl bg-[#131b29] text-white shadow-xl ring-1 ring-white/10">
          <div className={cn("flex min-h-[260px] items-center justify-center bg-[#0c1421]", audio && "p-12")}>
            {audio ? <><img src={LOGO_INK} alt="Cracknostu" className="h-48 w-48 rounded-3xl bg-white/90 p-8 object-contain shadow-2xl" /><audio {...mediaProps} /></> : <video {...mediaProps} className="max-h-[60vh] w-full object-contain" />}
          </div>
          <div className="space-y-3 bg-gradient-to-b from-[#202d40] to-[#111925] p-4 sm:p-5">
            <p className="truncate text-sm font-semibold" title={current.name}>{current.name}</p>
            <div className="flex items-center gap-2 text-[11px] tabular-nums text-white/70"><span>{formatTime(time)}</span><input aria-label="Oynatma konumu" type="range" min={0} max={duration || 0} step={0.1} value={Math.min(time, duration || 0)} disabled={!duration} onChange={(event) => { if (mediaRef.current) { mediaRef.current.currentTime = Number(event.target.value); setTime(Number(event.target.value)); } }} className="min-w-0 flex-1 accent-cyan-300" /><span>{formatTime(duration)}</span></div>
            <div className="flex flex-wrap items-center justify-center gap-1">
              <button type="button" aria-label="Karıştır" aria-pressed={shuffle} title="Karıştır" onClick={() => setShuffle(!shuffle)} className={cn(iconButton, shuffle && "text-cyan-300")}><Shuffle size={18} strokeWidth={1.5} /></button>
              <button type="button" aria-label="Önceki parça" onClick={previous} className={iconButton}><SkipBack size={19} strokeWidth={1.5} /></button>
              <button type="button" aria-label={playing ? "Duraklat" : "Oynat"} onClick={toggle} className="grid h-12 w-12 place-items-center rounded-full bg-white text-[#172335] hover:bg-cyan-100">{playing ? <Pause size={20} strokeWidth={1.5} /> : <Play size={20} strokeWidth={1.5} />}</button>
              <button type="button" aria-label="Sonraki parça" onClick={() => next()} className={iconButton}><SkipForward size={19} strokeWidth={1.5} /></button>
              <button type="button" aria-label={loopLabel} title={loopLabel} onClick={() => setLoop(loop === "off" ? "all" : loop === "all" ? "one" : "off")} className={cn(iconButton, loop !== "off" && "text-cyan-300")}>{loop === "one" ? <Repeat1 size={19} strokeWidth={1.5} /> : <Repeat size={19} strokeWidth={1.5} />}</button>
              <div className="ml-2 flex items-center gap-1"><button type="button" aria-label={muted ? "Sesi aç" : "Sessize al"} onClick={() => setMuted(!muted)} className={iconButton}>{muted || volume === 0 ? <VolumeX size={18} strokeWidth={1.5} /> : <Volume2 size={18} strokeWidth={1.5} />}</button><input aria-label="Ses seviyesi" type="range" min={0} max={1} step={0.01} value={muted ? 0 : volume} onChange={(event) => { setVolume(Number(event.target.value)); setMuted(false); }} className="w-20 accent-cyan-300" /></div>
              {!audio && <><label className="ml-2 text-xs text-white/70">Hız <select aria-label="Oynatma hızı" value={speed} onChange={(event) => setSpeed(Number(event.target.value))} className="rounded bg-[#263449] p-1 text-white">{[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => <option key={value} value={value}>{value}x</option>)}</select></label><button type="button" aria-label="Tam ekran" onClick={() => { void screenRef.current?.requestFullscreen?.().catch(() => setError("Tam ekran açılamadı.")); }} className={iconButton}><Maximize size={18} strokeWidth={1.5} /></button></>}
            </div>
          </div>
        </div>
        <aside aria-label="Çalma listesi" className="min-w-0 rounded-2xl bg-ink/5 p-4"><h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><ListMusic size={16} strokeWidth={1.5} /> Çalma listesi <span className="text-xs text-inkmuted">{files.length}</span></h2><ol className="max-h-96 space-y-1 overflow-y-auto">{files.map((item, i) => <li key={`${i}-${item.name}`}><button type="button" aria-current={i === index ? "true" : undefined} onClick={() => go(i)} className={cn("w-full truncate rounded-lg px-3 py-2 text-left text-xs", i === index ? "bg-accent/15 font-semibold text-accent" : "hover:bg-ink/5")}>{i + 1}. {item.name}</button></li>)}</ol></aside>
      </div>}
      {mode === "play" && <p className="text-xs text-inkmuted">Yalnızca seçili parça yerel kaynaktan okunur. Oynatılabilir biçimler cihaz ve codec desteğine bağlıdır.</p>}
      {mode === "convert" && <UniversalConverter file={conversionFile} mediaChoice={conversionMedia} onChooseFile={chooseFile} onBusyChange={setConversionBusy} />}
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    </div>
  </section>;
}
