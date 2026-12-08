import { useEffect, useState } from "react";

import { dateFormatter } from "../lib/utils";
import { cn } from "../lib/utils";

/**
 * Araç çubuğunun içindeki tarih etiketi.
 *
 * Daha önce tarih, ana sayfadaki yüzen saatin altında **pencerenin en üst
 * ortasında** duruyordu ve sistem pencere başlığıyla (`Cracknostu`) üst üste
 * biniyordu. Tarih artık yüzen saatin parçası değil: araç çubuğunun sağında,
 * diğer düğmelerle aynı hizada, tek satırlık sessiz bir etiket.
 *
 * Gün değiştiğinde kendiliğinden güncellenir; dakikada bir yeniden hesaplanır
 * (saniyelik zamanlayıcı yok, gereksiz yeniden çizim yok).
 */
export function ToolbarDate({ className }: { className?: string }) {
  const [label, setLabel] = useState(() => dateFormatter.format(new Date()));

  useEffect(() => {
    const tick = () => setLabel(dateFormatter.format(new Date()));
    const timer = window.setInterval(tick, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <span
      data-toolbar-date
      title={label}
      className={cn(
        "hidden shrink-0 select-none whitespace-nowrap rounded-md px-1.5 py-0.5",
        "text-[calc(10.5px*var(--cn-text))] font-medium tabular-nums text-inkmuted/70",
        // Dar pencerede yer kalmaz: yalnızca geniş düzenlerde görünür.
        "lg:inline-flex",
        className,
      )}
    >
      {label}
    </span>
  );
}
