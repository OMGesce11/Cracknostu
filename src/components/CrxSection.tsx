import {
  Check,
  ChevronDown,
  Download,
  FolderOpen,
  LoaderCircle,
  MoreVertical,
  Pin,
  PinOff,
  Power,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  crxInitial,
  installCrxFromFile,
  installCrxFromFolder,
  installCrxFromUrl,
  isCrxRuntime,
  listCrxExtensions,
  onCrxChanged,
  onCrxProgress,
  clickCrxExtension,
  openCrxOptions,
  pinCrxExtension,
  reloadCrxExtension,
  removeCrxExtension,
  setCrxAccess,
  splitCrxByAccess,
  toggleCrxExtension,
  type CrxExtension,
  type CrxPopupAnchor,
  type CrxProgress,
} from "../lib/crx";
import { cn } from "../lib/utils";

/**
 * Chrome uzantıları bölümü — panelin üst kısmı.
 *
 * Ekran görüntüsündeki düzeni izler:
 *
 * ```
 *  Uzantılar                                    ✕  (panel başlığında)
 *  Tam erişim
 *   [K] Kütüphane      ⋮      (raptiye → açar/kapatır)
 *  Erişim isteği
 *   [C] Çevirici       ⋮
 *  ⚙ Uzantıları yönet
 * ```
 *
 * `⋮` menüsü: **Kaldır**, **Seçenekler**, **Site erişimi**.
 * Yönetim görünümü aç/kapat, kaldır, klasör/CRX dosyasından yükle sunar.
 */
export function CrxSection({ onClose }: { onClose?: () => void }) {
  const [list, setList] = useState<CrxExtension[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<CrxProgress | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [storeUrl, setStoreUrl] = useState("");
  const runtime = isCrxRuntime();
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void listCrxExtensions().then((value) => {
      if (mounted.current) setList(value);
    });
    const offProgress = onCrxProgress((payload) => {
      setProgress(payload);
      if (payload.stage === "error") setError(payload.label || "Uzantı kurulamadı");
      if (payload.stage !== "downloading" && payload.stage !== "installing") setBusy(null);
      if (payload.stage === "done") {
        void listCrxExtensions().then((value) => {
          if (mounted.current) setList(value);
        });
      }
    });
    const offChanged = onCrxChanged(() => {
      void listCrxExtensions().then((value) => {
        if (mounted.current) setList(value);
      });
    });
    return () => {
      mounted.current = false;
      offProgress();
      offChanged();
    };
  }, []);

  const apply = useCallback(async (action: () => Promise<CrxExtension[]>) => {
    try {
      setError(null);
      const value = await action();
      if (mounted.current) setList(value);
    } catch (cause) {
      if (mounted.current) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    }
  }, []);

  const run = useCallback(
    async (key: string, action: () => Promise<CrxExtension[]>) => {
      setBusy(key);
      try {
        await apply(action);
      } finally {
        if (mounted.current) setBusy(null);
      }
    },
    [apply],
  );

  const installFromStore = useCallback(async () => {
    const value = storeUrl.trim();
    if (!value) return;
    await run("store", () => installCrxFromUrl(value));
    setStoreUrl("");
  }, [run, storeUrl]);

  /**
   * Uzantıyı açar: Chrome sırası → `default_popup` → `side_panel` (sağdaki
   * canlı yan panel) → `browserAction.onClicked` → `options_page`. Son adım
   * ana süreçte gerçek bir sekmede açılır; yanıltıcı hata metni gösterilmez.
   */
  const open = useCallback((item: CrxExtension, anchor?: CrxPopupAnchor) => {
    // Popup'sız uzantılarda `onClicked` + `options_page` akışı ana süreçte
    // çözülür. Kullanıcıya "yüzey sunmuyor" gibi yanıltıcı bir hata
    // göstermeyiz; gerçek kurulum hataları `apply`/`onCrxProgress` yolundan gelir.
    void clickCrxExtension(item.id, anchor ?? null).then(() => setError(null));
  }, []);

  const openOptions = useCallback((item: CrxExtension) => {
    void openCrxOptions(item.id).then((url) => {
      setError(url ? null : `${item.name} seçenekler sayfası sunmuyor`);
    });
  }, []);

  const groups = splitCrxByAccess(list);
  const pinned = list.filter((item) => item.pinned).length;

  return (
    <div data-crx-section className="shrink-0 border-b border-ink/8">
      <div className="flex items-center gap-1.5 px-3 pt-2">
        <span className="text-[calc(9.5px*var(--cn-text))] font-semibold uppercase tracking-[0.1em] text-inkmuted/60">
          Uzantılar
        </span>
        <span className="rounded-full bg-ink/6 px-1.5 text-[calc(9.5px*var(--cn-text))] font-semibold text-inkmuted">
          {list.length}
        </span>
        {pinned > 0 && (
          <span className="text-[calc(9.5px*var(--cn-text))] text-inkmuted/70">· {pinned} sabit</span>
        )}
        <button
          type="button"
          onClick={() => void listCrxExtensions().then(setList)}
          disabled={!runtime}
          title="Yenile"
          aria-label="Uzantı listesini yenile"
          className="ml-auto grid h-5 w-5 place-items-center rounded-md text-inkmuted/70 transition hover:bg-ink/8 hover:text-ink disabled:opacity-30"
        >
          <ChevronDown size={11} strokeWidth={1.5} className={cn(busy && "animate-spin")} />
        </button>
      </div>

      {!runtime && (
        <p className="mx-3 mt-1 flex items-start gap-1.5 rounded-lg bg-amber-500/10 px-2 py-1.5 text-[calc(10px*var(--cn-text))] leading-relaxed text-amber-800 ring-1 ring-amber-500/25">
          <TriangleAlert size={12} strokeWidth={1.5} className="mt-px shrink-0" />
          <span>
            Chrome uzantıları yalnızca masaüstü (Chromium) kabuğunda çalışır. Burada
            userscript'ler kullanılabilir.
          </span>
        </p>
      )}

      <div className="mt-1 flex flex-col gap-1 px-2 pb-1">
        {list.length === 0 && runtime && (
          <p className="px-1 py-1 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-inkmuted/75">
            Henüz Chrome uzantısı yok. Mağazada bir uzantı sayfası açıp
            <span className="font-semibold text-ink"> ⚡ Cracknostu'ya İndir</span> düğmesine
            basabilir ya da aşağıdan dosya/klasör yükleyebilirsin.
          </p>
        )}

        <CrxGroup
          title="Tam erişim"
          items={groups.full}
          busy={busy}
          menuFor={menuFor}
          onMenu={setMenuFor}
          onPin={(item) => void run(`pin:${item.id}`, () => pinCrxExtension(item.id, !item.pinned))}
          onOpen={open}
          onOptions={openOptions}
          onReload={(item) => void run(`reload:${item.id}`, () => reloadCrxExtension(item.id))}
          onRemove={(item) => void run(`rm:${item.id}`, () => removeCrxExtension(item.id))}
          onToggle={(item, enabled) =>
            void run(`tg:${item.id}`, () => toggleCrxExtension(item.id, enabled))
          }
          onAccess={(item, access) => void run(`ac:${item.id}`, () => setCrxAccess(item.id, access))}
          managing={managing}
        />
        <CrxGroup
          title="Erişim isteği"
          items={groups.request}
          busy={busy}
          menuFor={menuFor}
          onMenu={setMenuFor}
          onPin={(item) => void run(`pin:${item.id}`, () => pinCrxExtension(item.id, !item.pinned))}
          onOpen={open}
          onOptions={openOptions}
          onReload={(item) => void run(`reload:${item.id}`, () => reloadCrxExtension(item.id))}
          onRemove={(item) => void run(`rm:${item.id}`, () => removeCrxExtension(item.id))}
          onToggle={(item, enabled) =>
            void run(`tg:${item.id}`, () => toggleCrxExtension(item.id, enabled))
          }
          onAccess={(item, access) => void run(`ac:${item.id}`, () => setCrxAccess(item.id, access))}
          managing={managing}
        />
      </div>

      {(progress || error) && (
        <p
          data-crx-status
          className={cn(
            "mx-3 mb-1 flex items-center gap-1.5 rounded-lg px-2 py-1 text-[calc(10px*var(--cn-text))]",
            error
              ? "bg-rose-500/10 text-rose-700 ring-1 ring-rose-500/25"
              : "bg-accent/10 text-accent ring-1 ring-accent/20",
          )}
        >
          {error ? (
            <TriangleAlert size={11} strokeWidth={1.5} className="shrink-0" />
          ) : progress?.stage === "done" ? (
            <Check size={11} strokeWidth={2} className="shrink-0" />
          ) : (
            <LoaderCircle size={11} strokeWidth={1.5} className="shrink-0 animate-spin" />
          )}
          <span className="min-w-0 flex-1 truncate">{error || progress?.label}</span>
        </p>
      )}

      {managing && (
        <div data-crx-manage className="mx-2 mb-1 flex flex-col gap-1 rounded-lg bg-surface/70 p-1.5 ring-1 ring-ink/8">
          <div className="flex items-center gap-1">
            <input
              value={storeUrl}
              onChange={(event) => setStoreUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void installFromStore();
              }}
              placeholder="Mağaza bağlantısı veya 32 haneli kimlik"
              spellCheck={false}
              data-crx-url
              className="h-7 min-w-0 flex-1 rounded-md bg-panel px-2 text-[calc(10.5px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 focus:ring-accent/45"
            />
            <button
              type="button"
              onClick={() => void installFromStore()}
              disabled={!runtime || busy === "store" || !storeUrl.trim()}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-accent text-surface transition hover:bg-accent/90 disabled:opacity-40"
              title="Bağlantıdan kur"
              aria-label="Bağlantıdan kur"
            >
              {busy === "store" ? (
                <LoaderCircle size={12} strokeWidth={1.5} className="animate-spin" />
              ) : (
                <Download size={12} strokeWidth={1.5} />
              )}
            </button>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void run("file", installCrxFromFile)}
              disabled={!runtime}
              data-crx-install-file
              className="flex h-7 flex-1 items-center justify-center gap-1 rounded-md bg-panel text-[calc(10.5px*var(--cn-text))] font-semibold text-ink ring-1 ring-ink/10 transition hover:ring-accent/35 disabled:opacity-40"
            >
              <FolderOpen size={11} strokeWidth={1.5} /> .crx dosyası
            </button>
            <button
              type="button"
              onClick={() => void run("folder", installCrxFromFolder)}
              disabled={!runtime}
              data-crx-install-folder
              className="flex h-7 flex-1 items-center justify-center gap-1 rounded-md bg-panel text-[calc(10.5px*var(--cn-text))] font-semibold text-ink ring-1 ring-ink/10 transition hover:ring-accent/35 disabled:opacity-40"
            >
              <FolderOpen size={11} strokeWidth={1.5} /> Klasör
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-1 px-2 pb-2">
        <button
          type="button"
          onClick={() => setManaging((value) => !value)}
          data-crx-manage-toggle
          aria-expanded={managing}
          className={cn(
            "flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[calc(11px*var(--cn-text))] font-semibold transition",
            managing
              ? "bg-accent/12 text-accent ring-1 ring-accent/25"
              : "bg-surface/70 text-ink ring-1 ring-ink/10 hover:ring-accent/30",
          )}
        >
          <Settings2 size={12} strokeWidth={1.5} /> ⚙ Uzantıları yönet
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg text-inkmuted ring-1 ring-ink/10 transition hover:text-ink"
            title="Paneli kapat"
            aria-label="Paneli kapat"
          >
            <Power size={12} strokeWidth={1.5} />
          </button>
        )}
      </div>
    </div>
  );
}

type GroupProps = {
  title: string;
  items: CrxExtension[];
  busy: string | null;
  menuFor: string | null;
  onMenu: (id: string | null) => void;
  onPin: (item: CrxExtension) => void;
  onOpen: (item: CrxExtension, anchor?: CrxPopupAnchor) => void;
  onOptions: (item: CrxExtension) => void;
  onReload: (item: CrxExtension) => void;
  onRemove: (item: CrxExtension) => void;
  onToggle: (item: CrxExtension, enabled: boolean) => void;
  onAccess: (item: CrxExtension, access: "full" | "request") => void;
  managing: boolean;
};

function CrxGroup({
  title,
  items,
  busy,
  menuFor,
  onMenu,
  onPin,
  onOpen,
  onOptions,
  onReload,
  onRemove,
  onToggle,
  onAccess,
  managing,
}: GroupProps) {
  if (items.length === 0) return null;
  return (
    <div data-crx-group={title}>
      <p className="px-1 pb-1 pt-0.5 text-[calc(9.5px*var(--cn-text))] font-semibold uppercase tracking-[0.1em] text-inkmuted/55">
        {title}
      </p>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const working =
            busy === `pin:${item.id}` || busy === `tg:${item.id}` || busy === `reload:${item.id}`;
          const menuOpen = menuFor === item.id;
          return (
            <li key={item.id} className="relative">
              <div
                data-crx-item={item.id}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg bg-surface/60 py-1 pl-1.5 pr-1 ring-1 ring-ink/8",
                  !item.enabled && "opacity-60",
                )}
              >
                <button
                  type="button"
                  onClick={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    onOpen(item, {
                      x: rect.left,
                      y: rect.top,
                      width: rect.width,
                      height: rect.height,
                    });
                  }}
                  title={
                    item.hasPopup
                      ? `${item.name} açılır penceresini aç`
                      : item.hasSidePanel
                        ? `${item.name} yan panelini aç`
                        : `${item.name} uzantısını çalıştır`
                  }
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-accent/25 to-accent/10 text-[calc(11px*var(--cn-text))] font-bold text-accent"
                  aria-label={`${item.name} simgesi`}
                >
                  {item.icon ? (
                    <img src={item.icon} alt="" className="h-5 w-5 object-contain" />
                  ) : (
                    crxInitial(item.name)
                  )}
                </button>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1">
                    <span className="truncate text-[calc(11.5px*var(--cn-text))] font-semibold text-ink">
                      {item.name}
                    </span>
                    {working && (
                      <LoaderCircle size={10} strokeWidth={1.5} className="shrink-0 animate-spin text-accent" />
                    )}
                  </span>
                  <span className="flex items-center gap-1 text-[calc(9.5px*var(--cn-text))] text-inkmuted/70">
                    <span className="truncate">v{item.version}</span>
                    {item.access === "request" && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/12 px-1 text-amber-800">
                        <ShieldCheck size={8} strokeWidth={2} /> istek
                      </span>
                    )}
                    {!item.enabled && <span>· kapalı</span>}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => onReload(item)}
                  data-crx-reload={item.id}
                  disabled={!item.enabled}
                  title="🔄 Yeniden Yükle"
                  aria-label={`${item.name} yeniden yükle`}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted/70 transition hover:bg-ink/8 hover:text-ink disabled:opacity-30"
                >
                  {busy === `reload:${item.id}` ? (
                    <LoaderCircle size={11} strokeWidth={1.5} className="animate-spin" />
                  ) : (
                    <RefreshCw size={11} strokeWidth={1.5} />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onPin(item)}
                  data-crx-pin={item.id}
                  aria-pressed={item.pinned}
                  title={item.pinned ? "Raptiyeden çıkar" : "Araç çubuğuna sabitle"}
                  className={cn(
                    "grid h-6 w-6 shrink-0 place-items-center rounded-md transition",
                    item.pinned
                      ? "bg-accent/15 text-accent hover:bg-accent/25"
                      : "text-inkmuted/70 hover:bg-ink/8 hover:text-ink",
                  )}
                >
                  {item.pinned ? <PinOff size={11} strokeWidth={1.5} /> : <Pin size={11} strokeWidth={1.5} />}
                </button>

                <button
                  type="button"
                  onClick={() => onMenu(menuOpen ? null : item.id)}
                  data-crx-menu={item.id}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title="Uzantı menüsü"
                  aria-label={`${item.name} menüsü`}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
                >
                  <MoreVertical size={12} strokeWidth={1.5} />
                </button>
              </div>

              {item.error && (
                <pre
                  data-crx-error={item.id}
                  title={item.error}
                  className="mt-1 max-h-16 overflow-auto whitespace-pre-wrap break-words rounded-md bg-rose-500/10 px-2 py-1 font-mono text-[calc(9px*var(--cn-text))] leading-relaxed text-rose-700 ring-1 ring-rose-500/20"
                >
                  {item.error}
                </pre>
              )}

              {menuOpen && (
                <div
                  role="menu"
                  data-crx-menu-list={item.id}
                  className="absolute right-1 top-[calc(100%+4px)] z-50 w-[186px] rounded-xl bg-panel p-1 shadow-lift ring-1 ring-ink/10 animate-pop"
                >
                  <MenuItem
                    icon={<Settings2 size={12} strokeWidth={1.5} />}
                    label="Seçenekler"
                    hint={
                      item.hasOptions
                        ? "yeni sekme"
                        : item.hasPopup
                          ? "açılır pencere"
                          : item.hasSidePanel
                            ? "yan panel"
                            : "sayfa yok"
                    }
                    onClick={() => {
                      onMenu(null);
                      if (item.hasOptions) onOptions(item);
                      else onOpen(item);
                    }}
                  />
                  <MenuItem
                    icon={<ShieldCheck size={12} strokeWidth={1.5} />}
                    label="Site erişimi"
                    hint={item.access === "request" ? "istek" : "tam"}
                    onClick={() => {
                      onMenu(null);
                      onAccess(item, item.access === "request" ? "full" : "request");
                    }}
                  />
                  <MenuItem
                    icon={<Power size={12} strokeWidth={1.5} />}
                    label={item.enabled ? "Devre dışı bırak" : "Etkinleştir"}
                    onClick={() => {
                      onMenu(null);
                      onToggle(item, !item.enabled);
                    }}
                  />
                  <div className="my-1 h-px bg-ink/10" />
                  <MenuItem
                    icon={<Trash2 size={12} strokeWidth={1.5} />}
                    label="Kaldır"
                    danger
                    onClick={() => {
                      onMenu(null);
                      onRemove(item);
                    }}
                  />
                </div>
              )}

              {managing && (
                <div className="mt-1 flex items-center gap-1 rounded-lg bg-panel/70 px-1.5 py-1 ring-1 ring-ink/8">
                  <button
                    type="button"
                    onClick={() => onToggle(item, !item.enabled)}
                    data-crx-enable={item.id}
                    className={cn(
                      "flex h-6 flex-1 items-center justify-center gap-1 rounded-md text-[calc(10px*var(--cn-text))] font-semibold transition",
                      item.enabled
                        ? "bg-accent/12 text-accent"
                        : "bg-ink/8 text-inkmuted hover:text-ink",
                    )}
                  >
                    {item.enabled ? "Etkin" : "Kapalı"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onAccess(item, item.access === "full" ? "request" : "full")}
                    data-crx-access={item.id}
                    className="flex h-6 flex-1 items-center justify-center gap-1 rounded-md text-[calc(10px*var(--cn-text))] font-semibold text-ink ring-1 ring-ink/10 transition hover:ring-accent/35"
                  >
                    {item.access === "full" ? "Tam erişim" : "Erişim isteği"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(item)}
                    data-crx-remove={item.id}
                    className="grid h-6 w-6 place-items-center rounded-md text-rose-600 transition hover:bg-rose-500/10"
                    title="Kaldır"
                    aria-label={`${item.name} kaldır`}
                  >
                    <Trash2 size={11} strokeWidth={1.5} />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function MenuItem({
  icon,
  label,
  hint,
  onClick,
  danger,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[calc(11px*var(--cn-text))] font-medium transition-colors",
        danger ? "text-rose-600 hover:bg-rose-500/10" : "text-ink hover:bg-accent/10",
      )}
    >
      <span className="shrink-0 opacity-80">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && <span className="shrink-0 text-[calc(9px*var(--cn-text))] text-inkmuted/60">{hint}</span>}
    </button>
  );
}
