import { ArrowRight, ImagePlus, LoaderCircle, Move, Network, Download, Pencil, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SHORTCUTS } from "../data/shortcuts";
import {
  MAX_CUSTOM_SHORTCUTS,
  MAX_LABEL_LENGTH,
  addCustomShortcut,
  combinedShortcuts,
  removeCustomShortcut,
  updateCustomShortcut,
  type CustomShortcut,
} from "../lib/customShortcuts";
import type { HomeConfig } from "../lib/layout";
import {
  BACKGROUND_ACCEPT,
  backgroundStyles,
  BLUR_RANGE,
  clampBlur,
  clampDim,
  DIM_RANGE,
  HOME_STAGE_ITEMS,
  isDefaultStage,
  kindFromFile,
  kindFromUrl,
  moveStageItem,
  resetStage,
  type HomeBackground,
  type HomeStageItemId,
  type HomeStageLayout,
} from "../lib/homeLayout";
import { backgroundStore, blobUrl, loadWebBackground } from "../lib/mediaStore";
import {
  browserMediaTooLarge,
  isFilePath,
  videoPlaybackSource,
} from "../lib/backgroundMedia";
import { importBackgroundPath, isDesktopShell, pickBackgroundPath, playbackUrlForPath } from "../lib/desktopMedia";
import {
  isVideoKind,
  isVideoSupported,
  unsupportedVideoMessage,
  videoFailureMessage,
  VIDEO_LOAD_TIMEOUT,
} from "../lib/videoBackground";
import { hintFor, type SearchEngineId } from "../lib/smartUrl";
import { cn } from "../lib/utils";
import { useI18n } from "../i18n";
import { Clock } from "./Clock";
import { Favicon } from "./Favicon";
import { VideoBackgroundLoader } from "./VideoBackgroundLoader";
import { LOGO_INK } from "../lib/brand";

type HomePageProps = {
  engine: SearchEngineId;
  home: HomeConfig;
  onNavigate: (value: string) => void;
  /** Öğe konumları (sahne yüzdesi) — sürükle-bırak ile güncellenir. */
  stage: HomeStageLayout;
  onStage: (layout: HomeStageLayout) => void;
  /** Canlı arka plan (video/GIF/fotoğraf + bulanıklık/karartma). */
  background: HomeBackground;
  onBackground: (patch: Partial<HomeBackground>) => void;
  /** Kompakt (telefon) düzen: terminal şeridi gizlenir, kısayollar 4 sütun. */
  compact?: boolean;
  /** Kullanıcının eklediği özel kısayollar (kalıcı). */
  customShortcuts?: CustomShortcut[];
  onShortcuts?: (next: CustomShortcut[]) => void;
  /** 🧅 Brave tarzı izole Tor özel penceresi bilgi kartı. */
  torWindow?: boolean;
  torActive?: boolean;
  torPort?: number | null;
  onTorDownload?: () => void;
};

/**
 * Giriş ekranı.
 *
 * Bilinçli olarak sade: logo, saat, arama ve kısayollar doğrudan zeminin
 * üzerinde durur. **ADIM 8** ile iki yetenek eklendi:
 *
 *  - **Canlı arka plan:** yerel dosyadan (IndexedDB'de saklanır) veya URL'den
 *    gelen video / GIF / fotoğraf; sessiz + döngüde oynar, bulanıklık ve
 *    karartma kaydırıcıları vardır.
 *  - **Sürükle-bırak yerleşim:** “Yerleşimi düzenle” açıkken beş öğenin her biri
 *    fareyle taşınır; konum yüzde olarak saklanır, pencere boyutu değişse de
 *    aynı oranda kalır. “{t("home.defaultLayout")}” tek tıkla geri alır.
 */
export function HomePage({
  engine,
  home,
  onNavigate,
  stage,
  onStage,
  background,
  onBackground,
  compact = false,
  customShortcuts = [],
  onShortcuts,
  torWindow = false,
  torActive = false,
  torPort = null,
  onTorDownload,
}: HomePageProps) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  /** Kısayol ekle/düzenle penceresi. */
  const [shortcutForm, setShortcutForm] = useState<
    { mode: "add" | "edit"; id?: string; label: string; url: string; error: string | null } | null
  >(null);
  /** Özel kısayolun sağ tık / uzun basış menüsü. */
  const [shortcutMenu, setShortcutMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState<HomeStageItemId | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  /** Video ilk karesini hazırlayana kadar görünen “hazırlanıyor” katmanı. */
  const [videoLoading, setVideoLoading] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");

  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ id: HomeStageItemId; rect: DOMRect } | null>(null);

  const hint = hintFor(value, engine);

  // Arama alanına otomatik odaklan; ancak kullanıcı başka bir alana
  // (ör. adres çubuğuna) yazmaya başladıysa odağı çalma.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const active = document.activeElement;
      const typing =
        active instanceof HTMLElement &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable);
      if (!typing) inputRef.current?.focus();
    }, 120);
    return () => window.clearTimeout(timer);
  }, []);

  /* ---------- Arka plan: oynatma adresi ---------- */
  useEffect(() => {
    let cancelled = false;
    let revoke: (() => void) | null = null;

    // Adres zaten kayıtta duruyorsa ek iş yok.
    if (background.kind === "none" || background.source === "none" || background.source === "url") {
      setMediaUrl(null);
      return;
    }

    // Masaüstü: yol `asset://` kapsamına eklenir ve dosya diskten okunur.
    if (background.source === "path") {
      setMediaUrl(null);
      void (async () => {
        const url = await playbackUrlForPath(background.path);
        if (cancelled) return;
        if (!url) {
          // Donma yerine net uyarı: katman kapanır, dosya yeniden seçilebilir.
          setMediaError(videoFailureMessage(background.name, "missing"));
          setVideoLoading(false);
          return;
        }
        setMediaUrl(url);
      })();
      return () => {
        cancelled = true;
      };
    }

    // Tarayıcı önizlemesi: IndexedDB'deki ham blob → nesne adresi.
    void (async () => {
      const blob = await loadWebBackground();
      if (cancelled) return;
      if (!blob) {
        setMediaError(videoFailureMessage(background.name, "missing"));
        setVideoLoading(false);
        return;
      }
      const handle = blobUrl(blob);
      revoke = handle.revoke;
      setMediaUrl(handle.url);
    })();

    return () => {
      cancelled = true;
      revoke?.();
    };
  }, [background.source, background.kind, background.path, background.revision]);

  /* ---------- Video arka planı: hazırlanıyor katmanı ---------- */
  /**
   * Video seçildiği **an** katman açılır; ilk kare çözülünce (`onLoadedData`)
   * kapanır. Kayıttan geri gelen arka planda da açılır, böylece açılışta siyah
   * bir dikdörtgen yerine “hazırlanıyor” durumu görünür.
   */
  useEffect(() => {
    if (!isVideoKind(background.kind) || background.source === "none") {
      setVideoLoading(false);
      return;
    }
    setVideoLoading(true);
    setMediaError(null);
  }, [background.kind, background.source, background.revision]);

  // Katman sonsuza kadar dönmesin: süre aşılırsa uyarı gösterilir.
  useEffect(() => {
    if (!videoLoading || mediaBusy) return;
    const timer = window.setTimeout(() => {
      setMediaError((previous) => previous ?? videoFailureMessage(background.name, "timeout"));
      setVideoLoading(false);
    }, VIDEO_LOAD_TIMEOUT);
    return () => window.clearTimeout(timer);
  }, [videoLoading, mediaBusy, background.name]);

  /**
   * Bu tarayıcı/cihaz verilen videoyu çözebiliyor mu?
   *
   * Biçim hiç bilinmiyorsa (uzantı ve MIME yok) seçim engellenmez; gerçek
   * hata `onError` ile yakalanıp uyarıya dönüşür.
   */
  const canPlayVideo = (source: string, mimeHint = ""): boolean => {
    if (typeof document === "undefined") return true;
    try {
      const probe = document.createElement("video");
      return isVideoSupported(source, (mime) => probe.canPlayType(mime), mimeHint);
    } catch {
      return true;
    }
  };

  /* ---------- Sürükleme: imleç sahnenin dışına çıksa da takip edilir ---------- */
  useEffect(() => {
    if (!dragging) return;

    const move = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const x = ((event.clientX - drag.rect.left) / drag.rect.width) * 100;
      const y = ((event.clientY - drag.rect.top) / drag.rect.height) * 100;
      onStage(moveStageItem(stage, drag.id, x, y));
    };

    const up = () => {
      dragRef.current = null;
      setDragging(null);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragging, onStage, stage]);

  const startDrag = (id: HomeStageItemId) => (event: React.PointerEvent<HTMLDivElement>) => {
    if (!editing) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    event.preventDefault();
    dragRef.current = { id, rect };
    setDragging(id);
  };

  /* ---------- Arka plan seçimi ---------- */

  /**
   * Tarayıcı önizlemesi: dosyayı **ham blob** olarak IndexedDB'ye yazar.
   *
   * Base64/DataURL'e çeviri kaldırıldı; medya metni `localStorage`'a hiç
   * girmediği için açılışta donma olmaz.
   */
  const pickFile = async (file: File) => {
    setMediaError(null);
    const kind = kindFromFile(file.name, file.type);
    if (!kind) {
      setMediaError("Yalnızca video (.mp4, .webm), GIF veya fotoğraf seçebilirsin");
      return;
    }
    if (browserMediaTooLarge(file.size)) {
      setMediaError("Dosya çok büyük (üst sınır 200 MB). Masaüstü uygulamasında sınır yok.");
      return;
    }
    // Biçim desteklenmiyorsa dosya hiç kaydedilmez: kayıt bozuk kalıp açılışta
    // donma yaratmaz, kullanıcı net bir uyarı görür.
    if (kind === "video" && !canPlayVideo(file.name, file.type)) {
      setMediaError(unsupportedVideoMessage(file.name));
      return;
    }

    if (kind === "video") setVideoLoading(true);
    setMediaBusy(true);
    try {
      await backgroundStore.save(file);
      onBackground({
        kind,
        source: "local",
        url: "",
        path: "",
        name: file.name,
        revision: background.revision + 1,
      });
      setPanelOpen(false);
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : "Dosya kaydedilemedi");
    } finally {
      setMediaBusy(false);
    }
  };

  /**
   * “Bilgisayardan seç” düğmesi.
   *
   * Masaüstünde **Tauri dialog** açılır ve yalnızca dosyanın **yolu** saklanır;
   * video `convertFileSrc` (`asset://`) ile doğrudan diskten oynar. Tarayıcı
   * önizlemesinde klasik `<input type="file">` akışı kullanılır.
   */
  const chooseBackgroundFile = async () => {
    setMediaError(null);
    if (!isDesktopShell()) {
      fileRef.current?.click();
      return;
    }

    setMediaBusy(true);
    try {
      const outcome = await pickBackgroundPath();
      if (outcome.status === "cancelled") return;
      if (outcome.status === "unavailable") {
        // Seçici açılamadı (eski paket/izin): tarayıcı akışına düş.
        fileRef.current?.click();
        return;
      }

      const kind = kindFromFile(outcome.path);
      if (!kind) {
        setMediaError("Yalnızca video (.mp4, .webm), GIF veya fotoğraf seçebilirsin");
        return;
      }
      if (kind === "video" && !canPlayVideo(outcome.path)) {
        setMediaError(unsupportedVideoMessage(outcome.name || outcome.path));
        return;
      }
      if (!isFilePath(outcome.path)) {
        setMediaError("Seçilen dosyanın yolu okunamadı");
        return;
      }

      // Katman seçim anında açılır: büyük MP4 kopyalanırken ekran donmuş gibi
      // görünmez. Electron'da kopya ana süreçte akışla yapılır.
      if (kind === "video") setVideoLoading(true);
      setMediaBusy(true);
      const stored = await importBackgroundPath(outcome.path);
      const playbackPath = stored || outcome.path;

      onBackground({
        kind,
        source: "path",
        url: "",
        path: playbackPath,
        name: outcome.name,
        revision: background.revision + 1,
      });
      setPanelOpen(false);
    } finally {
      setMediaBusy(false);
    }
  };

  const applyUrl = () => {
    setMediaError(null);
    const clean = urlDraft.trim();
    const kind = kindFromUrl(clean);
    if (!kind) {
      setMediaError("Geçerli bir adres gir (https://…/klip.mp4 veya …/foto.jpg)");
      return;
    }
    if (kind === "video" && !canPlayVideo(clean)) {
      setMediaError(unsupportedVideoMessage(clean));
      return;
    }
    onBackground({
      kind,
      source: "url",
      url: clean,
      path: "",
      name: clean.split("/").pop() ?? clean,
      revision: background.revision + 1,
    });
    setUrlDraft("");
    setPanelOpen(false);
  };

  const clearBackground = () => {
    void backgroundStore.clear();
    setMediaUrl(null);
    setVideoLoading(false);
    onBackground({
      kind: "none",
      source: "none",
      url: "",
      path: "",
      name: "",
      revision: background.revision + 1,
    });
    setPanelOpen(false);
  };

  const shortcuts = useMemo(
    () => combinedShortcuts(SHORTCUTS.slice(0, 5), customShortcuts),
    [customShortcuts],
  );
  const styles = backgroundStyles(background);
  const mediaSource =
    background.source === "url"
      ? videoPlaybackSource(background)
      : background.source === "none"
        ? null
        : mediaUrl;

  const blocks: Record<HomeStageItemId, ReactNode> = {
    logo: (
      <div className="flex flex-col items-center gap-4">
        <img
          src={LOGO_INK}
          alt="Cracknostu"
          draggable={false}
          className="h-[74px] w-[74px] object-contain opacity-90 animate-fade"
        />
        <h1
          data-heading
          className="text-center font-medium leading-none tracking-[-0.03em] text-ink/90"
          style={{ fontSize: "calc(26px * var(--cn-heading, 1))" }}
        >
          Cracknostu
        </h1>
      </div>
    ),
    // Konsol yazısı: klasik istem satırı, ince bir imleçle.
    // Telefonda gizlenir: alt gezinti çubuğu ve güvenli alanla çakışmasın.
    console: compact ? null : (
      <div className="flex items-center gap-1.5 rounded-lg bg-surface/55 px-2.5 py-1 font-mono md:flex text-[calc(11px*var(--cn-text))] text-inkmuted/85">
        <span className="text-accent/80">pirate@cracknostu</span>
        <span className="text-inkmuted/60">:~$</span>
        <span className="animate-pulse-soft text-accent">▌</span>
      </div>
    ),
    clock: home.clock ? <Clock /> : null,
    search: home.search ? (
      <form
        className="w-full"
        onSubmit={(event) => {
          event.preventDefault();
          if (!value.trim()) return;
          onNavigate(value);
        }}
      >
        <div
          className={cn(
            "group flex h-[52px] items-center gap-3 rounded-full bg-surface/85 px-5",
            "transition-all duration-150 focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent/25",
          )}
        >
          <Search size={17} strokeWidth={1.5} className="shrink-0 text-inkmuted" />
          <input
            ref={inputRef}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={t("home.searchPlaceholder")}
            aria-label={t("home.searchPlaceholder")}
            spellCheck={false}
            autoComplete="off"
            className="h-full min-w-0 flex-1 select-text bg-transparent text-[calc(14px*var(--cn-text))] font-normal text-ink outline-none placeholder:text-inkmuted/70"
          />
          {value.trim() && (
            <button
              type="submit"
              aria-label="Git"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-accent transition hover:bg-accent/10 active:scale-95"
            >
              <ArrowRight size={16} strokeWidth={1.5} />
            </button>
          )}
          {!value.trim() && hint ? (
            <span className="hidden shrink-0 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted/60 sm:block">
              {hint}
            </span>
          ) : null}
        </div>
      </form>
    ) : null,
    shortcuts:
      home.shortcuts && shortcuts.length > 0 ? (
        /* Telefon: 4 sütunlu kompakt ızgara; masaüstünde serbest sıra. */
        <div
          data-home-shortcuts
          className="grid w-full grid-cols-4 gap-x-3 gap-y-4 md:flex md:flex-wrap md:items-start md:justify-center md:gap-x-9 md:gap-y-5"
        >
          {shortcuts.map((shortcut) => (
            <div key={shortcut.id} className="group relative w-full md:w-[74px]">
              <button
                type="button"
                data-shortcut={shortcut.id}
                onClick={() => onNavigate(shortcut.url)}
                onContextMenu={(event) => {
                  if (!shortcut.custom) return;
                  event.preventDefault();
                  setShortcutMenu({ id: shortcut.id, x: event.clientX, y: event.clientY });
                }}
                title={shortcut.custom ? `${shortcut.label} · sağ tık: düzenle/sil` : shortcut.label}
                className="flex min-h-[58px] w-full flex-col items-center justify-start gap-1.5 rounded-xl py-1 transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-95 md:gap-2"
              >
                <Favicon domain={shortcut.domain} size={26} />
                <span className="max-w-full truncate text-[calc(11.5px*var(--cn-text))] font-medium text-inkmuted transition-colors group-hover:text-ink">
                  {shortcut.label}
                </span>
              </button>
              {shortcut.custom && (
                <button
                  type="button"
                  aria-label={`${shortcut.label} kısayolunu düzenle veya sil`}
                  data-shortcut-menu={shortcut.id}
                  onClick={(event) => {
                    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
                    setShortcutMenu({ id: shortcut.id, x: box.left, y: box.bottom + 4 });
                  }}
                  className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-panel text-inkmuted opacity-0 shadow-soft ring-1 ring-ink/10 transition group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Pencil size={9} strokeWidth={1.8} />
                </button>
              )}
            </div>
          ))}

          {/* Her zaman görünür: yeni özel kısayol */}
          <button
            type="button"
            data-add-shortcut
            aria-label={t("home.addShortcut")}
            title={t("home.addShortcut")}
            onClick={() =>
              setShortcutForm({ mode: "add", label: "", url: "", error: null })
            }
            disabled={!onShortcuts || customShortcuts.length >= MAX_CUSTOM_SHORTCUTS}
            className="flex min-h-[58px] w-full flex-col items-center justify-start gap-1.5 rounded-xl py-1 transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-95 disabled:opacity-40 md:w-[74px] md:gap-2"
          >
            <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-accent/12 text-accent ring-1 ring-accent/25">
              <Plus size={14} strokeWidth={2} />
            </span>
            <span className="max-w-full truncate text-[calc(11.5px*var(--cn-text))] font-medium text-inkmuted transition-colors hover:text-ink">
              {t("home.addShortcut")}
            </span>
          </button>
        </div>
      ) : null,
  };

  return (
    // `isolate`: negatif z-index'li arka plan katmanı yalnızca bu sahnenin
    // içinde kalır, üstteki kabuğun zemininin arkasına düşüp kaybolmaz.
    <div className="relative isolate h-full w-full overflow-hidden" data-home-stage>
      {/*
        Canlı arka plan **en alt katman**: `z-index: 0` + `pointer-events: none`.
        Üstteki araç çubuğu/sekme şeridi kabukta `z-index: 40` ile durur ve bu
        katman `isolate` sayesinde sahnenin dışına taşamaz; böylece arka plan ne
        olursa olsun adres çubuğu ve düğmeler örtülmez.
      */}
      {background.kind !== "none" && mediaSource && (
        <div
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
          style={{ zIndex: 0 }}
          aria-hidden
          data-home-background
          data-layer="background"
        >
          {background.kind === "video" ? (
            <video
              key={mediaSource}
              src={mediaSource}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              // Ekranın ortasına sıkışmış küçük kutu değil: tüm arka planı kaplar.
              className="absolute inset-0 h-full w-full object-cover"
              // Bulanıklık kenarlarda saydamlık bırakmasın diye hafif büyütme.
              style={{ filter: styles.filter, transform: "scale(1.04)" }}
              // İlk kare çözülünce “hazırlanıyor” katmanı kapanır.
              onLoadedData={() => setVideoLoading(false)}
              onCanPlay={() => setVideoLoading(false)}
              // Sessiz video tarayıcı tarafından engellenirse oynatmayı zorla.
              onLoadedMetadata={(event) => {
                void event.currentTarget.play().catch(() => undefined);
              }}
              onError={() => {
                // Donma yok: katman kapanır, net uyarı gösterilir.
                setVideoLoading(false);
                setMediaError(videoFailureMessage(background.name, "decode"));
              }}
            />
          ) : (
            <img
              key={mediaSource}
              src={mediaSource}
              alt=""
              draggable={false}
              className="absolute inset-0 h-full w-full object-cover"
              style={{ filter: styles.filter, transform: "scale(1.04)" }}
            />
          )}
          <div className="absolute inset-0 z-0" style={{ background: styles.overlay }} />
        </div>
      )}

      {/* 🧅 Tor özel penceresi: yeni sekme bilgi kartı + durum çubuğu. */}
      {torWindow && (
        <div
          data-tor-home-card
          role="status"
          className="absolute left-1/2 top-3 z-30 w-[min(560px,92%)] -translate-x-1/2 rounded-2xl border border-violet-300/40 bg-[#2b1745]/92 px-4 py-3 text-left text-[#f4ecff] shadow-lift backdrop-blur-md"
        >
          <div className="flex items-center gap-2">
            <Network size={18} strokeWidth={1.5} aria-hidden />
            <span className="text-[calc(12.5px*var(--cn-text))] font-bold">{t("home.torWindow")}</span>
            <span
              data-tor-home-status={torActive ? "active" : "missing"}
              className={cn(
                "ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[calc(9.5px*var(--cn-text))] font-semibold",
                torActive ? "bg-emerald-400/20 text-emerald-200" : "bg-amber-400/20 text-amber-100",
              )}
            >
              {torActive ? `Tor Ağına Bağlandı${torPort ? ` · ${torPort}` : ""}` : "Tor bulunamadı"}
            </span>
          </div>
          <p className="mt-1.5 text-[calc(10.5px*var(--cn-text))] leading-relaxed text-[#d8c8ef]">
            Bu pencere trafiğinizi Tor ağı üzerinden yönlendirir ve geçmişi kaydetmez.
            Çerezler normal sekmelerden tamamen izole, bellekte tutulur.
          </p>
          {!torActive && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="text-[calc(10px*var(--cn-text))] text-[#c9b3e6]">
                Tor servisi 9050/9150 portlarında bulunamadı. Tor Browser'ı kurup bir kez açın.
              </p>
              <button
                type="button"
                onClick={() => onTorDownload?.()}
                data-tor-home-download
                className="ml-auto inline-flex h-7 items-center gap-1.5 rounded-lg bg-violet-500 px-3 text-[calc(10.5px*var(--cn-text))] font-semibold text-white transition hover:bg-violet-400"
              >
                <Download size={12} strokeWidth={1.5} aria-hidden /> Tor İndir
              </button>
            </div>
          )}
        </div>
      )}

      {/* Panel kapalıyken de uyarı görünür kalsın (donma yok, net mesaj) */}
      {mediaError && !panelOpen && !videoLoading && (
        <div
          data-home-media-error
          role="alert"
          className="absolute bottom-4 left-1/2 z-30 w-[min(440px,90%)] -translate-x-1/2 rounded-xl bg-[#f6e2e2] px-3 py-2 text-center text-[calc(11px*var(--cn-text))] font-medium leading-snug text-[#7a1d24] shadow-soft ring-1 ring-[#7a1d24]/15 animate-fade"
        >
          {mediaError}
        </div>
      )}

      {/* Video hazırlanıyor: cam efektli, ortalanmış durum katmanı */}
      {videoLoading && (
        <VideoBackgroundLoader
          name={background.name}
          note={mediaError}
        />
      )}

      {/* Sahne: öğeler yüzde koordinatlarla serbest yerleşir (arka planın üstü) */}
      <div ref={stageRef} className="absolute inset-0 z-10">
        {HOME_STAGE_ITEMS.map((item) => {
          const block = blocks[item.id];
          if (!block) return null;
          const point = stage[item.id];
          const wide = item.id === "search" || item.id === "shortcuts";

          return (
            <div
              key={item.id}
              data-stage-item={item.id}
              onPointerDown={startDrag(item.id)}
              style={{
                left: `${point.x}%`,
                top: `${point.y}%`,
                transform: "translate(-50%, -50%)",
                width: wide ? "min(var(--cn-home-max, 560px), 84%)" : "auto",
              }}
              className={cn(
                "absolute flex items-center justify-center",
                editing && "cursor-grab rounded-2xl outline outline-1 outline-dashed outline-accent/45",
                dragging === item.id && "cursor-grabbing outline-2 outline-accent",
                editing && "bg-panel/40 backdrop-blur-[2px]",
              )}
            >
              {block}
            </div>
          );
        })}
      </div>

      {/* Sahne araçları — arka planın ve sahnenin üstünde, kabuğun altında */}
      <div className="absolute right-3 top-2 z-20 flex items-center gap-1">
        {editing && (
          <>
            <span className="mr-1 hidden rounded-full bg-panel/85 px-2.5 py-1 text-[calc(10.5px*var(--cn-text))] font-medium text-inkmuted shadow-soft ring-1 ring-ink/10 sm:block">
              {t("home.dragItems")}
            </span>
            <HomeTool
              icon={RotateCcw}
              label={t("home.defaultLayout")}
              disabled={isDefaultStage(stage)}
              onClick={() => onStage(resetStage())}
            />
          </>
        )}
        <HomeTool
          icon={ImagePlus}
          label={t("home.background")}
          active={panelOpen}
          onClick={() => setPanelOpen((open) => !open)}
        />
        <HomeTool
          icon={Move}
          label={editing ? "Yerleşim düzenlemeyi bitir" : "Yerleşimi düzenle (sürükle-bırak)"}
          active={editing}
          onClick={() => setEditing((open) => !open)}
        />
      </div>

      {/* Özel kısayol menüsü (sağ tık / uzun basış) */}
      {shortcutMenu && (
        <>
          <button
            type="button"
            aria-label={t("common.close")}
            tabIndex={-1}
            onClick={() => setShortcutMenu(null)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div
            data-shortcut-context-menu
            role="menu"
            aria-label="Kısayol seçenekleri"
            style={{ left: Math.min(shortcutMenu.x, window.innerWidth - 176), top: shortcutMenu.y }}
            className="fixed z-50 w-[164px] rounded-xl bg-panel p-1 shadow-lift ring-1 ring-ink/10 animate-pop"
          >
            <button
              type="button"
              role="menuitem"
              data-shortcut-edit
              onClick={() => {
                const target = customShortcuts.find((item) => item.id === shortcutMenu.id);
                setShortcutMenu(null);
                if (!target) return;
                setShortcutForm({
                  mode: "edit",
                  id: target.id,
                  label: target.label,
                  url: target.url,
                  error: null,
                });
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[calc(11.5px*var(--cn-text))] font-medium text-ink transition-colors hover:bg-accent/12"
            >
              <Pencil size={12} strokeWidth={1.5} className="text-inkmuted" />
              Düzenle
            </button>
            <button
              type="button"
              role="menuitem"
              data-shortcut-delete
              onClick={() => {
                onShortcuts?.(removeCustomShortcut(customShortcuts, shortcutMenu.id));
                setShortcutMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[calc(11.5px*var(--cn-text))] font-medium text-[#7a1d24] transition-colors hover:bg-[#f6e2e2]"
            >
              <Trash2 size={12} strokeWidth={1.5} />
              Sil
            </button>
          </div>
        </>
      )}

      {/* Kısayol ekleme / düzenleme penceresi */}
      {shortcutForm && (
        <div
          data-shortcut-dialog={shortcutForm.mode}
          role="dialog"
          aria-modal="true"
          aria-label={shortcutForm.mode === "add" ? "Kısayol ekle" : "Kısayolu düzenle"}
          className="absolute inset-x-0 top-1/2 z-50 mx-auto w-[min(360px,calc(100%-24px))] -translate-y-1/2 rounded-2xl bg-panel p-3 shadow-lift ring-1 ring-ink/10 animate-pop"
        >
          <div className="mb-2 flex items-center gap-2">
            <Plus size={13} strokeWidth={1.5} className="text-accent" />
            <span className="text-[calc(12px*var(--cn-text))] font-semibold text-ink">
              {shortcutForm.mode === "add" ? "Kısayol ekle" : "Kısayolu düzenle"}
            </span>
            <button
              type="button"
              aria-label={t("common.close")}
              onClick={() => setShortcutForm(null)}
              className="ml-auto grid h-6 w-6 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
            >
              <X size={11} strokeWidth={1.5} />
            </button>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-[calc(10px*var(--cn-text))] font-medium text-inkmuted">{t("home.siteName")}</span>
            <input
              value={shortcutForm.label}
              onChange={(event) =>
                setShortcutForm({ ...shortcutForm, label: event.target.value.slice(0, MAX_LABEL_LENGTH) })
              }
              placeholder={t("home.siteName")}
              aria-label={t("home.siteName")}
              data-shortcut-label
              spellCheck={false}
              className="h-8 rounded-lg bg-ink/6 px-2 text-[calc(11.5px*var(--cn-text))] text-ink outline-none ring-1 ring-transparent focus:ring-accent/40"
            />
          </label>

          <label className="mt-2 flex flex-col gap-1">
            <span className="text-[calc(10px*var(--cn-text))] font-medium text-inkmuted">{t("home.address")}</span>
            <input
              value={shortcutForm.url}
              onChange={(event) => setShortcutForm({ ...shortcutForm, url: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  (event.currentTarget.form ?? event.currentTarget).blur?.();
                  const save = document.querySelector<HTMLButtonElement>("[data-shortcut-save]");
                  save?.click();
                }
              }}
              placeholder="https://ornek.com"
              aria-label={t("home.address")}
              data-shortcut-url
              spellCheck={false}
              className="h-8 rounded-lg bg-ink/6 px-2 font-mono text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-transparent focus:ring-accent/40"
            />
          </label>

          {shortcutForm.error && (
            <p data-shortcut-error className="mt-1.5 rounded-lg bg-[#f6e2e2] px-2 py-1 text-[calc(10px*var(--cn-text))] text-[#7a1d24]">
              {shortcutForm.error}
            </p>
          )}

          <div className="mt-2.5 flex items-center gap-1.5">
            {shortcutForm.mode === "edit" && (
              <button
                type="button"
                data-shortcut-dialog-delete
                onClick={() => {
                  onShortcuts?.(removeCustomShortcut(customShortcuts, shortcutForm.id ?? ""));
                  setShortcutForm(null);
                }}
                className="grid h-8 w-8 place-items-center rounded-lg bg-ink/6 text-[#7a1d24] transition hover:bg-[#f6e2e2]"
                aria-label={t("common.delete")}
                title="Sil"
              >
                <Trash2 size={12} strokeWidth={1.5} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShortcutForm(null)}
              className="ml-auto rounded-lg px-2.5 py-1.5 text-[calc(11px*var(--cn-text))] font-medium text-inkmuted transition hover:bg-ink/8 hover:text-ink"
            >
              {t("common.cancel")}
            </button>
            <button
              type="button"
              data-shortcut-save
              onClick={() => {
                if (!onShortcuts) return;
                if (shortcutForm.mode === "add") {
                  const result = addCustomShortcut(customShortcuts, shortcutForm.label, shortcutForm.url);
                  if (!result.ok) {
                    setShortcutForm({ ...shortcutForm, error: result.error ?? "Eklenemedi" });
                    return;
                  }
                  onShortcuts(result.list);
                } else {
                  const result = updateCustomShortcut(customShortcuts, shortcutForm.id ?? "", {
                    label: shortcutForm.label,
                    url: shortcutForm.url,
                  });
                  if (!result.ok) {
                    setShortcutForm({ ...shortcutForm, error: result.error ?? "Kaydedilemedi" });
                    return;
                  }
                  onShortcuts(result.list);
                }
                setShortcutForm(null);
              }}
              className="rounded-lg bg-accent px-3 py-1.5 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:brightness-110 active:scale-[0.98]"
            >
              {t("common.save")}
            </button>
          </div>
        </div>
      )}

      {/* Arka plan paneli */}
      {panelOpen && (
        <div
          role="dialog"
          aria-label={t("home.background")}
          data-home-background-panel
          className="absolute right-3 top-12 z-30 w-[302px] rounded-2xl bg-panel p-3 shadow-lift ring-1 ring-ink/10 animate-pop"
        >
          <div className="mb-2 flex items-center gap-2">
            <ImagePlus size={13} strokeWidth={1.5} className="text-accent" />
            <span className="text-[calc(12px*var(--cn-text))] font-semibold text-ink">{t("home.liveBackground")}</span>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              aria-label={t("common.close")}
              className="ml-auto grid h-6 w-6 place-items-center rounded-md text-inkmuted transition hover:bg-ink/8 hover:text-ink"
            >
              <X size={12} strokeWidth={1.5} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void chooseBackgroundFile()}
            disabled={mediaBusy}
            className={cn(
              "flex w-full items-center gap-2 rounded-lg bg-accent/10 px-2.5 py-2 text-left text-[calc(11.5px*var(--cn-text))] font-medium text-accent transition",
              "hover:bg-accent/16",
              mediaBusy && "pointer-events-none opacity-50",
            )}
          >
            {mediaBusy ? (
              <LoaderCircle size={13} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <ImagePlus size={13} strokeWidth={1.5} />
            )}
            {t("home.selectFile")}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept={BACKGROUND_ACCEPT}
            className="hidden"
            data-home-background-file
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void pickFile(file);
              event.target.value = "";
            }}
          />

          <div className="mt-2 flex items-center gap-1.5">
            <input
              value={urlDraft}
              onChange={(event) => setUrlDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyUrl();
                }
              }}
              placeholder="https://…/clip.mp4"
              spellCheck={false}
              aria-label={t("home.backgroundUrl")}
              className="h-8 min-w-0 flex-1 select-text rounded-lg bg-surface/70 px-2 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 placeholder:text-inkmuted/60 focus:ring-accent/40"
            />
            <button
              type="button"
              onClick={applyUrl}
              disabled={!urlDraft.trim()}
              className="h-8 shrink-0 rounded-lg bg-accent px-2.5 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-40"
            >
              {t("home.apply")}
            </button>
          </div>

          <div className="mt-2.5 flex flex-col gap-1.5">
            <label className="flex items-center gap-2">
              <span className="w-[64px] shrink-0 text-[calc(11px*var(--cn-text))] text-inkmuted">{t("home.blur")}</span>
              <input
                type="range"
                min={BLUR_RANGE[0]}
                max={BLUR_RANGE[1]}
                step={1}
                value={background.blur}
                onChange={(event) => onBackground({ blur: clampBlur(Number(event.target.value)) })}
                aria-label={t("home.blurAria")}
                className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-ink/15 accent-[var(--color-accent)]"
              />
              <span className="w-[34px] shrink-0 text-right text-[calc(10.5px*var(--cn-text))] tabular-nums text-inkmuted">
                {clampBlur(background.blur)}px
              </span>
            </label>
            <label className="flex items-center gap-2">
              <span className="w-[64px] shrink-0 text-[calc(11px*var(--cn-text))] text-inkmuted">{t("home.dim")}</span>
              <input
                type="range"
                min={DIM_RANGE[0]}
                max={DIM_RANGE[1]}
                step={0.05}
                value={background.dim}
                onChange={(event) => onBackground({ dim: clampDim(Number(event.target.value)) })}
                aria-label={t("home.dimAria")}
                className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-ink/15 accent-[var(--color-accent)]"
              />
              <span className="w-[34px] shrink-0 text-right text-[calc(10.5px*var(--cn-text))] tabular-nums text-inkmuted">
                {Math.round(background.dim * 100)}%
              </span>
            </label>
          </div>

          {background.kind !== "none" && (
            <div className="mt-2 flex items-center gap-2 rounded-lg bg-ink/5 px-2 py-1.5">
              <span className="min-w-0 flex-1 truncate text-[calc(10.5px*var(--cn-text))] text-inkmuted">
                {background.kind === "video" ? t("home.video") : t("home.image")} ·{" "}
                {background.source === "path"
                  ? t("home.fromFile")
                  : background.source === "local"
                    ? t("home.localStored")
                    : t("home.fromLink")}{" "}
                ·{" "}
                {background.name || t("home.unnamed")}
              </span>
              <button
                type="button"
                onClick={clearBackground}
                aria-label={t("home.removeBackground")}
                title={t("home.removeBackground")}
                className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-inkmuted/70 transition hover:bg-ink/10 hover:text-ink"
              >
                <Trash2 size={12} strokeWidth={1.5} />
              </button>
            </div>
          )}

          {mediaError && (
            <p className="mt-2 rounded-lg bg-[#f6e2e2] px-2 py-1.5 text-[calc(10.5px*var(--cn-text))] text-[#7a1d24]">
              {mediaError}
            </p>
          )}

          <p className="mt-2 text-[calc(10px*var(--cn-text))] leading-snug text-inkmuted/60">
            {t("home.videoNote")}
          </p>
        </div>
      )}
    </div>
  );
}

function HomeTool({
  icon: Icon,
  label,
  onClick,
  active = false,
  disabled = false,
}: {
  icon: typeof Move;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-lg transition-colors active:scale-95",
        active ? "bg-accent/15 text-accent" : "text-inkmuted hover:bg-ink/8 hover:text-ink",
        disabled && "pointer-events-none opacity-30",
      )}
    >
      <Icon size={15} strokeWidth={1.5} />
    </button>
  );
}
