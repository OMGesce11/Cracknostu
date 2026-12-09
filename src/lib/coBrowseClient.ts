/**
 * Ortak Tarayıcı Oturumu — WebRTC istemcisi (host + konuk).
 *
 * Sinyal katmanı **enjekte edilir** (`PeerFactory`): uygulamada PeerJS'e
 * bağlanır (`coBrowsePeerJs.ts`), testlerde sahte bir ağa. Böylece oda kodu,
 * el sıkışma, imleç dağıtımı, yetki ve ses/görüntü akışı mantığı WebRTC
 * çalıştırmadan gerçek mesajlarla test edilebilir.
 *
 * Topoloji: **yıldız.** Host merkezdir; konuklar yalnızca host'a bağlanır,
 * host imleçleri ve mod değişikliklerini herkese dağıtır.
 *
 * Medya: `publish(stream, "voice" | "screen")` bağlı her eşe `peer.call`
 * yapar. Ses/görüntü DTLS-SRTP ile uçtan uca şifrelidir; hiçbir sunucuda
 * kaydedilmez (sinyal dışında sunucu yok).
 */

import {
  clampCursor,
  CURSOR_THROTTLE_MS,
  canSendControl,
  createParticipant,
  decodeMessage,
  encodeMessage,
  handshakeMessage,
  identityPeerId,
  isRoomCode,
  makeRoomCode,
  normalizeRoomCode,
  removeParticipant,
  roomPeerId,
  sortParticipants,
  upsertParticipant,
  type CoMessage,
  type Participant,
  type ParticipantMode,
} from "./coBrowse.ts";
import { decodeFrame, encodeFrame } from "./coBrowseDirect.ts";
import {
  signWithIdentity,
  verifySignature,
  type CracknostuIdentity,
} from "./identity.ts";

/* ------------------------------------------------------------------ *
 * Sinyal / bağlantı arayüzleri (PeerJS uyumlu en küçük yüzey)
 * ------------------------------------------------------------------ */

export type Unsubscribe = () => void;

export type DataConnectionLike = {
  peer: string;
  on(event: "data" | "open" | "close" | "error", handler: (payload?: unknown) => void): void;
  send(data: string): void;
  close(): void;
};

export type MediaCallLike = {
  on(event: "stream" | "close" | "error", handler: (payload?: unknown) => void): void;
  answer(stream?: unknown): void;
  close(): void;
};

export type PeerHandleLike = {
  id: string;
  on(
    event: "open" | "connection" | "call" | "error" | "close" | "disconnected",
    handler: (payload?: unknown) => void,
  ): void;
  connect(id: string, options?: { reliable?: boolean; metadata?: unknown }): DataConnectionLike;
  call?(id: string, stream: unknown, metadata?: unknown): MediaCallLike;
  disconnect(): void;
  destroy(): void;
};

/** Sinyal kanalı fabrikası (PeerJS veya testte sahte ağ). */
export type PeerFactory = (id: string) => Promise<PeerHandleLike>;

export type MediaStreamLike = { id?: string; getTracks?: () => unknown[] };

/* ------------------------------------------------------------------ *
 * Durum
 * ------------------------------------------------------------------ */

export type CoBrowseStatus = "idle" | "connecting" | "live" | "error";

export type CoBrowseState = {
  status: CoBrowseStatus;
  role: "host" | "guest" | null;
  /** Oda kodu (`CRK-XXXX-XX`); host oluşturur, konuk girer. */
  roomCode: string;
  /** Bu istemcinin peer kimliği. */
  selfId: string;
  /** Bu istemcinin katılımcı kaydı. */
  self: Participant | null;
  participants: Participant[];
  cursors: Record<string, { id: string; name: string; color: string; x: number; y: number; at: number }>;
  /** Odanın izin modu (host değiştirir). */
  mode: ParticipantMode;
  /** Bağlı eş sayısı (data channel). */
  peers: number;
  /**
   * Sinyal/veri kanalı hazır mı? Arayüzde yeşil **“Bağlantıya Hazır ✓”**
   * göstergesi buna bağlıdır. Mikrofon/ekran durumundan **bağımsızdır**.
   */
  signalReady: boolean;
  voiceOn: boolean;
  screenOn: boolean;
  /** Oda sahibinin (host) son paylaştığı sekme karesi (JPEG data URL). */
  remoteFrame: string | null;
  error: string | null;
};

const EMPTY_STATE: CoBrowseState = {
  status: "idle",
  role: null,
  roomCode: "",
  selfId: "",
  self: null,
  participants: [],
  cursors: {},
  mode: "watch",
  peers: 0,
  signalReady: false,
  voiceOn: false,
  screenOn: false,
  remoteFrame: null,
  error: null,
};

export type CoBrowseClientOptions = {
  /** Görünen ad. */
  name: string;
  /** Yerel kimlik (varsa el sıkışmada imza atar). */
  identity?: CracknostuIdentity | null;
  /** Sinyal fabrikası. */
  peerFactory: PeerFactory;
  /** Zaman kaynağı (testler). */
  now?: () => number;
  /** Rastgele peer kimliği üretimi (testler). */
  makeId?: () => string;
  /** Boş medya akışı (PeerJS `answer` için). */
  makeEmptyStream?: () => unknown;
};

/** Bağlı bir eşin data kanalı + medya kanalları. */
type PeerLink = {
  id: string;
  conn: DataConnectionLike;
  calls: Set<MediaCallLike>;
};

export class CoBrowseClient {
  private readonly options: CoBrowseClientOptions;
  private readonly now: () => number;
  private state: CoBrowseState = { ...EMPTY_STATE };
  private listeners = new Set<(state: CoBrowseState) => void>();

  private peer: PeerHandleLike | null = null;
  private links = new Map<string, PeerLink>();
  /** Gönderilen medya akışları (voice/screen). */
  private localStreams = new Map<"voice" | "screen", unknown>();
  private lastCursorAt = 0;
  private lastCursor: { x: number; y: number } | null = null;
  private disposed = false;

  constructor(options: CoBrowseClientOptions) {
    this.options = options;
    this.now = options.now ?? (() => Date.now());
  }

  /* ---------------- abonelik ---------------- */

  subscribe(listener: (state: CoBrowseState) => void): Unsubscribe {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): CoBrowseState {
    return this.snapshot();
  }

  private snapshot(): CoBrowseState {
    return { ...this.state, participants: sortParticipants(this.state.participants) };
  }

  private patch(patch: Partial<CoBrowseState>): void {
    this.state = { ...this.state, ...patch };
    const next = this.snapshot();
    for (const listener of this.listeners) listener(next);
  }

  private fail(message: string): void {
    this.patch({ status: "error", error: message });
  }

  /* ---------------- host / join / leave ---------------- */

  /** Oda açar: kimlik kodu üretir ve sinyale bağlanır. */
  async host(roomCode?: string): Promise<string> {
    if (this.state.status === "connecting" || this.state.status === "live") {
      return this.state.roomCode;
    }
    const code = roomCode && isRoomCode(roomCode) ? normalizeRoomCode(roomCode) : makeRoomCode();
    const hostId = roomPeerId(code);
    if (!hostId) {
      this.fail("Oda kodu geçersiz");
      return "";
    }

    const self = createParticipant({
      id: hostId,
      name: this.options.name,
      code: this.options.identity?.code ?? "",
      host: true,
      mode: "control",
      joinedAt: this.now(),
      verified: Boolean(this.options.identity),
    });

    this.patch({
      status: "connecting",
      role: "host",
      roomCode: code,
      selfId: hostId,
      self,
      participants: [self],
      mode: "watch",
      error: null,
    });

    try {
      const peer = await this.options.peerFactory(hostId);
      this.peer = peer;
      // Sinyal kimliği başkası tarafından alınmışsa PeerJS "unavailable-id" verir.
      // Sinyal sunucusuna bağlanmak **yeterli**: odada kimse olmasa da hazırız.
      peer.on("open", () => this.patch({ status: "live", signalReady: true }));
      peer.on("connection", (connection) => this.acceptConnection(connection as DataConnectionLike));
      peer.on("call", (call) => this.acceptCall(call as MediaCallLike));
      peer.on("error", (error) => this.fail(readError(error)));
      peer.on("close", () => {
        if (!this.disposed) this.reset("Bağlantı kapandı");
      });
      return code;
    } catch (error) {
      this.fail(readError(error));
      return "";
    }
  }

  /** Odaya katıl: oda koduyla host'a bağlanır. */
  async join(roomCode: string): Promise<boolean> {
    if (this.state.status === "connecting" || this.state.status === "live") return false;
    const code = normalizeRoomCode(roomCode);
    if (!code) {
      this.fail("Oda kodu geçersiz (CRK-XXXX-XX)");
      return false;
    }

    const selfId = this.options.makeId?.() ?? `crk-guest-${Math.random().toString(36).slice(2, 10)}`;
    const self = createParticipant({
      id: selfId,
      name: this.options.name,
      code: this.options.identity?.code ?? "",
      mode: "watch",
      joinedAt: this.now(),
      verified: Boolean(this.options.identity),
    });

    this.patch({
      status: "connecting",
      role: "guest",
      roomCode: code,
      selfId,
      self,
      participants: [],
      mode: "watch",
      error: null,
    });

    try {
      const peer = await this.options.peerFactory(selfId);
      this.peer = peer;

      peer.on("open", () => {
        const conn = peer.connect(roomPeerId(code), { reliable: true });
        this.trackConnection(conn);
        void this.sayHello(conn);
      });
      peer.on("connection", (connection) => this.trackConnection(connection as DataConnectionLike));
      peer.on("call", (call) => this.acceptCall(call as MediaCallLike));
      peer.on("error", (error) => this.fail(readError(error)));
      peer.on("close", () => {
        if (!this.disposed) this.reset("Bağlantı kapandı");
      });
      return true;
    } catch (error) {
      this.fail(readError(error));
      return false;
    }
  }

  /** Kimlik koduyla **birebir** bağlantı kurar (oda gerektirmez). */
  async callIdentity(identityCode: string): Promise<boolean> {
    const peerId = identityPeerId(identityCode);
    if (!peerId) {
      this.fail("Kimlik kodu geçersiz (CRK-XXXX-XXXX)");
      return false;
    }
    const selfId = this.options.makeId?.() ?? `crk-guest-${Math.random().toString(36).slice(2, 10)}`;
    const self = createParticipant({ id: selfId, name: this.options.name, joinedAt: this.now() });
    this.patch({
      status: "connecting",
      role: "guest",
      roomCode: "",
      selfId,
      self,
      participants: [],
      error: null,
    });

    try {
      const peer = await this.options.peerFactory(selfId);
      this.peer = peer;
      peer.on("open", () => {
        const conn = peer.connect(peerId, { reliable: true });
        this.trackConnection(conn);
        void this.sayHello(conn);
      });
      peer.on("connection", (connection) => this.trackConnection(connection as DataConnectionLike));
      peer.on("call", (call) => this.acceptCall(call as MediaCallLike));
      peer.on("error", (error) => this.fail(readError(error)));
      return true;
    } catch (error) {
      this.fail(readError(error));
      return false;
    }
  }

  /** Oturumdan çıkar; tüm kanallar kapanır. */
  leave(): void {
    this.send({ v: 1, t: "bye", id: this.state.selfId });
    this.disposePeer();
    this.reset("Oturum kapatıldı");
  }

  private reset(reason: string | null): void {
    this.localStreams.clear();
    this.links.clear();
    this.patch({
      ...EMPTY_STATE,
      status: reason ? "idle" : "idle",
      peers: 0,
      error: reason && reason !== "Oturum kapatıldı" ? reason : null,
    });
  }

  private disposePeer(): void {
    try {
      this.peer?.disconnect();
      this.peer?.destroy();
    } catch {
      /* yok sayılır */
    }
    this.peer = null;
  }

  /** Bileşen kaldırılırken çağrılır. */
  destroy(): void {
    this.disposed = true;
    this.leave();
    this.listeners.clear();
  }

  /* ---------------- bağlantı yönetimi ---------------- */

  private trackConnection(conn: DataConnectionLike): void {
    const id = conn.peer;
    this.links.set(id, { id, conn, calls: new Set() });
    this.patch({ status: "live", peers: this.links.size });

    conn.on("data", (raw) => void this.handleData(conn, raw));
    conn.on("close", () => this.dropPeer(id));
    conn.on("error", () => this.dropPeer(id));
    conn.on("open", () =>
      this.patch({ status: "live", signalReady: true, peers: this.links.size }),
    );
  }

  /** Host: gelen bağlantıyı kabul eder (kimlik `hello` ile gelir). */
  private acceptConnection(conn: DataConnectionLike): void {
    this.trackConnection(conn);
    // Host olarak biz de karşı tarafa tanıtım göndeririz (konuk medya gönderebilsin).
    if (this.state.role === "host") void this.sayHello(conn);
  }

  private dropPeer(id: string): void {
    const link = this.links.get(id);
    if (link) {
      for (const call of link.calls) {
        try {
          call.close();
        } catch {
          /* yok sayılır */
        }
      }
      this.links.delete(id);
    }
    this.patch({
      peers: this.links.size,
      participants: removeParticipant(this.state.participants, id),
      cursors: Object.fromEntries(Object.entries(this.state.cursors).filter(([key]) => key !== id)),
    });
    if (this.state.role === "host" && id !== this.state.selfId) {
      this.broadcast({ v: 1, t: "left", id }, id);
    }
  }

  private async sayHello(conn: DataConnectionLike): Promise<void> {
    const message: CoMessage = {
      v: 1,
      t: "hello",
      id: this.state.selfId,
      name: this.options.name,
    };
    const identity = this.options.identity;
    if (identity) {
      try {
        const signature = await signWithIdentity(identity, handshakeMessage(identity.code));
        message.identity = {
          code: identity.code,
          publicKey: { x: identity.publicJwk.x, y: identity.publicJwk.y },
          signature,
        };
      } catch {
        /* imza üretilemedi: misafir olarak devam */
      }
    }
    this.sendTo(conn, message);
  }

  private sendTo(conn: DataConnectionLike, message: CoMessage): void {
    try {
      conn.send(encodeMessage(message));
    } catch {
      /* kanal kapalı */
    }
  }

  private send(message: CoMessage): void {
    for (const link of this.links.values()) this.sendTo(link.conn, message);
  }

  private broadcast(message: CoMessage, exceptId?: string): void {
    for (const link of this.links.values()) {
      if (link.id === exceptId) continue;
      this.sendTo(link.conn, message);
    }
  }

  /* ---------------- mesaj işleme ---------------- */

  private async handleData(conn: DataConnectionLike, raw: unknown): Promise<void> {
    // Sekme kareleri (JPEG) protokolün 4 KB sınırından bağımsızdır.
    const frame = decodeFrame(raw);
    if (frame) {
      this.patch({ remoteFrame: frame });
      return;
    }

    const message = decodeMessage(raw);
    if (!message) return;

    switch (message.t) {
      case "hello": {
        const verified = await this.verifyClaim(message.identity);
        const participant = createParticipant({
          id: message.id,
          name: message.name,
          code: message.identity?.code ?? "",
          mode: this.state.mode === "control" ? "control" : "watch",
          joinedAt: this.now(),
          verified,
        });
        // Kendi tanıtımımızı da işlerken listeye iki kez eklemeyelim.
        const participants = upsertParticipant(
          this.state.participants.filter((item) => item.id !== this.state.selfId || item.host),
          participant,
        );
        this.patch({ participants });

        if (this.state.role === "host") {
          // Konuğa odanın mevcut durumunu gönder.
          this.sendTo(conn, {
            v: 1,
            t: "welcome",
            id: this.state.selfId,
            room: this.state.roomCode,
            mode: this.state.mode,
            participants: participants.map((item) =>
              item.id === message.id ? { ...item, mode: this.state.mode } : item,
            ),
          });
          this.broadcast(
            { v: 1, t: "join", participant: { ...participant, mode: this.state.mode } },
            message.id,
          );
          // Yeni konuğa mevcut imleçleri gönder.
          for (const cursor of Object.values(this.state.cursors)) {
            this.sendTo(conn, { v: 1, t: "cursor", id: cursor.id, x: cursor.x, y: cursor.y });
          }
        }
        break;
      }

      case "welcome": {
        const participants = message.participants.map((item) =>
          item.id === this.state.selfId
            ? { ...item, host: false, name: this.options.name, code: this.options.identity?.code ?? item.code }
            : item,
        );
        this.patch({
          status: "live",
          signalReady: true,
          roomCode: message.room,
          mode: message.mode,
          participants,
        });
        break;
      }

      case "join": {
        this.patch({
          participants: upsertParticipant(this.state.participants, message.participant),
        });
        if (this.state.role === "host") this.broadcast(message, message.participant.id);
        break;
      }

      case "left":
      case "bye": {
        this.patch({ participants: removeParticipant(this.state.participants, message.id) });
        if (this.state.role === "host") this.broadcast({ v: 1, t: "left", id: message.id }, message.id);
        break;
      }

      case "cursor": {
        const source =
          this.state.participants.find((item) => item.id === message.id) ?? this.state.self;
        const point = clampCursor(message.x, message.y);
        this.patch({
          cursors: {
            ...this.state.cursors,
            [message.id]: {
              id: message.id,
              name: source?.name ?? "Misafir",
              color: source?.color ?? "#1f5ea8",
              x: point.x,
              y: point.y,
              at: this.now(),
            },
          },
        });
        // Host imleci diğer konuklara dağıtır (yıldız topoloji).
        if (this.state.role === "host") this.broadcast(message, message.id);
        break;
      }

      case "mode": {
        const participants = this.state.participants.map((item) =>
          item.host ? { ...item, mode: "control" as ParticipantMode } : { ...item, mode: message.mode },
        );
        this.patch({ mode: message.mode, participants, self: this.state.self ? { ...this.state.self, mode: message.mode } : null });
        if (this.state.role === "host") this.broadcast(message);
        break;
      }

      case "voice": {
        const participants = this.state.participants.map((item) =>
          item.id === message.id ? { ...item, voice: message.on } : item,
        );
        this.patch({ participants });
        if (this.state.role === "host") this.broadcast(message, message.id);
        break;
      }

      case "control": {
        // Yetki kontrolü: oda modu + katılımcının kendi modu.
        const participant = this.state.participants.find((item) => item.id === message.id);
        if (!canSendControl(this.state.mode, participant)) return;
        this.emitControl(message);
        break;
      }

      case "ping":
        break;
    }
  }

  /** Kontrol (tıklama/kaydırma) olayları — arayüz bağlar. */
  private controlHandlers = new Set<(message: Extract<CoMessage, { t: "control" }>) => void>();

  onControl(handler: (message: Extract<CoMessage, { t: "control" }>) => void): Unsubscribe {
    this.controlHandlers.add(handler);
    return () => {
      this.controlHandlers.delete(handler);
    };
  }

  private emitControl(message: Extract<CoMessage, { t: "control" }>): void {
    for (const handler of this.controlHandlers) handler(message);
  }

  private async verifyClaim(claim?: { code: string; publicKey: { x: string; y: string }; signature: string }): Promise<boolean> {
    if (!claim) return false;
    return verifySignature(
      { kty: "EC", crv: "P-256", x: claim.publicKey.x, y: claim.publicKey.y },
      handshakeMessage(claim.code),
      claim.signature,
    );
  }

  /* ---------------- dışa aktarılan eylemler ---------------- */

  /** İmleç konumunu paylaşır (oran 0–1). */
  sendCursor(x: number, y: number): void {
    if (this.state.status !== "live" && this.state.status !== "connecting") return;
    const point = clampCursor(x, y);
    const now = this.now();
    const moved =
      !this.lastCursor ||
      Math.abs(this.lastCursor.x - point.x) > 0.0015 ||
      Math.abs(this.lastCursor.y - point.y) > 0.0015;
    if (!moved && now - this.lastCursorAt < CURSOR_THROTTLE_MS * 4) return;
    if (now - this.lastCursorAt < CURSOR_THROTTLE_MS) return;

    this.lastCursorAt = now;
    this.lastCursor = point;
    this.send({ v: 1, t: "cursor", id: this.state.selfId, x: point.x, y: point.y });
  }

  /**
   * **Canlı sekme karesi** gönderir (oda sahibi → konuklar).
   *
   * Kare, imleçlerle **aynı veri kanalından** gider; WebRTC video akışı veya
   * ekran izni gerekmez, bu yüzden sanal makinede/ekransız ortamda da çalışır.
   */
  sendFrame(dataUrl: string): boolean {
    const encoded = encodeFrame(dataUrl);
    if (!encoded) return false;
    let sent = false;
    for (const link of this.links.values()) {
      try {
        link.conn.send(encoded);
        sent = true;
      } catch {
        /* kanal kapalı */
      }
    }
    return sent;
  }

  /** Host: oda izin modunu değiştirir. */
  setRoomMode(mode: ParticipantMode): void {
    if (this.state.role !== "host") return;
    const participants = this.state.participants.map((item) =>
      item.host ? { ...item, mode: "control" as ParticipantMode } : { ...item, mode },
    );
    this.patch({
      mode,
      participants,
      self: this.state.self ? { ...this.state.self, mode: "control" } : null,
    });
    this.broadcast({ v: 1, t: "mode", id: this.state.selfId, mode });
  }

  /** Mikrofon durumunu duyurur (medya akışı `publish` ile gider). */
  setVoice(on: boolean): void {
    this.patch({
      voiceOn: on,
      participants: this.state.participants.map((item) =>
        item.id === this.state.selfId ? { ...item, voice: on } : item,
      ),
    });
    this.send({ v: 1, t: "voice", id: this.state.selfId, on });
  }

  /** Ekran paylaşımı durumu (medya `publish` ile gider). */
  setScreen(on: boolean): void {
    this.patch({ screenOn: on });
  }

  /**
   * Yerel medya akışını tüm eşlere gönderir.
   *
   * PeerJS `peer.call` kullanır; ses/görüntü DTLS-SRTP ile şifrelenir.
   */
  publish(stream: unknown, kind: "voice" | "screen"): void {
    this.localStreams.set(kind, stream);
    for (const link of this.links.values()) {
      try {
        const call = this.peer?.call?.(link.id, stream, { kind });
        if (!call) continue;
        link.calls.add(call);
        call.on("close", () => link.calls.delete(call));
        call.on("error", () => link.calls.delete(call));
      } catch {
        /* eş medya kabul etmiyor */
      }
    }
  }

  /** Yerel akışı durdurur ve eşlere haber verir. */
  unpublish(kind: "voice" | "screen"): void {
    this.localStreams.delete(kind);
    for (const link of this.links.values()) {
      for (const call of link.calls) {
        try {
          call.close();
        } catch {
          /* yok sayılır */
        }
      }
      link.calls.clear();
    }
  }

  /** Gelen medya akışları (ses/görüntü) — arayüz `<video>`/`<audio>` bağlar. */
  private streamHandlers = new Set<(payload: { peer: string; stream: unknown; kind: string }) => void>();

  onRemoteStream(handler: (payload: { peer: string; stream: unknown; kind: string }) => void): Unsubscribe {
    this.streamHandlers.add(handler);
    return () => {
      this.streamHandlers.delete(handler);
    };
  }

  private acceptCall(call: MediaCallLike): void {
    const kind = readKind(call);
    try {
      const local = this.localStreams.get("voice") ?? this.options.makeEmptyStream?.() ?? null;
      call.answer(local);
    } catch {
      /* yok sayılır */
    }
    call.on("stream", (stream) => {
      for (const handler of this.streamHandlers) {
        handler({ peer: readPeer(call), stream, kind });
      }
    });
  }
}

function readError(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "Bağlantı kurulamadı";
}

function readKind(call: MediaCallLike): string {
  const metadata = (call as unknown as { metadata?: { kind?: unknown } }).metadata;
  return typeof metadata?.kind === "string" ? metadata.kind : "voice";
}

function readPeer(call: MediaCallLike): string {
  const peer = (call as unknown as { peer?: unknown }).peer;
  return typeof peer === "string" ? peer : "";
}
