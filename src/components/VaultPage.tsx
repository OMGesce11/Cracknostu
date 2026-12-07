import { HardDriveDownload, LoaderCircle, RefreshCw, Trash2, Vault, WifiOff } from "lucide-react";
import { useState } from "react";
import { formatBytes, formatSavedAt, type VaultEntry } from "../lib/vault";
import { cn, monogramOf, tintOf } from "../lib/utils";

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
 * Kasaya kaydedilen sayfalar burada kart olarak listelenir; karta tıklamak
 * sayfayı yerel diskten açar, çöp kutusu simgesi iki adımlı onayla siler.
 */
export function VaultPage({ entries, loading, onOpen, onDelete, onRefresh }: VaultPageProps) {
  const [confirming, setConfirming] = useState<string | null>(null);

  return (
    <div className="h-full overflow-y-auto px-6 py-6">
      <header className="mx-auto flex w-full max-w-[880px] items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/75 text-accent ring-1 ring-white/80 shadow-[0_14px_30px_-24px_rgba(15,23,42,0.6)]">
            <Vault size={20} strokeWidth={1.9} />
          </span>
          <div>
            <h1 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">
              Çevrimdışı Kasa
            </h1>
            <p className="mt-0.5 max-w-[420px] text-[12px] leading-relaxed text-inkmuted">
              Kaydettiğin sayfalar; HTML, stiller ve görselleriyle birlikte bu bilgisayarda
              saklanır. İnternet olmadan da açılır.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full bg-white/70 px-2.5 py-1 text-[11px] font-semibold text-inkmuted ring-1 ring-white/80">
            {entries.length} kayıt
          </span>
          <button
            type="button"
            onClick={onRefresh}
            title="Kasayı yenile"
            aria-label="Kasayı yenile"
            className="grid h-9 w-9 place-items-center rounded-xl text-inkmuted transition hover:bg-white/75 hover:text-ink active:scale-95"
          >
            <RefreshCw size={15} className={cn(loading && "animate-spin")} />
          </button>
        </div>
      </header>

      {entries.length === 0 ? (
        <div className="mx-auto mt-14 flex w-full max-w-[440px] flex-col items-center rounded-3xl border border-white/70 bg-white/55 px-8 py-10 text-center shadow-[0_30px_60px_-50px_rgba(15,23,42,0.55)] backdrop-blur-md">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/80 text-accent/80 ring-1 ring-white/90">
            {loading ? (
              <LoaderCircle size={22} className="animate-spin" />
            ) : (
              <HardDriveDownload size={22} strokeWidth={1.7} />
            )}
          </span>
          <h2 className="mt-4 text-[14px] font-semibold text-ink">
            {loading ? "Kasa okunuyor…" : "Henüz kayıt yok"}
          </h2>
          <p className="mt-1.5 text-[12px] leading-relaxed text-inkmuted">
            Bir sayfa açıkken adres çubuğunun sağındaki kasa simgesine bas; sayfa olduğu gibi
            kasaya alınır.
          </p>
        </div>
      ) : (
        <div className="mx-auto mt-6 grid w-full max-w-[880px] grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {entries.map((entry) => {
            const isConfirming = confirming === entry.id;
            return (
              <article
                key={entry.id}
                className={cn(
                  "group flex flex-col gap-3 rounded-2xl border border-white/70 bg-white/60 p-3.5 backdrop-blur-md",
                  "shadow-[0_22px_44px_-40px_rgba(15,23,42,0.65)] transition-all duration-150",
                  "hover:-translate-y-0.5 hover:border-white hover:bg-white/80 hover:shadow-[0_26px_46px_-34px_rgba(15,23,42,0.55)]",
                )}
              >
                <button
                  type="button"
                  onClick={() => onOpen(entry)}
                  title={`${entry.title} — çevrimdışı aç`}
                  className="flex items-start gap-2.5 text-left"
                >
                  <span
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[13px] font-bold text-white shadow-[0_10px_20px_-16px_rgba(15,23,42,0.9)]"
                    style={{ backgroundImage: tintOf(entry.host || entry.title) }}
                    aria-hidden
                  >
                    {monogramOf(entry.url) || "K"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold leading-snug text-ink">
                      {entry.title}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-inkmuted">
                      <WifiOff size={10.5} className="shrink-0 text-accent/70" />
                      {entry.host}
                    </span>
                  </span>
                </button>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] font-medium text-inkmuted/90">
                  <span>{formatSavedAt(entry.savedAt)}</span>
                  <span className="h-[3px] w-[3px] rounded-full bg-inkmuted/35" />
                  <span>{formatBytes(entry.bytes)}</span>
                  {entry.images > 0 && (
                    <>
                      <span className="h-[3px] w-[3px] rounded-full bg-inkmuted/35" />
                      <span>{entry.images} görsel</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpen(entry)}
                    className="flex-1 rounded-xl bg-white/80 px-2.5 py-1.5 text-[11.5px] font-semibold text-ink ring-1 ring-white/90 transition hover:bg-white hover:text-accent active:scale-[0.99]"
                  >
                    Kasada aç
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirming(null);
                          onDelete(entry);
                        }}
                        className="rounded-lg bg-rose-500/90 px-2 py-1.5 text-[11px] font-semibold text-white transition hover:bg-rose-500 active:scale-95"
                      >
                        Sil
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(null)}
                        className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-inkmuted transition hover:bg-white/80 hover:text-ink active:scale-95"
                      >
                        Vazgeç
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirming(entry.id)}
                      title="Kaydı sil"
                      aria-label="Kaydı sil"
                      className="grid h-8 w-8 place-items-center rounded-xl text-inkmuted/80 transition hover:bg-rose-50 hover:text-rose-600 active:scale-95"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {entries.length > 0 && (
        <p className="mx-auto mt-5 w-full max-w-[880px] text-center text-[10.5px] text-inkmuted/70">
          Arşivler statiktir: kaydedilen andaki görünüm korunur, sayfa betikleri çalışmaz.
        </p>
      )}
    </div>
  );
}
