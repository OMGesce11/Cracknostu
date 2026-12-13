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
  X,
} from "lucide-react";
import { cn } from "../lib/utils";
import { FriendsPanel } from "./FriendsPanel";
import { FriendConnections } from "./FriendConnections";
import { useOverlayLayer } from "../lib/overlay";
import { copyText } from "../lib/clipboard";
import {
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
  const signalReady = state.signalReady;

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
              aria-label="Oda Koduyla Katıl"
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
                role="switch"
                onClick={() => api.setMode(state.mode === "control" ? "watch" : "control")}
                data-cobrowse-mode
                data-cobrowse-click-permission
                aria-checked={state.mode === "control"}
                aria-label="Karşı tarafın sayfada tıklama yapmasına izin ver"
                className={cn(
                  "mt-2 flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left transition active:scale-[0.99]",
                  state.mode === "control"
                    ? "bg-[#14503a] text-surface hover:bg-[#14503a]/90"
                    : "bg-accent/10 text-ink ring-1 ring-ink/10 hover:bg-accent/16",
                )}
                title={modeToggleLabel(state.mode)}
              >
                <span
                  aria-hidden
                  className={cn(
                    "relative mt-0.5 h-4 w-7 shrink-0 rounded-full transition-colors",
                    state.mode === "control" ? "bg-emerald-300" : "bg-ink/20",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-[left]",
                      state.mode === "control" ? "left-3.5" : "left-0.5",
                    )}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[calc(10.5px*var(--cn-text))] font-semibold leading-snug">
                    Karşı tarafın sayfada tıklama yapmasına izin ver
                  </span>
                  <span className={cn(
                    "mt-0.5 block text-[calc(9px*var(--cn-text))] leading-snug",
                    state.mode === "control" ? "text-surface/80" : "text-inkmuted",
                  )}>
                    {state.mode === "control" ? "Açık · tıklama ve kaydırma iletilir" : "Kapalı · varsayılan, yalnızca izleme"}
                  </span>
                </span>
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
