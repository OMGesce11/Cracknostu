import { Puzzle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  crxInitial,
  isCrxRuntime,
  listCrxExtensions,
  onCrxChanged,
  clickCrxExtension,
  pinnedCrxExtensions,
  type CrxExtension,
} from "../lib/crx";
import { cn } from "../lib/utils";

/**
 * Araç çubuğundaki sabitlenmiş uzantı simgeleri.
 *
 * Araç çubuğunun sağ tarafında, yapboz (🧩) düğmesinin **hemen solunda** durur.
 * Tıklama Chrome sırasını izler: kendi açılır penceresi (`default_popup`),
 * sağdaki **canlı yan panel** (`side_panel.default_path`) veya
 * `browserAction.onClicked` (uzantı kendi sekmesini açar).
 * Liste `crx-changed` olayı ve panel açılışında tazelenir.
 */
export function PinnedExtensions({ refreshKey = 0 }: { refreshKey?: number }) {
  const [list, setList] = useState<CrxExtension[]>([]);
  const [opening, setOpening] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const load = () => {
      void listCrxExtensions().then((value) => {
        if (mounted.current) setList(value);
      });
    };
    load();
    const off = onCrxChanged(load);
    return () => {
      mounted.current = false;
      off();
    };
  }, []);

  useEffect(() => {
    if (!isCrxRuntime()) return;
    void listCrxExtensions().then((value) => {
      if (mounted.current) setList(value);
    });
  }, [refreshKey]);

  const pinned = pinnedCrxExtensions(list);
  if (pinned.length === 0) return null;

  return (
    <div data-pinned-extensions className="flex max-w-[min(24vw,220px)] shrink items-center gap-0.5 overflow-x-auto">
      {pinned.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={(event) => {
            setOpening(item.id);
            // Popup ikonun **hemen altında** açılsın: dikdörtgen ana sürece gider.
            const rect = event.currentTarget.getBoundingClientRect();
            void clickCrxExtension(item.id, {
              x: rect.left,
              y: rect.top,
              width: rect.width,
              height: rect.height,
            }).finally(() => setOpening(null));
          }}
          title={item.name}
          aria-label={`${item.name} uzantısını aç`}
          data-pinned-extension={item.id}
          className={cn(
            "relative grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[calc(10.5px*var(--cn-text))] font-bold",
            "text-accent transition-colors hover:bg-accent/10 active:scale-95",
            !item.hasPopup && !item.hasSidePanel && "opacity-60",
            opening === item.id && "bg-accent/15",
          )}
        >
          {item.icon ? (
            <img src={item.icon} alt="" className="h-5 w-5 object-contain" />
          ) : item.hasPopup || item.hasSidePanel ? (
            crxInitial(item.name)
          ) : (
            <Puzzle size={13} strokeWidth={1.5} />
          )}
          {item.badgeText && <span data-extension-badge className="pointer-events-none absolute bottom-0 right-0 max-w-full truncate rounded px-0.5 text-[8px] font-bold leading-3 text-white" style={{ backgroundColor: item.badgeColor || "#1f5ea8" }}>{item.badgeText}</span>}
        </button>
      ))}
      <span className="mx-0.5 h-4 w-px bg-ink/10" aria-hidden />
    </div>
  );
}
