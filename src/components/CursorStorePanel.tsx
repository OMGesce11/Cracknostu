import { Download, RefreshCw, Search, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CURSOR_CATEGORIES, CURSOR_OPTIONS } from "../lib/appearance";
import { LOGO_INK } from "../lib/brand";
import { callCommand, isTauriRuntime, openCursorStore } from "../lib/bridge";
import { cursorBase64, cursorFile, type CursorFrames } from "../lib/cursorFiles";
import { CURSOR_ROLES, CURSOR_ROLE_LABELS, useCursorCatalog, refreshCursorCatalog, validPublicUrl, validCursorData, type CursorRole, type CursorRoles, type CursorAnimations } from "../lib/cursorStore";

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
  const [submissionOpen, setSubmissionOpen] = useState(false);
  const [submission, setSubmission] = useState({ name: "", author: "", category: "Oyun & Pixel-Art", previewUrl: "", downloadUrl: "" });
  const [submitError, setSubmitError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => { refreshCursorCatalog(); }, []);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setSubmitError("");
    const name = submission.name.trim(), author = submission.author.trim();
    if (!name || name.length > 80 || !author || author.length > 80 || !validPublicUrl(submission.previewUrl) || !validPublicUrl(submission.downloadUrl)) {
      setSubmitError("Alanları doldurun; önizleme ve paket bağlantıları geçerli HTTPS adresleri olmalı."); return;
    }
    const id = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 55) || "cursor-package";
    const item = { id, name, author, category: submission.category, preview: submission.previewUrl.trim(), downloadUrl: submission.downloadUrl.trim() };
    const body = `\`\`\`json\n${JSON.stringify([item], null, 2).replace(/`/g, "\\u0060")}\n\`\`\`\n`;
    const target = new URL("https://github.com/OMGesce11/Cracknostu-Cursors/issues/new");
    target.searchParams.set("title", `İmleç paketi: ${name}`); target.searchParams.set("body", body);
    if (isTauriRuntime) { if (!await openCursorStore(target.toString())) setSubmitError("GitHub açılamadı."); }
    else window.open(target.toString(), "_blank", "noopener,noreferrer");
  };
  const [query, setQuery] = useState("");
  const [galleryCategory, setGalleryCategory] = useState("Tümü");
  const [category, setCategory] = useState("Tümü"); const [cards, setCards] = useState<Card[]>([]); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  useEffect(() => () => { revision.current++; }, []);
  const categories = ["Tümü", ...new Set(catalog.map((item) => item.category))];
  async function load(file: File | null, automatic = false) {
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
      } else if (automatic) {
        // Choose conventional names where possible, then use the first cursor
        // as a fallback so the package can be applied without another dialog.
        const roles: CursorRoles = {}, animations: CursorAnimations = {};
        for (const role of CURSOR_ROLES) {
          const patterns: Record<CursorRole, RegExp> = { default: /default|normal|arrow/i, pointer: /pointer|hand|link/i, text: /text|ibeam|i-beam/i, wait: /wait|busy|loading/i, "not-allowed": /not-allowed|unavailable|forbidden/i };
          const card = next.find((item) => patterns[role].test(item.name)) || next[0];
          roles[role] = card.frames[0];
          if (card.frames.length > 1) animations[role] = { frames: card.frames, delays: card.delays };
        }
        const size = Object.values(roles).reduce((sum, item) => sum + item.length, 0) + Object.values(animations).reduce((sum, item) => sum + item.frames.reduce((n, frame) => n + frame.length, 0), 0);
        if (size > 1_500_000) throw new Error("Paket uygulanamayacak kadar büyük.");
        onApply(roles, animations); setMessage("İmleç paketi indirildi ve uygulandı.");
      } else {
        setCards(next);
        setMessage(rejected ? `${rejected} dosya bozuk veya desteklenmiyor; diğerleri gösteriliyor.` : "Kartlarda her imlecin görevini seçin.");
      }
    } catch (error) { if (request === revision.current) setMessage(error instanceof Error ? error.message : "Paket açılamadı."); }
    finally { if (request === revision.current) setBusy(false); }
  }
  async function downloadAndApply(url: string) {
    const request = ++revision.current; setBusy(true); setMessage(""); setCards([]);
    try {
      const result = await callCommand<{ name: string; base64: string }>("cursor_download_package", { url });
      if (request !== revision.current) return;
      const raw = atob(result.base64), bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
      await load(new File([bytes], result.name), true);
    } catch (error) { if (request === revision.current) setMessage(error instanceof Error ? error.message : "Paket indirilemedi."); }
    finally { if (request === revision.current) setBusy(false); }
  }
  async function refreshList() {
    setRefreshing(true);
    const success = await refreshCursorCatalog();
    setRefreshing(false);
    setMessage(success ? "İmleç listesi yenilendi." : "Liste yenilenemedi; mevcut paketler gösteriliyor.");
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
      <button type="button" disabled={refreshing} onClick={() => void refreshList()} className="inline-flex items-center gap-1.5 rounded-lg bg-ink/5 px-3 py-2 text-xs disabled:opacity-50"><RefreshCw size={14} strokeWidth={1.5} /> Listeyi Yenile</button>
      <button type="button" onClick={() => setSubmissionOpen(true)} className="rounded-lg bg-ink/5 px-3 py-2 text-xs">Mağazaya İmleç Yükle</button>
    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent/12 px-3 py-2 text-xs font-medium text-accent"><Upload size={14} strokeWidth={1.5} /> Bilgisayardan Yükle (.zip / .ani / .cur / .png / .svg)<input type="file" aria-label="İmleç paketi yükle" accept=".zip,.cur,.ani,.png,.svg,.gif" className="sr-only" disabled={busy} onChange={(event) => { void load(event.target.files?.[0] ?? null); event.currentTarget.value = ""; }} /></label>
    </header>
    {submissionOpen && <div className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4" onClick={() => setSubmissionOpen(false)}>
      <form role="dialog" aria-modal="true" aria-label="Topluluk İmleç Gönderimi" onSubmit={(event) => void submit(event)} onClick={(event) => event.stopPropagation()} className="w-full max-w-lg space-y-3 rounded-2xl bg-panel p-5 text-ink shadow-xl">
        <h2 className="text-lg font-semibold">Topluluk İmleç Gönderimi</h2>
        <p className="text-xs text-inkmuted">GitHub'da önceden doldurulmuş bir sorun açılır; yayınlanması depo otomasyonuna bağlıdır.</p>
        {([['name', 'Paket Adı'], ['author', 'Yazar Adı'], ['previewUrl', 'Önizleme Görseli Linki'], ['downloadUrl', 'İndirme Linki (.zip / .cur / .ani / .png / .svg)']] as const).map(([key, label]) => <label key={key} className="block text-sm">{label}<input required maxLength={key.includes('Url') ? 2048 : 80} type={key.includes('Url') ? 'url' : 'text'} className="mt-1 w-full rounded-lg bg-ink/5 p-2" value={submission[key]} onChange={(event) => setSubmission((previous) => ({ ...previous, [key]: event.target.value }))} /></label>)}
        <label className="block text-sm">Kategori<select className="mt-1 w-full rounded-lg bg-surface p-2" value={submission.category} onChange={(event) => setSubmission((previous) => ({ ...previous, category: event.target.value }))}>{[...new Set(catalog.map((item) => item.category))].map((item) => <option key={item}>{item}</option>)}</select></label>
        {submitError && <p role="alert" className="text-sm text-rose-600">{submitError}</p>}
        <div className="flex justify-end gap-2"><button type="button" className="rounded-lg bg-ink/5 px-3 py-2 text-sm" onClick={() => setSubmissionOpen(false)}>Vazgeç</button><button type="submit" className="rounded-lg bg-accent px-3 py-2 text-sm text-surface">Mağazaya Gönder</button></div>
      </form>
    </div>}
    {cards.length > 0 && <><div className="grid max-h-80 grid-cols-2 gap-2 overflow-auto sm:grid-cols-3">{cards.map((card, index) => <div key={card.id} className="min-w-0 rounded-lg bg-surface p-2"><div className="flex h-12 items-center justify-center"><Preview card={card} /></div><p className="truncate text-[11px]" title={card.name}>{card.name}</p><label className="mt-1 block text-[10px] text-inkmuted">Bu ne yapacak?<select aria-label={`${card.name} Bu ne yapacak?`} value={card.role} onChange={(e) => setCards((old) => old.map((item, i) => i === index ? { ...item, role: e.target.value as Card["role"] } : item))} className="mt-1 w-full rounded bg-ink/8 p-1 text-ink"><option value="none">Kullanma</option>{CURSOR_ROLES.map((role) => <option key={role} value={role}>{CURSOR_ROLE_LABELS[role]}</option>)}</select></label></div>)}</div><button type="button" className="rounded-lg bg-accent px-3 py-2 text-xs text-surface" onClick={save}>Rolleri kaydet ve uygula</button></>}
    {message && <p role="status" className="text-xs text-inkmuted">{message}</p>}
    <div className="flex flex-wrap gap-2" aria-label="İmleç kategorileri">{categories.map((item) => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)} className={`rounded-full px-4 py-2 text-xs ${category === item ? "bg-accent text-surface" : "bg-ink/5 text-inkmuted"}`}>{item}</button>)}</div>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{catalog.filter((item) => (category === "Tümü" || item.category === category) && `${item.name} ${item.category}`.toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr"))).map((item) => <article key={`${item.community ? "community" : "builtin"}:${item.id}`} className="rounded-2xl border border-ink/10 bg-surface p-5 shadow-sm"><div className="mb-5 grid grid-cols-5 gap-2">{CURSOR_ROLES.map((role) => <div key={role} className="flex min-w-0 flex-col items-center gap-2"><div className="grid h-14 w-full place-items-center rounded-xl bg-ink/5">{item.roles[role] ? <img src={item.roles[role]} alt="" className="h-9 w-9 object-contain" /> : role === "default" && item.previewUrl ? <img src={item.previewUrl} referrerPolicy="no-referrer" alt="" className="h-9 w-9 object-contain" /> : null}</div><span className="truncate text-[9px] text-inkmuted">{CURSOR_ROLE_LABELS[role]}</span></div>)}</div><p className="text-xs text-inkmuted">{item.category}{item.community && <span className="ml-2 rounded-full bg-accent/12 px-2 py-0.5 text-accent">Topluluk</span>}</p><h2 className="mt-1 font-semibold">{item.name}</h2><button type="button" disabled={busy} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-xs font-medium text-surface disabled:opacity-50" onClick={() => { if (item.downloadUrl) { void downloadAndApply(item.downloadUrl); return; } onApply(item.roles); setMessage(`“${item.name}” paketi uygulandı.`); }}><Download size={14} strokeWidth={1.5} /> İndir ve Uygula</button></article>)}</div>
    <section className="border-t border-ink/10 pt-6" data-cursor-gallery><h2 className="mb-3 text-lg font-semibold">Klasik imleçler</h2><div role="group" aria-label="Klasik imleç kategorileri" className="flex flex-wrap gap-2">{CURSOR_CATEGORIES.map((cat) => <button type="button" key={cat} aria-pressed={galleryCategory === cat} onClick={() => setGalleryCategory(cat)} className="rounded-full bg-ink/5 px-3 py-1.5 text-xs">{cat}</button>)}</div><div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">{CURSOR_OPTIONS.filter((item) => galleryCategory === "Tümü" || item.category === galleryCategory).map((item) => <button type="button" data-cursor-id={item.id} key={item.id} onClick={() => { onApplyGallery?.(item.id); setMessage(`“${item.label}” imleci uygulandı.`); }} className="flex flex-col items-center gap-2 rounded-xl bg-surface p-3 text-xs hover:ring-1 hover:ring-accent"><span className="grid h-10 w-10 place-items-center">{item.preview ? <img src={item.preview} alt="" className="max-h-8 max-w-8" /> : <span className="text-inkmuted">{item.label}</span>}</span><span>{item.label}</span></button>)}</div></section>
  </section>;
}
