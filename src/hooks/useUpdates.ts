import { useEffect, useState, useSyncExternalStore } from "react";
import { isTauriRuntime } from "../lib/bridge";
import { createUpdateClient, type UpdateStorage, type UpdatesApi } from "../lib/updateClient";
import { updateTransport } from "../lib/updateBridge";
import { APP_VERSION } from "../lib/version";
import type { InstalledBuild } from "../lib/updates";

export function useUpdates(): UpdatesApi {
  const [client] = useState(() => {
    const installed: InstalledBuild = typeof __CRACKNOSTU_BUILD__ !== "undefined"
      ? __CRACKNOSTU_BUILD__
      : { version: APP_VERSION, buildId: "development", builtAt: "" };
    let storage: UpdateStorage | undefined;
    try { storage = window.localStorage; } catch { /* Depolama kapalı olabilir. */ }
    return createUpdateClient({ installed, transport: updateTransport, storage, enabled: isTauriRuntime });
  });
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  useEffect(() => { client.start(); return () => client.stop(); }, [client]);
  return { ...client, state, enabled: isTauriRuntime };
}
