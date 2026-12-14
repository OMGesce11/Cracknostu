import { ArrowLeftRight, FileDown, FolderOpen } from "lucide-react";
import MarkdownIt from "markdown-it";
import { useEffect, useRef, useState } from "react";
import { callCommand, isTauriRuntime, onEvent } from "../lib/bridge";
import { pngToIco, rgbaToBmp } from "../lib/imageEncode";
import { convertData } from "../lib/dataConvert";

type Saved = { name: string; path: string };
type MediaFile = { id: string; name: string; formats: string[] };
const imageInputs = ["png", "jpg", "jpeg", "webp", "bmp", "ico", "svg"];
const dataInputs = ["json", "csv", "xml", "yaml", "yml"];
const optionsFor = (ext: string): string[] => {
  if (!ext) return [];
  if (ext === "zip") return ["extract"];
  const normal = ext === "yml" ? "yaml" : ext === "jpeg" ? "jpg" : ext;
  const targets = imageInputs.includes(ext) ? ["png", "jpg", "webp", "bmp", "ico"] : dataInputs.includes(ext) ? ["json", "csv", "xml", "yaml"] : ["md", "markdown"].includes(ext) ? ["html", "pdf"] : ext === "txt" ? ["pdf", "html"] : ext === "html" || ext === "htm" ? ["pdf", "txt"] : ext === "pdf" ? ["txt", "html"] : [];
  return [...targets.filter((item) => item !== normal), "zip"];
};
function escapeHtml(input: string): string { return input.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function base64(bytes: Uint8Array): string {
  let binary = ""; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(binary);
}
const encodeBlob = (canvas: HTMLCanvasElement, type: string) => new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob && blob.type === type ? resolve(blob) : reject(new Error("Görsel biçimi bu cihazda desteklenmiyor.")), type, 0.92));
async function imageConvert(file: File, format: string): Promise<Uint8Array> {
  if (file.size > 32 * 1024 * 1024) throw new Error("Görsel en fazla 32 MB olabilir.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 16_000_000) throw new Error("Görsel boyutu desteklenmiyor (en fazla 16 megapiksel).");
    const ratio = format === "ico" ? Math.min(1, 256 / img.naturalWidth, 256 / img.naturalHeight) : 1;
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio)); canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Görsel işleyici kullanılamıyor.");
    if (format === "jpg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (format === "bmp") return rgbaToBmp(canvas.width, canvas.height, ctx.getImageData(0, 0, canvas.width, canvas.height).data);
    const mime = format === "jpg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
    const bytes = new Uint8Array(await (await encodeBlob(canvas, mime)).arrayBuffer());
    return format === "ico" ? pngToIco(bytes, canvas.width, canvas.height) : bytes;
  } finally { URL.revokeObjectURL(url); }
}
const button = "inline-flex items-center gap-1.5 rounded-lg bg-ink/8 px-3 py-2 text-sm hover:bg-ink/12 disabled:opacity-40";
export function UniversalConverter({ file, mediaChoice, onChooseFile, onBusyChange }: { file: File | null; mediaChoice: MediaFile | null; onChooseFile: () => void; onBusyChange: (busy: boolean) => void }) {
  const [bitrate, setBitrate] = useState(192);
  const [format, setFormat] = useState(""); const [media, setMedia] = useState<MediaFile | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null); const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null); const [saved, setSaved] = useState<Saved | null>(null); const [error, setError] = useState("");
  const revision = useRef(0); const mediaRef = useRef<MediaFile | null>(null);
  const ext = file?.name.split(".").pop()?.toLowerCase() || "", fileFormats = optionsFor(ext);
  const formats = media?.formats || fileFormats;
  const shell = typeof window !== "undefined" ? (window as Window & { cracknostuShell?: { kind?: string } }).cracknostuShell : undefined;
  const desktop = isTauriRuntime && shell?.kind === "electron";
  useEffect(() => { onBusyChange(busy); }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange(false), [onBusyChange]);
  useEffect(() => { revision.current++; setMedia(null); mediaRef.current = null; setSaved(null); setError(""); setFormat(optionsFor(file?.name.split(".").pop()?.toLowerCase() || "")[0] || ""); }, [file]);
  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void callCommand<boolean>("converter_ffmpeg_status").then((value) => { if (active) setAvailable(value); }).catch(() => { if (active) setAvailable(false); });
    const off = onEvent<{ id: string; percent: number }>("convert-progress", (e) => { if (e.id === mediaRef.current?.id && Number.isFinite(e.percent)) setProgress(e.percent); });
    return () => { active = false; revision.current++; off(); };
  }, [desktop]);
  useEffect(() => {
    if (!mediaChoice) return;
    revision.current++; mediaRef.current = mediaChoice; setMedia(mediaChoice); setFormat(mediaChoice.formats[0] || ""); setSaved(null); setError("");
  }, [mediaChoice]);
  const convert = async () => {
    if ((!file && !media) || !formats.includes(format) || !desktop || busy) return;
    const request = revision.current; setBusy(true); setProgress(null); setSaved(null); setError("");
    try {
      let result: Saved;
      if (media) result = await callCommand<Saved>(format === "zip" ? "converter_zip_selected" : "converter_transcode", { id: media.id, ext: format, bitrate });
      else {
        if (!file) return;
        let bytes: Uint8Array;
        if (format === "zip" || format === "extract") {
          result = await callCommand<Saved>(format === "zip" ? "converter_zip_data" : "converter_extract", { name: file.name, base64: base64(new Uint8Array(await file.arrayBuffer())) });
          if (request === revision.current) setSaved(result);
          return;
        }
        if (imageInputs.includes(ext)) bytes = await imageConvert(file, format);
        else if (ext === "pdf") {
          if (file.size > 32 * 1024 * 1024) throw new Error("PDF en fazla 32 MB olabilir.");
          const { extractPdfText } = await import("../lib/pdfExtract");
          const text = await extractPdfText(new Uint8Array(await file.arrayBuffer()));
          bytes = new TextEncoder().encode(format === "html" ? `<!doctype html><meta charset="utf-8"><pre>${escapeHtml(text)}</pre>` : text);
        } else {
          if (file.size > 8 * 1024 * 1024) throw new Error("Metin dosyası en fazla 8 MB olabilir.");
          const text = await file.text();
          if (request !== revision.current) return;
          if (format === "pdf") {
            const plain = ext === "html" || ext === "htm" ? new DOMParser().parseFromString(text, "text/html").body.textContent || "" : text;
            const html = ext === "txt" || ext === "html" || ext === "htm" ? `<pre>${escapeHtml(plain)}</pre>` : new MarkdownIt({ html: false, linkify: false }).render(text);
            result = await callCommand<Saved>("converter_pdf", { name: file.name, html });
            if (request === revision.current) setSaved(result);
            return;
          }
          const value = dataInputs.includes(ext) ? convertData(text, ext, format) : format === "txt" ? (new DOMParser().parseFromString(text, "text/html").body.textContent || "") : ext === "txt" ? `<!doctype html><meta charset="utf-8"><pre>${escapeHtml(text)}</pre>` : `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"></head><body>${new MarkdownIt({ html: false, linkify: false }).render(text)}</body></html>`;
          bytes = new TextEncoder().encode(value);
        }
        if (request !== revision.current) return;
        result = await callCommand<Saved>("converter_save", { name: file.name, ext: format, base64: base64(bytes) });
      }
      if (request === revision.current) setSaved(result);
    } catch (e) { if (request === revision.current) setError(e instanceof Error ? e.message : "Dönüştürme başarısız."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-3">
    <p className="text-sm text-inkmuted">Dosyalar yalnızca cihazınızda işlenir ve İndirilenler klasörüne kaydedilir. İç içe JSON, tipleri koruyan yol tabanlı CSV ile dönüştürülür; güvenilmeyen CSV formüllerine dikkat edin.</p>
    {!desktop && <p className="text-sm text-inkmuted">Dönüştürme ve İndirilenler klasörüne kayıt Electron masaüstü uygulamasında kullanılabilir.</p>}
    <div className="flex flex-wrap items-center gap-2"><button type="button" className={button} disabled={!desktop || busy} onClick={onChooseFile}><FolderOpen size={15} strokeWidth={1.5} /> Dosya seç</button><button type="button" className={button} disabled={!desktop || busy} onClick={() => { setError(""); void callCommand<Saved | null>("converter_zip_choose").then((result) => { if (result) setSaved(result); }).catch((error) => setError(String(error))); }}>Dosyaları ZIP olarak paketle</button>{(media || file) && <span className="break-all text-sm">{media?.name || file?.name}</span>}</div>
    {media && available === false && <div className="space-y-2 rounded-lg bg-ink/5 p-3 text-sm"><p>ffmpeg bulunamadı. Mevcut ffmpeg dosyasını seçin veya resmî indirme sayfasını açın.</p><div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={() => void callCommand<boolean>("converter_choose_ffmpeg").then(setAvailable).catch((e) => setError(String(e)))}>ffmpeg yolu seç</button><button type="button" className={button} onClick={() => void callCommand("converter_open_ffmpeg").catch((e) => setError(String(e)))}>ffmpeg indir</button></div></div>}
    {(file || media) && !formats.length && <p className="text-sm text-inkmuted">Bu dosya dönüştürülemiyor. Ses ve video dönüştürmek için dosyayı “Dosya seç” ile açın.</p>}
    {formats.length > 0 && <div className="flex flex-wrap items-center gap-2"><label className="text-sm">Hedef biçim <select aria-label="Hedef biçim" value={format} disabled={busy} onChange={(event) => setFormat(event.target.value)} className="ml-2 rounded-lg bg-ink/8 p-2">{formats.map((value) => <option value={value} key={value}>{value === "extract" ? "ZIP çıkar" : value.toUpperCase()}</option>)}</select></label><button type="button" disabled={!desktop || busy || Boolean(media && format !== "zip" && !available)} onClick={() => void convert()} className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm text-surface disabled:opacity-40"><ArrowLeftRight size={15} strokeWidth={1.5} /> Dönüştür</button></div>}
    {media && ["mp3", "ogg", "aac", "m4a", "opus", "wma"].includes(format) && <label className="block text-sm">Ses bit hızı <select aria-label="Ses bit hızı" disabled={busy} value={bitrate} onChange={(event) => setBitrate(Number(event.target.value))} className="ml-2 rounded-lg bg-ink/8 p-2"><option value={128}>128k</option><option value={192}>192k</option><option value={320}>320k</option></select></label>}
    {busy && <div aria-live="polite" className="text-sm text-inkmuted">{progress === null ? "Dönüştürülüyor…" : <><progress max={100} value={progress} /> %{progress}</>}</div>}
    {saved && <p className="flex items-center gap-2 break-all text-sm text-accent"><FileDown size={15} strokeWidth={1.5} /> İndirilenler: {saved.name}</p>}
    {error && <p role="alert" className="break-words text-sm text-rose-600">{error}</p>}
  </div>;
}
