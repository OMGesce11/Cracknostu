/**
 * Ortak Tarayıcı Oturumu — **saf** oturum modeli ve tel protokolü.
 *
 * WebRTC katmanı (`coBrowseClient.ts`) bu dosyadaki tipleri ve mesajları
 * kullanır. Buradaki her şey yan etkisizdir: oda kodu üretimi, katılımcı
 * listesi, imleç normalizasyonu, yetki kuralları ve mesaj kodlama/çözme.
 *
 * Tasarım kararları:
 *
 *  • **Yıldız (star) topoloji:** oda sahibi (host) merkezdir. Her konuk yalnızca
 *    host'a bağlanır; host imleç/komut mesajlarını diğerlerine dağıtır. Böylece
 *    N kişilik odada herkes N-1 bağlantı açmaz → "sayı sınırı olmadan" ölçeklenir.
 *  • **Tel protokolü JSON + sürüm:** her mesaj `{v:1, t:"…"}`. Bilinmeyen
 *    sürüm/tip **sessizce yok sayılır** (ileri uyumluluk), geçersiz koordinat
 *    ve aşırı büyük mesajlar reddedilir.
 *  • **Kimlik bağı:** `hello` mesajı CRK kodunu, açık anahtarı ve o kodun
 *    imzasını taşır; karşı taraf imzayı doğrular (bkz. `identity.ts`). Kimlik
 *    zorunlu değildir (konuk "misafir" olarak katılabilir).
 *  • **Yetki:** oda modu `watch` (sadece izle) veya `control` (tıklama/kaydırma
 *    izni). Yalnızca host değiştirebilir; kontrol mesajları yalnızca izin
 *    verildiğinde kabul edilir.
 */

import { CRK_ALPHABET, isCrkCode, normalizeCrkCode } from "./identity.ts";

/* ------------------------------------------------------------------ *
 * Oda kodu
 * ------------------------------------------------------------------ */

/** Oda kodu öneki (kimlik koduyla karışmasın diye ayrı biçim). */
export const ROOM_PREFIX = "CRK";
/** Oda kodundaki bilgi karakteri sayısı (iki blok: 4 + 2). */
export const ROOM_CODE_LENGTH = 6;
/** Oda kodu kalıbı: `CRK-XXXX-XX`. */
export const ROOM_CODE_PATTERN = /^CRK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2}$/;
/** PeerJS kimlik öneki — oda kodu → sinyal kimliği. */
export const ROOM_PEER_PREFIX = "crk-room-";

/** Rastgele oda kodu üretir (`CRK-XXXX-XX`). */
export function makeRoomCode(bytes?: Uint8Array): string {
  const source = bytes ?? randomRoomBytes(ROOM_CODE_LENGTH);
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of source) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < ROOM_CODE_LENGTH) {
      bits -= 5;
      out += CRK_ALPHABET[(buffer >> bits) & 31];
    }
    if (out.length >= ROOM_CODE_LENGTH) break;
  }
  // Yetersiz bayt verilirse kalanı aynı tohumdan türet (deterministik testler).
  let seed = out.length;
  while (out.length < ROOM_CODE_LENGTH) {
    out += CRK_ALPHABET[(seed * 7 + 3) % CRK_ALPHABET.length];
    seed += 1;
  }
  return `${ROOM_PREFIX}-${out.slice(0, 4)}-${out.slice(4)}`;
}

function randomRoomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  const cryptoApi = (globalThis as { crypto?: Crypto }).crypto;
  if (cryptoApi?.getRandomValues) {
    cryptoApi.getRandomValues(bytes);
    return bytes;
  }
  for (let index = 0; index < length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  return bytes;
}

/** Elle yazılan girdiyi oda koduna çevirir; geçersizse boş metin. */
export function normalizeRoomCode(input: string): string {
  const raw = (input ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = raw.startsWith(ROOM_PREFIX) ? raw.slice(ROOM_PREFIX.length) : raw;
  if (body.length !== ROOM_CODE_LENGTH) return "";
  const candidate = `${ROOM_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
  return ROOM_CODE_PATTERN.test(candidate) ? candidate : "";
}

export function isRoomCode(value: string): boolean {
  return ROOM_CODE_PATTERN.test((value ?? "").trim().toUpperCase());
}

/**
 * Oda kodundan sinyal (PeerJS) kimliği.
 *
 * Kimlik kodu (`CRK-XXXX-XXXX`) ile oda kodu (`CRK-XXXX-XX`) ayrı
 * biçimlerdir; birebir aramalar `crk-id-…` önekini kullanır.
 */
export function roomPeerId(code: string): string {
  const normalized = normalizeRoomCode(code);
  if (!normalized) return "";
  return `${ROOM_PEER_PREFIX}${normalized.slice(ROOM_PREFIX.length + 1).replace("-", "").toLowerCase()}`;
}

/** CRK kimlik kodundan birebir arama kimliği. */
export function identityPeerId(code: string): string {
  const normalized = normalizeCrkCode(code);
  if (!normalized || !isCrkCode(normalized)) return "";
  return `crk-id-${normalized.slice(ROOM_PREFIX.length + 1).replace("-", "").toLowerCase()}`;
}

/* ------------------------------------------------------------------ *
 * Katılımcılar
 * ------------------------------------------------------------------ */

/** `watch`: yalnızca izler; `control`: tıklama/kaydırma izni var. */
export type ParticipantMode = "watch" | "control";

export type Participant = {
  /** Peer kimliği (odada benzersiz). */
  id: string;
  /** Görünen ad. */
  name: string;
  /** Doğrulanmış CRK kodu; misafirse boş. */
  code: string;
  /** İmleç rengi (id'den deterministik). */
  color: string;
  mode: ParticipantMode;
  /** Oda sahibi mi? */
  host: boolean;
  /** Mikrofon açık mı? */
  voice: boolean;
  joinedAt: number;
  /** Kimlik imzası doğrulandı mı? (UI'de rozet) */
  verified: boolean;
};

/** Güvenlik tavanı: mesh'te pratik sınır (host bant genişliği). */
export const MAX_PARTICIPANTS = 50;

/** İmleç renkleri — açık zeminde okunur, birbirinden ayrışır. */
export const CURSOR_COLORS = [
  "#d9534f",
  "#1f5ea8",
  "#2f7a4f",
  "#8a4bbd",
  "#b86b12",
  "#0f7c86",
  "#a83368",
  "#4a5ecb",
  "#75801b",
  "#7a3b1d",
] as const;

/** Kimlikten deterministik renk (her istemcide aynı). */
export function colorForId(id: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < (id ?? "").length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return CURSOR_COLORS[hash % CURSOR_COLORS.length];
}

export type NewParticipantInput = {
  id: string;
  name?: string;
  code?: string;
  host?: boolean;
  mode?: ParticipantMode;
  voice?: boolean;
  joinedAt?: number;
  verified?: boolean;
};

/** Yeni katılımcı kaydı üretir (ad/kod/renk normalize edilir). */
export function createParticipant(input: NewParticipantInput): Participant {
  const code = normalizeCrkCode(input.code ?? "");
  const name = (input.name ?? "").trim() || (code ? `Gezgin ${code.slice(-4)}` : "Misafir");
  return {
    id: input.id,
    name: name.slice(0, 32),
    code,
    color: colorForId(input.id),
    mode: input.mode === "control" ? "control" : "watch",
    host: Boolean(input.host),
    voice: Boolean(input.voice),
    joinedAt: input.joinedAt ?? Date.now(),
    verified: Boolean(input.verified),
  };
}

/** Listeye ekler/günceller; kapasite aşılırsa dokunmaz. */
export function upsertParticipant(list: Participant[], next: Participant): Participant[] {
  const index = list.findIndex((item) => item.id === next.id);
  if (index === -1) {
    if (list.length >= MAX_PARTICIPANTS) return list;
    return [...list, next];
  }
  const copy = list.slice();
  copy[index] = { ...copy[index], ...next };
  return copy;
}

export function removeParticipant(list: Participant[], id: string): Participant[] {
  return list.filter((item) => item.id !== id);
}

/** Host önce, sonra katılma sırası. */
export function sortParticipants(list: Participant[]): Participant[] {
  return list.slice().sort((a, b) => {
    if (a.host !== b.host) return a.host ? -1 : 1;
    return a.joinedAt - b.joinedAt;
  });
}

export type ParticipantSummary = {
  total: number;
  controlling: number;
  voices: number;
};

export function summarizeParticipants(list: Participant[]): ParticipantSummary {
  return {
    total: list.length,
    controlling: list.filter((item) => item.mode === "control").length,
    voices: list.filter((item) => item.voice).length,
  };
}

/* ------------------------------------------------------------------ *
 * İmleçler
 * ------------------------------------------------------------------ */

export type Cursor = {
  id: string;
  name: string;
  color: string;
  /** 0–1 arası oran (pencere genişliği/yüksekliği). */
  x: number;
  y: number;
  /** Son güncelleme zamanı (ms). */
  at: number;
};

/** İmleç bu süre güncellenmezse kaybolur (ms). */
export const CURSOR_STALE_MS = 6000;
/** İstemciden gönderim aralığı (ms) — saniyede ~25 güncelleme. */
export const CURSOR_THROTTLE_MS = 40;

/** Koordinatı 0–1 aralığına sıkıştırır (bozuk değerlerde 0). */
export function clampCursor(x: number, y: number): { x: number; y: number } {
  const safe = (value: number) => {
    if (!Number.isFinite(value)) return 0;
    return Math.min(1, Math.max(0, Math.round(value * 10000) / 10000));
  };
  return { x: safe(x), y: safe(y) };
}

/** Süresi geçmiş imleçleri ayıklar. */
export function pruneCursors(
  cursors: Record<string, Cursor>,
  now: number,
  maxAge = CURSOR_STALE_MS,
): Record<string, Cursor> {
  const next: Record<string, Cursor> = {};
  for (const [id, cursor] of Object.entries(cursors)) {
    if (now - cursor.at <= maxAge) next[id] = cursor;
  }
  return next;
}

/* ------------------------------------------------------------------ *
 * Tel protokolü
 * ------------------------------------------------------------------ */

export const PROTOCOL_VERSION = 1;
/** Tek mesajın üst sınırı (bayt) — şişirilmiş/zararlı mesajlar reddedilir. */
export const MAX_MESSAGE_BYTES = 4096;

export type IdentityClaim = {
  code: string;
  /** Açık anahtar (JWK'nın EC alanları). */
  publicKey: { x: string; y: string };
  /** `cracknostu-handshake:<kod>` metninin imzası. */
  signature: string;
};

export type ControlAction = "click" | "scroll" | "move";

export type CoMessage =
  | { v: number; t: "hello"; id: string; name: string; identity?: IdentityClaim }
  | { v: number; t: "welcome"; id: string; room: string; mode: ParticipantMode; participants: Participant[] }
  | { v: number; t: "join"; participant: Participant }
  | { v: number; t: "left"; id: string }
  | { v: number; t: "cursor"; id: string; x: number; y: number }
  | { v: number; t: "mode"; id: string; mode: ParticipantMode }
  | { v: number; t: "voice"; id: string; on: boolean }
  | { v: number; t: "control"; id: string; action: ControlAction; x?: number; y?: number; dy?: number }
  | { v: number; t: "ping"; at: number }
  | { v: number; t: "bye"; id: string };

/** İmza metni (kimlik bağı). */
export function handshakeMessage(code: string): string {
  return `cracknostu-handshake:${code}`;
}

/** Mesajı tele yazar. */
export function encodeMessage(message: CoMessage): string {
  return JSON.stringify(message);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/**
 * Telden gelen mesajı çözer ve **doğrular**.
 *
 * Geçersiz sürüm, bilinmeyen tip, eksik alan, aşırı büyük gövde ve geçersiz
 * koordinatlar `null` döner (çağıran taraf mesajı yok sayar).
 */
export function decodeMessage(raw: unknown): CoMessage | null {
  if (typeof raw !== "string") return null;
  if (raw.length > MAX_MESSAGE_BYTES) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(parsed)) return null;

  const version = finite(parsed.v);
  if (version !== PROTOCOL_VERSION) return null;
  const type = parsed.t;
  if (typeof type !== "string") return null;

  const id = () => (typeof parsed.id === "string" && parsed.id.length > 0 && parsed.id.length <= 64 ? parsed.id : null);
  const mode = (value: unknown): ParticipantMode => (value === "control" ? "control" : "watch");

  switch (type) {
    case "hello": {
      const peerId = id();
      if (!peerId) return null;
      const name = typeof parsed.name === "string" ? parsed.name.slice(0, 32) : "Misafir";
      const claim = parsed.identity;
      let identity: IdentityClaim | undefined;
      if (isObject(claim)) {
        const code = typeof claim.code === "string" ? normalizeCrkCode(claim.code) : "";
        const publicKey = claim.publicKey;
        const signature = typeof claim.signature === "string" ? claim.signature : "";
        if (
          code &&
          isObject(publicKey) &&
          typeof publicKey.x === "string" &&
          typeof publicKey.y === "string" &&
          signature
        ) {
          identity = { code, publicKey: { x: publicKey.x, y: publicKey.y }, signature };
        }
      }
      return { v: PROTOCOL_VERSION, t: "hello", id: peerId, name, identity };
    } 
    case "welcome": {
      const peerId = id();
      const room = typeof parsed.room === "string" ? normalizeRoomCode(parsed.room) : "";
      if (!peerId || !room) return null;
      const participants = Array.isArray(parsed.participants)
        ? parsed.participants
            .filter(isObject)
            .map((item) =>
              createParticipant({
                id: typeof item.id === "string" ? item.id : "",
                name: typeof item.name === "string" ? item.name : "",
                code: typeof item.code === "string" ? item.code : "",
                host: Boolean(item.host),
                mode: mode(item.mode),
                voice: Boolean(item.voice),
                joinedAt: finite(item.joinedAt) ?? 0,
                verified: Boolean(item.verified),
              }),
            )
            .filter((item) => item.id.length > 0)
            .slice(0, MAX_PARTICIPANTS)
        : [];
      return { v: PROTOCOL_VERSION, t: "welcome", id: peerId, room, mode: mode(parsed.mode), participants };
    }
    case "join": {
      const participant = parsed.participant;
      if (!isObject(participant) || typeof participant.id !== "string" || !participant.id) return null;
      return {
        v: PROTOCOL_VERSION,
        t: "join",
        participant: createParticipant({
          id: participant.id,
          name: typeof participant.name === "string" ? participant.name : "",
          code: typeof participant.code === "string" ? participant.code : "",
          host: Boolean(participant.host),
          mode: mode(participant.mode),
          voice: Boolean(participant.voice),
          joinedAt: finite(participant.joinedAt) ?? 0,
          verified: Boolean(participant.verified),
        }),
      };
    }
    case "left":
    case "bye": {
      const peerId = id();
      return peerId ? { v: PROTOCOL_VERSION, t: type, id: peerId } : null;
    }
    case "cursor": {
      const peerId = id();
      const x = finite(parsed.x);
      const y = finite(parsed.y);
      if (!peerId || x === null || y === null) return null;
      const point = clampCursor(x, y);
      return { v: PROTOCOL_VERSION, t: "cursor", id: peerId, x: point.x, y: point.y };
    }
    case "mode": {
      const peerId = id();
      if (!peerId) return null;
      return { v: PROTOCOL_VERSION, t: "mode", id: peerId, mode: mode(parsed.mode) };
    }
    case "voice": {
      const peerId = id();
      if (!peerId) return null;
      return { v: PROTOCOL_VERSION, t: "voice", id: peerId, on: Boolean(parsed.on) };
    }
    case "control": {
      const peerId = id();
      const action = parsed.action;
      if (!peerId) return null;
      if (action !== "click" && action !== "scroll" && action !== "move") return null;
      const x = finite(parsed.x);
      const y = finite(parsed.y);
      const dy = finite(parsed.dy);
      const point = x !== null && y !== null ? clampCursor(x, y) : null;
      return {
        v: PROTOCOL_VERSION,
        t: "control",
        id: peerId,
        action,
        ...(point ? { x: point.x, y: point.y } : {}),
        ...(dy !== null ? { dy: Math.max(-4000, Math.min(4000, Math.round(dy))) } : {}),
      };
    }
    case "ping": {
      const at = finite(parsed.at);
      if (at === null) return null;
      return { v: PROTOCOL_VERSION, t: "ping", at };
    }
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ *
 * Yetki kuralları
 * ------------------------------------------------------------------ */

export function canControl(mode: ParticipantMode): boolean {
  return mode === "control";
}

/**
 * Kontrol mesajı kabul edilmeli mi?
 *
 * Oda modu `control` olmalı ve katılımcı host olmamalı (host zaten kendi
 * ekranını yönetir) — ayrıca kişiye özel `watch` verilmişse reddedilir.
 */
export function canSendControl(roomMode: ParticipantMode, participant: Participant | undefined): boolean {
  if (!participant || participant.host) return false;
  if (!canControl(roomMode)) return false;
  return participant.mode === "control";
}

/** Arayüzde gösterilen mod etiketi. */
export function describeMode(mode: ParticipantMode): string {
  return mode === "control" ? "Ortak Kullanım (tıklama & kaydırma)" : "Sadece İzle (imleç göster)";
}

/** Mod değiştirme düğmesinin kısa etiketi. */
export function modeToggleLabel(mode: ParticipantMode): string {
  return mode === "control" ? "Sadece İzle'ye geç" : "Ortak Kullanımı aç";
}

/** Ekran paylaşımı durumu için kısa metinler. */
export type SharingState = {
  screen: boolean;
  voice: boolean;
  peers: number;
};

export function sharingLabel(state: SharingState): string {
  const parts: string[] = [];
  if (state.screen) parts.push("ekran paylaşılıyor");
  if (state.voice) parts.push("ses açık");
  if (state.peers > 0) parts.push(`${state.peers} bağlı`);
  return parts.length > 0 ? parts.join(" · ") : "bağlantı yok";
}
