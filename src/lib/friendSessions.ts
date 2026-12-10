/** Kimlik dinleyicisi + arkadaş başına yeniden kullanılan, onaylı P2P oturumları. */
import { colorForId, pruneCursors, type Cursor } from "./coBrowse.ts";
import { FriendRtcLink, decodeFriendCode, encodeFriendCode, type FriendRtcOptions, type FriendRtcState } from "./friendRtc.ts";
import { FriendSignal, type FriendSignalState, type FriendSignalTransport } from "./friendSignal.ts";
import { PeerFileTransfer, type FileSource, type P2PFileOffer, type TransferSink, type TransferView } from "./p2pTransfer.ts";
import { isCrkCode, type CracknostuIdentity } from "./identity.ts";
import type { Friend } from "./friends.ts";

export type FriendInvitation = { id: string; code: string; name: string; kind: "voice" | "room" };
export type FriendSessionView = {
  code: string;
  name: string;
  state: FriendRtcState;
  manualCode: string;
  fallback: boolean;
  error?: string;
  voiceOn: boolean;
  room: boolean;
  hosting: boolean;
  remoteFrame: string | null;
  outgoingInvite: string | null;
};
export type FriendSessionsState = {
  signal: FriendSignalState;
  sessions: FriendSessionView[];
  transfers: TransferView[];
  invitations: FriendInvitation[];
  cursors: Record<string, Cursor>;
  streams: { peer: string; kind: string; stream: MediaStream }[];
};
type Session = {
  id: string;
  initiator: boolean;
  view: FriendSessionView;
  link: FriendRtcLink;
  transfer: PeerFileTransfer | null;
  pendingFile: FileSource | null;
  invite: { id: string; kind: "voice" | "room" } | null;
  fallbackTimer: ReturnType<typeof setTimeout> | null;
  inviteTimer: ReturnType<typeof setTimeout> | null;
  mic: MediaStream | null;
  remoteVoice: MediaStream | null;
  micTask: Promise<void> | null;
  frame: { id: string; count: number; parts: string[]; size: number } | null;
};
export type FriendSessionsOptions = {
  identity: CracknostuIdentity;
  name: () => string;
  createSink: (offer: P2PFileOffer) => Promise<TransferSink>;
  notify: (text: string, tone?: "info" | "error") => void;
  signalFactory?: (onCode: (code: string) => void, onState: (state: FriendSignalState) => void) => FriendSignalTransport;
  createPeerConnection?: FriendRtcOptions["createPeerConnection"];
  gatherTimeoutMs?: number;
  getMicrophone?: () => Promise<MediaStream>;
  fallbackMs?: number;
};
export const emptyFriendState = (): FriendSessionsState => ({ signal: "offline", sessions: [], transfers: [], invitations: [], cursors: {}, streams: [] });
const terminal = (view: TransferView) => ["complete", "rejected", "cancelled", "error"].includes(view.status);
const messageOf = (cause: unknown) => cause instanceof Error ? cause.message : String(cause);

export class FriendSessions {
  private state = emptyFriendState();
  private sessions = new Map<string, Session>();
  private listeners = new Set<() => void>();
  private readonly signal: FriendSignalTransport;
  private cleaner: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private cursorAt = 0;
  private readonly options: FriendSessionsOptions;
  constructor(options: FriendSessionsOptions) {
    this.options = options;
    const onCode = (code: string) => { void this.applyCode(code, true).catch((cause) => options.notify(messageOf(cause), "error")); };
    const onState = (signal: FriendSignalState) => {
      if (this.stopped) return;
      if (signal === "offline" || signal === "taken") {
        for (const session of this.sessions.values()) if (!session.link.ready && session.view.manualCode) session.view.fallback = true;
      }
      this.publish({ signal });
      if (signal === "ready") {
        for (const session of this.sessions.values()) if (!session.link.ready && session.view.manualCode) this.signal.send(session.view.manualCode);
      }
    };
    this.signal = options.signalFactory?.(onCode, onState) ?? new FriendSignal({ code: options.identity.code, onCode, onState });
  }
  getSnapshot = (): FriendSessionsState => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(patch: Partial<FriendSessionsState> = {}) {
    if (this.stopped) return;
    this.state = { ...this.state, ...patch, sessions: [...this.sessions.values()].map((session) => ({ ...session.view })) };
    for (const listener of this.listeners) listener();
  }
  start() {
    this.signal.start();
    if (!this.cleaner) this.cleaner = setInterval(() => {
      const cursors = pruneCursors(this.state.cursors, Date.now());
      if (Object.keys(cursors).length !== Object.keys(this.state.cursors).length) this.publish({ cursors });
    }, 1500);
  }
  private updateTransfer(view: TransferView) {
    const previous = this.state.transfers.find((item) => item.offer.id === view.offer.id);
    const rest = this.state.transfers.filter((item) => item.offer.id !== view.offer.id);
    const active = rest.filter((item) => !terminal(item));
    const done = rest.filter(terminal).slice(-20);
    this.publish({ transfers: [...done, ...active, view] });
    if (terminal(view) && previous?.status !== view.status) this.options.notify(
      view.status === "complete" ? `${view.offer.fileName} · %100${view.path ? ` · ${view.path}` : " · alıcıya kaydedildi"}`
        : view.status === "rejected" ? `${view.offer.fileName} · alıcı reddetti`
        : view.error || "Aktarım iptal edildi", view.status === "error" ? "error" : "info");
  }

  private make(peerCode: string, name: string, id: string, initiator: boolean): Session {
    if (this.sessions.size >= 8) throw new Error("Aynı anda en çok 8 arkadaş bağlantısı açık olabilir; birini kapatın");
    const session = { id, initiator, view: { code: peerCode, name, state: "connecting", manualCode: "", fallback: false,
      voiceOn: false, room: false, hosting: false, remoteFrame: null, outgoingInvite: null }, transfer: null,
      pendingFile: null, invite: null, mic: null, remoteVoice: null, micTask: null, fallbackTimer: null, inviteTimer: null, frame: null } as unknown as Session;
    const link = new FriendRtcLink({ identity: this.options.identity, peerCode, name: this.options.name, initiator,
      createPeerConnection: this.options.createPeerConnection, gatherTimeoutMs: this.options.gatherTimeoutMs,
      onState: (state, error) => {
        session.view.state = state;
        if (error) session.view.error = error;
        if (state === "closed" || state === "error") {
          this.cleanup(session);
          const cursors = { ...this.state.cursors }; delete cursors[peerCode];
          this.publish({ cursors, invitations: this.state.invitations.filter((item) => item.code !== peerCode), streams: this.state.streams.filter((item) => item.peer !== peerCode) });
        } else this.publish();
      },
      onReady: (hello, wire) => {
        if (this.stopped || this.sessions.get(peerCode) !== session) { link.close(); return; }
        if (session.fallbackTimer) clearTimeout(session.fallbackTimer);
        session.fallbackTimer = null;
        session.view.fallback = false;
        session.view.name = hello.name;
        session.view.error = undefined;
        session.transfer = new PeerFileTransfer({ wire, senderName: this.options.name, peerName: () => session.view.name,
          createSink: this.options.createSink, onChange: (view) => this.updateTransfer(view) });
        this.flush(session);
        this.publish();
      },
      onControl: (msg) => this.control(session, msg),
      onBinary: (chunk) => session.transfer?.handleBinary(chunk),
      onVoice: (stream) => { session.remoteVoice = stream; this.publishVoice(session); },
    });
    session.link = link;
    this.sessions.set(peerCode, session);
    this.publish();
    return session;
  }
  private cleanup(session: Session) {
    if (session.fallbackTimer) clearTimeout(session.fallbackTimer);
    if (session.inviteTimer) clearTimeout(session.inviteTimer);
    session.fallbackTimer = session.inviteTimer = null;
    session.transfer?.close();
    session.pendingFile = null;
    session.invite = null;
    this.stopVoice(session);
    session.view.room = false;
    session.view.hosting = false;
    session.view.remoteFrame = null;
    session.view.outgoingInvite = null;
  }
  private envelope(session: Session, kind: "offer" | "answer", rtc: string): string {
    return encodeFriendCode({ v: 1, session: session.id, from: this.options.identity.code, to: session.view.code, kind, rtc });
  }
  private ensure(friend: Pick<Friend, "code" | "name">): Session {
    if (!isCrkCode(friend.code)) throw new Error("Arkadaşın Cracknostu kimlik kodu geçersiz");
    if (friend.code === this.options.identity.code) throw new Error("Kendi kimliğinize dosya veya davet gönderemezsiniz");
    const existing = this.sessions.get(friend.code);
    if (existing && !["closed", "error"].includes(existing.view.state)) return existing;
    if (existing) this.disconnect(friend.code);
    const session = this.make(friend.code, friend.name, crypto.randomUUID(), true);
    void session.link.createOffer().then((rtc) => {
      if (this.stopped || this.sessions.get(friend.code) !== session) return;
      session.view.manualCode = this.envelope(session, "offer", rtc);
      this.signal.send(session.view.manualCode);
      session.fallbackTimer = setTimeout(() => {
        if (session.link.ready || ["closed", "error"].includes(session.view.state)) return;
        session.view.fallback = true;
        this.publish();
        this.options.notify("Otomatik eşleşme yanıt vermedi. Doğrudan Bağlantı Kodu (Offer/Answer) hazır.");
      }, this.options.fallbackMs ?? 8000);
      // Sinyal şu an kapalıysa kodu bekletmeden görünür yap.
      if (this.state.signal === "offline" || this.state.signal === "taken") session.view.fallback = true;
      this.publish();
    }).catch((cause) => session.link.close(messageOf(cause)));
    return session;
  }
  sendFile(friend: Pick<Friend, "code" | "name">, file: FileSource): void {
    const session = this.ensure(friend);
    if (session.pendingFile || session.transfer?.sending) throw new Error("Bu arkadaşınıza bir dosya zaten gönderiliyor");
    session.pendingFile = file;
    this.flush(session);
    this.publish();
  }
  invite(friend: Pick<Friend, "code" | "name">, kind: "voice" | "room"): void {
    const session = this.ensure(friend);
    if (session.invite || session.view.outgoingInvite) return;
    session.invite = { id: crypto.randomUUID(), kind };
    this.flush(session);
    this.publish();
  }
  private flush(session: Session) {
    if (!session.link.ready || !session.transfer) return;
    if (session.pendingFile) {
      const file = session.pendingFile;
      session.pendingFile = null;
      try { session.transfer.offer(file); } catch (cause) { this.options.notify(messageOf(cause), "error"); }
    }
    if (session.invite && !session.view.outgoingInvite) {
      const invite = session.invite;
      session.view.outgoingInvite = invite.kind === "voice" ? "Arama yanıtı bekleniyor" : "Ortak tarayıcı daveti gönderildi";
      session.link.send({ t: "invite", ...invite });
      session.inviteTimer = setTimeout(() => {
        if (session.invite !== invite) return;
        session.link.send({ t: "invite-cancel", id: invite.id });
        session.invite = null;
        session.view.outgoingInvite = null;
        this.options.notify("Davet yanıt vermedi; arkadaş bağlantısı açık kaldı");
        this.publish();
      }, 60_000);
    }
  }

  /** Offer ve Answer hem otomatik sinyal hem tek tık kopyalanan yedek yolda aynıdır. */
  async applyCode(text: string, automatic = false): Promise<void> {
    const code = decodeFriendCode(text.trim());
    if (!code || code.to !== this.options.identity.code) throw new Error("Bu Doğrudan Bağlantı Kodu kimliğinize ait değil veya geçersiz");
    let session = this.sessions.get(code.from);
    if (code.kind === "answer") {
      if (!session || !session.initiator || session.id !== code.session) throw new Error("Yanıt başka/eski bir oturuma ait");
      await session.link.applyAnswer(code.rtc);
      return;
    }
    if (session && session.id === code.session) {
      if (!session.initiator && session.view.manualCode) this.signal.send(session.view.manualCode);
      return;
    }
    if (session?.link.ready) {
      if (!automatic) throw new Error("Bu arkadaşla zaten bağlısınız");
      return;
    }
    let pending: Session["pendingFile"] = null;
    let invite: Session["invite"] = null;
    if (session) {
      // Eşzamanlı aramada iki PC kalmasın: küçük kimliğin teklifi kazanır.
      if (session.initiator && this.options.identity.code.localeCompare(code.from) < 0 && automatic) return;
      pending = session.pendingFile; invite = session.invite;
      this.disconnect(code.from);
    }
    session = this.make(code.from, code.from, code.session, false);
    session.pendingFile = pending;
    session.invite = invite;
    try {
      const rtc = await session.link.answer(code.rtc);
      if (this.stopped || this.sessions.get(code.from) !== session) return;
      session.view.manualCode = this.envelope(session, "answer", rtc);
      session.view.fallback = !automatic || !this.signal.send(session.view.manualCode);
      this.publish();
    } catch (cause) { session.link.close(messageOf(cause)); throw cause; }
  }

  private control(session: Session, msg: Record<string, unknown>) {
    if (session.transfer?.handleControl(msg)) return;
    if (msg.t === "invite" && typeof msg.id === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(msg.id) && ["room", "voice"].includes(String(msg.kind))) {
      if (this.state.invitations.some((item) => item.code === session.view.code)) return;
      this.publish({ invitations: [...this.state.invitations, { id: msg.id, code: session.view.code, name: session.view.name, kind: msg.kind as "room" | "voice" }] });
      this.options.notify(`${session.view.name} · ${msg.kind === "voice" ? "sesli arama" : "ortak tarayıcı daveti"}`);
    } else if (msg.t === "invite-cancel") {
      this.publish({ invitations: this.state.invitations.filter((item) => item.id !== msg.id) });
    } else if (msg.t === "invite-response" && session.invite && session.invite.id === msg.id) {
      const kind = session.invite.kind;
      session.invite = null;
      if (session.inviteTimer) clearTimeout(session.inviteTimer);
      session.inviteTimer = null;
      session.view.outgoingInvite = null;
      if (msg.accept === true) {
        session.view.room = true;
        if (kind === "room") session.view.hosting = true;
        else void this.enableVoice(session);
        this.publishVoice(session);
      } else this.options.notify(`${session.view.name} daveti reddetti`);
      this.publish();
    } else if (msg.t === "room-leave") {
      session.view.room = false; session.view.hosting = false; session.view.remoteFrame = null;
      this.stopVoice(session);
      const cursors = { ...this.state.cursors }; delete cursors[session.view.code];
      this.publish({ cursors, streams: this.state.streams.filter((item) => item.peer !== session.view.code) });
    } else if (msg.t === "cursor" && session.view.room && typeof msg.x === "number" && typeof msg.y === "number" && Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
      const code = session.view.code;
      this.publish({ cursors: { ...this.state.cursors, [code]: { id: code, name: session.view.name, color: colorForId(code),
        x: Math.min(1, Math.max(0, msg.x)), y: Math.min(1, Math.max(0, msg.y)), at: Date.now() } } });
    } else if (msg.t === "frame" && session.view.room) this.receiveFrame(session, msg);
  }
  respondInvite(id: string, accept: boolean) {
    const invite = this.state.invitations.find((item) => item.id === id);
    if (!invite) return;
    const session = this.sessions.get(invite.code);
    if (!session?.link.ready) return;
    session.link.send({ t: "invite-response", id, accept });
    if (accept) {
      session.view.room = true;
      if (invite.kind === "voice") void this.enableVoice(session);
      this.publishVoice(session);
    }
    this.publish({ invitations: this.state.invitations.filter((item) => item.id !== id) });
  }
  async toggleVoice(code: string): Promise<void> {
    const session = this.sessions.get(code);
    if (!session?.link.ready || !session.view.room) return;
    if (session.mic) this.stopVoice(session);
    else await this.enableVoice(session);
    this.publish();
  }
  private publishVoice(session: Session) {
    if (!session.view.room || !session.remoteVoice) return;
    this.publish({ streams: [...this.state.streams.filter((item) => item.peer !== session.view.code), { peer: session.view.code, kind: "voice", stream: session.remoteVoice }] });
  }
  private async enableVoice(session: Session): Promise<void> {
    if (session.mic || session.micTask) return session.micTask ?? undefined;
    session.micTask = (async () => {
      await Promise.resolve();
      let stream: MediaStream | null = null;
      try {
        stream = this.options.getMicrophone ? await this.options.getMicrophone() : await (async () => {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error("Mikrofon API'si yok");
          return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
        })();
        if (this.stopped || !session.link.ready || !session.view.room) { stream.getTracks().forEach((track) => track.stop()); return; }
        await session.link.setVoice(stream);
        if (this.stopped || !session.link.ready || !session.view.room) { await session.link.setVoice(null).catch(() => {}); stream.getTracks().forEach((track) => track.stop()); return; }
        session.mic = stream;
        session.view.voiceOn = true;
        for (const track of stream.getAudioTracks()) track.addEventListener("ended", () => { this.stopVoice(session); this.publish(); }, { once: true });
      } catch (cause) {
        stream?.getTracks().forEach((track) => track.stop());
        if (!this.stopped) this.options.notify(`Mikrofon açılamadı: ${messageOf(cause)}. Veri kanalı, oda ve imleçler açık kaldı.`, "error");
      } finally { session.micTask = null; this.publish(); }
    })();
    return session.micTask;
  }
  private stopVoice(session: Session) {
    session.mic?.getTracks().forEach((track) => track.stop());
    session.mic = null; session.view.voiceOn = false;
    void session.link?.setVoice(null).catch(() => {});
  }
  leaveRoom(code: string) {
    const session = this.sessions.get(code);
    if (!session) return;
    session.link.send({ t: "room-leave" });
    session.view.room = false; session.view.hosting = false; session.view.remoteFrame = null;
    this.stopVoice(session);
    const cursors = { ...this.state.cursors }; delete cursors[code];
    this.publish({ cursors, streams: this.state.streams.filter((item) => item.peer !== code) });
  }
  sendCursor(x: number, y: number) {
    if (Date.now() - this.cursorAt < 40) return;
    this.cursorAt = Date.now();
    for (const session of this.sessions.values()) if (session.view.room) session.link.send({ t: "cursor", x, y });
  }
  sendFrame(code: string, frame: string) {
    const session = this.sessions.get(code);
    if (!session?.view.hosting || !session.view.room || !session.link.ready || session.link.bufferedAmount > 128 * 1024 || !frame.startsWith("data:image/jpeg;base64,") || frame.length > 512 * 1024) return;
    const id = crypto.randomUUID();
    const size = 32 * 1024;
    const count = Math.ceil(frame.length / size);
    for (let i = 0; i < count; i++) if (!session.link.send({ t: "frame", id, i, count, data: frame.slice(i * size, (i + 1) * size) })) return;
  }
  private receiveFrame(session: Session, msg: Record<string, unknown>) {
    if (typeof msg.id !== "string" || msg.id.length > 80 || !Number.isInteger(msg.i) || !Number.isInteger(msg.count) ||
        (msg.count as number) < 1 || (msg.count as number) > 16 || typeof msg.data !== "string" || msg.data.length > 32 * 1024) return;
    if (msg.i === 0) session.frame = { id: msg.id, count: msg.count as number, parts: [], size: 0 };
    const frame = session.frame;
    if (!frame || frame.id !== msg.id || frame.count !== msg.count || msg.i !== frame.parts.length) return;
    frame.parts.push(msg.data); frame.size += msg.data.length;
    if (frame.size > 512 * 1024) { session.frame = null; return; }
    if (frame.parts.length === frame.count) {
      const data = frame.parts.join("");
      session.frame = null;
      if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data)) return;
      session.view.remoteFrame = data;
      this.publish();
    }
  }
  acceptTransfer(id: string) { for (const session of this.sessions.values()) void session.transfer?.accept(id); }
  rejectTransfer(id: string) { for (const session of this.sessions.values()) session.transfer?.reject(id); }
  cancelTransfer(id: string) { for (const session of this.sessions.values()) session.transfer?.cancel(id); }
  dismissTransfer(id: string) { this.publish({ transfers: this.state.transfers.filter((item) => item.offer.id !== id || !terminal(item)) }); }
  showFallback(code: string) { const session = this.sessions.get(code); if (session) { session.view.fallback = true; this.publish(); } }
  disconnect(code: string) {
    const session = this.sessions.get(code);
    if (!session) return;
    this.cleanup(session);
    session.link.close();
    this.sessions.delete(code);
    const cursors = { ...this.state.cursors }; delete cursors[code];
    this.publish({ cursors, invitations: this.state.invitations.filter((item) => item.code !== code), streams: this.state.streams.filter((item) => item.peer !== code) });
  }
  stop() {
    this.signal.stop();
    for (const code of [...this.sessions.keys()]) this.disconnect(code);
    this.stopped = true;
    if (this.cleaner) clearInterval(this.cleaner);
    this.cleaner = null;
  }
}
