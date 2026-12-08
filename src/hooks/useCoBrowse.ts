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
  clearPageCursors,
  pageAction,
  pushPageCursors,
  type PageAction,
} from "../lib/bridge";
import { pruneCursors, type ParticipantMode } from "../lib/coBrowse";
import { CoBrowseClient, type CoBrowseState } from "../lib/coBrowseClient";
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
import { isTauriRuntime } from "../lib/bridge";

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
  voiceOn: false,
  screenOn: false,
  error: null,
};

export type RemoteStream = { peer: string; kind: string; stream: MediaStream };

export type CoBrowseApi = {
  state: CoBrowseState;
  identity: CracknostuIdentity | null;
  name: string;
  busy: "identity" | "host" | "join" | "voice" | "screen" | null;
  error: string | null;
  cursors: CoBrowseState["cursors"];
  remoteStreams: RemoteStream[];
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

  const clientRef = useRef<CoBrowseClient | null>(null);
  const identityRef = useRef(identity);
  const nameRef = useRef(name);
  const voiceStream = useRef<MediaStream | null>(null);
  const screenStream = useRef<MediaStream | null>(null);
  const pageLabelsRef = useRef(pageLabels);
  const actionLabelRef = useRef(actionLabel);

  identityRef.current = identity;
  nameRef.current = name;
  pageLabelsRef.current = pageLabels;
  actionLabelRef.current = actionLabel;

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
    if (state.status !== "live") return;
    const onMove = (event: PointerEvent) => {
      const width = window.innerWidth || 1;
      const height = window.innerHeight || 1;
      clientRef.current?.sendCursor(event.clientX / width, event.clientY / height);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [state.status]);

  /* ---------------- imleçleri sayfaya çiz ---------------- */

  useEffect(() => {
    if (state.status !== "live") {
      if (pageLabelsRef.current.length > 0) void clearPageCursors(pageLabelsRef.current);
      return;
    }

    const push = () => {
      const labels = pageLabelsRef.current;
      if (labels.length === 0) return;
      const spots = Object.values(state.cursors).map((cursor) => ({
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
  }, [state.status, state.cursors]);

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

  /** Yerel medya akışını durdurur ve eşlere haber verir. */
  const stopMedia = useCallback((kind: "voice" | "screen") => {
    const ref = kind === "voice" ? voiceStream : screenStream;
    ref.current?.getTracks().forEach((track) => track.stop());
    ref.current = null;
    clientRef.current?.unpublish(kind);
    if (kind === "voice") clientRef.current?.setVoice(false);
    else clientRef.current?.setScreen(false);
  }, []);

  const leave = useCallback(() => {
    stopMedia("voice");
    stopMedia("screen");
    setRemoteStreams([]);
    clientRef.current?.leave();
    setState({ ...IDLE });
    setError(null);
  }, [stopMedia]);

  const setMode = useCallback(
    (mode: ParticipantMode) => {
      clientRef.current?.setRoomMode(mode);
    },
    [],
  );

  /* ---------------- ses / ekran ---------------- */

  const toggleVoice = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return;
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
      client.publish(stream, "voice");
      client.setVoice(true);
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
      clientRef.current?.destroy();
      clientRef.current = null;
    },
    [stopMedia],
  );

  return {
    state,
    identity,
    name,
    busy,
    error,
    cursors: state.cursors,
    remoteStreams,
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
