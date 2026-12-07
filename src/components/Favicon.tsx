import { useState } from "react";
import { BRAND_MARKS } from "../data/brandIcons";
import { cn, hostOf } from "../lib/utils";

const BRAND_BY_DOMAIN: Record<string, string> = {
  "youtube.com": "youtube",
  "youtu.be": "youtube",
  "github.com": "github",
  "x.com": "x",
  "twitter.com": "x",
  "wikipedia.org": "wikipedia",
  "google.com": "google",
  "mail.google.com": "gmail",
  "gmail.com": "gmail",
};

function brandFor(host: string): string | null {
  if (!host) return null;
  if (BRAND_BY_DOMAIN[host]) return BRAND_BY_DOMAIN[host];
  const parts = host.split(".");
  for (let index = 1; index < parts.length; index += 1) {
    const tail = parts.slice(index).join(".");
    if (BRAND_BY_DOMAIN[tail]) return BRAND_BY_DOMAIN[tail];
  }
  return null;
}

type FaviconProps = {
  url?: string | null;
  /** Doğrudan alan adı (url yoksa). */
  domain?: string;
  size?: number;
  className?: string;
  /** Yüklenemezse ilk harfi göster. */
  rounded?: boolean;
};

/**
 * Sitenin gerçek favicon'u.
 *
 * Önce Google favicon servisi denenir (yüksek çözünürlük). Ağ yoksa ya da
 * site favicon sunmuyorsa markanın kendi vektör logosu, o da yoksa sade bir
 * harf işareti gösterilir. Hiçbir durumda arkasına kutu çizilmez.
 */
export function Favicon({ url, domain, size = 20, className, rounded = true }: FaviconProps) {
  const host = (domain ?? hostOf(url ?? "")).replace(/^www\./, "");
  const [mode, setMode] = useState<"remote" | "fallback">("remote");
  const brandKey = brandFor(host);
  const brand = brandKey ? BRAND_MARKS[brandKey] : null;

  // Alan adı değişince yeniden uzak görsele dön.
  const [lastHost, setLastHost] = useState(host);
  if (host !== lastHost) {
    setLastHost(host);
    setMode("remote");
  }

  const style = { width: size, height: size };

  if (host && mode === "remote") {
    return (
      <img
        src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`}
        alt=""
        aria-hidden
        draggable={false}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setMode("fallback")}
        className={cn("shrink-0 object-contain", rounded && "rounded-[3px]", className)}
        style={style}
      />
    );
  }

  if (brand) {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className={cn("shrink-0", className)}
        style={style}
        fill={brand.color}
      >
        <path d={brand.path} />
      </svg>
    );
  }

  // Son çare: kutu çizmeden sade bir harf işareti.
  const letter = (host || "?").charAt(0).toUpperCase();
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center font-medium text-inkmuted", className)}
      style={{ ...style, fontSize: Math.round(size * 0.78) }}
    >
      {letter}
    </span>
  );
}
