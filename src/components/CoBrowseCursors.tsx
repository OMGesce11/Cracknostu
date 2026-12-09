import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";
import type { Cursor } from "../lib/coBrowse";
import { cn } from "../lib/utils";
import type { RemoteStream } from "../hooks/useCoBrowse";

type CoBrowseCursorsProps = {
  cursors: Record<string, Cursor>;
  /** Kendi imlecimiz gösterilmez. */
  selfId: string;
};

/**
 * Diğer katılımcıların **canlı imleçleri** (kabuk katmanı).
 *
 * Açık bir sayfa varken alt webview arayüzün üstünde çizildiği için imleçler
 * ayrıca sayfanın içine de gönderilir (`co_cursor_push`). Bu katman ana
 * sayfa/kasa/ayarlar gibi kabuk görünümlerinde çalışır.
 *
 * `pointer-events-none`: hiçbir tıklamayı engellemez, `z-30` ile araç
 * çubuğunun (z-40) altında kalır.
 */
export function CoBrowseCursors({ cursors, selfId }: CoBrowseCursorsProps) {
  const list = Object.values(cursors).filter((cursor) => cursor.id !== selfId);

  return (
    <div
      data-cobrowse-cursors
      aria-hidden
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden"
    >
      {list.map((cursor) => (
        <div
          key={cursor.id}
          data-cursor={cursor.id}
          className="absolute flex items-start gap-0.5 transition-transform duration-[40ms] ease-linear"
          style={{
            left: `${cursor.x * 100}%`,
            top: `${cursor.y * 100}%`,
            transform: "translate3d(-1px, -1px, 0)",
          }}
        >
          <svg width="15" height="21" viewBox="0 0 16 22" className="shrink-0 drop-shadow">
            <path
              d="M1 1 L1 18 L5.2 13.9 L8.2 20.4 L11.2 19 L8.2 12.6 L14 12.6 Z"
              fill={cursor.color}
              stroke="#fff"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
          <span
            className="mt-3 -ml-0.5 max-w-[160px] truncate rounded-full px-1.5 py-0.5 text-[calc(9.5px*var(--cn-text))] font-semibold text-white shadow-soft"
            style={{ background: cursor.color }}
          >
            {cursor.name}
          </span>
        </div>
      ))}
    </div>
  );
}

type RemoteAudioProps = { peer: string; stream: MediaStream };

/** Uzak mikrofon akışını çalar (görünmez). */
function RemoteAudio({ peer, stream }: RemoteAudioProps) {
  const ref = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.srcObject = stream;
    void element.play().catch(() => undefined);
    return () => {
      element.srcObject = null;
    };
  }, [stream]);

  return <audio ref={ref} data-remote-audio={peer} autoPlay playsInline className="hidden" />;
}

type CoBrowseMediaProps = {
  streams: RemoteStream[];
  /** Ekran paylaşan katılımcının adı (gösterim için). */
  names?: Record<string, string>;
};

/**
 * Ortak oturum medyası: uzak mikrofonlar ve **canlı ekran paylaşımı**.
 *
 * Ekran akışı sağ altta yüzen bir pencerede gösterilir; tam ekrana
 * genişletilebilir. Ses akışları görünmez `<audio>` öğeleriyle çalar.
 */
export function CoBrowseMedia({ streams, names = {} }: CoBrowseMediaProps) {
  const [expanded, setExpanded] = useState(false);
  const screenRef = useRef<HTMLVideoElement>(null);

  const screen = streams.find((item) => item.kind === "screen");
  const voices = streams.filter((item) => item.kind === "voice");

  useEffect(() => {
    const element = screenRef.current;
    if (!element || !screen) return;
    element.srcObject = screen.stream;
    void element.play().catch(() => undefined);
    return () => {
      element.srcObject = null;
    };
  }, [screen]);

  return (
    <>
      {voices.map((item) => (
        <RemoteAudio key={`${item.peer}-${item.kind}`} peer={item.peer} stream={item.stream} />
      ))}

      {screen && (
        <div
          data-cobrowse-screen
          className={cn(
            "fixed z-50 overflow-hidden rounded-xl bg-[#090c12] shadow-lift ring-1 ring-ink/20",
            expanded
              ? "inset-3"
              : "bottom-4 right-4 h-[240px] w-[380px] max-w-[70vw] max-h-[45vh]",
          )}
        >
          <video
            ref={screenRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full bg-black object-contain"
          />
          <div className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[calc(9.5px*var(--cn-text))] font-semibold text-white backdrop-blur">
            <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-[#d9534f]" aria-hidden />
            {names[screen.peer] ?? "Katılımcı"} · canlı ekran
          </div>
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            aria-label={expanded ? "Ekranı küçült" : "Ekranı büyüt"}
            className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-md bg-black/55 text-white backdrop-blur transition hover:bg-black/70"
          >
            {expanded ? (
              <Minimize2 size={11} strokeWidth={1.5} />
            ) : (
              <Maximize2 size={11} strokeWidth={1.5} />
            )}
          </button>
        </div>
      )}
    </>
  );
}

type CoBrowseStageProps = {
  /** Konuk tarafında: oda sahibinin son karesi (JPEG data URL). */
  frame: string | null;
  /** Oda sahibinin adı (etiket). */
  name?: string;
  /** Kapatma düğmesi (doğrudan bağlantıyı kapatır). */
  onClose?: () => void;
};

/**
 * **Canlı sekme görüntüsü** (konuk tarafı).
 *
 * Oda sahibinin aktif sekmesi `capturePage()` ile kare kare yakalanır ve
 * WebRTC veri kanalından JPEG olarak gelir; burada `<img>` olarak gösterilir.
 *
 * `getDisplayMedia`/ekran izni **gerekmez** — ekransız sanal makinelerde de
 * çalışır. Sağ altta yüzer, büyütülüp küçültülebilir.
 */
export function CoBrowseStage({ frame, name = "Oda sahibi", onClose }: CoBrowseStageProps) {
  const [expanded, setExpanded] = useState(false);
  if (!frame) return null;

  return (
    <div
      data-cobrowse-stage
      className={cn(
        "pointer-events-auto fixed z-40 overflow-hidden rounded-xl bg-black/80 shadow-lift ring-1 ring-white/15 animate-pop",
        expanded ? "inset-4" : "bottom-3 right-3 w-[min(420px,42vw)]",
      )}
    >
      <img
        src={frame}
        alt={`${name} · canlı sekme`}
        data-cobrowse-stage-frame
        className={cn("w-full object-contain", expanded ? "h-[calc(100%-22px)]" : "")}
      />
      <div className="flex items-center gap-1.5 bg-black/60 px-2 py-1 text-[calc(9.5px*var(--cn-text))] font-semibold text-white/90">
        <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-[#d9534f]" aria-hidden />
        {name} · canlı sekme
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-label={expanded ? "Görüntüyü küçült" : "Görüntüyü büyüt"}
          className="ml-auto grid h-5 w-5 place-items-center rounded bg-white/10 transition hover:bg-white/20"
        >
          {expanded ? <Minimize2 size={10} strokeWidth={1.5} /> : <Maximize2 size={10} strokeWidth={1.5} />}
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Canlı görüntüyü kapat"
            className="grid h-5 w-5 place-items-center rounded bg-white/10 transition hover:bg-white/20"
          >
            <X size={10} strokeWidth={1.5} />
          </button>
        )}
      </div>
    </div>
  );
}
