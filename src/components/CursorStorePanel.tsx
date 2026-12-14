import { Download, Search, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CURSOR_CATEGORIES, CURSOR_OPTIONS } from "../lib/appearance";
import { LOGO_INK } from "../lib/brand";
import { callCommand, isTauriRuntime } from "../lib/bridge";
import { cursorBase64, cursorFile, type CursorFrames } from "../lib/cursorFiles";
import { CURSOR_ROLES, CURSOR_ROLE_LABELS, useCursorCatalog, validCursorData, type CursorRole, type CursorRoles, type CursorAnimations } from "../lib/cursorStore";

type Card = CursorFrames & { id: string; name: string; role: CursorRole | "none" };
function Preview({ card }: { card: CursorFrames }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0); if (card.frames.length < 2) return;
    let index = 0, timer: number;
    const next = () => { timer = window.setTimeout(() => { index = (index + 1) % card.frames.length; setFrame(index); next(); }, card.delays[index] || 100); };
    next(); return () => clearTimeout(timer);
  }, [card]);
  return <img alt="" src={card.frames[frame]} className="h-10 w-10 object-contain" />;
}
export function CursorStorePanel({ onApply, onApplySingle, onApplyGallery }: { onApply: (roles: CursorRoles, animations?: CursorAnimations) => void; onApplySingle: (cursor: CursorFrames, name: string) => void; onApplyGallery?: (id: string) => void }) {
  const catalog = useCursorCatalog();
  const [query, setQuery] = useState("");
  const [galleryCategory, setGalleryCategory] = useState("Tümü");
  const [category, setCategory] = useState("Tümü"); const [cards, setCards] = useState<Card[]>([]); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  useEffect(() => () => { revision.current++; }, []);
  const categories = ["Tümü", ...new Set(catalog.map((item) => item.category))];
  async function load(file: File | null) {
    if (!file) return;
    const request = ++revision.current;
    setBusy(true); setCards([]); setMessage("");
    try {
      if (file.size > 8_000_000) throw new Error("Paket en fazla 8 MB olabilir.");
      const data = cursorBase64(new Uint8Array(await file.arrayBuffer()));
      const isZip = /\.zip$/i.test(file.name);
      if (!isZip && file.size > 600_000) throw new Error("İmleç en fazla 600 KB olabilir.");
      const shell = (window as Window & { cracknostuShell?: { kind?: string } }).cracknostuShell;
      if (isZip && (!isTauriRuntime || shell?.kind !== "electron")) throw new Error("ZIP paketleri Electron masaüstü uygulamasında açılır.");
      const files = isZip ? await callCommand<{ name: string; base64: string }[]>("cursor_unpack_zip", { base64: data }) : [{ name: file.name, base64: data }];
      if (request !== revision.current) return;
      let rejected = 0;
      const next: Card[] = [];
      for (const [index, item] of files.entries()) {
        try { const frames = cursorFile(item.name, item.base64); if (!frames.frames.every(validCursorData)) throw new Error("İmleç çok büyük"); next.push({ id: `${index}-${item.name}`, name: item.name, ...frames, role: "none" }); }
        catch { rejected++; }
      }
      if (!next.length) throw new Error("Paket içinde okunabilen bir imleç bulunamadı.");
      // The archive's extracted cursor count, not the number of successfully decoded
      // cards, decides whether roles must be assigned.
      if (!isZip || files.length === 1) {
        const cursor = next[0];
        const size = cursor.frames[0].length + (cursor.frames.length > 1 ? cursor.frames.reduce((sum, frame) => sum + frame.length, 0) : 0);
        if (size > 1_500_000) throw new Error("İmleç animasyonu çok büyük; daha küçük bir dosya seçin.");
        onApplySingle({ frames: cursor.frames, delays: cursor.delays }, cursor.name);
        setMessage(`“${cursor.name}” tüm imleç durumlarına uygulandı.`);
      } else {
        setCards(next);
        setMessage(rejected ? `${rejected} dosya bozuk veya desteklenmiyor; diğerleri gösteriliyor.` : "Kartlarda her imlecin görevini seçin.");
      }
    } catch (error) { if (request === revision.current) setMessage(error instanceof Error ? error.message : "Paket açılamadı."); }
    finally { if (request === revision.current) setBusy(false); }
  }
  function save() {
    const roles: CursorRoles = {};
    const animations: CursorAnimations = {};
    for (const card of cards) {
      if (card.role === "none") continue;
      if (roles[card.role]) { setMessage(`“${CURSOR_ROLE_LABELS[card.role]}” için yalnızca bir imleç seçin.`); return; }
      roles[card.role] = card.frames[0];
      if (card.frames.length > 1) animations[card.role] = { frames: card.frames, delays: card.delays };
    }
    if (!Object.keys(roles).length) { setMessage("Önce en az bir görev seçin."); return; }
    if (Object.values(roles).reduce((total, value) => total + value.length, 0) + Object.values(animations).reduce((total, item) => total + item.frames.reduce((sum, frame) => sum + frame.length, 0), 0) > 1_500_000) { setMessage("Seçilen imleçler birlikte çok büyük; daha küçük dosyalar seçin."); return; }
    onApply(roles, animations); setMessage("İmleç görevleri kaydedildi; ANI kareleri etkin sayfada oynatılır.");
  }
  return <section data-cursor-store className="min-h-full space-y-6 bg-panel p-5 text-ink sm:p-8">
    <header className="flex flex-wrap items-center gap-3 border-b border-ink/10 pb-5">
      <img src={LOGO_INK} alt="" className="h-9 w-9 object-contain" />
      <h1 className="text-lg font-semibold">İmleç Mağazası</h1>
      <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-xl bg-ink/5 px-3 py-2"><Search size={16} strokeWidth={1.5} /><input className="w-full bg-transparent text-sm outline-none" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="İmleç paketi ara" aria-label="İmleç paketi ara" /></label>
      <button type="button" disabled title="Topluluk gönderim altyapısı henüz hazır değil" className="rounded-lg bg-ink/5 px-3 py-2 text-xs opacity-50">Mağazaya İmleç Yükle (Yakında)</button>
    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent/12 px-3 py-2 text-xs font-medium text-accent"><Upload size={14} strokeWidth={1.5} /> Bilgisayardan Yükle (.zip / .ani / .cur / .png / .svg)<input type="file" aria-label="İmleç paketi yükle" accept=".zip,.cur,.ani,.png,.svg,.gif" className="sr-only" disabled={busy} onChange={(event) => { void load(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }} /></label>
    </header>
    {cards.length > 0 && <><div className="grid max-h-80 grid-cols-2 gap-2 overflow-auto sm:grid-cols-3">{cards.map((card, index) => <div key={card.id} className="min-w-0 rounded-lg bg-surface p-2"><div className="flex h-12 items-center justify-center"><Preview card={card} /></div><p className="truncate text-[11px]" title={card.name}>{card.name}</p><label className="mt-1 block text-[10px] text-inkmuted">Bu ne yapacak?<select aria-label={`${card.name} Bu ne yapacak?`} value={card.role} onChange={(e) => setCards((old) => old.map((item, i) => i === index ? { ...item, role: e.target.value as Card["role"] } : item))} className="mt-1 w-full rounded bg-ink/8 p-1 text-ink"><option value="none">Kullanma</option>{CURSOR_ROLES.map((role) => <option key={role} value={role}>{CURSOR_ROLE_LABELS[role]}</option>)}</select></label></div>)}</div><button type="button" className="rounded-lg bg-accent px-3 py-2 text-xs text-surface" onClick={save}>Rolleri kaydet ve uygula</button></>}
    {message && <p role="status" className="text-xs text-inkmuted">{message}</p>}
    <div className="flex flex-wrap gap-2" aria-label="İmleç kategorileri">{categories.map((item) => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)} className={`rounded-full px-4 py-2 text-xs ${category === item ? "bg-accent text-surface" : "bg-ink/5 text-inkmuted"}`}>{item}</button>)}</div>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{catalog.filter((item) => (category === "Tümü" || item.category === category) && `${item.name} ${item.category}`.toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr"))).map((item) => <article key={item.id} className="rounded-2xl border border-ink/10 bg-surface p-5 shadow-sm"><div className="mb-5 grid grid-cols-5 gap-2">{CURSOR_ROLES.map((role) => <div key={role} className="flex min-w-0 flex-col items-center gap-2"><div className="grid h-14 w-full place-items-center rounded-xl bg-ink/5">{item.roles[role] && <img src={item.roles[role]} alt="" className="h-9 w-9 object-contain" />}</div><span className="truncate text-[9px] text-inkmuted">{CURSOR_ROLE_LABELS[role]}</span></div>)}</div><p className="text-xs text-inkmuted">{item.category}</p><h2 className="mt-1 font-semibold">{item.name}</h2><button type="button" disabled={busy} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-medium text-surface disabled:opacity-50" onClick={() => { onApply(item.roles); setMessage(`“${item.name}” paketi uygulandı.`); }}><Download size={14} strokeWidth={1.5} /> İndir ve Uygula</button></article>)}</div>
    <section className="border-t border-ink/10 pt-6" data-cursor-gallery><h2 className="mb-3 text-lg font-semibold">Klasik imleçler</h2><div role="group" aria-label="Klasik imleç kategorileri" className="flex flex-wrap gap-2">{CURSOR_CATEGORIES.map((cat) => <button type="button" key={cat} aria-pressed={galleryCategory === cat} onClick={() => setGalleryCategory(cat)} className="rounded-full bg-ink/5 px-3 py-1.5 text-xs">{cat}</button>)}</div><div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">{CURSOR_OPTIONS.filter((item) => galleryCategory === "Tümü" || item.category === galleryCategory).map((item) => <button type="button" data-cursor-id={item.id} key={item.id} onClick={() => { onApplyGallery?.(item.id); setMessage(`“${item.label}” imleci uygulandı.`); }} className="flex flex-col items-center gap-2 rounded-xl bg-surface p-3 text-xs hover:ring-1 hover:ring-accent"><span className="grid h-10 w-10 place-items-center">{item.preview ? <img src={item.preview} alt="" className="max-h-8 max-w-8" /> : <span className="text-inkmuted">{item.label}</span>}</span><span>{item.label}</span></button>)}</div></section>
  </section>;
}
