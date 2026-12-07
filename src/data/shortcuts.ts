export type Shortcut = {
  id: string;
  label: string;
  url: string;
  /** Favicon kaynağı için alan adı. */
  domain: string;
};

/** Ana sayfadaki sade kısayollar — gerçek logo, kutu yok. */
export const SHORTCUTS: Shortcut[] = [
  { id: "youtube", label: "YouTube", url: "https://www.youtube.com", domain: "youtube.com" },
  { id: "github", label: "GitHub", url: "https://github.com", domain: "github.com" },
  { id: "x", label: "X", url: "https://x.com", domain: "x.com" },
  { id: "wikipedia", label: "Wikipedia", url: "https://tr.wikipedia.org", domain: "wikipedia.org" },
  { id: "gmail", label: "Gmail", url: "https://mail.google.com", domain: "gmail.com" },
];
