/** Arkadaş başına TEK RTCPeerConnection: 64 KB dosya, imleç/oda ve DTLS-SRTP ses. */
import { decodeDirectCode, encodeDirectCode, rtcConfiguration, waitForIceGathering, MAX_DIRECT_CODE_LENGTH } from "./coBrowseDirect.ts";
import { deriveCodeFromJwk, isCrkCode, signWithIdentity, verifySignature, toBase64Url, fromBase64Url, type CracknostuIdentity, type IdentityPublicKey } from "./identity.ts";
import type { TransferWire } from "./p2pTransfer.ts";

export const FRIEND_CODE_PREFIX = "CRK-FRIEND-1.";
export const MAX_FRIEND_CODE_LENGTH = 384 * 1024;
export type FriendSignalCode = { v: 1; session: string; from: string; to: string; kind: "offer" | "answer"; rtc: string };
export function encodeFriendCode(value: FriendSignalCode): string {
  return FRIEND_CODE_PREFIX + toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}
export function decodeFriendCode(text: string): FriendSignalCode | null {
  if (!text.startsWith(FRIEND_CODE_PREFIX) || text.length > MAX_FRIEND_CODE_LENGTH) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(fromBase64Url(text.slice(FRIEND_CODE_PREFIX.length)))) as FriendSignalCode;
    if (value.v !== 1 || !/^[a-zA-Z0-9_-]{8,80}$/.test(value.session) || !isCrkCode(value.from) || !isCrkCode(value.to) || value.from === value.to ||
        !["offer", "answer"].includes(value.kind) || typeof value.rtc !== "string" || value.rtc.length > MAX_DIRECT_CODE_LENGTH || decodeDirectCode(value.rtc)?.kind !== value.kind) return null;
    return value;
  } catch { return null; }
}

export type FriendRtcState = "connecting" | "authenticating" | "ready" | "closed" | "error";
export type FriendHello = { t: "friend-hello"; code: string; name: string; nonce: string; key: IdentityPublicKey };
export type FriendRtcOptions = {
  identity: CracknostuIdentity;
  peerCode: string;
  name: () => string;
  initiator: boolean;
  createPeerConnection?: () => RTCPeerConnection;
  gatherTimeoutMs?: number;
  onState: (state: FriendRtcState, error?: string) => void;
  onReady: (hello: FriendHello, wire: TransferWire) => void;
  onControl: (message: Record<string, unknown>) => void;
  onBinary: (chunk: ArrayBuffer) => void;
  onVoice: (stream: MediaStream) => void;
};

export class FriendRtcLink {
  readonly pc: RTCPeerConnection;
  private channel: RTCDataChannel | null = null;
  private state: FriendRtcState = "connecting";
  private hello: FriendHello;
  private remote: FriendHello | null = null;
  private signed = false;
  private verified = false;
  private authorized = false;
  private remoteConfirmed = false;
  private authenticating = Promise.resolve();
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private disconnected: ReturnType<typeof setTimeout> | null = null;
  private voice: RTCRtpSender | null = null;

  private readonly options: FriendRtcOptions;
  constructor(options: FriendRtcOptions) {
    this.options = options;
    this.pc = options.createPeerConnection?.() ?? new RTCPeerConnection(rtcConfiguration());
    this.hello = { t: "friend-hello", code: options.identity.code, name: options.name().trim().slice(0, 64) || options.identity.label,
      nonce: crypto.randomUUID(), key: options.identity.publicJwk };
    // Sessiz bir sendrecv m-line başlangıç SDP'sinde müzakere edilir. Sonradan
    // replaceTrack(mikrofon) yapılır; sinyal servisi gitse de yeniden SDP gerekmez.
    if (options.initiator) {
      this.voice = this.pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
      this.bind(this.pc.createDataChannel("crk-friend-v1", { ordered: true }));
    } else this.pc.ondatachannel = (event) => {
      if (event.channel.label !== "crk-friend-v1" || this.channel) { event.channel.close(); return; }
      this.bind(event.channel);
    };
    this.pc.ontrack = (event) => {
      if (event.track.kind !== "audio") return;
      // streamless transceiver track'leri de gerçek MediaStream olarak çalınır.
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      // Yetkilendirmeden önce gelen ses DOM'a/oynatıcıya ulaşmaz.
      if (this.authorized) options.onVoice(stream);
      else this.pendingVoice = stream;
    };
    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState === "failed") this.close("WebRTC bağlantısı kurulamadı. Bu ağ TURN gerektiriyor olabilir.");
      if (this.pc.connectionState === "disconnected") {
        if (!this.disconnected) this.disconnected = setTimeout(() => this.close("Arkadaş bağlantısı kesildi"), 15_000);
      } else { if (this.disconnected) clearTimeout(this.disconnected); this.disconnected = null; }
    };
  }
  private pendingVoice: MediaStream | null = null;
  get ready(): boolean { return this.state === "ready"; }
  get bufferedAmount(): number { return this.channel?.bufferedAmount ?? 0; }
  private publish(state: FriendRtcState, error?: string) { this.state = state; this.options.onState(state, error); }
  private bind(channel: RTCDataChannel) {
    this.channel = channel;
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = 128 * 1024;
    channel.onopen = () => {
      this.publish("authenticating");
      this.timeout = setTimeout(() => this.close("Arkadaş kimliği doğrulanamadı (zaman aşımı)"), 15_000);
      channel.send(JSON.stringify(this.hello));
    };
    channel.onclose = () => this.close();
    channel.onerror = () => this.close("Arkadaş veri kanalı kapandı");
    channel.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        if (!this.authorized) { this.close("Onaysız ikili veri reddedildi"); return; }
        if (event.data.byteLength > 64 * 1024) { this.close("Geçersiz veri parçası"); return; }
        this.options.onBinary(event.data);
        return;
      }
      if (typeof event.data !== "string" || event.data.length > 64 * 1024) { this.close("Geçersiz arkadaş mesajı"); return; }
      let msg: Record<string, unknown>;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
      if (typeof msg.t === "string" && msg.t.startsWith("friend-")) {
        this.authenticating = this.authenticating.then(() => this.authenticate(msg)).catch(() => this.close("Arkadaş kimliği doğrulanamadı"));
      } else if (this.authorized) this.options.onControl(msg);
    };
  }

  private transcript(): string {
    if (!this.remote) throw new Error("Karşı kimlik yok");
    // İmzalar bu oturuma VE iki DTLS sertifikasına bağlıdır. Sinyal sunucusu
    // geçmiş el sıkışmasını oynatarak veya iki RTC bağlantısını araya koyarak
    // arkadaşın anahtarına sahipmiş gibi davranamaz.
    const identities = [this.hello, this.remote].sort((a, b) => a.code.localeCompare(b.code));
    const fingerprints = [this.pc.localDescription?.sdp, this.pc.remoteDescription?.sdp]
      .flatMap((sdp) => sdp?.match(/^a=fingerprint:sha-256 [A-Fa-f0-9:]+/gm) ?? []).sort();
    if (fingerprints.length < 2) throw new Error("DTLS parmak izi yok");
    return "cracknostu-friend-v1\n" + identities.map((hello) => `${hello.code}:${hello.nonce}:${hello.name}`).join("\n") + "\n" + fingerprints.join("\n");
  }
  private async authenticate(msg: Record<string, unknown>) {
    if (["closed", "error"].includes(this.state)) return;
    if (msg.t === "friend-hello") {
      if (this.remote || msg.code !== this.options.peerCode || typeof msg.name !== "string" || msg.name.length > 64 ||
          typeof msg.nonce !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(msg.nonce)) throw new Error("Yanlış arkadaş");
      const key = msg.key as IdentityPublicKey;
      if (!key || key.kty !== "EC" || key.crv !== "P-256" || typeof key.x !== "string" || typeof key.y !== "string" || key.x.length !== 43 || key.y.length !== 43 || deriveCodeFromJwk(key) !== msg.code) throw new Error("Yanlış anahtar");
      this.remote = { t: "friend-hello", code: msg.code as string, name: msg.name, nonce: msg.nonce, key: { kty: "EC", crv: "P-256", x: key.x, y: key.y } };
      const signature = await signWithIdentity(this.options.identity, this.transcript());
      if (!this.channel || ["closed", "error"].includes(this.state)) return;
      this.signed = true;
      this.channel.send(JSON.stringify({ t: "friend-proof", signature }));
    } else if (msg.t === "friend-proof") {
      if (!this.remote || this.verified || typeof msg.signature !== "string" || msg.signature.length > 256 ||
          !await verifySignature(this.remote.key, this.transcript(), msg.signature)) throw new Error("İmza geçersiz");
      this.verified = true;
      this.channel?.send(JSON.stringify({ t: "friend-confirm" }));
    } else if (msg.t === "friend-confirm") this.remoteConfirmed = true;
    this.maybeReady();
  }
  private maybeReady() {
    if (!this.signed || !this.verified || !this.remoteConfirmed || !this.remote || !this.channel || this.authorized || ["closed", "error"].includes(this.state)) return;
    this.authorized = true;
    if (this.timeout) clearTimeout(this.timeout);
    this.timeout = null;
    this.publish("ready");
    this.options.onReady(this.remote, this.channel as unknown as TransferWire);
    if (this.pendingVoice) { this.options.onVoice(this.pendingVoice); this.pendingVoice = null; }
  }

  async createOffer(): Promise<string> {
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await waitForIceGathering(this.pc, this.options.gatherTimeoutMs ?? 5000);
    if (["closed", "error"].includes(this.state)) throw new Error("Bağlantı kapandı");
    return encodeDirectCode({ v: 1, kind: "offer", sdp: this.pc.localDescription!.sdp, candidates: [] });
  }
  async answer(code: string): Promise<string> {
    const signal = decodeDirectCode(code);
    if (signal?.kind !== "offer") throw new Error("Teklif kodu geçersiz");
    await this.pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
    for (const candidate of signal.candidates) await this.pc.addIceCandidate(candidate).catch(() => {});
    this.voice = this.pc.getTransceivers().find((item) => item.receiver.track.kind === "audio")?.sender ?? null;
    // Yanıtta da sendrecv: alıcı ileride mikrofon açabilir, o an izin istenmez.
    for (const item of this.pc.getTransceivers()) if (item.receiver.track.kind === "audio") item.direction = "sendrecv";
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await waitForIceGathering(this.pc, this.options.gatherTimeoutMs ?? 5000);
    if (["closed", "error"].includes(this.state)) throw new Error("Bağlantı kapandı");
    return encodeDirectCode({ v: 1, kind: "answer", sdp: this.pc.localDescription!.sdp, candidates: [] });
  }
  async applyAnswer(code: string): Promise<void> {
    const signal = decodeDirectCode(code);
    if (signal?.kind !== "answer") throw new Error("Yanıt kodu geçersiz");
    if (this.pc.signalingState !== "have-local-offer") return;
    await this.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
    for (const candidate of signal.candidates) await this.pc.addIceCandidate(candidate).catch(() => {});
  }
  send(message: Record<string, unknown>): boolean {
    if (!this.ready || !this.channel || this.channel.readyState !== "open") return false;
    const text = JSON.stringify(message);
    if (new TextEncoder().encode(text).byteLength > 60 * 1024 || this.channel.bufferedAmount > 768 * 1024) return false;
    try { this.channel.send(text); return true; } catch { return false; }
  }
  async setVoice(stream: MediaStream | null): Promise<void> {
    if (!this.voice) throw new Error("Bu cihaz ses kanalını desteklemiyor; veri bağlantısı açık");
    const track = stream?.getAudioTracks()[0] ?? null;
    if (stream && !track) throw new Error("Mikrofon izi yok; veri bağlantısı açık");
    await this.voice.replaceTrack(track);
  }
  close(error?: string) {
    if (["closed", "error"].includes(this.state)) return;
    this.publish(error ? "error" : "closed", error);
    this.authorized = false;
    if (this.timeout) clearTimeout(this.timeout);
    if (this.disconnected) clearTimeout(this.disconnected);
    this.timeout = this.disconnected = null;
    this.pendingVoice = null;
    this.channel?.close();
    this.pc.close();
  }
}
