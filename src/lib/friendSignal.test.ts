import test from "node:test";
import assert from "node:assert/strict";
import { FriendSignal } from "./friendSignal.ts";
import { decodeFriendCode, encodeFriendCode, FRIEND_CODE_PREFIX } from "./friendRtc.ts";
import { encodeDirectCode } from "./coBrowseDirect.ts";
import { identityPeerId } from "./coBrowse.ts";

const from = "CRK-2345-6789", to = "CRK-ABCD-EFGH";
const code = (kind: "offer" | "answer" = "offer") => encodeFriendCode({ v: 1, session: "session-1234", from, to, kind,
  rtc: encodeDirectCode({ v: 1, kind, sdp: "v=0\r\no=test-sdp-with-enough-characters", candidates: [] }) });
class Socket {
  readyState = 1;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  sent: string[] = [];
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = 3; }
  message(value: unknown) { this.onmessage?.({ data: JSON.stringify(value) }); }
}

test("arkadaş kodu hedefi/oturumu/Offer-Answer türünü korur, bozuk SDP ve kod reddi", () => {
  const parsed = decodeFriendCode(code())!;
  assert.equal(parsed.from, from); assert.equal(parsed.to, to); assert.equal(parsed.kind, "offer");
  assert.equal(decodeFriendCode(code("answer"))?.kind, "answer");
  for (const bad of ["", "CRK-DIRECT-1.abcd", FRIEND_CODE_PREFIX + "@@@@", code().slice(0, -8)]) assert.equal(decodeFriendCode(bad), null);
  assert.equal(decodeFriendCode(encodeFriendCode({ ...parsed, kind: "answer" })), null);
  assert.equal(decodeFriendCode(encodeFriendCode({ ...parsed, session: "../x" })), null);
  assert.equal(decodeFriendCode(encodeFriendCode({ ...parsed, to: from })), null);
});

test("otomatik sinyal: kalıcı kimlik id'si, OPEN'dan önce gönderim yok; soketten dosya baytı geçmez", () => {
  const socket = new Socket(); const states: string[] = []; let url = "";
  const signal = new FriendSignal({ code: from, onState: (state) => states.push(state), onCode() {}, createWebSocket: (value) => { url = value; return socket as unknown as WebSocket; } });
  try {
    signal.start();
    assert.equal(new URL(url).searchParams.get("id"), identityPeerId(from));
    assert.equal(new URL(url).protocol, "wss:");
    assert.equal(signal.send(code()), false);
    socket.message({ type: "OPEN" }); assert.equal(states.at(-1), "ready");
    assert.equal(signal.send(code()), true);
    const sent = JSON.parse(socket.sent[0]);
    assert.equal(sent.type, "OFFER"); assert.equal(sent.dst, identityPeerId(to));
    assert.equal(sent.payload.connectionId, "session-1234");
    assert.deepEqual(Object.keys(sent.payload).sort(), ["code", "connectionId", "cracknostu", "type"]);
    assert.equal(signal.send("dosya baytları"), false);
  } finally { signal.stop(); }
});

test("otomatik sinyal: sunucu src/oturum/tür/kimlik eşleşmeden gelen teklif uygulanmaz", () => {
  const socket = new Socket(); const messages: string[] = [];
  const signal = new FriendSignal({ code: to, onState() {}, onCode: (value) => messages.push(value), createWebSocket: () => socket as unknown as WebSocket });
  try {
    signal.start(); socket.message({ type: "OPEN" });
    const value = { type: "OFFER", src: identityPeerId(from), payload: { cracknostu: 1, connectionId: "session-1234", code: code() } };
    socket.message({ ...value, src: "wrong-peer" });
    socket.message({ ...value, type: "ANSWER" });
    socket.message({ ...value, payload: { ...value.payload, connectionId: "session-other" } });
    assert.equal(messages.length, 0);
    socket.message(value); assert.deepEqual(messages, [code()]);
  } finally { signal.stop(); }
});
