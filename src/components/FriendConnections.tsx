import { Copy, Mic, MicOff, X } from "lucide-react";
import { useState } from "react";
import type { FriendSessionsApi } from "../hooks/useFriendSessions";
import { copyText } from "../lib/clipboard";
import { decodeFriendCode } from "../lib/friendRtc";

/** Arkadaş bağlantıları: mevcut oda arayüzünden ve izinlerinden bağımsızdır. */
export function FriendConnections({ api }: { api: FriendSessionsApi }) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const labels = { connecting: "Bağlanıyor…", authenticating: "Kimlik doğrulanıyor…", ready: "Bağlı ✓", closed: "Kapalı", error: "Bağlantı hatası" };
  return <section data-friend-connections className="rounded-xl bg-surface/70 p-2.5 ring-1 ring-ink/10 text-[11px]">
    <p data-friend-signal className="text-inkmuted" role="status">
      {api.state.signal === "ready" ? "Otomatik arkadaş eşleşmesi hazır" : api.state.signal === "connecting" ? "Arkadaş sinyaline bağlanıyor…" : api.state.signal === "taken" ? "Kimlik başka pencerede açık; bu pencerede kodla bağlanabilirsiniz." : "Sinyal erişilemiyor; Doğrudan Bağlantı Kodu kullanabilirsiniz."}
    </p>
    {api.state.sessions.map((session) => <div key={session.code} data-friend-session={session.code} className="mt-2 rounded-lg bg-panel/80 p-2 ring-1 ring-ink/10">
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate font-semibold text-ink">{session.name}</span>
        <span data-friend-session-state={session.state} className={session.state === "ready" ? "text-accent" : "text-inkmuted"}>{labels[session.state]}</span>
        <button type="button" onClick={() => api.disconnect(session.code)} title="Arkadaş bağlantısını kapat" aria-label={`${session.name} bağlantısını kapat`} className="grid h-6 w-6 place-items-center rounded-md hover:bg-ink/10"><X size={12} /></button>
      </div>
      {session.outgoingInvite && <p className="mt-1 text-inkmuted">{session.outgoingInvite}</p>}
      {session.error && <p role="alert" className="mt-1 text-[#b4232c]">{session.error}</p>}
      {session.room && <div className="mt-1.5 flex items-center gap-2">
        <span data-friend-room className="flex-1 text-accent">2 Kişi · imleçler açık</span>
        <button type="button" data-friend-mic onClick={() => api.toggleVoice(session.code)} title={session.voiceOn ? "Mikrofonu kapat" : "Mikrofonu aç"} className="flex items-center gap-1 rounded-md bg-ink/6 px-1.5 py-1">
          {session.voiceOn ? <Mic size={12} /> : <MicOff size={12} />}{session.voiceOn ? "Açık" : "Ses"}
        </button>
        <button type="button" onClick={() => api.leaveRoom(session.code)} className="rounded-md bg-ink/6 px-1.5 py-1">Odadan çık</button>
      </div>}
      {session.state !== "ready" && !session.fallback && <button type="button" onClick={() => api.showFallback(session.code)} className="mt-1.5 text-accent underline">Doğrudan Bağlantı Kodu (Offer/Answer)</button>}
      {session.fallback && session.manualCode && <div className="mt-2">
        <p className="text-inkmuted">{decodeFriendCode(session.manualCode)?.kind === "offer" ? "1. Teklifi arkadaşınıza iletin. 2. Gelen yanıtı aşağıya yapıştırın." : "Yanıtı teklifin sahibine iletin; tekrar teklif üretmeyin."}</p>
        <textarea readOnly value={session.manualCode} aria-label={`${session.name} doğrudan bağlantı kodu`} className="mt-1 h-12 w-full resize-none rounded-md bg-ink/5 p-1 font-mono text-[9px] outline-none" onFocus={(event) => event.currentTarget.select()} />
        <button type="button" data-friend-copy-code onClick={async () => setCopied(await copyText(session.manualCode) ? "Kod kopyalandı" : "Kopyalanamadı — metni seçin")} className="mt-1 flex w-full items-center justify-center gap-1 rounded-lg bg-accent/15 py-1.5 font-semibold text-accent"><Copy size={11} />Doğrudan Bağlantı Kodunu kopyala</button>
      </div>}
    </div>)}
    <form className="mt-2" onSubmit={async (event) => {
      event.preventDefault(); setBusy(true);
      try { if (await api.applyCode(input)) setInput(""); } finally { setBusy(false); }
    }}>
      <textarea data-friend-code-input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Arkadaşın Offer/Answer kodunu buraya yapıştırın" aria-label="Arkadaş Doğrudan Bağlantı Kodu" className="h-12 w-full resize-none rounded-lg bg-ink/5 p-2 text-[10px] text-ink outline-none focus:ring-1 focus:ring-accent/40" />
      <button type="submit" data-friend-apply-code disabled={busy || !input.trim()} className="mt-1 w-full rounded-lg bg-accent/12 py-1.5 font-semibold text-accent disabled:opacity-50">{busy ? "Kod işleniyor…" : "Kodu uygula"}</button>
    </form>
    {copied && <p className="mt-1 text-accent" role="status">{copied}</p>}
    <p className="mt-1.5 text-[9px] leading-snug text-inkmuted">Google STUN ağ adreslerini bulur; dosya/ses taşımaz. Her ağda bağlantı garantisi yoktur; simetrik NAT veya UDP engelinde TURN gerekebilir.</p>
  </section>;
}
