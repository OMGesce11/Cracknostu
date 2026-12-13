import { useEffect, useState } from "react";
import { useI18n } from "../i18n";

const STORAGE_KEY = "cracknostu.welcome.name.v1";
export const WELCOME_DURATION_MS = 1800;

export function readWelcomeName(): string {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)?.trim();
    return raw || "Gezgin";
  } catch {
    return "Gezgin";
  }
}

export function writeWelcomeName(name: string): string {
  const clean = name.trim().slice(0, 32) || "Gezgin";
  try {
    window.localStorage.setItem(STORAGE_KEY, clean);
  } catch {
    // Depolama doluysa sessizce devam et.
  }
  return clean;
}

type WelcomeSplashProps = {
  /** Açılış animasyonu bittiğinde çağrılır. */
  onDone: () => void;
};

/**
 * Her açılışta 1.8 sn süren 2 satırlı karşılama ekranı:
 *   HOŞGELDİN
 *   <Kullanıcı Adı> (tıklanarak değiştirilebilir)
 */
export function WelcomeSplash({ onDone }: WelcomeSplashProps) {
  const { t } = useI18n();
  const [name, setName] = useState<string>(() => readWelcomeName());
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (editing) return;
    const fadeTimer = window.setTimeout(() => setFading(true), WELCOME_DURATION_MS - 350);
    const doneTimer = window.setTimeout(() => onDone(), WELCOME_DURATION_MS);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [editing, onDone]);

  const commitName = () => {
    const saved = writeWelcomeName(draft);
    setName(saved);
    setDraft(saved);
    setEditing(false);
  };

  return (
    <div
      data-welcome-splash
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center bg-surface/95 backdrop-blur-xl transition-opacity duration-350 ${
        fading ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div className="flex flex-col items-center gap-2 text-center animate-pop">
        <span className="text-[12px] font-semibold tracking-[0.38em] text-accent uppercase">
          {t("welcome.greeting")}
        </span>

        {editing ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              commitName();
            }}
            className="mt-1 flex items-center gap-2"
          >
            <input
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commitName}
              maxLength={32}
              aria-label={t("welcome.name")}
              data-welcome-name-input
              className="h-9 rounded-xl bg-panel px-3 text-center text-[20px] font-semibold text-ink outline-none ring-1 ring-accent/50"
            />
          </form>
        ) : (
          <button
            type="button"
            data-welcome-name
            title={t("welcome.rename")}
            onClick={() => {
              setDraft(name === "Gezgin" ? "" : name);
              setEditing(true);
            }}
            className="rounded-xl px-4 py-1 text-[28px] font-bold tracking-tight text-ink transition hover:bg-ink/6"
          >
            {name === "Gezgin" ? t("welcome.defaultName") : name}
          </button>
        )}
      </div>
    </div>
  );
}
