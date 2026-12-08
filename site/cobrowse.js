/* =====================================================================
   Cracknostu — tanıtım sitesi: "Hesap & Ortak Oturum" istemcisi

   Tarayıcıyı indirmeden arkadaşının odasına katılmayı sağlar:

     1. Sunucusuz kimlik (Web Crypto ECDSA P-256 → CRK-XXXX-XXXX)
        Uygulamadaki `src/lib/identity.ts` ile **aynı** biçim: aynı anahtar
        hem uygulamada hem sitede aynı kodu üretir, kurtarma anahtarı
        (`CRK1.…`) iki yönde de içe aktarılabilir.
     2. Oda istemcisi (PeerJS + aynı tel protokolü `{v:1,t:"…"}`)
        Yıldız topoloji: konuk yalnızca oda sahibine bağlanır; imleçler
        ve izin modu sahibinden dağıtılır.
     3. Uçtan uca şifreli ses (DTLS-SRTP) + canlı ekran görüntüsü.
        Medya hiçbir sunucuya uğramaz; yalnızca el sıkışma (SDP/ICE)
        için halka açık PeerJS sinyal sunucusu kullanılır.

   Bağımlılık: yok. PeerJS yalnızca gerektiğinde CDN'den yüklenir;
   kütüphane yüklenemezse sayfa çalışmaya devam eder.
   ===================================================================== */
(() => {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Sabitler (uygulamayla birebir aynı)
   * ------------------------------------------------------------------ */

  const CRK_PREFIX = "CRK";
  const RECOVERY_PREFIX = "CRK1";
  const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const CODE_LENGTH = 8;
  const CRK_CODE_PATTERN = /^CRK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
  const ROOM_CODE_PATTERN = /^CRK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2}$/;
  const ROOM_PEER_PREFIX = "crk-room-";

  const CURSOR_COLORS = [
    "#d9534f", "#1f5ea8", "#2e8b57", "#a0522d",
    "#7b4ea3", "#0f7c8c", "#b8860b", "#c2467a",
  ];

  const CURSOR_THROTTLE_MS = 40;
  const CURSOR_STALE_MS = 6000;

  const PEER_JS_CDNS = [
    "https://unpkg.com/peerjs@1.5.5/dist/peerjs.min.js",
    "https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js",
  ];

  const SIGNAL_CONFIG = {
    debug: 0,
    host: "0.peerjs.com",
    port: 443,
    path: "/",
    secure: true,
    config: {
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:global.stun.twilio.com:3478" },
      ],
    },
  };

  const IDENTITY_KEY = "cracknostu.site.identity.v1";
  const NAME_KEY = "cracknostu.site.name.v1";

  const $ = (selector, root = document) => root.querySelector(selector);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  /* ------------------------------------------------------------------ *
   * Küçük yardımcılar
   * ------------------------------------------------------------------ */

  const toBase64Url = (bytes) => {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };

  const fromBase64Url = (text) => {
    const clean = (text || "").trim().replace(/-/g, "+").replace(/_/g, "/");
    const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  };

  /** 5 bitlik alfabeye kodlama (uygulamadaki `encodeAlphabet`). */
  const encodeAlphabet = (bytes, length) => {
    let out = "";
    let buffer = 0;
    let bits = 0;
    for (const byte of bytes) {
      buffer = (buffer << 8) | byte;
      bits += 8;
      while (bits >= 5 && out.length < length) {
        bits -= 5;
        out += ALPHABET[(buffer >> bits) & 31];
      }
      if (out.length >= length) break;
    }
    return out;
  };

  const normalizeCrkCode = (value) => {
    const raw = (value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    const body = raw.startsWith(CRK_PREFIX) ? raw.slice(CRK_PREFIX.length) : raw;
    if (body.length !== CODE_LENGTH) return "";
    return `${CRK_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
  };

  const normalizeRoomCode = (value) => {
    const raw = (value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    const body = raw.startsWith(CRK_PREFIX) ? raw.slice(CRK_PREFIX.length) : raw;
    if (body.length !== 6) return "";
    const candidate = `${CRK_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
    return ROOM_CODE_PATTERN.test(candidate) ? candidate : "";
  };

  const roomPeerId = (code) => {
    const normalized = normalizeRoomCode(code);
    if (!normalized) return "";
    return `${ROOM_PEER_PREFIX}${normalized.slice(4).replace("-", "").toLowerCase()}`;
  };

  const clampRatio = (value) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

  const colorForId = (id) => {
    let hash = 0;
    for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
    return CURSOR_COLORS[hash % CURSOR_COLORS.length];
  };

  const randomId = () => {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return `crk-site-${Array.from(bytes, (b) => b.toString(36)).join("")}`.slice(0, 32);
  };

  /* ------------------------------------------------------------------ *
   * Sunucusuz kimlik
   * ------------------------------------------------------------------ */

  const deriveCodeFromJwk = (publicJwk) => {
    const material = `${publicJwk.crv}:${publicJwk.x}:${publicJwk.y}`;
    const bytes = encoder.encode(material);
    let hash = 0x811c9dc5;
    const pool = new Uint8Array(16);
    for (let round = 0; round < 4; round += 1) {
      for (let index = 0; index < bytes.length; index += 1) {
        hash ^= bytes[index] + round * 131;
        hash = Math.imul(hash, 0x01000193) >>> 0;
      }
      pool[round * 4] = (hash >>> 24) & 0xff;
      pool[round * 4 + 1] = (hash >>> 16) & 0xff;
      pool[round * 4 + 2] = (hash >>> 8) & 0xff;
      pool[round * 4 + 3] = hash & 0xff;
    }
    const body = encodeAlphabet(pool, CODE_LENGTH);
    return `${CRK_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
  };

  const defaultLabel = (code) => `Gezgin ${code.slice(-4)}`;

  const createIdentity = async (label) => {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ]);
    const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const normalizedPublic = { kty: "EC", crv: "P-256", x: publicJwk.x, y: publicJwk.y };
    const code = deriveCodeFromJwk(normalizedPublic);
    return {
      code,
      label: (label || "").trim() || defaultLabel(code),
      createdAt: Date.now(),
      publicJwk: normalizedPublic,
      privateJwk: { ...normalizedPublic, d: privateJwk.d },
    };
  };

  const recoveryChecksum = (body) => {
    let hash = 0x811c9dc5;
    for (let index = 0; index < body.length; index += 1) {
      hash ^= body.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return encodeAlphabet(
      new Uint8Array([(hash >>> 24) & 0xff, (hash >>> 16) & 0xff, (hash >>> 8) & 0xff, hash & 0xff]),
      4,
    );
  };

  const exportRecoveryKey = (identity) => {
    const body = {
      v: 1,
      label: identity.label,
      createdAt: identity.createdAt,
      x: identity.publicJwk.x,
      y: identity.publicJwk.y,
      d: identity.privateJwk.d,
    };
    const encoded = toBase64Url(encoder.encode(JSON.stringify(body)));
    return `${RECOVERY_PREFIX}.${encoded}.${recoveryChecksum(encoded)}`;
  };

  const parseRecoveryKey = (text) => {
    const match = (text || "").match(/CRK1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{4})/);
    if (!match) return null;
    const [, encoded, checksum] = match;
    if (recoveryChecksum(encoded) !== checksum.toUpperCase()) return null;
    try {
      const body = JSON.parse(decoder.decode(fromBase64Url(encoded)));
      if (!body || body.v !== 1 || !body.x || !body.y || !body.d) return null;
      const publicJwk = { kty: "EC", crv: "P-256", x: body.x, y: body.y };
      const code = deriveCodeFromJwk(publicJwk);
      return {
        code,
        label: typeof body.label === "string" && body.label.trim() ? body.label.trim() : defaultLabel(code),
        createdAt: typeof body.createdAt === "number" ? body.createdAt : Date.now(),
        publicJwk,
        privateJwk: { ...publicJwk, d: body.d },
      };
    } catch {
      return null;
    }
  };

  const handshakeMessage = (code) => `cracknostu-handshake:${code}`;

  const signWithIdentity = async (identity, message) => {
    const key = await crypto.subtle.importKey(
      "jwk",
      identity.privateJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      encoder.encode(message),
    );
    return toBase64Url(new Uint8Array(signature));
  };

  const loadIdentity = () => {
    try {
      const raw = localStorage.getItem(IDENTITY_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !CRK_CODE_PATTERN.test(parsed.code || "")) return null;
      if (!parsed.publicJwk || !parsed.privateJwk) return null;
      return {
        code: parsed.code,
        label: parsed.label || defaultLabel(parsed.code),
        createdAt: parsed.createdAt || Date.now(),
        publicJwk: parsed.publicJwk,
        privateJwk: parsed.privateJwk,
      };
    } catch {
      return null;
    }
  };

  const saveIdentity = (identity) => {
    try {
      if (identity) localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
      else localStorage.removeItem(IDENTITY_KEY);
    } catch {
      /* gizli mod: kimlik yalnızca bu oturumda yaşar */
    }
  };

  /* ------------------------------------------------------------------ *
   * Durum
   * ------------------------------------------------------------------ */

  const state = {
    identity: loadIdentity(),
    name: "",
    status: "idle", // idle | connecting | live
    roomCode: "",
    selfId: "",
    hostId: "",
    mode: "watch",
    participants: [],
    cursors: {},
    voiceOn: false,
    error: "",
    notice: "",
  };

  let peer = null;
  let conn = null;
  let localVoice = null;
  let screenStream = null;
  const calls = new Set();
  const screenCalls = new Map();
  let cursorSentAt = 0;
  let lastCursor = null;
  let ui = null;

  /* ------------------------------------------------------------------ *
   * PeerJS (tembel CDN yüklemesi)
   * ------------------------------------------------------------------ */

  let peerJsPromise = null;

  const loadPeerJs = () => {
    if (window.Peer) return Promise.resolve(window.Peer);
    if (peerJsPromise) return peerJsPromise;
    peerJsPromise = PEER_JS_CDNS.reduce(
      (chain, src) =>
        chain.catch(
          () =>
            new Promise((resolve, reject) => {
              const script = document.createElement("script");
              script.src = src;
              script.async = true;
              script.onload = () => (window.Peer ? resolve(window.Peer) : reject(new Error("PeerJS")));
              script.onerror = () => reject(new Error("PeerJS"));
              document.head.append(script);
            }),
        ),
      Promise.reject(new Error("PeerJS")),
    ).catch(() => {
      peerJsPromise = null;
      throw new Error("Sinyal kütüphanesi yüklenemedi — bağlantını denetleyip yeniden dene.");
    });
    return peerJsPromise;
  };

  /* ------------------------------------------------------------------ *
   * Mesajlaşma
   * ------------------------------------------------------------------ */

  const send = (message) => {
    if (!conn || !conn.open) return;
    try {
      conn.send(JSON.stringify(message));
    } catch {
      /* kanal kapalı */
    }
  };

  const sayHello = async () => {
    const message = { v: 1, t: "hello", id: state.selfId, name: currentName() };
    if (state.identity) {
      try {
        message.identity = {
          code: state.identity.code,
          publicKey: { x: state.identity.publicJwk.x, y: state.identity.publicJwk.y },
          signature: await signWithIdentity(state.identity, handshakeMessage(state.identity.code)),
        };
      } catch {
        /* imza üretilemedi: misafir olarak devam */
      }
    }
    send(message);
  };

  const currentName = () => state.name.trim() || state.identity?.label || "Misafir";

  const upsertParticipant = (participant) => {
    if (!participant || !participant.id) return;
    const list = state.participants.filter((item) => item.id !== participant.id);
    list.push({
      id: participant.id,
      name: participant.name || "Misafir",
      code: participant.code || "",
      host: Boolean(participant.host),
      mode: participant.mode === "control" ? "control" : "watch",
      voice: Boolean(participant.voice),
      verified: Boolean(participant.verified),
      color: participant.color || colorForId(participant.id),
    });
    state.participants = list.sort((a, b) => {
      if (a.host !== b.host) return a.host ? -1 : 1;
      return a.name.localeCompare(b.name, "tr");
    });
  };

  const removeParticipant = (id) => {
    state.participants = state.participants.filter((item) => item.id !== id);
    delete state.cursors[id];
  };

  const handleMessage = (raw) => {
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (!message || message.v !== 1 || typeof message.t !== "string") return;

    switch (message.t) {
      case "welcome": {
        state.status = "live";
        state.roomCode = normalizeRoomCode(message.room) || state.roomCode;
        state.mode = message.mode === "control" ? "control" : "watch";
        state.hostId = message.id || "";
        state.participants = [];
        for (const participant of message.participants || []) {
          upsertParticipant({ ...participant, host: participant.id === message.id });
        }
        upsertParticipant({
          id: state.selfId,
          name: currentName(),
          code: state.identity?.code || "",
          verified: Boolean(state.identity),
          mode: state.mode,
        });
        announceVoice();
        flushCalls();
        break;
      }
      case "join":
        upsertParticipant(message.participant);
        paintCursors();
        break;
      case "left":
      case "bye":
        removeParticipant(message.id);
        dropScreen(message.id);
        paintCursors();
        break;
      case "cursor": {
        const source = state.participants.find((item) => item.id === message.id);
        if (!source || message.id === state.selfId) break;
        state.cursors[message.id] = {
          id: message.id,
          name: source.name,
          color: source.color || colorForId(message.id),
          x: clampRatio(message.x),
          y: clampRatio(message.y),
          at: Date.now(),
        };
        paintCursors();
        break;
      }
      case "mode": {
        state.mode = message.mode === "control" ? "control" : "watch";
        for (const participant of state.participants) {
          participant.mode = participant.host ? "control" : state.mode;
        }
        break;
      }
      case "voice": {
        const participant = state.participants.find((item) => item.id === message.id);
        if (participant) participant.voice = Boolean(message.on);
        break;
      }
      default:
        break;
    }
    paint();
  };

  const announceVoice = () => {
    send({ v: 1, t: "voice", id: state.selfId, on: state.voiceOn });
  };

  /* ------------------------------------------------------------------ *
   * Medya (ses uçtan uca şifreli, ekran canlı)
   * ------------------------------------------------------------------ */

  const flushCalls = () => {
    if (!peer || !state.hostId || !localVoice) return;
    for (const call of calls) {
      if (call.peer === state.hostId) return; // zaten gönderiyoruz
    }
    callHost(peer, state.hostId);
  };

  const callHost = (peerInstance, hostId) => {
    if (!localVoice) return;
    try {
      const call = peerInstance.call(hostId, localVoice, { kind: "voice" });
      if (!call) return;
      calls.add(call);
      call.on("close", () => calls.delete(call));
      call.on("error", () => calls.delete(call));
      call.on("stream", (stream) => attachStream(hostId, stream, "voice"));
    } catch {
      setError("Ses kanalı kurulamadı");
    }
  };

  const attachStream = (peerId, stream, kind) => {
    if (!ui) return;
    if (kind === "screen") {
      let element = screenCalls.get(peerId);
      if (!element) {
        element = document.createElement("video");
        element.autoplay = true;
        element.playsInline = true;
        element.muted = true;
        element.className = "cb-screen-video";
        element.dataset.peer = peerId;
        screenCalls.set(peerId, element);
        ui.screen.append(element);
      }
      element.srcObject = stream;
      element.play?.().catch(() => {});
      ui.screen.hidden = false;
      return;
    }
    let audio = document.querySelector(`audio[data-cb-audio="${peerId}"]`);
    if (!audio) {
      audio = document.createElement("audio");
      audio.autoplay = true;
      audio.dataset.cbAudio = peerId;
      audio.hidden = true;
      document.body.append(audio);
    }
    audio.srcObject = stream;
    audio.play?.().catch(() => {});
  };

  const dropScreen = (peerId) => {
    const element = screenCalls.get(peerId);
    if (element) {
      element.srcObject = null;
      element.remove();
      screenCalls.delete(peerId);
    }
    if (ui && screenCalls.size === 0) ui.screen.hidden = true;
  };

  const toggleVoice = async () => {
    if (state.voiceOn) {
      state.voiceOn = false;
      announceVoice();
      for (const call of calls) {
        try {
          call.close();
        } catch {
          /* yok sayılır */
        }
      }
      calls.clear();
      if (localVoice) {
        for (const track of localVoice.getTracks()) track.stop();
        localVoice = null;
      }
      paint();
      return;
    }

    try {
      localVoice = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      setError("Mikrofon izni verilmedi");
      return;
    }
    state.voiceOn = true;
    announceVoice();
    if (peer && state.hostId) callHost(peer, state.hostId);
    paint();
  };

  /* ------------------------------------------------------------------ *
   * Bağlantı yaşam döngüsü
   * ------------------------------------------------------------------ */

  const startJoin = async () => {
    if (state.status !== "idle") return;
    const code = normalizeRoomCode(ui.codeInput.value);
    if (!code) {
      setError("Oda kodu geçersiz (CRK-XXXX-XX)");
      return;
    }

    state.status = "connecting";
    state.roomCode = code;
    state.selfId = randomId();
    state.error = "";
    state.participants = [];
    state.cursors = {};
    paint();

    try {
      const Peer = await loadPeerJs();
      peer = new Peer(state.selfId, SIGNAL_CONFIG);

      peer.on("open", () => {
        conn = peer.connect(roomPeerId(code), { reliable: true });
        conn.on("open", () => {
          void sayHello();
          // El sıkışma 6 saniyede tamamlanmazsa kullanıcıyı bilgilendir.
          window.setTimeout(() => {
            if (state.status === "connecting") {
              setError("Odaya ulaşılamadı. Kodu ve oda sahibinin bağlı olduğunu denetle.");
            }
          }, 6000);
        });
        conn.on("data", handleMessage);
        conn.on("close", () => {
          if (state.status !== "idle") leave("Oda bağlantısı kapandı");
        });
      });

      peer.on("call", (call) => {
        const kind = call.metadata && call.metadata.kind === "screen" ? "screen" : "voice";
        try {
          call.answer(localVoice || undefined);
        } catch {
          /* yok sayılır */
        }
        call.on("stream", (stream) => attachStream(call.peer, stream, kind));
        call.on("close", () => {
          if (kind === "screen") dropScreen(call.peer);
        });
      });

      peer.on("error", (error) => {
        const message =
          error && error.type === "peer-unavailable"
            ? "Oda bulunamadı: kod yanlış ya da oda kapatılmış."
            : (error && error.message) || "Bağlantı hatası";
        setError(message);
        state.status = "idle";
        paint();
      });

      peer.on("disconnected", () => {
        try {
          peer.reconnect();
        } catch {
          /* yok sayılır */
        }
      });
    } catch (error) {
      setError(error.message || "Bağlantı kurulamadı");
      state.status = "idle";
      paint();
    }
  };

  const leave = (reason) => {
    if (conn) {
      send({ v: 1, t: "bye", id: state.selfId });
      try {
        conn.close();
      } catch {
        /* yok sayılır */
      }
      conn = null;
    }
    for (const call of calls) {
      try {
        call.close();
      } catch {
        /* yok sayılır */
      }
    }
    calls.clear();
    for (const id of Array.from(screenCalls.keys())) dropScreen(id);
    if (peer) {
      try {
        peer.destroy();
      } catch {
        /* yok sayılır */
      }
      peer = null;
    }
    if (localVoice) {
      for (const track of localVoice.getTracks()) track.stop();
      localVoice = null;
    }
    state.status = "idle";
    state.voiceOn = false;
    state.participants = [];
    state.cursors = {};
    state.hostId = "";
    if (reason) state.notice = reason;
    paintCursors();
    paint();
  };

  const setError = (message) => {
    state.error = message || "";
    state.notice = "";
    paint();
  };

  /* ------------------------------------------------------------------ *
   * İmleç + kontrol
   * ------------------------------------------------------------------ */

  const sendCursor = (x, y) => {
    if (state.status !== "live") return;
    const now = Date.now();
    if (now - cursorSentAt < CURSOR_THROTTLE_MS) return;
    const point = { x: clampRatio(x), y: clampRatio(y) };
    if (
      lastCursor &&
      Math.abs(lastCursor.x - point.x) < 0.002 &&
      Math.abs(lastCursor.y - point.y) < 0.002
    ) {
      return;
    }
    cursorSentAt = now;
    lastCursor = point;
    send({ v: 1, t: "cursor", id: state.selfId, x: point.x, y: point.y });
  };

  const sendControl = (action, x, y, dy) => {
    if (state.status !== "live" || state.mode !== "control") return;
    const message = { v: 1, t: "control", id: state.selfId, action };
    if (Number.isFinite(x) && Number.isFinite(y)) {
      message.x = clampRatio(x);
      message.y = clampRatio(y);
    }
    if (Number.isFinite(dy)) message.dy = Math.max(-4000, Math.min(4000, Math.round(dy)));
    send(message);
  };

  const paintCursors = () => {
    const layer = $("#cb-cursors");
    if (!layer) return;
    const now = Date.now();
    for (const [id, cursor] of Object.entries(state.cursors)) {
      if (now - cursor.at > CURSOR_STALE_MS) {
        delete state.cursors[id];
        continue;
      }
      let node = layer.querySelector(`[data-cursor="${CSS.escape(id)}"]`);
      if (!node) {
        node = document.createElement("div");
        node.className = "cb-cursor";
        node.dataset.cursor = id;
        node.innerHTML =
          '<svg viewBox="0 0 16 22" width="15" height="21" aria-hidden="true">' +
          '<path d="M1 1 L1 18 L5.2 13.9 L8.2 20.4 L11.2 19 L8.2 12.6 L14 12.6 Z" ' +
          'fill="currentColor" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg>' +
          "<span></span>";
        layer.append(node);
      }
      node.style.color = cursor.color;
      node.style.left = `${cursor.x * 100}%`;
      node.style.top = `${cursor.y * 100}%`;
      const label = node.querySelector("span");
      label.textContent = cursor.name;
      label.style.background = cursor.color;
    }
    for (const node of Array.from(layer.children)) {
      if (!state.cursors[node.dataset.cursor]) node.remove();
    }
  };

  /* ------------------------------------------------------------------ *
   * Arayüz
   * ------------------------------------------------------------------ */

  const paint = () => {
    if (!ui) return;
    const live = state.status === "live";
    const connecting = state.status === "connecting";

    ui.status.textContent = live ? "yayında" : connecting ? "bağlanıyor" : "kapalı";
    ui.status.className = `cb-badge cb-badge--${live ? "live" : connecting ? "wait" : "idle"}`;

    if (state.identity) {
      ui.identityCode.textContent = state.identity.code;
      ui.identityCode.hidden = false;
      ui.identityEmpty.hidden = true;
      ui.create.hidden = true;
      ui.recovery.hidden = false;
      ui.copyCode.hidden = false;
      ui.nameInput.value = state.name || state.identity.label;
    } else {
      ui.identityCode.hidden = true;
      ui.identityEmpty.hidden = false;
      ui.create.hidden = false;
      ui.recovery.hidden = true;
      ui.copyCode.hidden = true;
    }

    ui.roomSetup.hidden = live || connecting;
    ui.roomLive.hidden = !(live || connecting);
    ui.join.disabled = connecting;
    ui.joinText.textContent = connecting ? "Bağlanıyor…" : "Odaya katıl";
    ui.roomCode.textContent = state.roomCode || "—";
    ui.modeText.textContent =
      state.mode === "control" ? "Ortak Kullanım · tıklama & kaydırma izni açık" : "Sadece İzle · imleç göster";
    ui.modeChip.dataset.mode = state.mode;

    const list = live || connecting ? state.participants : [];
    ui.people.innerHTML = "";
    for (const person of list) {
      const item = document.createElement("li");
      item.className = "cb-person";
      const dot = document.createElement("span");
      dot.className = "cb-person-dot";
      dot.style.background = person.color || colorForId(person.id);
      const name = document.createElement("span");
      name.className = "cb-person-name";
      name.textContent = person.id === state.selfId ? `${person.name} (sen)` : person.name;
      item.append(dot, name);
      if (person.host) item.append(tag("host", "host"));
      if (person.mode === "control" && !person.host) item.append(tag("control", "kontrol"));
      if (person.voice) item.append(tag("voice", "ses"));
      if (person.code) {
        const code = tag("code", person.verified ? person.code.slice(-4) : "?");
        code.title = person.verified ? `Doğrulanmış kimlik: ${person.code}` : "İmza doğrulanamadı";
        code.dataset.verified = person.verified ? "1" : "0";
        item.append(code);
      }
      ui.people.append(item);
    }
    ui.peopleEmpty.hidden = list.length > 1;

    ui.voice.hidden = !(live || connecting);
    ui.voice.setAttribute("aria-pressed", state.voiceOn ? "true" : "false");
    ui.voiceText.textContent = state.voiceOn ? "Sesi kapat" : "Sesli sohbete katıl";
    ui.leave.hidden = !(live || connecting);

    ui.message.textContent = state.error || state.notice || "";
    ui.message.dataset.kind = state.error ? "error" : "notice";
    ui.message.hidden = !(state.error || state.notice);

    ui.screen.hidden = screenCalls.size === 0;
  };

  const tag = (kind, text) => {
    const element = document.createElement("span");
    element.className = `cb-tag cb-tag--${kind}`;
    element.textContent = text;
    return element;
  };

  const openPanel = () => {
    if (!ui) return;
    ui.panel.hidden = false;
    document.documentElement.classList.add("cb-open");
    window.setTimeout(() => ui.codeInput.focus({ preventScroll: true }), 60);
  };

  const closePanel = () => {
    if (!ui) return;
    ui.panel.hidden = true;
    document.documentElement.classList.remove("cb-open");
    $("#cb-open")?.focus({ preventScroll: true });
  };

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      state.notice = `${label} kopyalandı`;
      state.error = "";
    } catch {
      state.notice = "Kopyalanamadı — metni elle seç";
    }
    paint();
  };

  const downloadRecovery = () => {
    if (!state.identity) return;
    const text =
      "# Cracknostu Kimliği — kurtarma anahtarı\n" +
      "# Bu dosyayı kimseyle paylaşmayın: özel anahtarınız burada.\n" +
      "# Uygulamada ya da bu sayfada 'İçe aktar' ile geri yükleyin.\n\n" +
      `Kimlik: ${state.identity.code}\nAd: ${state.identity.label}\nAnahtar: ${exportRecoveryKey(state.identity)}\n`;
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `cracknostu-${state.identity.code}.crk`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    state.notice = "Kurtarma dosyası indirildi";
    paint();
  };

  /* ------------------------------------------------------------------ *
   * Kurulum
   * ------------------------------------------------------------------ */

  const mount = () => {
    const panel = $("#cb-panel");
    if (!panel) return;

    ui = {
      panel,
      status: $("#cb-status"),
      codeInput: $("#cb-code"),
      join: $("#cb-join"),
      joinText: $("#cb-join-text"),
      roomSetup: $("#cb-setup"),
      roomLive: $("#cb-live"),
      roomCode: $("#cb-room"),
      modeChip: $("#cb-mode"),
      modeText: $("#cb-mode-text"),
      people: $("#cb-people"),
      peopleEmpty: $("#cb-people-empty"),
      voice: $("#cb-voice"),
      voiceText: $("#cb-voice-text"),
      leave: $("#cb-leave"),
      identityCode: $("#cb-identity-code"),
      identityEmpty: $("#cb-identity-empty"),
      create: $("#cb-create"),
      recovery: $("#cb-recovery"),
      copyCode: $("#cb-copy-code"),
      nameInput: $("#cb-name"),
      message: $("#cb-message"),
      screen: $("#cb-screen"),
      importText: $("#cb-import-text"),
      importButton: $("#cb-import"),
    };

    state.name = (() => {
      try {
        return localStorage.getItem(NAME_KEY) || "";
      } catch {
        return "";
      }
    })();
    if (state.identity) state.name = state.name || state.identity.label;

    // URL'de oda kodu varsa doğrudan katılma ekranı.
    const params = new URLSearchParams(location.search);
    const shared = normalizeRoomCode(params.get("oda") || params.get("room") || "");
    if (shared) {
      ui.codeInput.value = shared;
      openPanel();
    }

    for (const opener of document.querySelectorAll("[data-cb-open]")) {
      opener.addEventListener("click", (event) => {
        event.preventDefault();
        openPanel();
      });
    }
    for (const closer of panel.querySelectorAll("[data-cb-close]")) {
      closer.addEventListener("click", closePanel);
    }
    panel.addEventListener("click", (event) => {
      if (event.target === panel) closePanel();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !panel.hidden) closePanel();
    });

    ui.codeInput.addEventListener("input", () => {
      const normalized = normalizeRoomCode(ui.codeInput.value);
      ui.codeInput.dataset.valid = normalized ? "1" : "0";
    });
    ui.codeInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void startJoin();
      }
    });
    ui.join.addEventListener("click", () => void startJoin());
    ui.leave.addEventListener("click", () => leave("Oturumdan ayrıldın"));
    ui.voice.addEventListener("click", () => void toggleVoice());

    ui.nameInput.addEventListener("input", () => {
      state.name = ui.nameInput.value.slice(0, 32);
      try {
        localStorage.setItem(NAME_KEY, state.name);
      } catch {
        /* yok sayılır */
      }
      if (state.identity && state.name.trim()) {
        state.identity.label = state.name.trim();
        saveIdentity(state.identity);
      }
      if (state.status === "live") send({ v: 1, t: "hello", id: state.selfId, name: currentName() });
      paint();
    });

    ui.create.addEventListener("click", async () => {
      try {
        state.identity = await createIdentity(state.name);
        saveIdentity(state.identity);
        state.name = state.identity.label;
        state.notice = "Kimlik oluşturuldu — kurtarma anahtarını sakla";
        state.error = "";
      } catch {
        setError("Kimlik oluşturulamadı (güvenli bağlam gerekir)");
      }
      paint();
    });

    $("#cb-copy-code").addEventListener("click", () => {
      if (state.identity) void copy(state.identity.code, "Kimlik kodu");
    });
    $("#cb-copy-recovery-key").addEventListener("click", () => {
      if (state.identity) void copy(exportRecoveryKey(state.identity), "Kurtarma anahtarı");
    });
    $("#cb-download-recovery").addEventListener("click", downloadRecovery);
    $("#cb-copy-room").addEventListener("click", () => {
      if (state.roomCode) void copy(state.roomCode, "Oda kodu");
    });
    $("#cb-panel-toggle-import").addEventListener("click", () => {
      const open = ui.importText.hidden;
      ui.importText.hidden = !open;
      ui.importButton.hidden = !open;
      if (open) ui.importText.focus();
    });
    ui.importButton.addEventListener("click", () => {
      const identity = parseRecoveryKey(ui.importText.value);
      if (!identity) {
        setError("Kurtarma anahtarı geçersiz (CRK1.… bekleniyor)");
        return;
      }
      state.identity = identity;
      saveIdentity(identity);
      state.name = identity.label;
      ui.importText.value = "";
      ui.importText.hidden = true;
      ui.importButton.hidden = true;
      state.notice = `Kimlik içe aktarıldı: ${identity.code}`;
      state.error = "";
      paint();
    });

    // İmleç ve kontrol: yalnızca oturum açıkken.
    document.addEventListener("pointermove", (event) => {
      if (state.status !== "live") return;
      sendCursor(event.clientX / window.innerWidth, event.clientY / window.innerHeight);
    });

    ui.screen.addEventListener("click", (event) => {
      const video = event.target.closest("video");
      if (!video) return;
      const rect = video.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      sendControl(
        "click",
        (event.clientX - rect.left) / rect.width,
        (event.clientY - rect.top) / rect.height,
      );
    });
    ui.screen.addEventListener(
      "wheel",
      (event) => {
        if (state.mode !== "control") return;
        const video = event.target.closest("video");
        if (!video) return;
        const rect = video.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        event.preventDefault();
        sendControl(
          "scroll",
          (event.clientX - rect.left) / rect.width,
          (event.clientY - rect.top) / rect.height,
          event.deltaY,
        );
      },
      { passive: false },
    );

    // Arayüz düğmeleri imleç paylaşımını kirletmesin.
    for (const element of [panel, $("#cb-cursors")]) {
      if (!element) continue;
      element.addEventListener("pointermove", (event) => event.stopPropagation());
    }

    window.setInterval(() => {
      if (state.status !== "live") return;
      paintCursors();
      send({ v: 1, t: "ping", at: Date.now() });
    }, 3000);

    paint();
    mountCursorLayer();
  };

  const mountCursorLayer = () => {
    if ($("#cb-cursors")) return;
    const layer = document.createElement("div");
    layer.id = "cb-cursors";
    layer.setAttribute("aria-hidden", "true");
    document.body.append(layer);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }

  // Dışa açık küçük yüzey (test/teşhis).
  window.CracknostuSite = {
    normalizeRoomCode,
    roomPeerId,
    deriveCodeFromJwk,
    createIdentity,
    signWithIdentity,
    handshakeMessage,
    defaultLabel,
    colorForId,
    exportRecoveryKey,
    parseRecoveryKey,
    getState: () => ({ ...state, identity: state.identity ? state.identity.code : null }),
  };
})();
