import { ArrowRight, ImagePlus, LoaderCircle, Move, RotateCcw, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SHORTCUTS } from "../data/shortcuts";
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
import { isDesktopShell, pickBackgroundPath, playbackUrlForPath } from "../lib/desktopMedia";
import {
  isVideoKind,
  isVideoSupported,
  unsupportedVideoMessage,
  videoFailureMessage,
  VIDEO_LOAD_TIMEOUT,
} from "../lib/videoBackground";
import { hintFor, type SearchEngineId } from "../lib/smartUrl";
import { cn } from "../lib/utils";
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
 *    aynı oranda kalır. “Varsayılan Konuma Sıfırla” tek tıkla geri alır.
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
}: HomePageProps) {
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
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
    if (!videoLoading) return;
    const timer = window.setTimeout(() => {
      setMediaError((previous) => previous ?? videoFailureMessage(background.name, "timeout"));
      setVideoLoading(false);
    }, VIDEO_LOAD_TIMEOUT);
    return () => window.clearTimeout(timer);
  }, [videoLoading, background.name]);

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

      onBackground({
        kind,
        source: "path",
        url: "",
        path: outcome.path,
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

  const shortcuts = useMemo(() => SHORTCUTS.slice(0, 5), []);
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
            placeholder="Ara veya bir adres yaz"
            aria-label="Ara veya adres yaz"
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
            <button
              key={shortcut.id}
              type="button"
              onClick={() => onNavigate(shortcut.url)}
              title={shortcut.label}
              className="group flex min-h-[58px] w-full flex-col items-center justify-start gap-1.5 rounded-xl py-1 transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-95 md:w-[74px] md:gap-2"
            >
              <Favicon domain={shortcut.domain} size={26} />
              <span className="max-w-full truncate text-[calc(11.5px*var(--cn-text))] font-medium text-inkmuted transition-colors group-hover:text-ink">
                {shortcut.label}
              </span>
            </button>
          ))}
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
              Öğeleri fareyle taşı
            </span>
            <HomeTool
              icon={RotateCcw}
              label="Varsayılan Konuma Sıfırla"
              disabled={isDefaultStage(stage)}
              onClick={() => onStage(resetStage())}
            />
          </>
        )}
        <HomeTool
          icon={ImagePlus}
          label="Arka plan seç (video, GIF, fotoğraf)"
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

      {/* Arka plan paneli */}
      {panelOpen && (
        <div
          role="dialog"
          aria-label="Ana sayfa arka planı"
          data-home-background-panel
          className="absolute right-3 top-12 z-30 w-[302px] rounded-2xl bg-panel p-3 shadow-lift ring-1 ring-ink/10 animate-pop"
        >
          <div className="mb-2 flex items-center gap-2">
            <ImagePlus size={13} strokeWidth={1.5} className="text-accent" />
            <span className="text-[calc(12px*var(--cn-text))] font-semibold text-ink">Canlı arka plan</span>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              aria-label="Arka plan panelini kapat"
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
            Bilgisayardan video / GIF / fotoğraf seç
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
              placeholder="https://…/klip.mp4"
              spellCheck={false}
              aria-label="Arka plan adresi"
              className="h-8 min-w-0 flex-1 select-text rounded-lg bg-surface/70 px-2 text-[calc(11px*var(--cn-text))] text-ink outline-none ring-1 ring-ink/10 placeholder:text-inkmuted/60 focus:ring-accent/40"
            />
            <button
              type="button"
              onClick={applyUrl}
              disabled={!urlDraft.trim()}
              className="h-8 shrink-0 rounded-lg bg-accent px-2.5 text-[calc(11px*var(--cn-text))] font-semibold text-surface transition hover:bg-accent/90 disabled:pointer-events-none disabled:opacity-40"
            >
              Uygula
            </button>
          </div>

          <div className="mt-2.5 flex flex-col gap-1.5">
            <label className="flex items-center gap-2">
              <span className="w-[64px] shrink-0 text-[calc(11px*var(--cn-text))] text-inkmuted">Bulanıklık</span>
              <input
                type="range"
                min={BLUR_RANGE[0]}
                max={BLUR_RANGE[1]}
                step={1}
                value={background.blur}
                onChange={(event) => onBackground({ blur: clampBlur(Number(event.target.value)) })}
                aria-label="Arka plan bulanıklığı"
                className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-ink/15 accent-[var(--color-accent)]"
              />
              <span className="w-[34px] shrink-0 text-right text-[calc(10.5px*var(--cn-text))] tabular-nums text-inkmuted">
                {clampBlur(background.blur)}px
              </span>
            </label>
            <label className="flex items-center gap-2">
              <span className="w-[64px] shrink-0 text-[calc(11px*var(--cn-text))] text-inkmuted">Karartma</span>
              <input
                type="range"
                min={DIM_RANGE[0]}
                max={DIM_RANGE[1]}
                step={0.05}
                value={background.dim}
                onChange={(event) => onBackground({ dim: clampDim(Number(event.target.value)) })}
                aria-label="Arka plan karartması"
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
                {background.kind === "video" ? "Video" : "Görsel"} ·{" "}
                {background.source === "path"
                  ? "dosyadan"
                  : background.source === "local"
                    ? "bu cihazda saklı"
                    : "bağlantıdan"}{" "}
                ·{" "}
                {background.name || "adsız"}
              </span>
              <button
                type="button"
                onClick={clearBackground}
                aria-label="Arka planı kaldır"
                title="Arka planı kaldır"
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
            Video sessiz ve döngüde oynar. Masaüstünde dosya kopyalanmaz, yalnızca yolu saklanır ve
            diskten oynatılır (base64 yok). Tarayıcı önizlemesinde dosya bu cihazda (IndexedDB)
            ham blob olarak durur. Uygulama kapanıp açıldığında arka plan ve öğe konumları geri
            gelir.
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
