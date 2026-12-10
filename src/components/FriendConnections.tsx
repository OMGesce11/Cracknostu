import { Mic, MicOff, X } from "lucide-react";
import type { FriendSessionsApi } from "../hooks/useFriendSessions";

/** Teknik sinyal/kod formları yerine yalnızca etkin arkadaş bağlantıları. */
export function FriendConnections({ api }: { api: FriendSessionsApi }) {
  const sessions = api.state.sessions.filter((session) => session.state !== "closed");
  if (!sessions.length) return null;
  const labels = { connecting: "Bağlanıyor…", authenticating: "Kimlik doğrulanıyor…", ready: "Bağlı", closed: "Kapalı", error: "Bağlantı kurulamadı" };
  return <div data-friend-connections className="space-y-1.5 text-[11px]">
    {sessions.map((session) => <div key={session.code} data-friend-session={session.code} className="rounded-xl bg-surface/70 p-2 ring-1 ring-ink/10">
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate font-semibold text-ink">{session.name}</span>
        <span data-friend-session-state={session.state} className="text-inkmuted">{labels[session.state]}</span>
        <button type="button" onClick={() => api.disconnect(session.code)} aria-label={`${session.name} bağlantısını kapat`} className="grid h-6 w-6 place-items-center rounded-md hover:bg-ink/10"><X size={12} /></button>
      </div>
      {session.outgoingInvite && <p className="mt-1 text-inkmuted">{session.outgoingInvite}</p>}
      {session.error && <p role="alert" className="mt-1 text-[#b4232c]">Bağlantı kurulamadı. Arkadaşınızın çevrimiçi olduğundan emin olup yeniden deneyin.</p>}
      {session.room && <div className="mt-1.5 flex items-center gap-2">
        <span data-friend-room className="flex-1 text-accent">2 Kişi · ortak oturum</span>
        <button type="button" data-friend-mic onClick={() => api.toggleVoice(session.code)} title={session.voiceOn ? "Mikrofonu kapat" : "Mikrofonu aç"} className="flex items-center gap-1 rounded-md bg-ink/6 px-1.5 py-1">
          {session.voiceOn ? <Mic size={12} /> : <MicOff size={12} />}{session.voiceOn ? "Açık" : "Ses"}
        </button>
        <button type="button" onClick={() => api.leaveRoom(session.code)} className="rounded-md bg-ink/6 px-1.5 py-1">Odadan çık</button>
      </div>}
    </div>)}
  </div>;
}
