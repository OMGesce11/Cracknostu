import { useCallback, useEffect, useRef, useState } from "react";
import { isTauriRuntime, onEvent, reloadTabWebview } from "../lib/bridge";
import { fetchShieldSnapshot, toggleShield, type ShieldSnapshot } from "../lib/shield";

/**
 * Aktif sekmenin kalkan sayaçlarını düzenli aralıklarla okur.
 *
 * Sayaçlar sayfada tutulduğu için yoklama (polling) yeterlidir; sekme
 * değiştiğinde önceki sayaçlar temizlenir.
 */
export function useShieldStats(label: string | null, enabled: boolean, intervalMs = 2600) {
  const [snapshot, setSnapshot] = useState<ShieldSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const labelRef = useRef<string | null>(label);

  useEffect(() => {
    labelRef.current = label;
    setSnapshot(null);
  }, [label]);

  useEffect(() => {
    if (!isTauriRuntime || !enabled || !label) {
      setSnapshot(null);
      return;
    }

    let cancelled = false;
    let pending = false;
    let inFlight = false;
    const tick = async () => {
      if (inFlight) { pending = true; return; }
      inFlight = true;
      try {
        do {
          pending = false;
          const next = await fetchShieldSnapshot(label);
          if (!cancelled && next) setSnapshot(next);
        } while (!cancelled && pending);
      } finally { inFlight = false; }
    };

    const off = onEvent<{ label: string }>("shield-changed", (event) => {
      if (event?.label === label) void tick();
    });
    void tick();
    // Tauri and missed events still have a low-cost fallback refresh.
    const timer = window.setInterval(tick, intervalMs);

    return () => {
      cancelled = true;
      off();
      window.clearInterval(timer);
    };
  }, [label, enabled, intervalMs]);

  const setShield = useCallback(async (nextEnabled: boolean) => {
    const current = labelRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const fresh = await toggleShield(current, nextEnabled);
      if (!fresh) return;
      if (labelRef.current === current) {
        setSnapshot(fresh);
        await reloadTabWebview(current);
      }
    } finally {
      setBusy(false);
    }
  }, []);

  return { snapshot, busy, setShield };
}
