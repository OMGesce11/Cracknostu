import { useState } from "react";
import {
  Check,
  Copy,
  LoaderCircle,
  Mic,
  MicOff,
  MonitorUp,
  ScreenShareOff,
  UserRound,
  Users,
  Wifi,
  X,
} from "lucide-react";
import { cn } from "../lib/utils";
import { FriendsPanel } from "./FriendsPanel";
import { FriendConnections } from "./FriendConnections";
import { useOverlayLayer } from "../lib/overlay";
import { copyText } from "../lib/clipboard";
import {
  describeMode,
  modeToggleLabel,
  normalizeRoomCode,
  sharingLabel,
  sortParticipants,
} from "../lib/coBrowse";
import type { CoBrowseApi } from "../hooks/useCoBrowse";
import { IdentityCard } from "./IdentityCard";

/** Site katılma adresi (oda kodu sorgu parametresiyle). */
const SITE_JOIN_BASE = "https://cracknostu.pages.dev/";

type CoBrowsePanelProps = {
  api: CoBrowseApi;
  onClose: () => void;
};

/**
 * **Ortak Oturum** paneli (araç çubuğundaki *Kullanıcılar* düğmesi).
 *
 * Üç bölüm: kimlik (sunucusuz CRK kodu), oda (host/katıl + oda kodu) ve
 * oturum (katılımcılar, izin modu, mikrofon, ekran paylaşımı).
 */
export function CoBrowsePanel({ api, onClose }: CoBrowsePanelProps) {
  useOverlayLayer("cobrowse-panel", true);
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  const { state } = api;
  const live = state.status === "live";
  const connecting = state.status === "connecting";
  const isHost = state.role === "host";
  const participants = sortParticipants(state.participants);
  const direct = api.direct;
  const directLive = direct.state === "ready";
  /** Sinyal hazır: oda gerçekten kurulabildi (mikrofon aranmaz). */
  const signalReady = state.signalReady || directLive || direct.state === "waiting";
  const directBusy = api.busy === "host" || api.busy === "join";

  const copy = async (text: string, label: string) => {
    const ok = await copyText(text);
    setCopied(ok ? `${label} kopyalandı` : "Kopyalanamadı — metni elle seçin");
    window.setTimeout(() => setCopied(null), 2600);
  };

  return (
    <aside
      data-cobrowse-panel
      role="dialog"
      aria-label="Ortak oturum"
      className="absolute right-3 top-12 z-[60] flex max-h-[82vh] w-[344px] flex-col gap-2 overflow-y-auto rounded-2xl bg-panel p-2.5 shadow-lift ring-1 ring-ink/10 animate-pop"
    >
      <header className="flex items-center gap-2">
        <span className="grid h-6 w-6 place-items-center rounded-lg bg-accent/12 text-accent">
          <Users size={13} strokeWidth={1.5} aria-hidden />
        </span>
        <span className="text-[calc(12px*var(--cn-text))] font-semibold text-ink">Ortak Oturum</span>
        <span
          data-cobrowse-status
          className={cn(
            "ml-auto rounded-full px-1.5 py-0.5 text-[calc(9.5px*var(--cn-text))] font-semibold uppercase tracking-[0.05em]",
            live
              ? "bg-[#d7efe1] text-[#14503a]"
              : connecting
                ? "bg-accent/12 text-accent"
                : "bg-ink/8 text-inkmuted",
          )}
        >
          {live ? "yayında" : connecting ? "bağlanıyor" : "kapalı"}
        </span>
        {signalReady && (
          <span
            data-cobrowse-ready
            title="Sinyal/veri kanalı kuruldu — mikrofon gerekmez"
            className="flex items-center gap-1 rounded-full bg-[#d7efe1] px-1.5 py-0.5 text-[calc(9.5px*var(--cn-text))] font-semibold text-[#14503a]"
          >
            <Check size={10} strokeWidth={2.4} aria-hidden />
            Bağlantıya Hazır
          </span>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Ortak oturum panelini kapat"
          className="ml-auto grid h-6 w-6 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
        >
          <X size={12} strokeWidth={1.5} />
        </button>
      </header>

      <IdentityCard
        identity={api.identity}
        name={api.name}
        busy={api.busy === "identity"}
        onName={api.setName}
        onCreate={() => void api.createNewIdentity()}
        onImport={api.importKey}
        recoveryKey={api.recoveryKey()}
        recoveryFile={api.recoveryFile()}
      />


      {/* Arkadaşlarım: kalıcı liste + tek tıkla sesli arama, ortak oturum, P2P dosya */}
      <FriendsPanel
        onVoiceCall={(friend) => api.friends?.invite(friend, "voice")}
        onCoBrowseInvite={(friend) => api.friends?.invite(friend, "room")}
        onSendFile={(friend, file) => api.friends?.sendFile(friend, file)}
      />
      {api.friends && <FriendConnections api={api.friends} />}

      <section
        className="rounded-xl bg-surface/70 p-2.5 ring-1 ring-ink/10"
        aria-label="Doğrudan bağlantı"
      >
        <div className="flex items-center gap-1.5">
          <Wifi size={11} strokeWidth={1.5} className="text-accent" aria-hidden />
          <span className="text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">
            Doğrudan bağlantı
          </span>
          <span className="ml-auto text-[calc(9.5px*var(--cn-text))] text-inkmuted/70">
            sinyal sunucusuz
          </span>
        </div>

        <p
          data-cobrowse-direct-state
          className={cn(
            "mt-1.5 rounded-lg px-2 py-1 text-[calc(9.5px*var(--cn-text))] leading-snug",
            directLive
              ? "bg-[#d7efe1] text-[#14503a]"
              : direct.state === "error"
                ? "bg-[#f6e2e2] text-[#7a1d24]"
                : "bg-panel/60 text-inkmuted/80",
          )}
        >
          {direct.state === "idle" &&
            "Sinyal sunucusu engelliyse kodu elle taşıyın: mikrofon ve ekran izni gerekmez."}
          {direct.state === "waiting" && "Bağlantıya Hazır ✓ — teklif kodunu karşı tarafa iletin."}
          {direct.state === "gathering" && "Ağ adresleri toplanıyor…"}
          {direct.state === "connecting" && "Bağlantı kuruluyor — yanıt kodunu girin."}
          {directLive &&
            `👤 2 Kişi · ${direct.peerName || "karşı taraf"} bağlı — imleçler ve canlı görüntü akıyor.`}
          {direct.state === "error" && (direct.error ?? "Bağlantı kurulamadı")}
        </p>

        {direct.role === null && (
          <>
            <button
              type="button"
              onClick={() => void api.startDirectHost()}
              disabled={directBusy}
              data-cobrowse-direct-host
              className={cn(
                "mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent/12 px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/18 active:scale-[0.99]",
                directBusy && "pointer-events-none opacity-60",
              )}
            >
              {api.busy === "host" ? (
                <LoaderCircle size={11} strokeWidth={1.5} className="animate-spin" />
              ) : (
                <Wifi size={11} strokeWidth={1.5} />
              )}
              Doğrudan Oda Aç
            </button>

            <p className="mt-1.5 text-center text-[calc(9.5px*var(--cn-text))] text-inkmuted/70">
              veya teklif kodunu yapıştır
            </p>
            <div className="mt-1 flex items-center gap-1.5">
              <input
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value)}
                placeholder="CRK-DIRECT-1.…"
                spellCheck={false}
                aria-label="Doğrudan teklif kodu"
                data-cobrowse-offer-input
                className="h-8 min-w-0 flex-1 select-text rounded-lg bg-panel px-2 font-mono text-[calc(10px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 placeholder:text-inkmuted/50 focus:ring-accent/40"
              />
              <button
                type="button"
                onClick={() => void api.joinDirectRoom(joinCode.trim())}
                disabled={!joinCode.trim() || directBusy}
                data-cobrowse-direct-join
                className={cn(
                  "h-8 shrink-0 rounded-lg bg-accent/12 px-2.5 text-[calc(10.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/18",
                  (!joinCode.trim() || directBusy) && "pointer-events-none opacity-40",
                )}
              >
                Katıl
              </button>
            </div>
          </>
        )}

        {direct.role === "host" && direct.offerCode && (
          <div className="mt-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[calc(10px*var(--cn-text))] font-semibold text-ink">
                Teklif kodu
              </span>
              <button
                type="button"
                onClick={() => void copy(direct.offerCode, "Teklif kodu")}
                data-cobrowse-copy-offer
                className="ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-[calc(9.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/10"
              >
                Kopyala
              </button>
            </div>
            <textarea
              readOnly
              value={direct.offerCode}
              data-cobrowse-offer-code
              rows={2}
              className="mt-1 w-full resize-none select-text break-all rounded-lg bg-panel px-2 py-1 font-mono text-[calc(9px*var(--cn-text))] text-inkmuted outline-none ring-1 ring-ink/10"
            />
            <div className="mt-1 flex items-center gap-1.5">
              <input
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value)}
                placeholder="Yanıt kodunu yapıştır"
                spellCheck={false}
                aria-label="Doğrudan yanıt kodu"
                data-cobrowse-answer-input
                className="h-8 min-w-0 flex-1 select-text rounded-lg bg-panel px-2 font-mono text-[calc(10px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 placeholder:text-inkmuted/50 focus:ring-accent/40"
              />
              <button
                type="button"
                onClick={() => void api.applyDirectAnswer(joinCode.trim())}
                disabled={!joinCode.trim() || directBusy}
                data-cobrowse-apply-answer
                className={cn(
                  "h-8 shrink-0 rounded-lg bg-accent/12 px-2.5 text-[calc(10.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/18",
                  (!joinCode.trim() || directBusy) && "pointer-events-none opacity-40",
                )}
              >
                Bağla
              </button>
            </div>
          </div>
        )}

        {direct.role === "guest" && direct.answerCode && (
          <div className="mt-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[calc(10px*var(--cn-text))] font-semibold text-ink">
                Yanıt kodu
              </span>
              <button
                type="button"
                onClick={() => void copy(direct.answerCode, "Yanıt kodu")}
                data-cobrowse-copy-answer
                className="ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-[calc(9.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/10"
              >
                Kopyala
              </button>
            </div>
            <textarea
              readOnly
              value={direct.answerCode}
              data-cobrowse-answer-code
              rows={2}
              className="mt-1 w-full resize-none select-text break-all rounded-lg bg-panel px-2 py-1 font-mono text-[calc(9px*var(--cn-text))] text-inkmuted outline-none ring-1 ring-ink/10"
            />
          </div>
        )}

        {direct.frame && (
          <img
            src={direct.frame}
            alt="Oda sahibinin canlı sekmesi"
            data-cobrowse-frame
            className="mt-1.5 w-full rounded-lg ring-1 ring-ink/10"
          />
        )}

        {direct.role !== null && (
          <button
            type="button"
            onClick={api.leaveDirect}
            data-cobrowse-direct-leave
            className="mt-1.5 w-full rounded-lg bg-ink/6 px-2 py-1 text-[calc(10px*var(--cn-text))] font-semibold text-inkmuted transition hover:bg-ink/10 hover:text-ink"
          >
            Doğrudan bağlantıyı kapat
          </button>
        )}
      </section>

      {!live ? (
        <section className="rounded-xl bg-surface/70 p-2.5 ring-1 ring-ink/10" aria-label="Oda">
          <div className="flex items-center gap-1.5">
            <UserRound size={11} strokeWidth={1.5} className="text-accent" aria-hidden />
            <span className="text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">Oda</span>
            <span className="ml-auto text-[calc(10px*var(--cn-text))] text-inkmuted/70">
              ses + imleç + ekran
            </span>
          </div>

          <button
            type="button"
            onClick={() => void api.startHost()}
            disabled={Boolean(api.busy)}
            data-cobrowse-host
            className={cn(
              "mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent px-2 py-1.5 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 active:scale-[0.99]",
              api.busy && "pointer-events-none opacity-60",
            )}
          >
            {api.busy === "host" ? (
              <LoaderCircle size={12} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <Users size={12} strokeWidth={1.5} />
            )}
            Ortak Tarayıcı Başlat
          </button>

          <p className="mt-1.5 text-center text-[calc(9.5px*var(--cn-text))] text-inkmuted/70">veya oda kodunla katıl</p>

          <div className="mt-1 flex items-center gap-1.5">
            <input
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && normalizeRoomCode(joinCode)) {
                  void api.joinRoom(joinCode);
                }
              }}
              placeholder="CRK-XXXX-XX"
              spellCheck={false}
              aria-label="Oda kodu"
              data-cobrowse-code-input
              className="h-8 min-w-0 flex-1 select-text rounded-lg bg-panel px-2 font-mono text-[calc(11px*var(--cn-text))] uppercase tracking-[0.06em] text-ink outline-none ring-1 ring-ink/10 placeholder:text-inkmuted/50 focus:ring-accent/40"
            />
            <button
              type="button"
              onClick={() => void api.joinRoom(joinCode)}
              disabled={!normalizeRoomCode(joinCode) || Boolean(api.busy)}
              data-cobrowse-join
              className={cn(
                "h-8 shrink-0 rounded-lg bg-accent/12 px-2.5 text-[calc(10.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/18",
                (!normalizeRoomCode(joinCode) || api.busy) && "pointer-events-none opacity-40",
              )}
            >
              {api.busy === "join" ? (
                <LoaderCircle size={11} strokeWidth={1.5} className="animate-spin" />
              ) : (
                "Katıl"
              )}
            </button>
          </div>

          <p className="mt-2 rounded-lg bg-panel/60 px-2 py-1.5 text-[calc(9.5px*var(--cn-text))] leading-snug text-inkmuted/80">
            Arkadaşın tarayıcıyı indirmediyse{" "}
            <span className="font-semibold text-ink">cracknostu.pages.dev</span> adresinde
            “Hesap &amp; Ortak Oturum” bölümüne aynı oda kodunu yazabilir.
          </p>
        </section>
      ) : (
        <>
          <section className="rounded-xl bg-surface/70 p-2.5 ring-1 ring-ink/10" aria-label="Oda kodu">
            <div className="flex items-center gap-1.5">
              <span className="text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">
                {isHost ? "Oda kodu" : "Bağlı oda"}
              </span>
              <span className="ml-auto text-[calc(9.5px*var(--cn-text))] text-inkmuted/70">
                {sharingLabel({ screen: state.screenOn, voice: state.voiceOn, peers: state.peers })}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <code
                data-cobrowse-room
                className="min-w-0 flex-1 select-all truncate rounded-lg bg-panel px-2 py-1.5 font-mono text-[calc(12.5px*var(--cn-text))] font-semibold tracking-[0.08em] text-ink ring-1 ring-ink/10"
              >
                {state.roomCode}
              </code>
              <button
                type="button"
                onClick={() => void copy(state.roomCode, "Oda kodu")}
                title="Oda kodunu kopyala"
                aria-label="Oda kodunu kopyala"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
              >
                <Copy size={12} strokeWidth={1.5} />
              </button>
            </div>

            <div className="mt-1.5 flex items-center justify-between gap-1.5">
              <span className="truncate text-[calc(9px*var(--cn-text))] text-inkmuted/70">
                Tarayıcısı olmayan arkadaş: cracknostu.pages.dev
              </span>
              <button
                type="button"
                onClick={() =>
                  void copy(`${SITE_JOIN_BASE}?oda=${state.roomCode}`, "Katılma bağlantısı")
                }
                data-cobrowse-copy-link
                className="shrink-0 rounded-md px-1.5 py-0.5 text-[calc(9.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/10"
              >
                Bağlantıyı kopyala
              </button>
            </div>

            {isHost && (
              <button
                type="button"
                onClick={() => api.setMode(state.mode === "control" ? "watch" : "control")}
                data-cobrowse-mode
                aria-pressed={state.mode === "control"}
                className={cn(
                  "mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] font-semibold transition active:scale-[0.99]",
                  state.mode === "control"
                    ? "bg-[#14503a] text-surface hover:bg-[#14503a]/90"
                    : "bg-accent/12 text-accent hover:bg-accent/18",
                )}
                title={modeToggleLabel(state.mode)}
              >
                {describeMode(state.mode)}
              </button>
            )}
          </section>

          <section className="rounded-xl bg-surface/70 p-2.5 ring-1 ring-ink/10" aria-label="Katılımcılar">
            <div className="flex items-center gap-1.5">
              <span className="text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">
                Katılımcılar
              </span>
              <span className="ml-auto rounded-full bg-ink/8 px-1.5 text-[calc(9.5px*var(--cn-text))] font-semibold text-inkmuted">
                {participants.length}
              </span>
            </div>
            <ul className="mt-1.5 flex flex-col gap-1">
              {participants.map((participant) => (
                <li
                  key={participant.id}
                  data-participant={participant.id}
                  className="flex items-center gap-1.5 rounded-lg bg-panel/70 px-1.5 py-1"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: participant.color }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-[calc(10.5px*var(--cn-text))] font-medium text-ink">
                    {participant.name}
                    {participant.id === state.selfId && (
                      <span className="ml-1 text-[calc(9px*var(--cn-text))] text-inkmuted/70">(sen)</span>
                    )}
                  </span>
                  {participant.host && (
                    <span className="rounded bg-accent/12 px-1 text-[calc(8.5px*var(--cn-text))] font-semibold uppercase text-accent">
                      host
                    </span>
                  )}
                  {participant.mode === "control" && !participant.host && (
                    <span className="rounded bg-[#d7efe1] px-1 text-[calc(8.5px*var(--cn-text))] font-semibold uppercase text-[#14503a]">
                      kontrol
                    </span>
                  )}
                  {participant.code && (
                    <span
                      className={cn(
                        "hidden shrink-0 font-mono text-[calc(8.5px*var(--cn-text))] sm:block",
                        participant.verified ? "text-[#14503a]" : "text-[#7a1d24]",
                      )}
                      title={participant.verified ? `Doğrulanmış kimlik: ${participant.code}` : "İmza doğrulanamadı"}
                    >
                      {participant.code.slice(-4)}
                    </span>
                  )}
                  {participant.voice && (
                    <Mic size={10} strokeWidth={1.5} className="shrink-0 text-accent" aria-label="mikrofon açık" />
                  )}
                </li>
              ))}
            </ul>
          </section>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void api.toggleVoice()}
              data-cobrowse-voice
              aria-pressed={state.voiceOn}
              title={state.voiceOn ? "Mikrofonu kapat" : "Mikrofonu aç (uçtan uca şifreli)"}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] font-semibold transition active:scale-[0.99]",
                state.voiceOn
                  ? "bg-[#14503a] text-surface"
                  : "bg-accent/12 text-accent hover:bg-accent/18",
                api.busy === "voice" && "pointer-events-none opacity-60",
              )}
            >
              {api.busy === "voice" ? (
                <LoaderCircle size={11} strokeWidth={1.5} className="animate-spin" />
              ) : state.voiceOn ? (
                <Mic size={11} strokeWidth={1.5} />
              ) : (
                <MicOff size={11} strokeWidth={1.5} />
              )}
              {state.voiceOn ? "Ses açık" : "Ses"}
            </button>
            <button
              type="button"
              onClick={() => void api.toggleScreen()}
              data-cobrowse-screen
              aria-pressed={state.screenOn}
              title={state.screenOn ? "Ekran paylaşımını durdur" : "Ekranını paylaş (P2P)"}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] font-semibold transition active:scale-[0.99]",
                state.screenOn
                  ? "bg-[#14503a] text-surface"
                  : "bg-accent/12 text-accent hover:bg-accent/18",
                api.busy === "screen" && "pointer-events-none opacity-60",
              )}
            >
              {api.busy === "screen" ? (
                <LoaderCircle size={11} strokeWidth={1.5} className="animate-spin" />
              ) : state.screenOn ? (
                <ScreenShareOff size={11} strokeWidth={1.5} />
              ) : (
                <MonitorUp size={11} strokeWidth={1.5} />
              )}
              {state.screenOn ? "Paylaşım açık" : "Ekran"}
            </button>
            <button
              type="button"
              onClick={api.leave}
              data-cobrowse-leave
              className="rounded-lg bg-ink/6 px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] font-semibold text-inkmuted transition hover:bg-[#f6e2e2] hover:text-[#7a1d24]"
            >
              Ayrıl
            </button>
          </div>

          <p className="text-[calc(9px*var(--cn-text))] leading-snug text-inkmuted/70">
            Ses ve ekran DTLS-SRTP ile uçtan uca şifrelidir; hiçbir sunucuda kaydedilmez.
            El sıkışma için halka açık PeerJS sinyal sunucusu kullanılır.
          </p>
        </>
      )}

      {(api.error || state.error || copied) && (
        <p
          data-cobrowse-message
          role="status"
          className={cn(
            "rounded-lg px-2 py-1.5 text-[calc(10px*var(--cn-text))] leading-snug",
            api.error || state.error ? "bg-[#f6e2e2] text-[#7a1d24]" : "bg-[#d7efe1] text-[#14503a]",
          )}
        >
          {api.error ?? state.error ?? copied}
        </p>
      )}
    </aside>
  );
}
