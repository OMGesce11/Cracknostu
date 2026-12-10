import { useCallback, useEffect, useRef, useState } from "react";
import { captureTabFrame } from "../lib/bridge";
import { FriendSessions, emptyFriendState } from "../lib/friendSessions";
import { createDownloadsSink } from "../lib/p2pDownloads";
import type { CracknostuIdentity } from "../lib/identity";
import type { Friend } from "../lib/friends";

export type FriendSessionsApi = ReturnType<typeof useFriendSessions>;
export function useFriendSessions(options: {
  identity: CracknostuIdentity | null;
  name: string;
  actionLabel: string;
  notify: (text: string, tone?: "info" | "error") => void;
}) {
  const latest = useRef(options); latest.current = options;
  const manager = useRef<FriendSessions | null>(null);
  const [state, setState] = useState(emptyFriendState);
  useEffect(() => {
    if (!options.identity) { setState(emptyFriendState()); return; }
    const session = new FriendSessions({ identity: options.identity, name: () => latest.current.name || latest.current.identity?.label || "Gezgin",
      createSink: createDownloadsSink, notify: (text, tone) => latest.current.notify(text, tone) });
    manager.current = session;
    const off = session.subscribe(() => setState(session.getSnapshot()));
    setState(session.getSnapshot());
    session.start();
    return () => { off(); session.stop(); if (manager.current === session) manager.current = null; };
  }, [options.identity]);

  const run = useCallback((action: (session: FriendSessions) => void) => {
    try {
      if (!manager.current) throw new Error("Önce Cracknostu kimliğinizi oluşturun veya kurtarma anahtarınızı içe aktarın");
      action(manager.current);
    } catch (cause) { latest.current.notify(cause instanceof Error ? cause.message : String(cause), "error"); }
  }, []);
  const sendFile = useCallback((friend: Friend, file: File) => run((session) => session.sendFile(friend, file)), [run]);
  const invite = useCallback((friend: Friend, kind: "voice" | "room") => run((session) => session.invite(friend, kind)), [run]);
  const applyCode = useCallback(async (code: string): Promise<boolean> => {
    try {
      if (!manager.current) throw new Error("Önce kimliğinizi oluşturun veya içe aktarın");
      await manager.current.applyCode(code);
      return true;
    } catch (cause) { latest.current.notify(cause instanceof Error ? cause.message : String(cause), "error"); return false; }
  }, []);
  const sendCursor = useCallback((x: number, y: number) => manager.current?.sendCursor(x, y), []);

  const hasRoom = state.sessions.some((session) => session.room);
  useEffect(() => {
    if (!hasRoom) return;
    const move = (event: PointerEvent) => sendCursor(event.clientX / (window.innerWidth || 1), event.clientY / (window.innerHeight || 1));
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [hasRoom, sendCursor]);

  const hosts = state.sessions.filter((session) => session.hosting && session.room).map((session) => session.code).sort().join(",");
  useEffect(() => {
    if (!hosts) return;
    let stopped = false;
    let busy = false;
    const tick = async () => {
      const label = latest.current.actionLabel;
      if (!label || busy) return;
      busy = true;
      try {
        const frame = await captureTabFrame(label, { maxWidth: 960, quality: 50 });
        if (!stopped && frame) for (const code of hosts.split(",")) manager.current?.sendFrame(code, frame);
      } finally { busy = false; }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 400);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [hosts]);

  return { state, hasRoom, sendFile, invite, applyCode, sendCursor,
    acceptTransfer: (id: string) => manager.current?.acceptTransfer(id),
    rejectTransfer: (id: string) => manager.current?.rejectTransfer(id),
    cancelTransfer: (id: string) => manager.current?.cancelTransfer(id),
    dismissTransfer: (id: string) => manager.current?.dismissTransfer(id),
    respondInvite: (id: string, accept: boolean) => manager.current?.respondInvite(id, accept),
    toggleVoice: (code: string) => void manager.current?.toggleVoice(code),
    leaveRoom: (code: string) => manager.current?.leaveRoom(code),
    disconnect: (code: string) => manager.current?.disconnect(code),
    showFallback: (code: string) => manager.current?.showFallback(code),
  };
}
