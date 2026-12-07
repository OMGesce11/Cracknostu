import { FileUp, Link2, LoaderCircle, Puzzle, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import type { ExtensionItem } from "../lib/extensions";
import { cn } from "../lib/utils";

type ExtensionsPanelProps = {
  extensions: ExtensionItem[];
  busy: boolean;
  onToggle: (id: string, enabled: boolean) => void;
  onAddFromUrl: (url: string) => void;
  onAddFromFile: (file: File) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
};

/**
 * Eklenti yöneticisi (yapboz düğmesinin paneli).
 *
 * Üstte hazır eklentiler (tek tıkla aç/kapat), altta `.user.js` ekleme alanı ve
 * eklenen betiklerin listesi bulunur. Betikler Rust tarafında
 * `app_data_dir/extensions/` altında saklanır ve her sayfa yüklemesinde
 * eşleşen alan adlarına enjekte edilir.
 */
export function ExtensionsPanel({
  extensions,
  busy,
  onToggle,
  onAddFromUrl,
  onAddFromFile,
  onRemove,
  onClose,
}: ExtensionsPanelProps) {
  const [url, setUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const builtins = extensions.filter((item) => item.kind === "builtin");
  const scripts = extensions.filter((item) => item.kind !== "builtin");
  const activeCount = extensions.filter((item) => item.enabled).length;

  const submitUrl = () => {
    const value = url.trim();
    if (!value || busy) return;
    onAddFromUrl(value);
    setUrl("");
  };

  return (
    <div
      role="menu"
      aria-label="Eklentiler"
      data-extensions-panel
      className="absolute right-0 top-[calc(100%+6px)] z-40 w-[352px] rounded-xl bg-panel p-1 text-[12px] shadow-lift ring-1 ring-ink/10 animate-pop"
    >
      <div className="flex items-center gap-2 px-2.5 py-2">
        <Puzzle size={14} strokeWidth={1.5} className="shrink-0 text-accent" />
        <span className="font-semibold text-ink">Eklentiler</span>
        <span className="text-[10.5px] font-normal text-inkmuted/75">
          {activeCount > 0 ? `${activeCount} etkin` : "hepsi kapalı"}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Eklenti panelini kapat"
          title="Kapat"
          className="ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
        >
          <X size={12} strokeWidth={1.5} />
        </button>
      </div>

      <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-inkmuted/60">
        Hazır eklentiler
      </div>
      <div className="space-y-0.5">
        {builtins.map((item) => (
          <ExtensionRow
            key={item.id}
            item={item}
            busy={busy}
            onToggle={onToggle}
          />
        ))}
        {builtins.length === 0 && (
          <p className="px-2.5 py-2 text-[11px] text-inkmuted/70">
            Hazır eklenti listesi yüklenemedi.
          </p>
        )}
      </div>

      <div className="my-1.5 h-px bg-ink/10" />

      <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-inkmuted/60">
        Özel betik ekle (.user.js)
      </div>
      <div className="px-1.5 pb-1.5">
        <div className="flex items-center gap-1.5">
          <div className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg bg-surface/80 px-2 ring-1 ring-ink/8 focus-within:ring-accent/40">
            <Link2 size={12} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
            <input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  submitUrl();
                }
              }}
              placeholder="https://…/betik.user.js"
              spellCheck={false}
              aria-label="Userscript adresi"
              className="h-full min-w-0 flex-1 select-text bg-transparent text-[11.5px] text-ink outline-none placeholder:text-inkmuted/60"
            />
          </div>
          <button
            type="button"
            onClick={submitUrl}
            disabled={busy || !url.trim()}
            className={cn(
              "h-8 shrink-0 rounded-lg bg-accent px-2.5 text-[11.5px] font-semibold text-surface transition",
              "hover:bg-accent/90 active:scale-95",
              (busy || !url.trim()) && "pointer-events-none opacity-40",
            )}
          >
            {busy ? "…" : "Ekle"}
          </button>
        </div>

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className={cn(
            "mt-1.5 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11.5px] font-medium text-ink transition",
            "hover:bg-accent/12",
            busy && "pointer-events-none opacity-40",
          )}
        >
          {busy ? (
            <LoaderCircle size={13} strokeWidth={1.5} className="shrink-0 animate-spin text-accent" />
          ) : (
            <FileUp size={13} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
          )}
          Bilgisayardan dosya seç
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".js,.user.js,text/javascript,application/javascript"
          className="hidden"
          data-extension-file
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onAddFromFile(file);
            event.target.value = "";
          }}
        />
      </div>

      {scripts.length > 0 && (
        <>
          <div className="my-1.5 h-px bg-ink/10" />
          <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-inkmuted/60">
            Eklenen betikler ({scripts.length})
          </div>
          <div className="max-h-[168px] space-y-0.5 overflow-y-auto">
            {scripts.map((item) => (
              <ExtensionRow
                key={item.id}
                item={item}
                busy={busy}
                onToggle={onToggle}
                onRemove={onRemove}
              />
            ))}
          </div>
        </>
      )}

      <p className="px-2.5 pb-1 pt-2 text-[10px] leading-snug text-inkmuted/60">
        Değişiklikler açık sayfaya hemen uygulanır; yeni sayfalarda otomatik çalışır.
      </p>
    </div>
  );
}

function ExtensionRow({
  item,
  busy,
  onToggle,
  onRemove,
}: {
  item: ExtensionItem;
  busy: boolean;
  onToggle: (id: string, enabled: boolean) => void;
  onRemove?: (id: string) => void;
}) {
  return (
    <div className="group flex items-start gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-accent/8">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11.5px] font-medium text-ink">{item.name}</p>
        <p className="truncate text-[10.5px] font-normal text-inkmuted/75">
          {item.description || (item.matches.includes("*") ? "tüm siteler" : item.matches.join(", "))}
        </p>
      </div>

      {onRemove && (
        <button
          type="button"
          onClick={() => onRemove(item.id)}
          disabled={busy}
          aria-label={`${item.name} betiğini sil`}
          title="Betiği sil"
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted/60 opacity-0 transition hover:bg-ink/10 hover:text-ink group-hover:opacity-100"
        >
          <Trash2 size={12} strokeWidth={1.5} />
        </button>
      )}

      <button
        type="button"
        role="switch"
        aria-checked={item.enabled}
        aria-label={`${item.name} eklentisini ${item.enabled ? "kapat" : "aç"}`}
        onClick={() => onToggle(item.id, !item.enabled)}
        disabled={busy}
        className={cn(
          "relative mt-0.5 h-[18px] w-[32px] shrink-0 rounded-full transition-colors",
          item.enabled ? "bg-accent" : "bg-ink/20",
          busy && "opacity-50",
        )}
      >
        <span
          className={cn(
            "absolute top-[2px] h-[14px] w-[14px] rounded-full bg-panel transition-all",
            item.enabled ? "left-[16px]" : "left-[2px]",
          )}
        />
      </button>
    </div>
  );
}
