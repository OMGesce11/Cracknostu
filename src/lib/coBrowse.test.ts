import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canControl,
  canSendControl,
  clampCursor,
  colorForId,
  createParticipant,
  CURSOR_COLORS,
  CURSOR_STALE_MS,
  decodeMessage,
  describeMode,
  encodeMessage,
  identityPeerId,
  isRoomCode,
  makeRoomCode,
  MAX_MESSAGE_BYTES,
  MAX_PARTICIPANTS,
  normalizeRoomCode,
  pruneCursors,
  removeParticipant,
  ROOM_CODE_PATTERN,
  roomPeerId,
  sharingLabel,
  sortParticipants,
  summarizeParticipants,
  upsertParticipant,
  type Cursor,
  type Participant,
} from "./coBrowse.ts";

test("oda kodu üretilir ve doğrulanır", () => {
  const code = makeRoomCode(new Uint8Array([13, 44, 90, 1, 200, 7]));
  assert.match(code, ROOM_CODE_PATTERN);
  assert.equal(isRoomCode(code), true);
  assert.equal(isRoomCode("CRK-AAAA"), false);

  // Aynı tohum → aynı kod (deterministik).
  assert.equal(makeRoomCode(new Uint8Array([13, 44, 90, 1, 200, 7])), code);
});

test("elle yazılan oda kodu normalize edilir", () => {
  const code = makeRoomCode(new Uint8Array([13, 44, 90, 1, 200, 7]));
  const body = code.slice(4).replace("-", "").toLowerCase();
  assert.equal(normalizeRoomCode(body), code);
  assert.equal(normalizeRoomCode(` ${code.toLowerCase()} `), code);
  assert.equal(normalizeRoomCode(`crk ${body}`), code);
  assert.equal(normalizeRoomCode("CRK-XX"), "");
  assert.equal(normalizeRoomCode(""), "");
});

test("oda ve kimlik peer kimlikleri ayrışır", () => {
  const code = makeRoomCode(new Uint8Array([13, 44, 90, 1, 200, 7]));
  const room = roomPeerId(code);
  assert.ok(room.startsWith("crk-room-"), room);
  assert.ok(!room.includes("-c"), "tireler temizlenir");

  const identity = identityPeerId("CRK-AB2D-EF7H");
  assert.equal(identity, "crk-id-ab2def7h");
  assert.equal(identityPeerId("CRK-AB0D-EF7H"), "");
  assert.equal(roomPeerId("bozuk"), "");
});

test("imleç rengi kimliğe göre deterministik", () => {
  const color = colorForId("crk-room-abc");
  assert.equal(color, colorForId("crk-room-abc"));
  assert.ok((CURSOR_COLORS as readonly string[]).includes(color));
  // Farklı kimlikler çoğunlukla farklı renk alır.
  const colors = new Set(Array.from({ length: 40 }, (_, index) => colorForId(`peer-${index}`)));
  assert.ok(colors.size >= 5, `renk çeşitliliği: ${colors.size}`);
});

test("katılımcı üretimi ve doğrulama", () => {
  const guest = createParticipant({ id: "p1", name: "  Ada  ", code: "crk-ab2d-ef7h" });
  assert.equal(guest.name, "Ada");
  assert.equal(guest.code, "CRK-AB2D-EF7H");
  assert.equal(guest.mode, "watch");
  assert.equal(guest.host, false);
  assert.ok(guest.joinedAt > 0);

  const anonymous = createParticipant({ id: "p2" });
  assert.equal(anonymous.name, "Misafir");
  assert.equal(anonymous.code, "");
});

test("katılımcı listesi ekle/güncelle/sil/sırala", () => {
  let list: Participant[] = [];
  const host = createParticipant({ id: "h", host: true, joinedAt: 1 });
  const a = createParticipant({ id: "a", joinedAt: 2 });
  const b = createParticipant({ id: "b", joinedAt: 3 });

  list = upsertParticipant(list, a);
  list = upsertParticipant(list, host);
  list = upsertParticipant(list, b);
  assert.equal(list.length, 3);

  const sorted = sortParticipants(list);
  assert.equal(sorted[0].id, "h", "host başta olmalı");
  assert.deepEqual(sorted.map((item) => item.id), ["h", "a", "b"]);

  list = upsertParticipant(list, { ...b, name: "Bora", mode: "control" });
  assert.equal(list.find((item) => item.id === "b")?.name, "Bora");
  assert.equal(list.find((item) => item.id === "b")?.mode, "control");

  list = removeParticipant(list, "a");
  assert.equal(list.length, 2);

  const summary = summarizeParticipants([host, { ...b, mode: "control", voice: true }]);
  assert.deepEqual(summary, { total: 2, controlling: 1, voices: 1 });
});

test("katılımcı sayısı güvenlik tavanına uyar", () => {
  let list: Participant[] = [];
  for (let index = 0; index < MAX_PARTICIPANTS + 5; index += 1) {
    list = upsertParticipant(list, createParticipant({ id: `p${index}`, joinedAt: index }));
  }
  assert.equal(list.length, MAX_PARTICIPANTS);
});

test("imleç koordinatları sıkıştırılır ve eskiler ayıklanır", () => {
  assert.deepEqual(clampCursor(0.5, 0.25), { x: 0.5, y: 0.25 });
  assert.deepEqual(clampCursor(-2, 5), { x: 0, y: 1 });
  assert.deepEqual(clampCursor(Number.NaN, Number.POSITIVE_INFINITY), { x: 0, y: 0 });

  const now = 10_000;
  const cursors: Record<string, Cursor> = {
    fresh: { id: "fresh", name: "A", color: "#111", x: 0.1, y: 0.2, at: now - 100 },
    old: { id: "old", name: "B", color: "#222", x: 0.3, y: 0.4, at: now - CURSOR_STALE_MS - 1 },
  };
  const alive = pruneCursors(cursors, now);
  assert.deepEqual(Object.keys(alive), ["fresh"]);
});

test("mesaj kodlama/çözme gidiş-dönüşü", () => {
  const hello = decodeMessage(
    encodeMessage({ v: 1, t: "hello", id: "peer-1", name: "Ada" }),
  );
  assert.deepEqual(hello, { v: 1, t: "hello", id: "peer-1", name: "Ada", identity: undefined });

  const cursor = decodeMessage(encodeMessage({ v: 1, t: "cursor", id: "peer-1", x: 0.25, y: 0.75 }));
  assert.deepEqual(cursor, { v: 1, t: "cursor", id: "peer-1", x: 0.25, y: 0.75 });

  const mode = decodeMessage(encodeMessage({ v: 1, t: "mode", id: "host", mode: "control" }));
  assert.deepEqual(mode, { v: 1, t: "mode", id: "host", mode: "control" });

  const control = decodeMessage(
    encodeMessage({ v: 1, t: "control", id: "guest", action: "click", x: 0.4, y: 0.6 }),
  );
  assert.equal(control?.t, "control");
});

test("içe aktarılan kimlik iddiası doğrulanır ve sınırlanır", () => {
  const message = decodeMessage(
    encodeMessage({
      v: 1,
      t: "hello",
      id: "peer-9",
      name: "Kaptan",
      identity: {
        code: "crk-ab2d-ef7h",
        publicKey: { x: "a".repeat(43), y: "b".repeat(43) },
        signature: "c2ln",
      },
    }),
  );
  assert.equal(message?.t, "hello");
  if (message?.t === "hello") {
    assert.equal(message.identity?.code, "CRK-AB2D-EF7H");
  }

  // Eksik imza → kimlik iddiası düşer, mesaj yine geçerli.
  const noSignature = decodeMessage(
    encodeMessage({
      v: 1,
      t: "hello",
      id: "peer-9",
      name: "Kaptan",
      identity: { code: "CRK-AB2D-EF7H", publicKey: { x: "a", y: "b" }, signature: "" },
    }),
  );
  assert.equal(noSignature?.t === "hello" && noSignature.identity, undefined);
});

test("geçersiz mesajlar reddedilir", () => {
  assert.equal(decodeMessage("{bozuk"), null);
  assert.equal(decodeMessage(""), null);
  assert.equal(decodeMessage(42), null);
  assert.equal(decodeMessage(JSON.stringify({ v: 2, t: "hello", id: "x" })), null, "sürüm uyumsuz");
  assert.equal(decodeMessage(JSON.stringify({ v: 1, t: "bilinmeyen" })), null);
  assert.equal(decodeMessage(JSON.stringify({ v: 1, t: "hello" })), null, "id yok");
  assert.equal(decodeMessage(JSON.stringify({ v: 1, t: "cursor", id: "x", x: "a", y: 0 })), null);
  assert.equal(
    decodeMessage(JSON.stringify({ v: 1, t: "hello", id: "x", name: "a".repeat(MAX_MESSAGE_BYTES) })),
    null,
    "aşırı bүyük mesaj",
  );
});

test("imleç mesajında koordinat kırpılır", () => {
  const message = decodeMessage(JSON.stringify({ v: 1, t: "cursor", id: "x", x: 9, y: -3 }));
  assert.equal(message?.t, "cursor");
  if (message?.t === "cursor") {
    assert.equal(message.x, 1);
    assert.equal(message.y, 0);
  }
});

test("yetki kuralları", () => {
  const host = createParticipant({ id: "h", host: true, mode: "control" });
  const watcher = createParticipant({ id: "w", mode: "watch" });
  const controller = createParticipant({ id: "c", mode: "control" });

  assert.equal(canControl("watch"), false);
  assert.equal(canControl("control"), true);

  assert.equal(canSendControl("control", controller), true);
  assert.equal(canSendControl("watch", controller), false);
  assert.equal(canSendControl("control", watcher), false);
  assert.equal(canSendControl("control", host), false, "host kendi kontrolünü göndermez");
  assert.equal(canSendControl("control", undefined), false);
});

test("mod etiketleri Türkçe", () => {
  assert.ok(describeMode("watch").includes("Sadece İzle"));
  assert.ok(describeMode("control").includes("Ortak Kullanım"));
  assert.equal(sharingLabel({ screen: false, voice: false, peers: 0 }), "bağlantı yok");
  assert.ok(sharingLabel({ screen: true, voice: true, peers: 2 }).includes("ekran"));
});
