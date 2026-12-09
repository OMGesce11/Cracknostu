/**
 * Ortak Tarayıcı — **sunucusuz doğrudan bağlantı** (yedek yol).
 *
 * PeerJS gibi bir sinyal sunucusu kapalı ağlarda/güvenlik duvarları arkasında
 * engellenebilir. Bu modül, hiçbir sunucuya ihtiyaç duymadan iki cihazın
 * el sıkışmasını **elle taşınan tek kullanımlık kodlarla** yapar:
 *
 *  1. Oda sahibi `createHostLink()` çağırır → *teklif kodu* (`CRK-DIRECT-1.…`).
 *     Bu kod SDP'yi ve toplanmış ICE adaylarını taşır (base64url + JSON).
 *  2. Konuk kodu bir sohbet/QR/panoya yapıştırır → `createGuestLink(code)` →
 *     *yanıt kodu* üretir.
 *  3. Yanıt kodu oda sahibine geri yapıştırılır → `link.complete(answerCode)`.
 *
 * Kanal açıldıktan sonra **her şey doğrudan iki cihaz arasında** akar: imleçler
 * (JSON mesajları) ve ekran kareleri (JPEG data URL'leri). Mikrofon bu modülde
 * **hiç istenmez**; ses yalnızca kullanıcı düğmeye bastığında eklenir.
 *
 * STUN: kullanıcı raporunda istenen Google STUN sunucuları burada ve PeerJS
 * yapılandırmasında **aynı** listeden gelir (`DEFAULT_ICE_SERVERS`). Not:
 * `stun:https://google.com` geçerli bir ICE adresi değildir (STUN UDP'dir);
 * doğru karşılığı `stun:stun.l.google.com:19302` ve
 * `stun:stun1.l.google.com:19302`'dir.
 */

import { clampCursor, type CoMessage } from "./coBrowse.ts";

/* ------------------------------------------------------------------ *
 * ICE / STUN yapılandırması
 * ------------------------------------------------------------------ */

/** Google'ın ücretsiz STUN sunucuları (+ Twilio yedeği). */
export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:global.stun.twilio.com:3478" },
];

/** `RTCPeerConnection` yapılandırması (STUN + aday havuzu). */
export function rtcConfiguration(extra: RTCIceServer[] = []): RTCConfiguration {
  return {
    iceServers: [...DEFAULT_ICE_SERVERS, ...extra],
    iceCandidatePoolSize: 4,
    bundlePolicy: "max-bundle",
  };
}

/** Google STUN adresleri (testler ve belge için). */
export const GOOGLE_STUN_URLS = [
  "stun:stun.l.google.com:19302",
  "stun:stun1.l.google.com:19302",
  "stun:stun2.l.google.com:19302",
];

/* ------------------------------------------------------------------ *
 * Kodlama
 * ------------------------------------------------------------------ */

export const DIRECT_CODE_PREFIX = "CRK-DIRECT-1.";
/** Kod üst sınırı: 256 KB (SDP + adaylar + base64 payı). */
export const MAX_DIRECT_CODE_LENGTH = 256 * 1024;
/** ICE toplama için üst sınır (ms). */
export const ICE_GATHER_TIMEOUT_MS = 4000;

export type DirectSignal = {
  v: 1;
  kind: "offer" | "answer";
  sdp: string;
  candidates: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null }[];
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const base64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  if (typeof atob === "function") {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }
  return new Uint8Array(Buffer.from(padded, "base64"));
}

/** Sinyal nesnesini kopyalanabilir koda çevirir. */
export function encodeDirectCode(signal: DirectSignal): string {
  return DIRECT_CODE_PREFIX + toBase64Url(textEncoder.encode(JSON.stringify(signal)));
}

/** Kodu doğrular ve çözer; bozuksa `null`. */
export function decodeDirectCode(code: string): DirectSignal | null {
  const text = String(code ?? "").trim();
  if (!text || text.length > MAX_DIRECT_CODE_LENGTH) return null;
  if (!text.startsWith(DIRECT_CODE_PREFIX)) return null;
  try {
    const json = textDecoder.decode(fromBase64Url(text.slice(DIRECT_CODE_PREFIX.length)));
    const parsed = JSON.parse(json) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const value = parsed as Partial<DirectSignal>;
    if (value.v !== 1) return null;
    if (value.kind !== "offer" && value.kind !== "answer") return null;
    if (typeof value.sdp !== "string" || value.sdp.length < 20) return null;
    const candidates = Array.isArray(value.candidates)
      ? value.candidates
          .filter((item): item is DirectSignal["candidates"][number] =>
            Boolean(item) && typeof (item as { candidate?: unknown }).candidate === "string",
          )
          .slice(0, 200)
      : [];
    return { v: 1, kind: value.kind, sdp: value.sdp, candidates };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ *
 * Bağlantı
 * ------------------------------------------------------------------ */

/** Bağlantı durumu (arayüzde yeşil “Bağlantıya Hazır ✓” göstergesi). */
export type DirectState = "idle" | "gathering" | "waiting" | "connecting" | "ready" | "error";

export type DirectEventHandlers = {
  onState?: (state: DirectState, detail?: string) => void;
  onMessage?: (message: CoMessage) => void;
  onFrame?: (dataUrl: string) => void;
  onOpen?: () => void;
  onClose?: () => void;
  /** Karşı tarafın mikrofonu açıldığında (yalnızca izin verildiyse). */
  onVoiceStream?: (stream: unknown) => void;
};

export const DIRECT_CHANNEL_LABEL = "crk-direct";

/** Kanal üzerinden giden kare mesajları (protokol sınırından bağımsız). */
export const FRAME_PREFIX = "CRKFRAME1:";
export const MAX_FRAME_CHARS = 512 * 1024;

/** JPEG data URL'ini tel biçimine çevirir (geçersizse `null`). */
export function encodeFrame(dataUrl: string): string | null {
  const value = String(dataUrl ?? "");
  if (!value.startsWith("data:image/jpeg;base64,")) return null;
  if (value.length < 64 || value.length > MAX_FRAME_CHARS) return null;
  return FRAME_PREFIX + value;
}

/** Tel biçiminden JPEG data URL'i (geçersizse `null`). */
export function decodeFrame(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith(FRAME_PREFIX)) return null;
  const value = raw.slice(FRAME_PREFIX.length);
  if (!value.startsWith("data:image/jpeg;base64,")) return null;
  if (value.length > MAX_FRAME_CHARS) return null;
  return value;
}

/** Cursor mesajı üretir (protokolün doğruladığı biçimde). */
export function cursorMessage(id: string, x: number, y: number): CoMessage {
  const point = clampCursor(x, y);
  return { v: 1, t: "cursor", id, x: point.x, y: point.y };
}

/** ICE toplama bitene kadar bekler (en çok `timeout` ms). */
export function waitForIceGathering(pc: RTCPeerConnection, timeout = ICE_GATHER_TIMEOUT_MS): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        pc.removeEventListener("icegatheringstatechange", onChange);
      } catch {
        /* yok sayılır */
      }
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") finish();
    };
    pc.addEventListener("icegatheringstatechange", onChange);
    setTimeout(finish, Math.max(250, timeout));
  });
}

type PcLike = Pick<
  RTCPeerConnection,
  | "createOffer"
  | "createAnswer"
  | "setLocalDescription"
  | "setRemoteDescription"
  | "addIceCandidate"
  | "createDataChannel"
  | "close"
  | "localDescription"
  | "iceGatheringState"
  | "connectionState"
  | "ondatachannel"
  | "onicecandidate"
  | "ontrack"
  | "addTrack"
  | "onconnectionstatechange"
  | "addEventListener"
  | "removeEventListener"
>;

type ChannelLike = {
  readyState?: string;
  send(data: string): void;
  close(): void;
  onopen?: ((event?: unknown) => void) | null;
  onclose?: ((event?: unknown) => void) | null;
  onmessage?: ((event: { data: unknown }) => void) | null;
  onerror?: ((event?: unknown) => void) | null;
};

export type DirectLinkOptions = {
  /** Görünen ad (tanıtım mesajı). */
  name: string;
  /** Bu tarafın kimliği (imleç anahtarı). */
  id: string;
  iceServers?: RTCIceServer[];
  /** Testler için `RTCPeerConnection` fabrikası. */
  createPeerConnection?: () => PcLike;
  /** ICE toplama süresi. */
  gatherTimeoutMs?: number;
  handlers?: DirectEventHandlers;
};

/**
 * Tek eşli, sunucusuz WebRTC bağlantısı.
 *
 * Sadece **veri kanalı** kurar; mikrofon/kamera **hiç istenmez**. Ses, arayüz
 * kullanıcıdan izin aldığında ayrı bir `RTCPeerConnection` üzerinden
 * (`coBrowseClient.publish`) eklenir — bu yüzden mikrofonu olmayan bir sanal
 * makinede bile imleçler ve oda bağlantısı çalışır.
 */
export class DirectLink {
  readonly role: "host" | "guest";
  readonly id: string;
  private readonly pc: PcLike;
  private channel: ChannelLike | null = null;
  private readonly handlers: DirectEventHandlers;
  private state: DirectState = "idle";
  private closed = false;

  constructor(
    role: "host" | "guest",
    pc: PcLike,
    options: DirectLinkOptions,
    channel: ChannelLike | null = null,
  ) {
    this.role = role;
    this.pc = pc;
    this.id = options.id;
    this.handlers = options.handlers ?? {};
    this.bindChannel(channel);
    this.watchConnection();
  }

  get currentState(): DirectState {
    return this.state;
  }

  get isReady(): boolean {
    return this.state === "ready";
  }

  private setState(state: DirectState, detail?: string): void {
    if (this.state === state) return;
    this.state = state;
    this.handlers.onState?.(state, detail);
  }

  private watchConnection(): void {
    this.pc.onconnectionstatechange = () => {
      const value = this.pc.connectionState;
      if (value === "connected") this.setState("ready");
      else if (value === "failed") this.setState("error", "Bağlantı kurulamadı (STUN/ICMP engelli olabilir)");
      else if (value === "connecting") this.setState("connecting");
      else if (value === "disconnected") this.setState("connecting");
      else if (value === "closed") this.setState("idle");
    };
    // Ses **yalnızca** karşı taraf eklediyse gelir (mikrofon zorunlu değil).
    this.pc.ontrack = (event: RTCTrackEvent) => {
      const stream = (event as unknown as { streams?: MediaStream[] })?.streams?.[0] ?? null;
      if (stream) this.handlers.onVoiceStream?.(stream);
    };
  }

  /**
   * Mikrofonu **yalnızca istendiğinde** bağlantıya ekler (`RTCRtpSender.addTrack`).
   *
   * Veri kanalı (imleçler, kareler) bu çağrıdan **etkilenmez**: mikrofon
   * reddedilse/olmasa da oda çalışmaya devam eder.
   */
  addVoice(stream: unknown): boolean {
    const tracks =
      stream && typeof (stream as { getAudioTracks?: () => unknown[] }).getAudioTracks === "function"
        ? ((stream as MediaStream).getAudioTracks() ?? [])
        : [];
    if (tracks.length === 0) return false;
    try {
      for (const track of tracks) this.pc.addTrack(track, stream as MediaStream);
      return true;
    } catch {
      return false;
    }
  }

  /** Eklenen mikrofonu geri alır (sessize alma / kapatma). */
  removeVoice(stream: unknown): void {
    try {
      const senders = (this.pc as unknown as { getSenders?: () => RTCRtpSender[] }).getSenders?.() ?? [];
      const tracks =
        stream && typeof (stream as { getAudioTracks?: () => unknown[] }).getAudioTracks === "function"
          ? (stream as MediaStream).getAudioTracks()
          : [];
      for (const sender of senders) {
        if (sender.track && tracks.includes(sender.track)) (this.pc as RTCPeerConnection).removeTrack(sender);
      }
    } catch {
      /* yok sayılır */
    }
  }

  private bindChannel(channel: ChannelLike | null): void {
    if (!channel) return;
    this.channel = channel;
    channel.onopen = () => {
      this.setState("ready");
      this.handlers.onOpen?.();
    };
    channel.onclose = () => {
      if (this.closed) return;
      this.setState("idle");
      this.handlers.onClose?.();
    };
    channel.onerror = () => this.setState("error", "Veri kanalı hatası");
    channel.onmessage = (event) => this.handleRaw(event?.data);
  }

  private handleRaw(raw: unknown): void {
    if (typeof raw !== "string") return;
    const frame = decodeFrame(raw);
    if (frame) {
      this.handlers.onFrame?.(frame);
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    const message = parsed as CoMessage;
    if (!message || typeof message !== "object" || !("t" in message)) return;
    this.handlers.onMessage?.(message);
  }

  /** Ham protokol mesajı gönderir (imleç, tanıtım, ses durumu…). */
  send(message: CoMessage): void {
    try {
      this.channel?.send(JSON.stringify(message));
    } catch {
      /* kanal kapalı */
    }
  }

  /** JPEG karesi gönderir (imleç mesajlarıyla aynı kanal). */
  sendFrame(dataUrl: string): boolean {
    const payload = encodeFrame(dataUrl);
    if (!payload) return false;
    try {
      this.channel?.send(payload);
      return true;
    } catch {
      return false;
    }
  }

  /** Konuk: oda sahibinin yanıt kodunu uygular. */
  async complete(answerCode: string): Promise<boolean> {
    const signal = decodeDirectCode(answerCode);
    if (!signal || signal.kind !== "answer") {
      this.setState("error", "Yanıt kodu geçersiz");
      return false;
    }
    try {
      await this.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
      for (const candidate of signal.candidates) {
        try {
          await this.pc.addIceCandidate(candidate);
        } catch {
          /* tek aday başarısız olabilir */
        }
      }
      this.setState("connecting");
      return true;
    } catch (error) {
      this.setState("error", error instanceof Error ? error.message : "Yanıt uygulanamadı");
      return false;
    }
  }

  /** Kapanır; tekrar kullanılamaz. */
  close(): void {
    this.closed = true;
    this.channel?.close();
    try {
      this.pc.close();
    } catch {
      /* yok sayılır */
    }
    this.setState("idle");
  }

  /* ---------------- fabrikalar ---------------- */

  private static peerConnection(options: DirectLinkOptions): PcLike {
    if (options.createPeerConnection) return options.createPeerConnection();
    const Ctor = (globalThis as { RTCPeerConnection?: typeof RTCPeerConnection }).RTCPeerConnection;
    if (!Ctor) throw new Error("WebRTC bu ortamda desteklenmiyor");
    return new Ctor(rtcConfiguration(options.iceServers));
  }

  private static collectCandidates(pc: PcLike): () => DirectSignal["candidates"] {
    const list: DirectSignal["candidates"] = [];
    pc.onicecandidate = (event: RTCPeerConnectionIceEvent) => {
      const candidate = event?.candidate;
      if (!candidate || !candidate.candidate) return;
      list.push({
        candidate: candidate.candidate,
        sdpMid: candidate.sdpMid ?? null,
        sdpMLineIndex: candidate.sdpMLineIndex ?? null,
      });
    };
    return () => list;
  }

  /** Oda sahibi: veri kanalını açar ve **teklif kodunu** üretir. */
  static async createHost(options: DirectLinkOptions): Promise<{ link: DirectLink; code: string }> {
    const pc = DirectLink.peerConnection(options);
    const collect = DirectLink.collectCandidates(pc);
    const channel = pc.createDataChannel(DIRECT_CHANNEL_LABEL, { ordered: true }) as unknown as ChannelLike;
    const link = new DirectLink("host", pc, options, channel);
    link.setState("gathering");

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc as RTCPeerConnection, options.gatherTimeoutMs ?? ICE_GATHER_TIMEOUT_MS);
    const candidates = collect();
    link.setState("waiting");

    const code = encodeDirectCode({
      v: 1,
      kind: "offer",
      sdp: pc.localDescription?.sdp ?? offer.sdp ?? "",
      candidates,
    });
    return { link, code };
  }

  /** Konuk: teklif kodunu uygular ve **yanıt kodunu** üretir. */
  static async createGuest(
    offerCode: string,
    options: DirectLinkOptions,
  ): Promise<{ link: DirectLink; answerCode: string }> {
    const signal = decodeDirectCode(offerCode);
    if (!signal || signal.kind !== "offer") throw new Error("Teklif kodu geçersiz");

    const pc = DirectLink.peerConnection(options);
    const collect = DirectLink.collectCandidates(pc);
    const link = new DirectLink("guest", pc, options, null);
    link.setState("connecting");

    pc.ondatachannel = (event: RTCDataChannelEvent) => {
      link.bindChannel(event.channel as unknown as ChannelLike);
    };

    await pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
    for (const candidate of signal.candidates) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        /* aday atlanır */
      }
    }

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc as RTCPeerConnection, options.gatherTimeoutMs ?? ICE_GATHER_TIMEOUT_MS);
    const candidates = collect();

    const answerCode = encodeDirectCode({
      v: 1,
      kind: "answer",
      sdp: pc.localDescription?.sdp ?? answer.sdp ?? "",
      candidates,
    });
    return { link, answerCode };
  }
}
