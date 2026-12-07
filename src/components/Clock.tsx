import { useEffect, useState } from "react";
import { dateFormatter, twoDigits } from "../lib/utils";

export function Clock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const hours = twoDigits(now.getHours());
  const minutes = twoDigits(now.getMinutes());
  const seconds = twoDigits(now.getSeconds());

  return (
    <div className="flex flex-col items-center">
      <div className="flex items-baseline gap-2 tabular-nums">
        <span className="text-[52px] font-extralight leading-none tracking-[-0.05em] text-ink">
          {hours}
          <span className="mx-[1px] animate-pulse text-accent/70">:</span>
          {minutes}
        </span>
        <span className="mb-2.5 text-[12px] font-medium leading-none text-inkmuted/60 tabular-nums">
          {seconds}
        </span>
      </div>
      <p className="mt-2.5 text-[12.5px] font-medium text-inkmuted">{dateFormatter.format(now)}</p>
    </div>
  );
}
