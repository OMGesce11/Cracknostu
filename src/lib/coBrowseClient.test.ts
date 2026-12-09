import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CoBrowseClient,
  type DataConnectionLike,
  type MediaCallLike,
  type PeerFactory,
  type PeerHandleLike,
} from "./coBrowseClient.ts";
import { makeRoomCode, roomPeerId } from "./coBrowse.ts";
import { createIdentity } from "./identity.ts";

/* ------------------------------------------------------------------ *
 * Sahte sinyal ağı — PeerJS'in kullandığımız yüzeyini taklit eder.
 * İki istemci arasında gerçek mesajlar akar; WebRTC çalışmaz.
 * ------------------------------------------------------------------ */

type Handler = (payload?: unknown) => void;

class FakeConnection implements DataConnectionLike {
  peer: string;
  remote: FakeConnection | null = null;
  private handlers: Record<string, Handler[]> = {};
  closed = false;

  constructor(peer: string) {
    this.peer = peer;
  }

  on(event: string, handler: Handler): void {
    (this.handlers[event] ??= []).push(handler);
  }

  emit(event: string, payload?: unknown): void {
    for (const handler of this.handlers[event] ?? []) handler(payload);
  }

  send(data: string): void {
    if (this.closed) return;
    queueMicrotask(() => this.remote?.emit("data", data));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    queueMicrotask(() => {
      this.remote?.emit("close");
      this.emit("close");
    });
  }
}

class FakeCall implements MediaCallLike {
  peer: string;
  metadata: { kind?: string };
  answered = false;
  closed = false;
  private handlers: Record<string, Handler[]> = {};

  constructor(peer: string, metadata: { kind?: string }) {
    this.peer = peer;
    this.metadata = metadata;
  }

  on(event: string, handler: Handler): void {
    (this.handlers[event] ??= []).push(handler);
  }

  emit(event: string, payload?: unknown): void {
    for (const handler of this.handlers[event] ?? []) handler(payload);
  }

  answer(): void {
    this.answered = true;
  }

  close(): void {
    this.closed = true;
    this.emit("close");
  }
}

class FakePeer implements PeerHandleLike {
  id: string;
  network: FakeNetwork;
  connections: FakeConnection[] = [];
  private handlers: Record<string, Handler[]> = {};
  closed = false;

  constructor(id: string, network: FakeNetwork) {
    this.id = id;
    this.network = network;
  }

  on(event: string, handler: Handler): void {
    (this.handlers[event] ??= []).push(handler);
  }

  emit(event: string, payload?: unknown): void {
    for (const handler of this.handlers[event] ?? []) handler(payload);
  }

  connect(id: string): DataConnectionLike {
    const target = this.network.peers.get(id);
    if (!target) throw new Error("peer-unavailable");

    const mine = new FakeConnection(id);
    const theirs = new FakeConnection(this.id);
    mine.remote = theirs;
    theirs.remote = mine;

    this.connections.push(mine);
    target.connections.push(theirs);

    queueMicrotask(() => {
      mine.emit("open");
      theirs.emit("open");
      target.emit("connection", theirs);
    });
    return mine;
  }

  call(id: string, _stream: unknown, metadata?: { kind?: string }): MediaCallLike {
    const target = this.network.peers.get(id);
    const call = new FakeCall(id, metadata ?? {});
    if (target) queueMicrotask(() => target.emit("call", call));
    return call;
  }

  disconnect(): void {
    this.closeAll();
  }

  destroy(): void {
    this.closeAll();
  }

  /** Gerçek PeerJS gibi: bağlantı kesilince açık kanallar kapanır. */
  private closeAll(): void {
    this.closed = true;
    this.network.peers.delete(this.id);
    for (const conn of this.connections.splice(0)) conn.close();
  }
}

class FakeNetwork {
  peers = new Map<string, FakePeer>();

  factory: PeerFactory = async (id: string) => {
    if (this.peers.has(id)) {
      const error = new Error("ID is taken");
      throw error;
    }
    const peer = new FakePeer(id, this);
    this.peers.set(id, peer);
    // Gerçek PeerJS'te "open" soket bağlandıktan sonra gelir; işleyicilerin
    // önce kaydedilmesi için bir sonraki makro göreve bırakıyoruz.
    setTimeout(() => peer.emit("open"), 0);
    return peer;
  };
}

const settle = async (rounds = 6): Promise<void> => {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
};

const clientFor = (
  network: FakeNetwork,
  name: string,
  extra: Partial<ConstructorParameters<typeof CoBrowseClient>[0]> = {},
) =>
  new CoBrowseClient({
    name,
    peerFactory: network.factory,
    makeId: () => `crk-guest-${Math.random().toString(36).slice(2, 8)}`,
    ...extra,
  });

/* ---------------------------- testler ---------------------------- */

test("host oda kodu üretir ve yayına geçer", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  await settle();

  assert.match(code, /^CRK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2}$/);
  assert.equal(host.getState().role, "host");
  assert.equal(host.getState().roomCode, code);
  assert.equal(host.getState().participants.length, 1);
  assert.equal(host.getState().participants[0].host, true);
  assert.equal(host.getState().status, "live");
  host.destroy();
});

test("konuk odaya katılır: iki taraf da birbirini görür", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();

  const guest = clientFor(network, "Ada");
  assert.equal(await guest.join(code), true);
  await settle(10);

  const hostState = host.getState();
  const guestState = guest.getState();
  assert.equal(hostState.participants.length, 2, JSON.stringify(hostState.participants));
  assert.equal(guestState.participants.length, 2);
  assert.equal(guestState.status, "live");
  assert.ok(guestState.participants.some((item) => item.name === "Kaptan" && item.host));
  assert.ok(hostState.participants.some((item) => item.name === "Ada" && !item.host));
  // Konuk varsayılan olarak "sadece izle".
  assert.equal(guestState.participants.find((item) => item.name === "Ada")?.mode, "watch");

  host.destroy();
  guest.destroy();
});

test("imleçler host üzerinden diğer konuklara dağıtılır", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  const ada = clientFor(network, "Ada");
  const bora = clientFor(network, "Bora");
  await ada.join(code);
  await bora.join(code);
  await settle(12);

  const adaId = ada.getState().selfId;
  ada.getState();
  ada.sendCursor(0.25, 0.75);
  await settle(8);

  const hostCursor = host.getState().cursors[adaId];
  assert.ok(hostCursor, "host konuğun imlecini görmeli");
  assert.equal(hostCursor.x, 0.25);
  assert.equal(hostCursor.y, 0.75);
  assert.equal(hostCursor.color, ada.getState().participants.find((item) => item.id === adaId)?.color);

  // Yıldız topoloji: Bora da Ada'nın imlecini görür.
  const relayed = bora.getState().cursors[adaId];
  assert.ok(relayed, "imleç diğer konuğa iletilmeli");

  host.destroy();
  ada.destroy();
  bora.destroy();
});

test("imleç yayın hızı sınırlanır (throttle)", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  const guest = clientFor(network, "Ada");
  await guest.join(code);
  await settle(10);

  const seen: number[] = [];
  host.subscribe((state) => {
    const cursor = state.cursors[guest.getState().selfId];
    if (cursor) seen.push(cursor.x);
  });

  for (let index = 0; index < 40; index += 1) {
    guest.sendCursor(index / 40, 0.5);
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  await settle(8);

  assert.ok(seen.length > 0, "en az bir imleç iletilmeli");
  assert.ok(seen.length < 40, `40 güncellemenin tamamı gitmemeli (giden: ${seen.length})`);

  host.destroy();
  guest.destroy();
});

test("host modu değiştirir: sadece izle → ortak kullanım", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  const guest = clientFor(network, "Ada");
  await guest.join(code);
  await settle(10);

  assert.equal(host.getState().mode, "watch");
  assert.equal(guest.getState().participants.find((item) => !item.host)?.mode, "watch");

  host.setRoomMode("control");
  await settle(8);

  assert.equal(host.getState().mode, "control");
  assert.equal(guest.getState().mode, "control");
  assert.equal(guest.getState().participants.find((item) => !item.host)?.mode, "control");

  // Konuk artık kontrol gönderebilir; host olayı alır.
  const actions: string[] = [];
  host.onControl((message) => actions.push(message.action));

  const guestPeer = guest.getState().selfId;
  // Doğrudan alt katmana mesaj gönder: yetki verildiği için host kabul etmeli.
  (guest as unknown as { send: (message: unknown) => void }).send({
    v: 1,
    t: "control",
    id: guestPeer,
    action: "click",
    x: 0.5,
    y: 0.5,
  });
  await settle(6);
  assert.deepEqual(actions, ["click"]);

  host.destroy();
  guest.destroy();
});

test("sadece izle modunda kontrol mesajı yok sayılır", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  const guest = clientFor(network, "Ada");
  await guest.join(code);
  await settle(10);

  const actions: string[] = [];
  host.onControl((message) => actions.push(message.action));

  (guest as unknown as { send: (message: unknown) => void }).send({
    v: 1,
    t: "control",
    id: guest.getState().selfId,
    action: "scroll",
    dy: 120,
  });
  await settle(6);
  assert.deepEqual(actions, [], "izle modunda kontrol reddedilir");

  host.destroy();
  guest.destroy();
});

test("ses durumu katılımcılara yansır", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  const guest = clientFor(network, "Ada");
  await guest.join(code);
  await settle(10);

  guest.setVoice(true);
  await settle(8);
  assert.equal(host.getState().participants.find((item) => item.name === "Ada")?.voice, true);
  assert.equal(guest.getState().voiceOn, true);

  host.setVoice(false);
  await settle(6);
  assert.equal(host.getState().voiceOn, false);

  host.destroy();
  guest.destroy();
});

test("kimlik el sıkışması: konuğun CRK kodu doğrulanır", async () => {
  const network = new FakeNetwork();
  const identity = await createIdentity({ label: "Ada" });
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  const guest = clientFor(network, "Ada", { identity });
  await guest.join(code);
  await settle(14);

  const ada = host.getState().participants.find((item) => item.name === "Ada");
  assert.ok(ada, "konuk listede olmalı");
  assert.equal(ada.code, identity.code);
  assert.equal(ada.verified, true, "imza doğrulanmalı");

  host.destroy();
  guest.destroy();
});

test("yanlış imza doğrulanmaz", async () => {
  const network = new FakeNetwork();
  const identity = await createIdentity({ label: "Ada" });
  const other = await createIdentity({ label: "Kötü" });

  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  const guest = clientFor(network, "Ada", { identity });
  await guest.join(code);
  await settle(12);

  // Gerçek konuğu sahte imzayla taklit et.
  const forged = {
    v: 1,
    t: "hello",
    id: guest.getState().selfId,
    name: "Ada",
    identity: {
      code: identity.code,
      publicKey: { x: other.publicJwk.x, y: other.publicJwk.y },
      signature: "AAAA",
    },
  };
  (guest as unknown as { send: (message: unknown) => void }).send(forged);
  await settle(8);

  const ada = host.getState().participants.find((item) => item.id === guest.getState().selfId);
  assert.equal(ada?.verified, false, "sahte imza doğrulanmamalı");

  host.destroy();
  guest.destroy();
});

test("konuk ayrılınca listeden düşer", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  const guest = clientFor(network, "Ada");
  await guest.join(code);
  await settle(10);
  assert.equal(host.getState().participants.length, 2);

  guest.leave();
  await settle(10);
  assert.equal(host.getState().participants.length, 1);
  assert.equal(host.getState().peers, 0);

  host.destroy();
});

test("geçersiz oda kodu reddedilir", async () => {
  const network = new FakeNetwork();
  const guest = clientFor(network, "Ada");
  assert.equal(await guest.join("CRK-X"), false);
  assert.equal(guest.getState().status, "error");
  assert.ok(guest.getState().error?.includes("Oda kodu"));
  guest.destroy();
});

test("aynı oda kodu iki kez açılamaz (sinyal kimliği dolu)", async () => {
  const network = new FakeNetwork();
  const first = clientFor(network, "Kaptan");
  const code = await first.host();
  await settle();

  const second = clientFor(network, "İkinci");
  await second.host(code);
  await settle(6);
  assert.equal(second.getState().status, "error");

  first.destroy();
  second.destroy();
});

test("oda kodu sinyal kimliğine eşlenir", () => {
  const code = makeRoomCode(new Uint8Array([1, 2, 3, 4, 5, 6]));
  assert.equal(roomPeerId(code), `crk-room-${code.slice(4).replace("-", "").toLowerCase()}`);
});

/* ------------------------------------------------------------------ *
 * Mikrofonsuz oda: sinyal hazır göstergesi + canlı sekme kareleri
 * ------------------------------------------------------------------ */

test("oda: mikrofon istenmeden 'Bağlantıya Hazır' olur", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  await settle(6);
  // Sinyal sunucusuna bağlanmak yetti; getUserMedia hiç çağrılmadı.
  assert.equal(host.getState().signalReady, true);
  assert.equal(host.getState().voiceOn, false);

  const guest = clientFor(network, "Ada");
  await guest.join(code);
  await settle(10);
  assert.equal(guest.getState().signalReady, true);
  assert.equal(host.getState().peers, 1);
  assert.equal(host.getState().participants.length, 2);

  host.destroy();
  guest.destroy();
});

test("oda: sekme karesi veri kanalından konuğa ulaşır", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  await settle(4);
  const guest = clientFor(network, "Ada");
  await guest.join(code);
  await settle(10);

  const frame = "data:image/jpeg;base64," + "B".repeat(3000);
  assert.equal(host.sendFrame(frame), true);
  await settle(6);
  assert.equal(guest.getState().remoteFrame, frame);

  // Geçersiz kare gönderilmez, durum bozulmaz.
  assert.equal(host.sendFrame("data:text/plain;base64,AAAA"), false);
  await settle(4);
  assert.equal(guest.getState().remoteFrame, frame);

  host.destroy();
  guest.destroy();
});

test("oda: kare büyük olsa da protokol sınırı (4 KB) onu engellemez", async () => {
  const network = new FakeNetwork();
  const host = clientFor(network, "Kaptan");
  const code = await host.host();
  await settle(4);
  const guest = clientFor(network, "Ada");
  await guest.join(code);
  await settle(10);

  const frame = "data:image/jpeg;base64," + "C".repeat(120000);
  assert.ok(frame.length > 4096);
  assert.equal(host.sendFrame(frame), true);
  await settle(6);
  assert.equal(guest.getState().remoteFrame?.length, frame.length);

  host.destroy();
  guest.destroy();
});
