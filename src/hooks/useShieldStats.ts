import { useCallback, useEffect, useRef, useState } from "react";
import { isTauriRuntime, reloadTabWebview } from "../lib/bridge";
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

    const tick = async () => {
      const next = await fetchShieldSnapshot(label);
      if (!cancelled && next) setSnapshot(next);
    };

    void tick();
    const timer = window.setInterval(tick, intervalMs);

    return () => {
      cancelled = true;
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
