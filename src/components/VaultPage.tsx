import { LoaderCircle, RefreshCw, Trash2, Vault } from "lucide-react";
import { useState } from "react";
import { formatBytes, formatSavedAt, type VaultEntry } from "../lib/vault";
import { cn } from "../lib/utils";
import { Favicon } from "./Favicon";

type VaultPageProps = {
  entries: VaultEntry[];
  loading: boolean;
  onOpen: (entry: VaultEntry) => void;
  onDelete: (entry: VaultEntry) => void;
  onRefresh: () => void;
};

/**
 * Çevrimdışı Kasa kitaplığı.
 *
 * Kart yok: kayıtlar ince ayırıcılarla ayrılmış sade satırlardır. Her satırda
 * sitenin gerçek favicon'u, başlığı ve kısa künyesi bulunur.
 */
export function VaultPage({ entries, loading, onOpen, onDelete, onRefresh }: VaultPageProps) {
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <div className="scroll-quiet h-full overflow-y-auto px-7 py-6">
      <header className="mx-auto flex w-full max-w-[760px] items-center gap-2.5">
        <Vault size={16} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
        <h1 className="text-[calc(15px*var(--cn-text))] font-medium tracking-[-0.01em] text-ink">Çevrimdışı Kasa</h1>
        <span className="text-[calc(11.5px*var(--cn-text))] text-inkmuted/70">{entries.length} kayıt</span>
        <button
          type="button"
          onClick={onRefresh}
          title="Kasayı yenile"
          aria-label="Kasayı yenile"
          className="ml-auto grid h-7 w-7 place-items-center rounded-md text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
        >
          <RefreshCw size={14} strokeWidth={1.5} className={cn(loading && "animate-spin")} />
        </button>
      </header>

      {entries.length === 0 ? (
        <div className="mx-auto mt-20 flex w-full max-w-[380px] flex-col items-center text-center">
          {loading ? (
            <LoaderCircle size={20} strokeWidth={1.5} className="animate-spin text-inkmuted" />
          ) : (
            <Vault size={20} strokeWidth={1.5} className="text-inkmuted/60" />
          )}
          <p className="mt-3 text-[calc(13px*var(--cn-text))] font-medium text-ink">
            {loading ? "Kasa okunuyor…" : "Henüz kayıt yok"}
          </p>
          <p className="mt-1 text-[calc(11.5px*var(--cn-text))] leading-relaxed text-inkmuted/80">
            Bir sayfa açıkken adres çubuğundaki kasa simgesine bas.
          </p>
        </div>
      ) : (
        <div className="mx-auto mt-5 w-full max-w-[760px]">
          {entries.map((entry) => {
            const isConfirming = confirming === entry.id;
            return (
              <article
                key={entry.id}
                className="group flex items-center gap-3 border-b border-ink/8 py-2.5 last:border-0"
              >
                <Favicon url={entry.url} size={18} />

                <button
                  type="button"
                  onClick={() => onOpen(entry)}
                  title={`${entry.title} — çevrimdışı aç`}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-[calc(12.5px*var(--cn-text))] font-medium text-ink">
                    {entry.title}
                  </span>
                  <span className="mt-0.5 block truncate text-[calc(11px*var(--cn-text))] text-inkmuted/75">
                    {entry.host} · {formatSavedAt(entry.savedAt)} · {formatBytes(entry.bytes)}
                    {entry.images > 0 ? ` · ${entry.images} görsel` : ""}
                  </span>
                </button>

                {isConfirming ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirming(null);
                        onDelete(entry);
                      }}
                      className="rounded-md bg-rose-600 px-2 py-1 text-[calc(11px*var(--cn-text))] font-medium text-[#ffe4e6] transition hover:bg-rose-700"
                    >
                      Sil
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirming(null)}
                      className="rounded-md px-2 py-1 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
                    >
                      Vazgeç
                    </button>
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center">
                    <button
                      type="button"
                      onClick={() => setConfirming(entry.id)}
                      title="Kaydı sil"
                      aria-label="Kaydı sil"
                      className="grid h-7 w-7 place-items-center rounded-md text-inkmuted/60 opacity-0 transition hover:bg-rose-500/12 hover:text-rose-700 group-hover:opacity-100"
                    >
                      <Trash2 size={13} strokeWidth={1.5} />
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
