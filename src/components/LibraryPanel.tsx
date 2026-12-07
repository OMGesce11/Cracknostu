import {
  Bookmark,
  Clock3,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LoaderCircle,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  formatBytes,
  groupByDay,
  hostOf,
  isValidUrl,
  maskSecret,
  parseData,
  relativeTime,
  visitTitle,
  type BookmarkData,
  type DownloadData,
  type HistoryData,
  type PasswordData,
} from "../lib/records";
import {
  sealClear,
  sealDelete,
  sealList,
  sealPut,
  type Collection,
  type SealedRecord,
} from "../lib/seal";
import { useOverlayLayer } from "../lib/overlay";
import { cn } from "../lib/utils";

export type LibraryTab = "bookmarks" | "history" | "downloads" | "passwords";

type LibraryPanelProps = {
  /** Açık sekme; `null` ise panel kapalı. */
  tab: LibraryTab | null;
  onTab: (tab: LibraryTab) => void;
  onClose: () => void;
  /** Yer işareti eklerken kullanılacak sayfa. */
  currentUrl: string;
  currentTitle: string;
  onNavigate: (url: string) => void;
  /** Kasa kullanılabilir mi? (masaüstü + kilit açık) */
  ready: boolean;
  onNotice: (text: string, tone?: "info" | "error") => void;
};

const TABS: { id: LibraryTab; label: string; icon: typeof Bookmark; collection: Collection }[] = [
  { id: "bookmarks", label: "Yer işaretleri", icon: Bookmark, collection: "bookmarks" },
  { id: "history", label: "Geçmiş", icon: Clock3, collection: "history" },
  { id: "downloads", label: "İndirilenler", icon: Download, collection: "downloads" },
  { id: "passwords", label: "Şifreler", icon: KeyRound, collection: "passwords" },
];

/**
 * Kitaplık: yer işaretleri, geçmiş, indirilenler ve yerel şifre yöneticisi.
 *
 * Tüm kayıtlar Rust tarafında **şifreli** durur (`seal_list` çözer). Panel
 * yalnızca çözülmüş JSON'u gösterir; her değişiklik yeni bir tek kullanımlık
 * kodla diske yazılır.
 */
export function LibraryPanel({
  tab,
  onTab,
  onClose,
  currentUrl,
  currentTitle,
  onNavigate,
  ready,
  onNotice,
}: LibraryPanelProps) {
  const [records, setRecords] = useState<SealedRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState({ site: "", username: "", secret: "" });
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  // Tam ekran panel: yerel alt webview gizlenir ki panel arkasında kalmasın.
  useOverlayLayer("library-panel", Boolean(tab), { hide: true });

  const collection = TABS.find((entry) => entry.id === tab)?.collection ?? "bookmarks";

  const load = useCallback(async () => {
    if (!tab || !ready) {
      setRecords([]);
      return;
    }
    setLoading(true);
    const list = await sealList(collection);
    setRecords(list);
    setLoading(false);
  }, [collection, ready, tab]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!tab) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tab, onClose]);

  const parsed = useMemo(() => {
    if (tab === "bookmarks") {
      return records
        .map((record) => ({ record, data: parseData<BookmarkData>(record.data) }))
        .filter((entry): entry is { record: SealedRecord; data: BookmarkData } => Boolean(entry.data));
    }
    if (tab === "history") {
      return records
        .map((record) => ({ record, data: parseData<HistoryData>(record.data) }))
        .filter((entry): entry is { record: SealedRecord; data: HistoryData } => Boolean(entry.data));
    }
    if (tab === "downloads") {
      return records
        .map((record) => ({ record, data: parseData<DownloadData>(record.data) }))
        .filter((entry): entry is { record: SealedRecord; data: DownloadData } => Boolean(entry.data));
    }
    return records
      .map((record) => ({ record, data: parseData<PasswordData>(record.data) }))
      .filter((entry): entry is { record: SealedRecord; data: PasswordData } => Boolean(entry.data));
  }, [records, tab]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("tr");
    if (!needle) return parsed;
    return parsed.filter((entry) => {
      const data = entry.data as unknown as Record<string, unknown>;
      return ["url", "title", "host", "name", "path", "site", "username"].some((key) =>
        String(data[key] ?? "")
          .toLocaleLowerCase("tr")
          .includes(needle),
      );
    });
  }, [parsed, query]);

  if (!tab) return null;

  const remove = async (code: string) => {
    const ok = await sealDelete(collection, code);
    if (!ok) {
      onNotice("Kayıt silinemedi", "error");
      return;
    }
    setRecords((current) => current.filter((item) => item.code !== code));
  };

  const clearAll = async () => {
    const removed = await sealClear(collection);
    setRecords([]);
    onNotice(`${removed} kayıt silindi · kodlar diskten kaldırıldı`);
  };

  const addBookmark = async () => {
    if (!isValidUrl(currentUrl)) {
      onNotice("Bu sayfa yer işaretine eklenemez", "error");
      return;
    }
    const saved = await sealPut("bookmarks", {
      url: currentUrl,
      title: currentTitle.trim() || hostOf(currentUrl),
      created: new Date().toISOString(),
    });
    if (!saved) {
      onNotice("Yer işareti eklenemedi", "error");
      return;
    }
    onNotice("Yer işareti şifrelenerek eklendi");
    void load();
  };

  const addPassword = async () => {
    if (!form.site.trim() || !form.secret.trim()) {
      onNotice("Site ve şifre alanları zorunlu", "error");
      return;
    }
    const saved = await sealPut("passwords", {
      site: form.site.trim(),
      username: form.username.trim(),
      secret: form.secret,
      created: new Date().toISOString(),
    });
    if (!saved) {
      onNotice("Şifre kaydedilemedi", "error");
      return;
    }
    setForm({ site: "", username: "", secret: "" });
    onNotice("Şifre şifrelenerek kaydedildi (kodu diskte)");
    void load();
  };

  const copySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      onNotice("Şifre panoya kopyalandı");
    } catch {
      onNotice("Panoya kopyalanamadı", "error");
    }
  };

  const grouped = tab === "history" ? groupByDay(filtered.map((entry) => ({ ...entry, at: entry.record.at }))) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy/25 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Kitaplık"
      data-library-panel
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex h-[min(620px,86vh)] w-[min(720px,94vw)] flex-col overflow-hidden rounded-2xl bg-panel shadow-lift ring-1 ring-ink/12 animate-pop">
        <header className="flex items-center gap-1.5 border-b border-ink/8 px-3 py-2">
          <div className="flex items-center gap-1" role="tablist" aria-label="Kitaplık bölümleri">
            {TABS.map((entry) => {
              const Icon = entry.icon;
              const active = entry.id === tab;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onTab(entry.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[calc(11.5px*var(--cn-text))] font-medium transition-colors",
                    active ? "bg-accent/14 text-accent" : "text-inkmuted hover:bg-ink/7 hover:text-ink",
                  )}
                >
                  <Icon size={13} strokeWidth={1.5} />
                  {entry.label}
                </button>
              );
            })}
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <div className="flex h-8 items-center gap-1.5 rounded-lg bg-surface/70 px-2 ring-1 ring-ink/8">
              <Search size={12} strokeWidth={1.5} className="text-inkmuted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Ara"
                aria-label="Kitaplıkta ara"
                className="h-full w-[130px] select-text bg-transparent text-[calc(11px*var(--cn-text))] text-ink outline-none placeholder:text-inkmuted/60"
              />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Kitaplığı kapat"
              className="grid h-8 w-8 place-items-center rounded-lg text-inkmuted transition-colors hover:bg-ink/8 hover:text-ink"
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          </div>
        </header>

        {!ready && (
          <div className="border-b border-ink/8 bg-accent/8 px-3 py-2 text-[calc(11px*var(--cn-text))] text-inkmuted">
            Kasa kapalı: şifreli kayıtlar için masaüstü uygulaması ve açık kasa gerekir.
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col">
          {(tab === "bookmarks" || tab === "passwords") && (
            <div className="border-b border-ink/8 px-3 py-2">
              {tab === "bookmarks" ? (
                <button
                  type="button"
                  onClick={() => void addBookmark()}
                  disabled={!ready}
                  className="flex items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1.5 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 disabled:opacity-40"
                >
                  <Plus size={12} strokeWidth={1.5} />
                  Bu sayfayı yer işaretlerine ekle
                </button>
              ) : (
                <div className="flex flex-wrap items-end gap-1.5">
                  <Field label="Site">
                    <input
                      value={form.site}
                      onChange={(event) => setForm({ ...form, site: event.target.value })}
                      placeholder="ornek.com"
                      className="h-7 w-[130px] select-text rounded-md bg-surface/70 px-2 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 focus:ring-accent/40"
                    />
                  </Field>
                  <Field label="Kullanıcı">
                    <input
                      value={form.username}
                      onChange={(event) => setForm({ ...form, username: event.target.value })}
                      placeholder="kullanici@ornek.com"
                      className="h-7 w-[150px] select-text rounded-md bg-surface/70 px-2 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 focus:ring-accent/40"
                    />
                  </Field>
                  <Field label="Şifre">
                    <input
                      value={form.secret}
                      onChange={(event) => setForm({ ...form, secret: event.target.value })}
                      type="text"
                      placeholder="••••••••"
                      className="h-7 w-[130px] select-text rounded-md bg-surface/70 px-2 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 focus:ring-accent/40"
                    />
                  </Field>
                  <button
                    type="button"
                    onClick={() => void addPassword()}
                    disabled={!ready}
                    className="h-7 rounded-lg bg-accent px-2.5 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 disabled:opacity-40"
                  >
                    Kaydet
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {loading && (
              <div className="flex items-center gap-2 px-2 py-6 text-[calc(11.5px*var(--cn-text))] text-inkmuted">
                <LoaderCircle size={13} strokeWidth={1.5} className="animate-spin" />
                Şifreli kayıtlar çözülüyor…
              </div>
            )}

            {!loading && filtered.length === 0 && (
              <p className="px-2 py-8 text-center text-[calc(11.5px*var(--cn-text))] text-inkmuted/70">
                {query.trim() ? "Aramayla eşleşen kayıt yok" : "Henüz kayıt yok"}
              </p>
            )}

            {!loading &&
              (grouped
                ? grouped.map((group) => (
                    <section key={group.label} className="mb-2">
                      <h4 className="px-2 py-1 text-[calc(10px*var(--cn-text))] font-semibold uppercase tracking-[0.1em] text-inkmuted/70">
                        {group.label}
                      </h4>
                      {group.items.map((entry) => (
                        <Row
                          key={entry.record.code}
                          icon={Globe}
                          title={visitTitle(entry.data as HistoryData)}
                          subtitle={hostOf((entry.data as HistoryData).url) || (entry.data as HistoryData).url}
                          time={relativeTime(entry.record.at)}
                          onOpen={() => onNavigate((entry.data as HistoryData).url)}
                          onDelete={() => void remove(entry.record.code)}
                        />
                      ))}
                    </section>
                  ))
                : filtered.map((entry) => {
                    if (tab === "bookmarks") {
                      const data = entry.data as BookmarkData;
                      return (
                        <Row
                          key={entry.record.code}
                          icon={Bookmark}
                          title={data.title || hostOf(data.url)}
                          subtitle={hostOf(data.url) || data.url}
                          time={relativeTime(entry.record.at)}
                          onOpen={() => onNavigate(data.url)}
                          onDelete={() => void remove(entry.record.code)}
                        />
                      );
                    }
                    if (tab === "downloads") {
                      const data = entry.data as DownloadData;
                      return (
                        <Row
                          key={entry.record.code}
                          icon={Download}
                          title={data.name || "İndirme"}
                          subtitle={[formatBytes(data.size ?? 0), hostOf(data.url ?? "")].filter(Boolean).join(" · ")}
                          time={relativeTime(entry.record.at)}
                          onDelete={() => void remove(entry.record.code)}
                        />
                      );
                    }
                    const data = entry.data as PasswordData;
                    const visible = reveal[entry.record.code];
                    return (
                      <div
                        key={entry.record.code}
                        className="group flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-ink/5"
                      >
                        <KeyRound size={13} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[calc(12px*var(--cn-text))] font-medium text-ink">
                            {data.site}
                          </p>
                          <p className="truncate text-[calc(10.5px*var(--cn-text))] text-inkmuted">
                            {data.username || "kullanıcı adı yok"} · {visible ? data.secret : maskSecret(data.secret)}
                          </p>
                        </div>
                        <IconAction
                          label={visible ? "Şifreyi gizle" : "Şifreyi göster"}
                          onClick={() => setReveal({ ...reveal, [entry.record.code]: !visible })}
                        >
                          {visible ? <EyeOff size={12} strokeWidth={1.5} /> : <Eye size={12} strokeWidth={1.5} />}
                        </IconAction>
                        <IconAction label="Şifreyi kopyala" onClick={() => void copySecret(data.secret)}>
                          <Copy size={12} strokeWidth={1.5} />
                        </IconAction>
                        <IconAction label="Kaydı sil" onClick={() => void remove(entry.record.code)} danger>
                          <Trash2 size={12} strokeWidth={1.5} />
                        </IconAction>
                      </div>
                    );
                  }))}
          </div>

          <footer className="flex items-center gap-2 border-t border-ink/8 px-3 py-2">
            <span className="text-[calc(10px*var(--cn-text))] text-inkmuted/70">
              {records.length} kayıt · diskte yalnızca 64+ karakterlik şifreli kodlar
            </span>
            <button
              type="button"
              onClick={() => void clearAll()}
              disabled={!records.length || !ready}
              className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-[#f3dfe0] hover:text-[#7a1d24] disabled:opacity-40"
            >
              <Trash2 size={11} strokeWidth={1.5} />
              Tümünü sil
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}

function Row({
  icon: Icon,
  title,
  subtitle,
  time,
  onOpen,
  onDelete,
}: {
  icon: typeof Globe;
  title: string;
  subtitle: string;
  time: string;
  onOpen?: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="group flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-ink/5">
      <Icon size={13} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
      <button
        type="button"
        onClick={onOpen}
        disabled={!onOpen}
        className="min-w-0 flex-1 text-left disabled:cursor-default"
      >
        <p className="truncate text-[calc(12px*var(--cn-text))] font-medium text-ink">{title}</p>
        <p className="truncate text-[calc(10.5px*var(--cn-text))] text-inkmuted">{subtitle}</p>
      </button>
      <span className="shrink-0 text-[calc(10px*var(--cn-text))] tabular-nums text-inkmuted/70">{time}</span>
      <IconAction label="Kaydı sil" onClick={onDelete} danger>
        <Trash2 size={12} strokeWidth={1.5} />
      </IconAction>
    </div>
  );
}

function IconAction({
  children,
  label,
  onClick,
  danger = false,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted/80 transition",
        danger ? "hover:bg-[#f3dfe0] hover:text-[#7a1d24]" : "hover:bg-ink/10 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[calc(9.5px*var(--cn-text))] font-medium uppercase tracking-[0.08em] text-inkmuted/70">
        {label}
      </span>
      {children}
    </label>
  );
}
