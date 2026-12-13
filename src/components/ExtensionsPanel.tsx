import { usePopoverClamp } from "../hooks/usePopoverClamp";
import {
  ArrowUpRight,
  Check,
  Download,
  FileUp,
  Globe,
  LoaderCircle,
  Puzzle,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ExtensionItem, ScriptHit } from "../lib/extensions";
import {
  bridgeActionLabel,
  bridgeDetail,
  chromeStoreInput,
  pickBestHit,
  POPULAR_CARDS,
  type BridgeTarget,
  type PopularCard,
} from "../lib/extensionBridge";
import { useOverlayLayer } from "../lib/overlay";
import {
  CHROME_STORE_HOME,
  formatInstalls,
  GREASYFORK_HOME,
  installUrlFromInput,
  nameFromInstallUrl,
  STORE_SEARCH_PLACEHOLDER,
} from "../lib/store";
import { cn } from "../lib/utils";
import { CrxSection } from "./CrxSection";

type ExtensionsPanelProps = {
  extensions: ExtensionItem[];
  busy: boolean;
  onToggle: (id: string, enabled: boolean) => void;
  onAddFromFile: (file: File) => void;
  onRemove: (id: string) => void;
  /** Yapıştırılan adresi kurar ve etkinleştirir (GreasyFork/OpenUserJS/GitHub/.js). */
  onInstallUrl: (url: string, name: string) => Promise<void>;
  /** Mağazada arar; hata fırlatırsa panel "ulaşılamadı" gösterir. */
  onSearch: (query: string) => Promise<ScriptHit[]>;
  /** Arama sonucunu tek tıkla kurar ve etkinleştirir. */
  onInstallHit: (hit: ScriptHit) => Promise<void>;
  /** Bağlantıyı yeni sekmede açar (Chrome Web Store, GreasyFork…). */
  onOpenLink: (url: string) => void;
  onClose: () => void;
  openUp?: boolean;
  /** Açık sayfada kurulabilir eklenti algılandıysa hedefi. */
  bridge?: BridgeTarget | null;
  /** “Bu sayfadaki eklentiyi kur” akışı (ara → en iyi sonucu kur). */
  onInstallFromPage?: () => Promise<void>;
  /** Popüler kart: GreasyFork'ta ara, en yakın betiği kur. */
  onQuickInstall?: (card: PopularCard) => Promise<void>;
};

type SearchState =
  | { kind: "idle" }
  | { kind: "loading"; query: string }
  | { kind: "error"; query: string; message: string }
  | { kind: "empty"; query: string }
  | { kind: "results"; query: string; hits: ScriptHit[] };

/**
 * Eklenti Mağazası (yapboz düğmesinin paneli).
 *
 * Üç bölümden oluşur:
 *
 *  1. **Arama** — “GreasyFork & Açık Eklenti Mağazasında Ara”. Düz metin
 *     GreasyFork'ta aranır, yapıştırılan adres tek tıkla kurulur.
 *  2. **Hazır eklentiler** — gömülü gelen, tek tıkla açılıp kapanan raf.
 *  3. **Eklenen betikler** — kullanıcının kurduğu userscript'ler.
 *
 * Chrome Web Store doğrudan bağlantı olarak verilir; Tauri motoru `.crx`
 * çalıştıramadığı için oradaki eklentiler kurulamaz, aynı işi yapan
 * userscript'ler tek tıkla kurulur. Bu sınır panelin altında yazılıdır.
 */
export function ExtensionsPanel({
  extensions,
  busy,
  onToggle,
  onAddFromFile,
  onRemove,
  onInstallUrl,
  onSearch,
  onInstallHit,
  onOpenLink,
  onClose,
  openUp = false,
  bridge = null,
  onInstallFromPage,
  onQuickInstall,
}: ExtensionsPanelProps) {
  const popoverRef = usePopoverClamp(openUp);
  // Açık panelin alt kenarı ölçülür: alt webview tam buradan başlar.
  useOverlayLayer("extensions-store", true);

  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ kind: "idle" });
  const [installing, setInstalling] = useState<string | null>(null);
  const [installed, setInstalled] = useState<string | null>(null);
  // Sayfadaki eklenti + popüler kartlar için ayrı ilerleme durumları.
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [bridgeDone, setBridgeDone] = useState(false);
  const [cardBusy, setCardBusy] = useState<string | null>(null);
  const [cardDone, setCardDone] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const builtins = extensions.filter((item) => item.kind === "builtin");
  const scripts = extensions.filter((item) => item.kind !== "builtin");
  const activeCount = extensions.filter((item) => item.enabled).length;

  // Panel açılınca arama kutusu hazır olsun.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  /** Yapıştırılan adres mi, arama metni mi? */
  const pastedUrl = useMemo(() => installUrlFromInput(query), [query]);

  const runSearch = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text) {
        setState({ kind: "idle" });
        return;
      }

      // Chrome Web Store adresi yapıştırıldıysa: ada göre eşdeğerini ara ve
      // en yakın betiği doğrudan kur (kullanıcı ek adım atmaz).
      const chromeTarget = chromeStoreInput(text);
      if (chromeTarget) {
        setState({ kind: "loading", query: chromeTarget.query });
        try {
          const hits = await onSearch(chromeTarget.query);
          const best = pickBestHit(hits, chromeTarget);
          if (best) {
            setInstalling(best.id);
            await onInstallHit(best);
            setInstalled(best.id);
            setState({ kind: "empty", query: text });
          } else {
            setState(hits.length > 0 ? { kind: "results", query: chromeTarget.query, hits } : { kind: "empty", query: text });
          }
        } catch (error) {
          setState({
            kind: "error",
            query: text,
            message: error instanceof Error ? error.message : "Eşdeğer betik bulunamadı",
          });
        } finally {
          setInstalling(null);
        }
        return;
      }

      const direct = installUrlFromInput(text);
      if (direct) {
        setInstalling(direct);
        try {
          await onInstallUrl(direct, nameFromInstallUrl(direct));
          setInstalled(text);
          setState({ kind: "empty", query: text });
        } catch (error) {
          setState({
            kind: "error",
            query: text,
            message: error instanceof Error ? error.message : "Betik kurulamadı",
          });
        } finally {
          setInstalling(null);
        }
        return;
      }

      setState({ kind: "loading", query: text });
      try {
        const hits = await onSearch(text);
        setState(hits.length > 0 ? { kind: "results", query: text, hits } : { kind: "empty", query: text });
      } catch (error) {
        setState({
          kind: "error",
          query: text,
          message: error instanceof Error ? error.message : "Mağazaya ulaşılamadı",
        });
      }
    },
    [onInstallHit, onInstallUrl, onSearch],
  );

  const installHit = useCallback(
    async (hit: ScriptHit) => {
      setInstalling(hit.id);
      try {
        await onInstallHit(hit);
        setInstalled(hit.id);
      } catch (error) {
        setState({
          kind: "error",
          query: hit.name,
          message: error instanceof Error ? error.message : "Betik kurulamadı",
        });
      } finally {
        setInstalling(null);
      }
    },
    [onInstallHit],
  );

  /** Sayfada algılanan eklentiyi kur. */
  const installFromPage = useCallback(async () => {
    if (!onInstallFromPage) return;
    setBridgeBusy(true);
    setBridgeDone(false);
    try {
      await onInstallFromPage();
      setBridgeDone(true);
    } catch {
      /* hata App katmanında bildirim olarak gösterilir */
    } finally {
      setBridgeBusy(false);
    }
  }, [onInstallFromPage]);

  /** Popüler karttan tek tıkla kur. */
  const quickInstall = useCallback(
    async (card: PopularCard) => {
      if (!onQuickInstall) return;
      setCardBusy(card.id);
      setCardDone(null);
      try {
        await onQuickInstall(card);
        setCardDone(card.id);
      } catch {
        /* hata App katmanında bildirim olarak gösterilir */
      } finally {
        setCardBusy(null);
      }
    },
    [onQuickInstall],
  );

  return (
    <div
      role="menu"
      aria-label="Eklenti mağazası"
      data-extensions-panel
      ref={popoverRef}
      className={cn(
        openUp ? "bottom-[calc(100%+8px)]" : "top-[calc(100%+8px)]",
        "absolute right-0 z-40 flex w-[min(366px,calc(100vw-16px))] flex-col overflow-hidden rounded-xl bg-panel",
        "max-h-[min(72vh,600px)] text-[calc(12px*var(--cn-text))] shadow-lift ring-1 ring-ink/10 animate-pop",
      )}
    >
      {/* Başlık */}
      <div className="flex shrink-0 items-center gap-2 border-b border-ink/8 px-3 py-2.5">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent">
          <Puzzle size={13} strokeWidth={1.5} />
        </span>
        <span className="font-semibold text-ink" data-panel-title>Uzantılar</span>
        <span className="text-[calc(10.5px*var(--cn-text))] font-normal text-inkmuted/75">
          {activeCount > 0 ? `${activeCount} etkin` : "hepsi kapalı"}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Eklenti mağazasını kapat"
          title="Kapat"
          className="ml-auto grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
        >
          <X size={12} strokeWidth={1.5} />
        </button>
      </div>

      {/* Kurulu Chrome uzantıları: Tam erişim / Erişim isteği + raptiye */}
      <CrxSection onClose={onClose} />

      {/* Bu sayfadaki eklenti (Chrome Web Store / GreasyFork köprüsü) */}
      {bridge && (
        <div
          data-extension-bridge
          className="shrink-0 border-b border-accent/15 bg-accent/8 px-3 py-2"
        >
          <div className="flex items-center gap-1.5">
            <Sparkles size={12} strokeWidth={1.5} className="shrink-0 text-accent" />
            <span className="text-[calc(9.5px*var(--cn-text))] font-semibold uppercase tracking-[0.1em] text-accent/85">
              Bu sayfada eklenti algılandı
            </span>
          </div>
          <p className="mt-0.5 truncate text-[calc(12px*var(--cn-text))] font-semibold text-ink">
            {bridge.name}
          </p>
          <p className="truncate text-[calc(10px*var(--cn-text))] text-inkmuted/80">
            {bridgeDetail(bridge)}
          </p>
          <button
            type="button"
            onClick={() => void installFromPage()}
            disabled={bridgeBusy || bridgeDone}
            data-bridge-install
            className={cn(
              "mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[calc(11.5px*var(--cn-text))] font-semibold transition",
              bridgeDone
                ? "bg-accent/12 text-accent"
                : "bg-accent text-surface hover:bg-accent/90 active:scale-[0.98]",
              bridgeBusy && "opacity-70",
            )}
          >
            {bridgeBusy ? (
              <LoaderCircle size={12} strokeWidth={1.5} className="animate-spin" />
            ) : bridgeDone ? (
              <Check size={12} strokeWidth={2} />
            ) : (
              <Download size={12} strokeWidth={1.5} />
            )}
            {bridgeDone ? "Kuruldu ve etkinleştirildi" : bridgeActionLabel(bridge)}
          </button>
        </div>
      )}

      {/* Arama */}
      <div className="shrink-0 px-3 pt-2.5">
        <p className="pb-1 text-[calc(9.5px*var(--cn-text))] font-semibold uppercase tracking-[0.1em] text-inkmuted/55">
          Eklenti Mağazası
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch(query);
          }}
          className="flex items-center gap-1.5"
        >
          <div className="flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-lg bg-surface/80 px-2 ring-1 ring-ink/10 focus-within:ring-accent/45">
            {state.kind === "loading" ? (
              <LoaderCircle size={13} strokeWidth={1.5} className="shrink-0 animate-spin text-accent" />
            ) : (
              <Search size={13} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
            )}
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={STORE_SEARCH_PLACEHOLDER}
              spellCheck={false}
              aria-label={STORE_SEARCH_PLACEHOLDER}
              data-store-search
              className="h-full min-w-0 flex-1 select-text bg-transparent text-[calc(11.5px*var(--cn-text))] text-ink outline-none placeholder:text-inkmuted/60"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setState({ kind: "idle" });
                  setInstalled(null);
                }}
                aria-label="Aramayı temizle"
                title="Temizle"
                className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-inkmuted/70 transition hover:bg-ink/8 hover:text-ink"
              >
                <X size={11} strokeWidth={1.5} />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={state.kind === "loading" || Boolean(installing)}
            className={cn(
              "h-9 shrink-0 rounded-lg bg-accent px-2.5 text-[calc(11.5px*var(--cn-text))] font-semibold text-surface transition",
              "hover:bg-accent/90 active:scale-95",
              (state.kind === "loading" || Boolean(installing)) && "pointer-events-none opacity-40",
            )}
          >
            {pastedUrl ? "Kur" : "Ara"}
          </button>
        </form>

        {/* Hızlı erişim */}
        <div className="mt-1.5 flex items-center gap-1.5">
          <LinkChip
            icon={<Globe size={11} strokeWidth={1.5} />}
            label="Chrome Web Store"
            onClick={() => onOpenLink(CHROME_STORE_HOME)}
          />
          <LinkChip
            icon={<Sparkles size={11} strokeWidth={1.5} />}
            label="GreasyFork"
            onClick={() => onOpenLink(GREASYFORK_HOME)}
          />
        </div>

        {/* Popüler eklentiler: tek tıkla kurulabilir kartlar */}
        <div data-popular-cards className="mt-2">
          <p className="pb-1 text-[calc(9.5px*var(--cn-text))] font-semibold uppercase tracking-[0.1em] text-inkmuted/60">
            Popüler eklentiler · tek tıkla
          </p>
          <div className="grid max-h-[172px] grid-cols-2 gap-1 overflow-y-auto pr-0.5 scroll-quiet">
            {POPULAR_CARDS.map((card) => {
              const busyCard = cardBusy === card.id;
              const doneCard = cardDone === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => void quickInstall(card)}
                  disabled={Boolean(cardBusy) || !onQuickInstall}
                  data-popular-card={card.id}
                  title={`${card.description} · GreasyFork'ta “${card.query}” aranır`}
                  className={cn(
                    "group flex flex-col gap-0.5 rounded-lg px-2 py-1.5 text-left ring-1 transition-colors",
                    doneCard
                      ? "bg-accent/12 ring-accent/25"
                      : "bg-surface/60 ring-ink/8 hover:bg-accent/8 hover:ring-accent/25",
                    cardBusy && !busyCard && "pointer-events-none opacity-45",
                  )}
                >
                  <span className="flex w-full items-center gap-1">
                    <span className="min-w-0 flex-1 truncate text-[calc(10.5px*var(--cn-text))] font-semibold text-ink">
                      {card.name}
                    </span>
                    {busyCard ? (
                      <LoaderCircle size={10} strokeWidth={1.5} className="shrink-0 animate-spin text-accent" />
                    ) : doneCard ? (
                      <Check size={10} strokeWidth={2} className="shrink-0 text-accent" />
                    ) : (
                      <Download
                        size={10}
                        strokeWidth={1.5}
                        className="shrink-0 text-inkmuted/60 transition group-hover:text-accent"
                      />
                    )}
                  </span>
                  <span className="w-full truncate text-[calc(9.5px*var(--cn-text))] leading-tight text-inkmuted/70">
                    {card.description}
                  </span>
                  <span className="w-full truncate text-[calc(9px*var(--cn-text))] font-semibold uppercase tracking-wide text-accent/70">
                    {card.tag}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {pastedUrl && (
          <p className="mt-1.5 flex items-center gap-1.5 rounded-lg bg-accent/8 px-2 py-1 text-[calc(10.5px*var(--cn-text))] text-accent">
            <Download size={11} strokeWidth={1.5} className="shrink-0" />
            Adres algılandı · “Kur” ile tek tıkla kurulur
          </p>
        )}
      </div>

      {/* Arama sonuçları */}
      {state.kind !== "idle" && (
        <div className="mt-2 shrink-0 px-3">
          {state.kind === "loading" && (
            <p className="rounded-lg bg-surface/60 px-2.5 py-2 text-[calc(11px*var(--cn-text))] text-inkmuted">
              “{state.query}” GreasyFork'ta aranıyor…
            </p>
          )}

          {state.kind === "error" && (
            <div className="rounded-lg bg-[#f6e2e2] px-2.5 py-2 text-[calc(11px*var(--cn-text))] text-[#7a1d24]">
              <p className="flex items-center gap-1.5 font-medium">
                <TriangleAlert size={12} strokeWidth={1.5} className="shrink-0" />
                {state.message}
              </p>
              <button
                type="button"
                onClick={() => onOpenLink(`https://greasyfork.org/tr/scripts?q=${encodeURIComponent(state.query)}`)}
                className="mt-1 inline-flex items-center gap-1 font-semibold underline decoration-dotted underline-offset-2"
              >
                GreasyFork'ta elle ara <ArrowUpRight size={10} strokeWidth={1.5} />
              </button>
            </div>
          )}

          {state.kind === "empty" && (
            <p className="rounded-lg bg-surface/60 px-2.5 py-2 text-[calc(11px*var(--cn-text))] text-inkmuted">
              {installed
                ? "Betik kuruldu ve etkinleştirildi. Liste aşağıda."
                : `“${state.query}” için sonuç yok. GreasyFork'ta deneyin.`}
            </p>
          )}

          {state.kind === "results" && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[calc(10px*var(--cn-text))] font-semibold uppercase tracking-wide text-inkmuted/60">
                  Mağaza sonuçları ({state.hits.length})
                </span>
                <button
                  type="button"
                  onClick={() => onOpenLink(`https://greasyfork.org/tr/scripts?q=${encodeURIComponent(state.query)}`)}
                  className="inline-flex items-center gap-0.5 text-[calc(10px*var(--cn-text))] font-medium text-accent hover:underline"
                >
                  tümü <ArrowUpRight size={9} strokeWidth={1.5} />
                </button>
              </div>
              <div className="max-h-[150px] space-y-0.5 overflow-y-auto">
                {state.hits.map((hit) => (
                  <div
                    key={hit.id}
                    className="group flex items-start gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent/8"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[calc(11.5px*var(--cn-text))] font-medium text-ink">{hit.name}</p>
                      <p className="truncate text-[calc(10.5px*var(--cn-text))] text-inkmuted/75">
                        {hit.author || "bilinmeyen yazar"} · {formatInstalls(hit.installs)} kurulum
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void installHit(hit)}
                      disabled={Boolean(installing)}
                      aria-label={`${hit.name} betiğini kur`}
                      className={cn(
                        "mt-0.5 inline-flex h-6 shrink-0 items-center gap-1 rounded-md bg-accent px-2 text-[calc(10.5px*var(--cn-text))] font-semibold text-surface transition",
                        "hover:bg-accent/90 active:scale-95",
                        installing === hit.id && "opacity-60",
                        installing && installing !== hit.id && "pointer-events-none opacity-40",
                      )}
                    >
                      {installing === hit.id ? (
                        <LoaderCircle size={10} strokeWidth={1.5} className="animate-spin" />
                      ) : installed === hit.id ? (
                        <Check size={10} strokeWidth={2} />
                      ) : null}
                      {installed === hit.id ? "Kuruldu" : "Kur"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Hazır eklenti rafı */}
      <div className="mt-2 shrink-0 px-3">
        <p className="pb-1 text-[calc(10px*var(--cn-text))] font-semibold uppercase tracking-wide text-inkmuted/60">
          Hazır eklentiler
        </p>
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1.5 pb-1">
        {builtins.map((item) => (
          <ExtensionRow key={item.id} item={item} busy={busy} onToggle={onToggle} />
        ))}
        {builtins.length === 0 && (
          <p className="px-2 py-2 text-[calc(11px*var(--cn-text))] text-inkmuted/70">Hazır eklenti listesi yüklenemedi.</p>
        )}
      </div>

      {/* Eklenen betikler + dosya */}
      <div className="shrink-0 border-t border-ink/8 px-1.5 pb-1.5 pt-1.5">
        <div className="flex items-center justify-between px-1">
          <p className="text-[calc(10px*var(--cn-text))] font-semibold uppercase tracking-wide text-inkmuted/60">
            Eklenen betikler ({scripts.length})
          </p>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[calc(10.5px*var(--cn-text))] font-medium text-ink transition",
              "hover:bg-accent/12",
              busy && "pointer-events-none opacity-40",
            )}
          >
            {busy ? (
              <LoaderCircle size={11} strokeWidth={1.5} className="animate-spin text-accent" />
            ) : (
              <FileUp size={11} strokeWidth={1.5} className="text-inkmuted" />
            )}
            Dosyadan ekle
          </button>
        </div>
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

        {scripts.length > 0 ? (
          <div className="max-h-[132px] space-y-0.5 overflow-y-auto pt-1">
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
        ) : (
          <p className="px-2 pt-1 text-[calc(10.5px*var(--cn-text))] leading-snug text-inkmuted/60">
            Henüz betik eklenmedi. Yukarıdaki aramadan tek tıkla kurabilirsin.
          </p>
        )}
      </div>

      <p className="flex shrink-0 items-start gap-1.5 border-t border-ink/8 px-3 py-2 text-[calc(10px*var(--cn-text))] leading-snug text-inkmuted/65">
        <ShieldCheck size={11} strokeWidth={1.5} className="mt-0.5 shrink-0 text-accent/80" />
        <span>
          Chrome uzantıları (.crx) gerçek Chromium motorunda, sayfaların açıldığı oturumda
          çalışır. Mağaza sayfasındaki <strong className="font-semibold text-ink">
          Cracknostu'ya İndir</strong> düğmesiyle kurulur; kurulduktan sonra açık sekmeyi
          yenile (Ctrl+R) yeterli.
        </span>
      </p>
    </div>
  );
}

function LinkChip({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`${label} sitesini yeni sekmede aç`}
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-md bg-surface/70 px-1.5 text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted",
        "ring-1 ring-ink/8 transition hover:bg-accent/10 hover:text-accent",
      )}
    >
      {icon}
      {label}
      <ArrowUpRight size={9} strokeWidth={1.5} className="opacity-70" />
    </button>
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
  const scope = item.matches.includes("*") ? "tüm siteler" : item.matches.join(", ");

  return (
    <div className="group flex items-start gap-2 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-accent/8">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[calc(11.5px*var(--cn-text))] font-medium text-ink">
          <span className="truncate">{item.name}</span>
          {item.category && (
            <span className="shrink-0 rounded bg-accent/10 px-1 py-px text-[calc(9px*var(--cn-text))] font-semibold uppercase tracking-wide text-accent/85">
              {item.category}
            </span>
          )}
        </p>
        <p className="truncate text-[calc(10.5px*var(--cn-text))] font-normal text-inkmuted/75">
          {item.description || scope}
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
