import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_ICE_SERVERS,
  DIRECT_CODE_PREFIX,
  DirectLink,
  cursorMessage,
  decodeDirectCode,
  decodeFrame,
  encodeDirectCode,
  encodeFrame,
  GOOGLE_STUN_URLS,
  MAX_DIRECT_CODE_LENGTH,
  rtcConfiguration,
  type DirectLinkOptions,
} from "./coBrowseDirect.ts";
import { decodeMessage, encodeMessage } from "./coBrowse.ts";

/* ------------------------------------------------------------------ *
 * Sahte WebRTC — iki `RTCPeerConnection` yerine tek ağ üzerinde
 * eşleşen kanallar. Gerçek SDP/ICE yok; **kod ve mesaj akışı** gerçek.
 * ------------------------------------------------------------------ */

type Handler = (payload?: unknown) => void;

class FakeChannel {
  label: string;
  peer: FakeChannel | null = null;
  readyState = "connecting";
  onopen: Handler | null = null;
  onclose: Handler | null = null;
  onerror: Handler | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;

  constructor(label: string) {
    this.label = label;
  }

  send(data: string): void {
    if (this.readyState !== "open") throw new Error("kanal kapalı");
    queueMicrotask(() => this.peer?.onmessage?.({ data }));
  }

  open(): void {
    this.readyState = "open";
    this.onopen?.();
  }

  close(): void {
    this.readyState = "closed";
    this.onclose?.();
  }
}

class FakeNetwork {
  hostPc: FakePc | null = null;
  guestPc: FakePc | null = null;
  hostChannel: FakeChannel | null = null;
  guestChannel: FakeChannel | null = null;
  pendingChannel: FakeChannel | null = null;
}

class FakePc {
  network: FakeNetwork;
  localDescription: { type: string; sdp: string } | null = null;
  remoteDescription: { type: string; sdp: string } | null = null;
  iceGatheringState = "complete";
  connectionState = "new";
  ondatachannel: ((event: { channel: FakeChannel }) => void) | null = null;
  onicecandidate: ((event: { candidate: unknown }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  ontrack: ((event: unknown) => void) | null = null;
  senders: { track: unknown }[] = [];
  channel: FakeChannel | null = null;
  closed = false;

  constructor(network: FakeNetwork) {
    this.network = network;
  }

  addEventListener(): void {}
  removeEventListener(): void {}

  createDataChannel(label: string): FakeChannel {
    const host = new FakeChannel(label);
    const guest = new FakeChannel(label);
    host.peer = guest;
    guest.peer = host;
    this.channel = host;
    this.network.hostChannel = host;
    this.network.guestChannel = guest;
    this.network.pendingChannel = guest;
    return host;
  }

  async createOffer(): Promise<{ type: string; sdp: string }> {
    return { type: "offer", sdp: "v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n" };
  }

  async createAnswer(): Promise<{ type: string; sdp: string }> {
    return { type: "answer", sdp: "v=0\r\no=- 2 2 IN IP4 127.0.0.1\r\n" };
  }

  async setLocalDescription(description: { type: string; sdp: string }): Promise<void> {
    this.localDescription = description;
    if (description.type === "offer") this.network.hostPc = this;
    else this.network.guestPc = this;
  }

  async setRemoteDescription(description: { type: string; sdp: string }): Promise<void> {
    this.remoteDescription = description;
    if (description.type === "offer" && this.network.pendingChannel) {
      // Konuk tarafı kanalın öbür ucunu alır.
      queueMicrotask(() => this.ondatachannel?.({ channel: this.network.pendingChannel as FakeChannel }));
    }
  }

  async addIceCandidate(): Promise<void> {}

  addTrack(track: unknown): void {
    this.senders.push({ track });
  }

  getSenders(): { track: unknown }[] {
    return this.senders;
  }

  removeTrack(): void {}

  close(): void {
    this.closed = true;
    this.connectionState = "closed";
    this.onconnectionstatechange?.();
  }

  /** Test yardımcısı: bağlantı kurulmuş gibi davran. */
  connect(): void {
    this.connectionState = "connected";
    this.onconnectionstatechange?.();
    this.network.hostChannel?.open();
    this.network.guestChannel?.open();
  }
}

const settle = async (rounds = 4): Promise<void> => {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
};

const linkOptions = (
  network: FakeNetwork,
  name: string,
  id: string,
  extra: Partial<DirectLinkOptions> = {},
): DirectLinkOptions => ({
  name,
  id,
  createPeerConnection: () => new FakePc(network) as unknown as RTCPeerConnection,
  gatherTimeoutMs: 10,
  ...extra,
});

/* ------------------------------------------------------------------ *
 * 1 · STUN yapılandırması
 * ------------------------------------------------------------------ */

test("STUN: Google sunucuları yapılandırmada", () => {
  const urls = DEFAULT_ICE_SERVERS.flatMap((server) =>
    Array.isArray(server.urls) ? server.urls : [server.urls],
  );
  for (const url of GOOGLE_STUN_URLS) {
    assert.ok(urls.includes(url), `${url} eksik`);
  }
  assert.ok(urls.every((url) => url.startsWith("stun:")));
});

test("STUN: rtcConfiguration aday havuzu ve birleştirme politikası", () => {
  const config = rtcConfiguration([{ urls: "turn:example.test:3478" }]);
  assert.equal(config.iceCandidatePoolSize, 4);
  assert.equal(config.bundlePolicy, "max-bundle");
  assert.equal(config.iceServers?.length, DEFAULT_ICE_SERVERS.length + 1);
});

/* ------------------------------------------------------------------ *
 * 2 · Kodlama
 * ------------------------------------------------------------------ */

test("kod: teklif kodu gidiş-dönüş", () => {
  const signal = {
    v: 1 as const,
    kind: "offer" as const,
    sdp: "v=0\r\no=- 42 42 IN IP4 0.0.0.0\r\n",
    candidates: [{ candidate: "candidate:1 1 udp 2122260223 192.168.1.2 5000 typ host", sdpMid: "0", sdpMLineIndex: 0 }],
  };
  const code = encodeDirectCode(signal);
  assert.ok(code.startsWith(DIRECT_CODE_PREFIX));
  const decoded = decodeDirectCode(code);
  assert.deepEqual(decoded, signal);
});

test("kod: bozuk/yanlış girdiler reddedilir", () => {
  assert.equal(decodeDirectCode(""), null);
  assert.equal(decodeDirectCode("merhaba"), null);
  assert.equal(decodeDirectCode(DIRECT_CODE_PREFIX + "!!!bozuk!!!"), null);
  const huge = DIRECT_CODE_PREFIX + "A".repeat(MAX_DIRECT_CODE_LENGTH);
  assert.equal(decodeDirectCode(huge), null);
  // v=2 kodu gelecekteki sürüm: sessizce yok sayılır.
  const future = encodeDirectCode({ v: 2 as unknown as 1, kind: "offer", sdp: "v=0\r\nabc", candidates: [] });
  assert.equal(decodeDirectCode(future), null);
});

/* ------------------------------------------------------------------ *
 * 3 · Sunucusuz el sıkışma ve mesaj akışı
 * ------------------------------------------------------------------ */

test("doğrudan: mikrofon olmadan veri kanalı kurulur ve imleç akar", async () => {
  const network = new FakeNetwork();
  const hostMessages: unknown[] = [];
  const guestMessages: unknown[] = [];

  const { link: host, code } = await DirectLink.createHost(
    linkOptions(network, "Kaptan", "host-1", {
      handlers: { onMessage: (message) => hostMessages.push(message) },
    }),
  );
  assert.equal(host.role, "host");
  assert.equal(host.currentState, "waiting");
  assert.ok(code.startsWith(DIRECT_CODE_PREFIX));

  const { link: guest, answerCode } = await DirectLink.createGuest(
    code,
    linkOptions(network, "Ada", "guest-1", {
      handlers: { onMessage: (message) => guestMessages.push(message) },
    }),
  );
  assert.equal(guest.role, "guest");
  assert.ok(answerCode.startsWith(DIRECT_CODE_PREFIX));

  const completed = await host.complete(answerCode);
  assert.equal(completed, true);

  // Taşıma "bağlanır" — iki taraf da yeşil göstergeye geçer.
  (network.hostPc as FakePc).connect();
  await settle();
  assert.equal(host.currentState, "ready");
  assert.equal(guest.currentState, "ready");
  assert.equal(host.isReady, true);

  // Mikrofon istenmedi: hiçbir track eklenmedi.
  assert.equal(((network.hostPc as FakePc).getSenders() ?? []).length, 0);

  // Konuk imleci oda sahibine ulaşır (protokol doğrulamasından geçer).
  guest.send(cursorMessage("guest-1", 0.25, 0.75));
  await settle();
  const received = hostMessages.map((message) => decodeMessage(encodeMessage(message as never)));
  assert.ok(received.some((message) => message?.t === "cursor" && message.id === "guest-1" && message.x > 0.2));

  // Oda sahibi de imleç gönderir (iki yön).
  host.send(cursorMessage("host-1", 0.1, 0.9));
  await settle();
  const back = guestMessages.map((message) => decodeMessage(encodeMessage(message as never)));
  assert.ok(back.some((message) => message?.t === "cursor" && message.id === "host-1"));
});

test("doğrudan: JPEG kareleri kanal üzerinden akar", async () => {
  const network = new FakeNetwork();
  const frames: string[] = [];
  const { link: host, code } = await DirectLink.createHost(linkOptions(network, "Kaptan", "host-2"));
  const { link: guest, answerCode } = await DirectLink.createGuest(
    code,
    linkOptions(network, "Ada", "guest-2", { handlers: { onFrame: (frame) => frames.push(frame) } }),
  );
  await host.complete(answerCode);
  (network.hostPc as FakePc).connect();
  await settle();

  const jpeg = "data:image/jpeg;base64," + "A".repeat(200);
  assert.equal(host.sendFrame(jpeg), true);
  await settle();
  assert.deepEqual(frames, [jpeg]);

  // Geçersiz kare gönderilmez.
  assert.equal(host.sendFrame("data:text/plain;base64,AAAA"), false);
  assert.equal(encodeFrame("nope"), null);
  assert.equal(decodeFrame("CRKFRAME1:data:text/plain;base64,AAAA"), null);
});

test("doğrudan: mikrofon yalnızca istendiğinde eklenir", async () => {
  const network = new FakeNetwork();
  const { link } = await DirectLink.createHost(linkOptions(network, "Kaptan", "host-3"));
  const pc = network.hostPc as FakePc;
  assert.equal(pc.senders.length, 0);
  // İz olmadan ekleme reddedilir (veri kanalı bozulmaz).
  assert.equal(link.addVoice(null), false);
  assert.equal(pc.senders.length, 0);

  const track = { kind: "audio", id: "mic" };
  const stream = { getAudioTracks: () => [track] };
  assert.equal(link.addVoice(stream), true);
  assert.equal(pc.senders.length, 1);
  assert.equal(pc.senders[0].track, track);
});

test("doğrudan: geçersiz yanıt kodu bağlantıyı bozmaz, hata bildirir", async () => {
  const network = new FakeNetwork();
  const states: string[] = [];
  const { link } = await DirectLink.createHost(
    linkOptions(network, "Kaptan", "host-4", { handlers: { onState: (state) => states.push(state) } }),
  );
  assert.equal(await link.complete("saçma-kod"), false);
  assert.equal(link.currentState, "error");
  assert.ok(states.includes("error"));
});

test("doğrudan: konuk teklif kodunu reddeder", async () => {
  const network = new FakeNetwork();
  await assert.rejects(
    () => DirectLink.createGuest("bozuk", linkOptions(network, "Ada", "guest-4")),
    /Teklif kodu geçersiz/,
  );
});
