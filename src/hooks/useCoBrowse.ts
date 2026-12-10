/**
 * Ortak Tarayıcı Oturumu — React köprüsü.
 *
 * `CoBrowseClient` (WebRTC + protokol) ile arayüz arasındaki tek katman:
 *
 *  • Kimlik: cihazda saklanır, oluşturulur / içe aktarılır / dışa aktarılır.
 *  • Oda: host açar (`startHost`) veya konuk kodla katılır (`joinRoom`).
 *  • İmleçler: pencere üzerindeki `pointermove` → normalize oran → veri kanalı;
 *    gelen imleçler hem kabukta (overlay) hem **sayfanın içinde** gösterilir.
 *  • Ses/ekran: `getUserMedia` / `getDisplayMedia` akışları P2P olarak gönderilir
 *    (DTLS-SRTP; sunucuda kayıt yok).
 *  • Ortak kontrol: host "Ortak Kullanım" iznini açtığında konukların
 *    tıklama/kaydırma olayları sayfaya iletilir.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  captureTabFrame,
  clearPageCursors,
  pageAction,
  pushPageCursors,
  type PageAction,
} from "../lib/bridge";
import { colorForId, pruneCursors, type Cursor, type ParticipantMode } from "../lib/coBrowse";
import { CoBrowseClient, type CoBrowseState } from "../lib/coBrowseClient";
import {
  DirectLink,
  cursorMessage,
  type DirectState,
} from "../lib/coBrowseDirect";
import { createPeerJsFactory } from "../lib/coBrowsePeerJs";
import {
  createIdentity,
  exportRecoveryKey,
  recoveryFileText,
  type CracknostuIdentity,
} from "../lib/identity";
import {
  browserStorage,
  importIdentityFromText,
  loadIdentity,
  loadIdentityLabel,
  saveIdentity,
  saveIdentityLabel,
  type ImportResult,
} from "../lib/identityStore";
import { isTauriRuntime, readPageCursor } from "../lib/bridge";
import { useFriendSessions, type FriendSessionsApi } from "./useFriendSessions";

/** Oturum durumu başlangıç değeri. */
const IDLE: CoBrowseState = {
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

export type RemoteStream = { peer: string; kind: string; stream: MediaStream };

/**
 * **Yedek Doğrudan Bağlantı** durumu.
 *
 * Sinyal sunucusu (PeerJS) engelliyse oda bu yolla kurulur: kodlar panoya
 * kopyalanır, veri kanalı doğrudan iki tarayıcı arasında açılır. Mikrofon
 * **hiç gerekmez**; imleçler ve canlı sekme kareleri aynı kanaldan akar.
 */
export type DirectView = {
  state: DirectState;
  role: "host" | "guest" | null;
  /** Oda sahibinin panoya kopyalayacağı **teklif** kodu. */
  offerCode: string;
  /** Konuğun oda sahibine ileteceği **yanıt** kodu. */
  answerCode: string;
  /** Karşı tarafın adı (bağlantı kurulunca). */
  peerName: string;
  cursors: Record<string, Cursor>;
  /** Konuk tarafında: oda sahibinin son karesi (JPEG data URL). */
  frame: string | null;
  error: string | null;
};

const DIRECT_IDLE: DirectView = {
  state: "idle",
  role: null,
  offerCode: "",
  answerCode: "",
  peerName: "",
  cursors: {},
  frame: null,
  error: null,
};

export type CoBrowseApi = {
  state: CoBrowseState;
  friends: FriendSessionsApi;
  identity: CracknostuIdentity | null;
  name: string;
  busy: "identity" | "host" | "join" | "voice" | "screen" | null;
  error: string | null;
  cursors: CoBrowseState["cursors"];
  remoteStreams: RemoteStream[];
  /** Mikrofon/ekran/sinyal sunucusundan bağımsız doğrudan bağlantı. */
  direct: DirectView;
  startDirectHost: () => Promise<void>;
  joinDirectRoom: (offerCode: string) => Promise<boolean>;
  applyDirectAnswer: (answerCode: string) => Promise<boolean>;
  leaveDirect: () => void;
  createNewIdentity: (label?: string) => Promise<CracknostuIdentity | null>;
  importKey: (text: string) => ImportResult;
  recoveryKey: () => string;
  recoveryFile: () => string;
  setName: (name: string) => void;
  startHost: () => Promise<string>;
  joinRoom: (code: string) => Promise<boolean>;
  leave: () => void;
  setMode: (mode: ParticipantMode) => void;
  toggleVoice: () => Promise<void>;
  toggleScreen: () => Promise<void>;
};

export type UseCoBrowseOptions = {
  /** Görünen sayfa webview etiketleri (imleçler buraya çizilir). */
  pageLabels: string[];
  /** Uzaktan kontrolün uygulanacağı sayfa (aktif sekme). */
  actionLabel: string;
  /** Bildirim (toast) kanalı. */
  notify: (text: string, tone?: "info" | "error") => void;
};

export function useCoBrowse({ pageLabels, actionLabel, notify }: UseCoBrowseOptions): CoBrowseApi {
  const storage = useMemo(() => browserStorage(), []);
  const [identity, setIdentity] = useState<CracknostuIdentity | null>(() => loadIdentity(storage));
  const [name, setNameState] = useState<string>(() => {
    const saved = loadIdentityLabel(storage);
    if (saved) return saved;
    const stored = loadIdentity(storage);
    return stored?.label ?? "";
  });
  const [state, setState] = useState<CoBrowseState>(IDLE);
  const [busy, setBusy] = useState<CoBrowseApi["busy"]>(null);
  const [error, setError] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStream[]>([]);
  const [direct, setDirect] = useState<DirectView>(DIRECT_IDLE);

  const clientRef = useRef<CoBrowseClient | null>(null);
  const identityRef = useRef(identity);
  const nameRef = useRef(name);
  const voiceStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const pageLabelsRef = useRef(pageLabels);
  const actionLabelRef = useRef(actionLabel);
  const directRef = useRef<DirectLink | null>(null);
  const directIdRef = useRef<string>("");
  const directFrameTimer = useRef<number | null>(null);
  const directPeerRef = useRef<{ id: string; name: string } | null>(null);

  identityRef.current = identity;
  nameRef.current = name;
  pageLabelsRef.current = pageLabels;
  actionLabelRef.current = actionLabel;

  const friends = useFriendSessions({ identity, name, actionLabel, notify });
  const allCursors = useMemo(() => ({ ...state.cursors, ...direct.cursors, ...friends.state.cursors }), [state.cursors, direct.cursors, friends.state.cursors]);

  /* ---------------- istemci ---------------- */

  const ensureClient = useCallback(async (): Promise<CoBrowseClient> => {
    if (clientRef.current) return clientRef.current;
    const peerFactory = await createPeerJsFactory();
    const client = new CoBrowseClient({
      name: nameRef.current || "Gezgin",
      identity: identityRef.current,
      peerFactory,
    });

    client.subscribe((next) => {
      setState(next);
      if (next.error) setError(next.error);
    });

    client.onRemoteStream(({ peer, stream, kind }) => {
      setRemoteStreams((previous) => {
        const filtered = previous.filter((item) => !(item.peer === peer && item.kind === kind));
        return [...filtered, { peer, kind, stream: stream as MediaStream }];
      });
    });

    // Ortak kontrol: konuğun tıklama/kaydırma eylemini sayfaya uygula.
    client.onControl((message) => {
      const label = actionLabelRef.current;
      const action = message.action as PageAction;
      if (label && isTauriRuntime) {
        void pageAction(label, action, { x: message.x, y: message.y, dy: message.dy });
        return;
      }
      // Ana sayfa/kasa gibi katmanlarda kabuk üzerinde uygula.
      if (action === "scroll") {
        window.scrollBy(0, message.dy ?? 0);
      } else if (typeof message.x === "number" && typeof message.y === "number") {
        const target = document.elementFromPoint(
          message.x * window.innerWidth,
          message.y * window.innerHeight,
        ) as HTMLElement | null;
        target?.dispatchEvent(
          new MouseEvent(action === "click" ? "click" : "mousemove", {
            bubbles: true,
            cancelable: true,
            clientX: message.x * window.innerWidth,
            clientY: message.y * window.innerHeight,
          }),
        );
      }
    });

    clientRef.current = client;
    return client;
  }, []);

  /* ---------------- imleç yayını ---------------- */

  useEffect(() => {
    const live = state.status === "live";
    const directLive = direct.state === "ready";
    if (!live && !directLive) return;
    const onMove = (event: PointerEvent) => {
      const width = window.innerWidth || 1;
      const height = window.innerHeight || 1;
      const x = event.clientX / width;
      const y = event.clientY / height;
      if (live) clientRef.current?.sendCursor(x, y);
      // Doğrudan kanal: imleç **anında** gider, mikrofon gerekmez.
      if (directLive) directRef.current?.send(cursorMessage(directIdRef.current, x, y));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [state.status, direct.state]);

  /* ---------------- imleçleri sayfaya çiz ---------------- */

  useEffect(() => {
    if (state.status !== "live" && direct.state !== "ready" && !friends.hasRoom) {
      if (pageLabelsRef.current.length > 0) void clearPageCursors(pageLabelsRef.current);
      return;
    }

    const push = () => {
      const labels = pageLabelsRef.current;
      if (labels.length === 0) return;
      const spots = Object.values(allCursors).map((cursor) => ({
        id: cursor.id,
        name: cursor.name,
        color: cursor.color,
        x: cursor.x,
        y: cursor.y,
      }));
      void pushPageCursors(labels, spots);
    };

    push();
    const timer = window.setInterval(push, 80);
    return () => {
      window.clearInterval(timer);
      void clearPageCursors(pageLabelsRef.current);
    };
  }, [state.status, direct.state, friends.hasRoom, allCursors, pageLabels.join(",")]);

  // Native sayfa odağın altındayken kabuk pointermove alamaz. Sadece açık
  // oturumda aktif sayfanın son imlecini yokla; tek çizici tüm yolları birleştirir.
  useEffect(() => {
    if (!isTauriRuntime || (state.status !== "live" && direct.state !== "ready" && !friends.hasRoom)) return;
    let stopped = false;
    let busy = false;
    let last = 0;
    const tick = async () => {
      const label = actionLabelRef.current;
      if (busy || !label) return;
      busy = true;
      try {
        const cursor = await readPageCursor(label);
        if (!stopped && cursor && cursor.at > last) {
          last = cursor.at;
          if (state.status === "live") clientRef.current?.sendCursor(cursor.x, cursor.y);
          if (direct.state === "ready") directRef.current?.send(cursorMessage(directIdRef.current, cursor.x, cursor.y));
          friends.sendCursor(cursor.x, cursor.y);
        }
      } finally { busy = false; }
    };
    const timer = window.setInterval(() => void tick(), 80);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [state.status, direct.state, friends.hasRoom, friends.sendCursor]);

  /* ---------------- eski imleçleri temizle ---------------- */

  useEffect(() => {
    if (state.status !== "live") return;
    const timer = window.setInterval(() => {
      setState((previous) => {
        const pruned = pruneCursors(previous.cursors, Date.now());
        return Object.keys(pruned).length === Object.keys(previous.cursors).length
          ? previous
          : { ...previous, cursors: pruned };
      });
    }, 1500);
    return () => window.clearInterval(timer);
  }, [state.status]);

  /* ---------------- kimlik ---------------- */

  const createNewIdentity = useCallback(
    async (label?: string): Promise<CracknostuIdentity | null> => {
      setBusy("identity");
      setError(null);
      try {
        const next = await createIdentity({ label: (label ?? nameRef.current).trim() });
        saveIdentity(storage, next);
        setIdentity(next);
        if (!nameRef.current.trim()) {
          setNameState(next.label);
          saveIdentityLabel(storage, next.label);
        }
        notify(`Cracknostu kimliği oluşturuldu: ${next.code}`);
        return next;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Kimlik oluşturulamadı";
        setError(message);
        notify(message, "error");
        return null;
      } finally {
        setBusy(null);
      }
    },
    [notify, storage],
  );

  const importKey = useCallback(
    (text: string): ImportResult => {
      const result = importIdentityFromText(storage, text);
      if (result.ok) {
        setIdentity(result.identity);
        setNameState(result.identity.label);
        saveIdentityLabel(storage, result.identity.label);
        setError(null);
        notify(`Kimlik içe aktarıldı: ${result.identity.code}`);
      } else {
        setError(result.error);
      }
      return result;
    },
    [notify, storage],
  );

  const recoveryKey = useCallback(
    () => (identityRef.current ? exportRecoveryKey(identityRef.current) : ""),
    [],
  );

  const recoveryFile = useCallback(
    () => (identityRef.current ? recoveryFileText(identityRef.current) : ""),
    [],
  );

  const setName = useCallback(
    (next: string) => {
      setNameState(next);
      saveIdentityLabel(storage, next);
    },
    [storage],
  );

  /* ---------------- oda ---------------- */

  const startHost = useCallback(async (): Promise<string> => {
    setBusy("host");
    setError(null);
    try {
      const client = await ensureClient();
      const code = await client.host();
      if (code) notify(`Oda açıldı: ${code}`);
      else setError(client.getState().error ?? "Oda açılamadı");
      return code;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Oda açılamadı";
      setError(message);
      notify(message, "error");
      return "";
    } finally {
      setBusy(null);
    }
  }, [ensureClient, notify]);

  const joinRoom = useCallback(
    async (code: string): Promise<boolean> => {
      setBusy("join");
      setError(null);
      try {
        const client = await ensureClient();
        const ok = await client.join(code);
        if (!ok) setError(client.getState().error ?? "Odaya katılınamadı");
        return ok;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Odaya katılınamadı";
        setError(message);
        notify(message, "error");
        return false;
      } finally {
        setBusy(null);
      }
    },
    [ensureClient, notify],
  );


 /* ---------------- doğrudan bağlantı (mikrofonsuz) ---------------- */

  const stopDirectFrames = useCallback(() => {
    if (directFrameTimer.current != null) {
      window.clearInterval(directFrameTimer.current);
      directFrameTimer.current = null;
    }
  }, []);

  /**
   * Oda sahibinin **aktif sekmesini** kare kare karşı tarafa gönderir.
   *
   * Kareler `capturePage()` ile alınır (ekran izni yok) ve veri kanalından
   * JPEG olarak gider; böylece `getDisplayMedia` desteklemeyen sanal
   * makinelerde de canlı görüntü akar.
   */
  const startDirectFrames = useCallback(() => {
    stopDirectFrames();
    const tick = async () => {
      const link = directRef.current;
      const label = actionLabelRef.current;
      if (!link || !label) return;
      const frame = await captureTabFrame(label, { maxWidth: 960, quality: 55 });
      if (frame) directRef.current?.sendFrame(frame);
    };
    void tick();
    directFrameTimer.current = window.setInterval(() => void tick(), 400);
  }, [stopDirectFrames]);

  const handleDirectMessage = useCallback((message: unknown) => {
    const value = message as { t?: string; id?: string; name?: string; x?: number; y?: number };
    if (!value || typeof value.t !== "string") return;
    if (value.t === "hello" || value.t === "welcome") {
      const id = String(value.id ?? "");
      const name = String(value.name ?? "Gezgin").slice(0, 32);
      if (!id) return;
      directPeerRef.current = { id, name };
      setDirect((previous) => ({ ...previous, peerName: name }));
      return;
    }
    if (value.t === "cursor" && typeof value.x === "number" && typeof value.y === "number") {
      const id = String(value.id ?? directPeerRef.current?.id ?? "peer");
      const name = String(value.name ?? directPeerRef.current?.name ?? "Gezgin").slice(0, 32);
      const cursor: Cursor = {
        id,
        name,
        color: colorForId(id),
        x: Math.min(1, Math.max(0, value.x)),
        y: Math.min(1, Math.max(0, value.y)),
        at: Date.now(),
      };
      setDirect((previous) => ({ ...previous, cursors: { ...previous.cursors, [id]: cursor } }));
      return;
    }
    if (value.t === "bye") {
      directRef.current?.close();
      directRef.current = null;
      stopDirectFrames();
      setDirect({ ...DIRECT_IDLE });
    }
  }, [stopDirectFrames]);

  const startDirectHost = useCallback(async (): Promise<void> => {
    setBusy("host");
    setError(null);
    try {
      directRef.current?.close();
      directPeerRef.current = null;
      const id = `crk-host-${Math.random().toString(36).slice(2, 8)}`;
      directIdRef.current = id;
      const { link, code } = await DirectLink.createHost({
        name: nameRef.current.trim() || "Gezgin",
        id,
        handlers: {
          onMessage: handleDirectMessage,
          onFrame: (frame) => setDirect((previous) => ({ ...previous, frame })),
          onVoiceStream: (stream) => {
            setRemoteStreams((previous) => [
              ...previous.filter((item) => item.kind !== "voice"),
              { peer: "direct", kind: "voice", stream: stream as MediaStream },
            ]);
          },
          onOpen: () => {
            setDirect((previous) => ({ ...previous, state: "ready" }));
            directRef.current?.send({
              v: 1,
              t: "hello",
              id: directIdRef.current,
              name: nameRef.current.trim() || "Gezgin",
            });
            startDirectFrames();
          },
          onState: (next, detail) =>
            setDirect((previous) => ({
              ...previous,
              state: next,
              error: next === "error" ? (detail ?? "Bağlantı kurulamadı") : null,
            })),
        },
      });
      directRef.current = link;
      setDirect({ ...DIRECT_IDLE, state: link.currentState, role: "host", offerCode: code });
      notify("Doğrudan oda hazır — kodu karşı tarafa iletin");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Doğrudan oda açılamadı";
      setError(message);
      setDirect({ ...DIRECT_IDLE, state: "error", error: message });
      notify(message, "error");
    } finally {
      setBusy(null);
    }
  }, [handleDirectMessage, notify, startDirectFrames]);

  const joinDirectRoom = useCallback(
    async (offerCode: string): Promise<boolean> => {
      setBusy("join");
      setError(null);
      try {
        directRef.current?.close();
        directPeerRef.current = null;
        const id = `crk-guest-${Math.random().toString(36).slice(2, 8)}`;
        directIdRef.current = id;
        const { link, answerCode } = await DirectLink.createGuest(offerCode, {
          name: nameRef.current.trim() || "Gezgin",
          id,
          handlers: {
            onMessage: handleDirectMessage,
            onFrame: (frame) => setDirect((previous) => ({ ...previous, frame })),
            onVoiceStream: (stream) => {
              setRemoteStreams((previous) => [
                ...previous.filter((item) => item.kind !== "voice"),
                { peer: "direct", kind: "voice", stream: stream as MediaStream },
              ]);
            },
            onOpen: () => {
              // Tanıtım: karşı taraf adımızı imleç etiketinde görsün.
              directRef.current?.send({
                v: 1,
                t: "hello",
                id: directIdRef.current,
                name: nameRef.current.trim() || "Gezgin",
              });
              setDirect((previous) => ({ ...previous, state: "ready" }));
            },
            onState: (next, detail) =>
              setDirect((previous) => ({
                ...previous,
                state: next,
                error: next === "error" ? (detail ?? "Bağlantı kurulamadı") : null,
              })),
          },
        });
        directRef.current = link;
        setDirect({
          ...DIRECT_IDLE,
          state: link.currentState,
          role: "guest",
          answerCode,
        });
        notify("Yanıt kodu hazır — oda sahibine iletin");
        return true;
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Odaya katılınamadı";
        setError(message);
        setDirect({ ...DIRECT_IDLE, state: "error", error: message });
        notify(message, "error");
        return false;
      } finally {
        setBusy(null);
      }
    },
    [handleDirectMessage, notify],
  );

  const applyDirectAnswer = useCallback(
    async (answerCode: string): Promise<boolean> => {
      const link = directRef.current;
      if (!link || link.role !== "host") return false;
      setBusy("join");
      try {
        const ok = await link.complete(answerCode);
        if (!ok) {
          const message = "Yanıt kodu geçersiz";
          setError(message);
          setDirect((previous) => ({ ...previous, error: message }));
          notify(message, "error");
        }
        return ok;
      } finally {
        setBusy(null);
      }
    },
    [notify],
  );

  const leaveDirect = useCallback(() => {
    stopDirectFrames();
    directRef.current?.close();
    directRef.current = null;
    directPeerRef.current = null;
    setRemoteStreams((previous) => previous.filter((item) => item.peer !== "direct"));
    setDirect({ ...DIRECT_IDLE });
  }, [stopDirectFrames]);

  /** Yerel medya akışını durdurur ve eşlere haber verir. */
  const stopMedia = useCallback((kind: "voice" | "screen") => {
    const ref = kind === "voice" ? voiceStream : screenStream;
    if (kind === "voice" && ref.current) directRef.current?.removeVoice(ref.current);
    ref.current?.getTracks().forEach((track) => track.stop());
    ref.current = null;
    clientRef.current?.unpublish(kind);
    if (kind === "voice") clientRef.current?.setVoice(false);
    else clientRef.current?.setScreen(false);
  }, []);

  const leave = useCallback(() => {
    stopMedia("voice");
    stopMedia("screen");
    stopDirectFrames();
    directRef.current?.close();
    directRef.current = null;
    directPeerRef.current = null;
    setDirect({ ...DIRECT_IDLE });
    setRemoteStreams([]);
    clientRef.current?.leave();
    setState({ ...IDLE });
    setError(null);
  }, [stopDirectFrames, stopMedia]);

  const setMode = useCallback(
    (mode: ParticipantMode) => {
      clientRef.current?.setRoomMode(mode);
    },
    [],
  );

  /* ---------------- ses / ekran ---------------- */

  const toggleVoice = useCallback(async () => {
    const client = clientRef.current;
    if (!client && direct.state !== "ready") return;
    if (voiceStream.current) {
      stopMedia("voice");
      return;
    }
    setBusy("voice");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Mikrofon API'si yok");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      voiceStream.current = stream;
      // Doğrudan kanalda ses, veri kanalına **ek track** olarak eklenir;
      // veri kanalı (imleç/kare) bu adımdan etkilenmez.
      directRef.current?.addVoice(stream);
      client?.publish(stream, "voice");
      client?.setVoice(true);
      notify("Mikrofon açıldı — ses uçtan uca şifreli (P2P)");
    } catch (cause) {
      const message =
        cause instanceof Error && cause.name === "NotAllowedError"
          ? "Mikrofon izni verilmedi"
          : cause instanceof Error
            ? cause.message
            : "Mikrofon açılamadı";
      setError(message);
      notify(message, "error");
    } finally {
      setBusy(null);
    }
  }, [notify, stopMedia]);

  const toggleScreen = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return;
    if (screenStream.current) {
      stopMedia("screen");
      notify("Ekran paylaşımı durduruldu");
      return;
    }
    setBusy("screen");
    try {
      const media = navigator.mediaDevices as MediaDevices & {
        getDisplayMedia?: (constraints?: DisplayMediaStreamOptions) => Promise<MediaStream>;
      };
      if (!media?.getDisplayMedia) throw new Error("Ekran paylaşımı desteklenmiyor");
      const stream = await media.getDisplayMedia({ video: true, audio: false });
      screenStream.current = stream;
      // Kullanıcı paylaşımı tarayıcı arayüzünden durdurursa durumu güncelle.
      stream.getVideoTracks().forEach((track) => {
        track.addEventListener("ended", () => stopMedia("screen"));
      });
      client.publish(stream, "screen");
      client.setScreen(true);
      notify("Ekran paylaşımı başladı (P2P, kayıt yok)");
    } catch (cause) {
      const message =
        cause instanceof Error && cause.name === "NotAllowedError"
          ? "Ekran paylaşımı iptal edildi"
          : cause instanceof Error
            ? cause.message
            : "Ekran paylaşımı başlatılamadı";
      setError(message);
      if (!(cause instanceof Error && cause.name === "NotAllowedError")) notify(message, "error");
    } finally {
      setBusy(null);
    }
  }, [notify, stopMedia]);

  /* ---------------- temizlik ---------------- */

  useEffect(
    () => () => {
      stopMedia("voice");
      stopMedia("screen");
      stopDirectFrames();
      directRef.current?.close();
      directRef.current = null;
      clientRef.current?.destroy();
      clientRef.current = null;
    },
    [stopDirectFrames, stopMedia],
  );

  return {
    state,
    identity,
    name,
    busy,
    error,
    // Oda, manuel oda ve arkadaş imleçlerini aynı çizici yönetir.
    cursors: allCursors,
    remoteStreams: [...remoteStreams, ...friends.state.streams],
    friends,
    direct,
    startDirectHost,
    joinDirectRoom,
    applyDirectAnswer,
    leaveDirect,
    createNewIdentity,
    importKey,
    recoveryKey,
    recoveryFile,
    setName,
    startHost,
    joinRoom,
    leave,
    setMode,
    toggleVoice,
    toggleScreen,
  };
}
