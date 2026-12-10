import { X } from "lucide-react";
import { useEffect } from "react";
import type { FriendSessionsApi } from "../hooks/useFriendSessions";
import { formatBytes, type TransferView } from "../lib/p2pTransfer";
import { useOverlayLayer } from "../lib/overlay";
import { IncomingTransferDialog } from "./IncomingTransferDialog";

const done = (view: TransferView) => ["complete", "rejected", "cancelled", "error"].includes(view.status);
function TransferProgress({ view, api }: { view: TransferView; api: FriendSessionsApi }) {
  const finished = done(view);
  useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(() => api.dismissTransfer(view.offer.id), 10_000);
    return () => window.clearTimeout(timer);
    // Aynı durumdaki diğer parçalar terminal kartın süresini uzatmaz.
  }, [finished, view.offer.id]);
  const label = { offered: "Kabul bekleniyor", preparing: "İndirilenler hazırlanıyor…", transferring: "Aktarılıyor…", saving: "Diske kaydediliyor…", complete: "Tamamlandı", rejected: "Reddedildi", cancelled: "İptal edildi", error: "Aktarılamadı" }[view.status];
  return <section data-transfer-id={view.offer.id} data-transfer-direction={view.direction} data-transfer-status={view.status} className="rounded-2xl bg-panel p-3.5 shadow-lift ring-1 ring-ink/14">
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12px] font-semibold text-ink">{view.direction === "send" ? "↑" : "↓"} {view.offer.fileName}</p>
        <p className="mt-1 text-[11px] text-inkmuted">{label} · <span data-transfer-percent className="tabular-nums">%{view.percent}</span></p>
      </div>
      <button type="button" title={finished ? "Bildirimi kapat" : "Aktarımı iptal et"} aria-label={finished ? "Dosya bildirimini kapat" : "Aktarımı iptal et"} onClick={() => finished ? api.dismissTransfer(view.offer.id) : api.cancelTransfer(view.offer.id)} className="grid h-6 w-6 place-items-center rounded-md text-inkmuted hover:bg-ink/8"><X size={12} /></button>
    </div>
    <progress value={view.percent} max={100} aria-label={`${view.offer.fileName} aktarım ilerlemesi`} className="mt-2 h-1.5 w-full accent-accent" />
    <p className="mt-1 text-[10px] text-inkmuted">{formatBytes(view.bytes)} / {formatBytes(view.offer.fileSize)}</p>
    {view.path && <p data-transfer-path className="mt-1 break-all text-[10px] text-accent">{view.path}</p>}
    {view.error && <p role="alert" className="mt-1 text-[10px] text-[#b4232c]">{view.error}</p>}
  </section>;
}

/** Panel kapalı olsa da alıcı teklifi ve iki uçtaki canlı ilerleme görünür. */
export function FriendActivity({ api }: { api: FriendSessionsApi }) {
  const visible = api.state.transfers.length > 0 || api.state.invitations.length > 0;
  useOverlayLayer("friend-activity", visible);
  if (!visible) return null;
  return <div data-friend-activity className="fixed bottom-5 right-5 z-[115] flex max-h-[75vh] w-[min(360px,calc(100vw-32px))] flex-col gap-2 overflow-y-auto p-1" aria-live="polite">
    {api.state.invitations.map((invite) => <section key={invite.id} data-friend-invite={invite.kind} className="rounded-2xl bg-panel p-4 shadow-lift ring-1 ring-ink/14" role="dialog" aria-label={invite.kind === "voice" ? "Gelen sesli arama" : "Ortak tarayıcı daveti"}>
      <p className="text-[12px] font-semibold text-ink">{invite.name} {invite.kind === "voice" ? "sizi sesli arıyor." : "sizi ortak tarayıcıya davet ediyor."}</p>
      <p className="mt-1 text-[10px] text-inkmuted">Mikrofon olmadan da oda ve canlı imleçler çalışır.</p>
      <div className="mt-3 flex justify-end gap-2 text-[12px]">
        <button type="button" data-invite-reject onClick={() => api.respondInvite(invite.id, false)} className="rounded-xl px-3 py-1.5 text-inkmuted hover:bg-ink/8">Reddet</button>
        <button type="button" data-invite-accept onClick={() => api.respondInvite(invite.id, true)} className="rounded-xl bg-accent px-3 py-1.5 font-semibold text-surface">Kabul Et</button>
      </div>
    </section>)}
    {api.state.transfers.map((view) => view.direction === "receive" && view.status === "offered"
      ? <IncomingTransferDialog key={view.offer.id} offer={view.offer} progress={null} inline onAccept={() => api.acceptTransfer(view.offer.id)} onReject={() => api.rejectTransfer(view.offer.id)} />
      : <TransferProgress key={view.offer.id} view={view} api={api} />)}
  </div>;
}
