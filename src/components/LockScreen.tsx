import { Fingerprint, KeyRound, LoaderCircle, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useOverlayLayer } from "../lib/overlay";
import { cn } from "../lib/utils";

type LockScreenProps = {
  fingerprint: string;
  /** Doğru parola `true` döner. */
  onUnlock: (password: string) => Promise<boolean>;
  /** Parola bilinmiyorsa: geçici olarak kilitli kalır (kasa kapalı). */
  onSkip?: () => void;
};

/**
 * Ana parola kilit ekranı.
 *
 * Yalnızca ana parola tanımlıysa ve kasa kilitliyse gösterilir; geçmiş,
 * şifreler ve kasa kayıtları bu ekran açılmadan çözülemez.
 */
export function LockScreen({ fingerprint, onUnlock, onSkip }: LockScreenProps) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useOverlayLayer("lock-screen", true, { hide: true });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password.trim() || busy) return;
    setBusy(true);
    setError("");
    const ok = await onUnlock(password);
    setBusy(false);
    if (!ok) {
      setError("Ana parola yanlış");
      setPassword("");
      inputRef.current?.focus();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-canvas/95 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Kasa kilitli"
      data-lock-screen
    >
      <form
        onSubmit={submit}
        className="w-[min(360px,90vw)] rounded-2xl bg-panel p-5 shadow-lift ring-1 ring-ink/12 animate-pop"
      >
        <div className="mb-3 flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/12">
            <ShieldCheck size={17} strokeWidth={1.5} className="text-accent" />
          </span>
          <div>
            <h2 className="text-[calc(13.5px*var(--cn-text))] font-semibold text-ink">Kasa kilitli</h2>
            <p className="text-[calc(10.5px*var(--cn-text))] text-inkmuted">
              Geçmiş ve şifreler ana parola olmadan çözülemez
            </p>
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[calc(10px*var(--cn-text))] font-medium uppercase tracking-[0.08em] text-inkmuted/70">
            Ana parola
          </span>
          <div
            className={cn(
              "flex h-9 items-center gap-2 rounded-lg bg-surface/70 px-2.5 ring-1 transition-colors",
              error ? "ring-[#b3414a]/60" : "ring-ink/12 focus-within:ring-accent/45",
            )}
          >
            <KeyRound size={13} strokeWidth={1.5} className="text-inkmuted" />
            <input
              ref={inputRef}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-label="Ana parola"
              autoComplete="current-password"
                    className="h-full min-w-0 flex-1 select-text bg-transparent text-[calc(12px*var(--cn-text))] text-ink outline-none"
            />
          </div>
        </label>

        {error && (
          <p className="mt-1.5 text-[calc(10.5px*var(--cn-text))] text-[#7a1d24]">{error}</p>
        )}

        <button
          type="submit"
          disabled={busy || !password.trim()}
          className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-accent text-[calc(12px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 disabled:opacity-40"
        >
          {busy ? (
            <LoaderCircle size={13} strokeWidth={1.5} className="animate-spin" />
          ) : (
            <Fingerprint size={13} strokeWidth={1.5} />
          )}
          Kilidi aç
        </button>

        <p className="mt-2 text-center text-[calc(10px*var(--cn-text))] text-inkmuted/60">
          Cihaz mührü · {fingerprint || "—"}
        </p>

        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className="mt-1.5 w-full rounded-lg px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/7 hover:text-ink"
          >
            Parolasız devam et (kasa kapalı kalır)
          </button>
        )}
      </form>
    </div>
  );
}
