import { useMemo, useState } from "react";
import { BadgeCheck, Copy, Download, KeyRound, LoaderCircle, Upload, UserRoundPlus } from "lucide-react";
import { cn } from "../lib/utils";
import { copyText, downloadText } from "../lib/clipboard";
import { recoveryFileName, type CracknostuIdentity } from "../lib/identity";
import type { ImportResult } from "../lib/identityStore";

type IdentityCardProps = {
  identity: CracknostuIdentity | null;
  /** Görünen ad (kimlik yokken de girilebilir). */
  name: string;
  busy?: boolean;
  onName: (value: string) => void;
  onCreate: () => void;
  onImport: (text: string) => ImportResult;
  /** Kurtarma anahtarı (kimlik varsa dolu). */
  recoveryKey: string;
  /** Dosya içeriği (başlık + anahtar). */
  recoveryFile: string;
};

/**
 * **Sunucusuz Cracknostu Kimliği** kartı.
 *
 * E-posta yok, sunucu yok: anahtar çifti cihazda (Web Crypto ECDSA P-256)
 * üretilir, ekranda yalnızca kısa CRK kodu görünür. Kurtarma anahtarı
 * panoya/dosyaya aktarılabilir; `cracknostu.pages.dev` sitesinde de aynı
 * anahtar kullanılır.
 */
export function IdentityCard({
  identity,
  name,
  busy = false,
  onName,
  onCreate,
  onImport,
  recoveryKey,
  recoveryFile,
}: IdentityCardProps) {
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  const code = identity?.code ?? "";
  const displayName = useMemo(() => identity?.label ?? name, [identity, name]);

  const copy = async (text: string, label: string) => {
    const ok = await copyText(text);
    setStatus(ok ? `${label} kopyalandı` : `${label} kopyalanamadı — metni elle seçin`);
  };

  return (
    <section
      data-identity-card
      className="rounded-xl bg-surface/70 p-2.5 ring-1 ring-ink/10"
      aria-label="Cracknostu kimliği"
    >
      <div className="flex items-center gap-2">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-accent/12 text-accent">
          <KeyRound size={11} strokeWidth={1.5} aria-hidden />
        </span>
        <span className="text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">Kimlik</span>
        {identity ? (
          <span className="ml-auto flex items-center gap-1 text-[calc(10px*var(--cn-text))] font-medium text-[#14503a]">
            <BadgeCheck size={11} strokeWidth={1.5} aria-hidden />
            cihazda
          </span>
        ) : (
          <span className="ml-auto text-[calc(10px*var(--cn-text))] text-inkmuted/70">sunucusuz</span>
        )}
      </div>

      {identity ? (
        <>
          <div className="mt-2 flex items-center gap-1.5">
            <code
              data-identity-code
              className="min-w-0 flex-1 select-all truncate rounded-lg bg-panel px-2 py-1.5 font-mono text-[calc(12.5px*var(--cn-text))] font-semibold tracking-[0.06em] text-ink ring-1 ring-ink/10"
            >
              {code}
            </code>
            <button
              type="button"
              onClick={() => void copy(code, "Kimlik kodu")}
              data-copy-code
              title="Kimlik kodunu kopyala"
              aria-label="Kimlik kodunu kopyala"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-inkmuted transition hover:bg-ink/8 hover:text-ink"
            >
              <Copy size={12} strokeWidth={1.5} />
            </button>
          </div>

          <label className="mt-2 flex items-center gap-1.5">
            <span className="w-[46px] shrink-0 text-[calc(10.5px*var(--cn-text))] text-inkmuted">Ad</span>
            <input
              value={name || displayName}
              onChange={(event) => onName(event.target.value)}
              maxLength={32}
              aria-label="Görünen ad"
              className="h-7 min-w-0 flex-1 select-text rounded-lg bg-panel px-2 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 focus:ring-accent/40"
            />
          </label>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void copy(recoveryKey, "Kurtarma anahtarı")}
              data-copy-recovery
              className="flex items-center gap-1 rounded-lg bg-accent/10 px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-semibold text-accent transition hover:bg-accent/16"
            >
              <Copy size={10.5} strokeWidth={1.75} />
              Kurtarmayı kopyala
            </button>
            <button
              type="button"
              onClick={() => {
                const ok = downloadText(recoveryFileName(identity), recoveryFile);
                setStatus(ok ? "Kurtarma dosyası indirildi" : "Dosya indirilemedi");
              }}
              data-download-recovery
              className="flex items-center gap-1 rounded-lg bg-ink/6 px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/10 hover:text-ink"
            >
              <Download size={10.5} strokeWidth={1.75} />
              Dosya
            </button>
            <button
              type="button"
              onClick={() => setImportOpen((open) => !open)}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
            >
              <Upload size={10.5} strokeWidth={1.75} />
              İçe aktar
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1.5 text-[calc(10.5px*var(--cn-text))] leading-snug text-inkmuted">
            E-posta yok. Cihazında bir anahtar çifti üretilir; arkadaşların seni
            <span className="font-semibold text-ink"> CRK-XXXX-XXXX</span> koduyla tanır.
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            <input
              value={name}
              onChange={(event) => onName(event.target.value)}
              placeholder="Görünen ad (isteğe bağlı)"
              maxLength={32}
              aria-label="Görünen ad"
              className="h-7 min-w-0 flex-1 select-text rounded-lg bg-panel px-2 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 placeholder:text-inkmuted/60 focus:ring-accent/40"
            />
            <button
              type="button"
              onClick={onCreate}
              disabled={busy}
              data-create-identity
              className={cn(
                "flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 active:scale-95",
                busy && "pointer-events-none opacity-60",
              )}
            >
              {busy ? (
                <LoaderCircle size={10.5} strokeWidth={1.5} className="animate-spin" />
              ) : (
                <UserRoundPlus size={10.5} strokeWidth={1.75} />
              )}
              Oluştur
            </button>
          </div>
          <button
            type="button"
            onClick={() => setImportOpen((open) => !open)}
            className="mt-1.5 flex items-center gap-1 text-[calc(10px*var(--cn-text))] font-medium text-inkmuted transition hover:text-ink"
          >
            <Upload size={10} strokeWidth={1.75} />
            Kurtarma anahtarım var
          </button>
        </>
      )}

      {importOpen && (
        <div className="mt-2 rounded-lg bg-panel/70 p-2 ring-1 ring-ink/10">
          <textarea
            value={importText}
            onChange={(event) => setImportText(event.target.value)}
            placeholder="CRK1.… (kurtarma anahtarı ya da .crk dosyasının içeriği)"
            rows={3}
            spellCheck={false}
            aria-label="Kurtarma anahtarı"
            className="w-full resize-none select-text rounded-md bg-surface px-2 py-1 font-mono text-[calc(9.5px*var(--cn-text))] leading-snug text-ink outline-none ring-1 ring-ink/10 placeholder:text-inkmuted/50 focus:ring-accent/40"
          />
          <div className="mt-1.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const result = onImport(importText);
                setStatus(result.ok ? "Kimlik içe aktarıldı" : result.error);
                if (result.ok) {
                  setImportText("");
                  setImportOpen(false);
                }
              }}
              disabled={!importText.trim()}
              data-import-identity
              className="rounded-lg bg-accent px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-40"
            >
              İçe aktar
            </button>
            <button
              type="button"
              onClick={() => {
                setImportOpen(false);
                setImportText("");
              }}
              className="rounded-lg px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}

      {status && (
        <p
          data-identity-status
          role="status"
          className="mt-1.5 truncate text-[calc(9.5px*var(--cn-text))] font-medium text-inkmuted"
          title={status}
        >
          {status}
        </p>
      )}
    </section>
  );
}
