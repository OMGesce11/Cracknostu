/** PeerServer sadece Offer/Answer taşır; STUN sinyal sunucusu değildir. Dosya/ses bu soketten geçmez. */
import { identityPeerId } from "./coBrowse.ts";
import { decodeFriendCode, MAX_FRIEND_CODE_LENGTH } from "./friendRtc.ts";

export type FriendSignalState = "connecting" | "ready" | "offline" | "taken";
export type FriendSignalTransport = {
  start(): void;
  stop(): void;
  send(code: string): boolean;
};
export type FriendSignalOptions = {
  code: string;
  onCode: (code: string) => void;
  onState: (state: FriendSignalState) => void;
  /** Testlerde yerel PeerServer; üretimde sabit genel servis. */
  url?: string;
  createWebSocket?: (url: string) => WebSocket;
};
export class FriendSignal implements FriendSignalTransport {
  private socket: WebSocket | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private timeout: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  private state: FriendSignalState = "offline";
  private attempt = 0;
  private readonly token = crypto.randomUUID();
  private readonly options: FriendSignalOptions;
  constructor(options: FriendSignalOptions) {
    this.options = options;}
  start() { if (!this.stopped) return; this.stopped = false; this.connect(); }
  private publish(state: FriendSignalState) { this.state = state; this.options.onState(state); }
  private clearSocket() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.timeout) clearTimeout(this.timeout);
    this.heartbeat = this.timeout = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) { socket.onclose = socket.onerror = socket.onmessage = null; socket.close(); }
  }
  private connect() {
    if (this.stopped) return;
    this.publish("connecting");
    const url = new URL(this.options.url ?? "wss://0.peerjs.com/peerjs");
    url.searchParams.set("key", "peerjs");
    url.searchParams.set("id", identityPeerId(this.options.code));
    url.searchParams.set("token", this.token);
    url.searchParams.set("version", "1.5.5");
    const fail = () => {
      if (this.stopped || this.socket !== socket) return;
      this.clearSocket();
      this.publish("offline");
      this.retry = setTimeout(() => { this.retry = null; this.connect(); }, Math.min(30_000, 5000 * ++this.attempt));
    };
    let socket: WebSocket;
    try {
      socket = this.options.createWebSocket?.(url.href) ?? new WebSocket(url.href);
      this.socket = socket;
    } catch {
      this.publish("offline");
      this.retry = setTimeout(() => { this.retry = null; this.connect(); }, 15_000);
      return;
    }
    this.timeout = setTimeout(fail, 7000);
    socket.onerror = fail;
    socket.onclose = fail;
    socket.onmessage = (event) => {
      if (this.stopped || this.socket !== socket || typeof event.data !== "string" || event.data.length > MAX_FRIEND_CODE_LENGTH + 2048) return;
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "OPEN") {
          if (this.timeout) clearTimeout(this.timeout);
          this.timeout = null;
          this.attempt = 0;
          this.publish("ready");
          this.heartbeat = setInterval(() => {
            try { socket.send(JSON.stringify({ type: "HEARTBEAT" })); } catch { fail(); }
          }, 5000);
        } else if (msg.type === "ID-TAKEN") {
          this.clearSocket();
          this.publish("taken");
          // Aynı kimlikle ikinci pencere/cihaz ilk oturumu düşürmesin.
          this.retry = setTimeout(() => { this.retry = null; this.connect(); }, 30_000);
        } else if (msg.type === "ERROR") fail();
        else if (["OFFER", "ANSWER"].includes(msg.type) && msg.payload?.cracknostu === 1 && typeof msg.payload.code === "string") {
          const code = decodeFriendCode(msg.payload.code);
          if (code && code.to === this.options.code && identityPeerId(code.from) === msg.src &&
              code.session === msg.payload.connectionId && msg.type === code.kind.toUpperCase()) this.options.onCode(msg.payload.code);
        }
      } catch { /* Beklenmeyen sinyal, RTC oturumunu etkilemez. */ }
    };
  }
  send(text: string): boolean {
    const code = decodeFriendCode(text);
    if (!code || code.from !== this.options.code || this.state !== "ready" || this.socket?.readyState !== 1) return false;
    try {
      this.socket.send(JSON.stringify({ type: code.kind.toUpperCase(), dst: identityPeerId(code.to), payload: {
        type: "data", connectionId: code.session, cracknostu: 1, code: text,
      } }));
      return true;
    } catch { return false; }
  }
  stop() {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.clearSocket();
  }
}
