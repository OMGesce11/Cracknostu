/**
 * Same-device, one-way handoff. Custom schemes are not authenticated:
 * the UI must ask the user before performing the action, and no private
 * browser state may be returned to the calling application.
 */
export function parseIntegrationUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 8192 || /[\u0000-\u001f\u007f]/.test(raw)) return null;
  try {
    const link = new URL(raw);
    if (link.protocol !== "cracknostu-api:" || link.hostname !== "open" || link.username || link.password || link.port || (link.pathname !== "" && link.pathname !== "/") || link.hash) return null;
    const entries = [...link.searchParams.entries()];
    if (entries.length !== 1 || entries[0][0] !== "url" || entries[0][1].length > 4096) return null;
    const rawTarget = entries[0][1];
    if (/[\u0000-\u001f\u007f]/.test(rawTarget)) return null;
    const target = new URL(rawTarget);
    if (!['http:', 'https:'].includes(target.protocol) || !target.hostname || target.username || target.password) return null;
    return target.href;
  } catch { return null; }
}

/** Listen before reading the cold-start URL, avoiding a startup delivery race. */
export async function listenForIntegration(
  api: { getCurrent: () => Promise<string[] | null>; onOpenUrl: (callback: (urls: string[]) => void) => Promise<() => void> },
  receive: (url: string) => void,
  isCancelled: () => boolean,
): Promise<() => void> {
  let bootstrapping = true;
  const seen = new Set<string>();
  const handle = (values: string[]) => {
    if (isCancelled() || !Array.isArray(values)) return;
    for (const raw of values.slice(0, 5)) {
      const url = parseIntegrationUrl(raw);
      if (!url || (bootstrapping && seen.has(url))) continue;
      if (bootstrapping) seen.add(url);
      receive(url);
    }
  };
  const dispose = await api.onOpenUrl(handle);
  if (isCancelled()) { dispose(); return () => {}; }
  try { const current = await api.getCurrent(); if (current) handle(current); }
  catch (error) { dispose(); throw error; }
  finally { bootstrapping = false; seen.clear(); }
  return dispose;
}

/** One-way URL handoff for the published web app; confirmation stays in the UI. */
export function parseWebIntegrationHash(hash: string): string | null {
  if (typeof hash !== "string" || hash.length > 8192 || !hash.startsWith("#")) return null;
  const params = new URLSearchParams(hash.slice(1));
  const entries = [...params.entries()];
  if (entries.length !== 1 || entries[0][0] !== "open") return null;
  return parseIntegrationUrl(`cracknostu-api://open?url=${encodeURIComponent(entries[0][1])}`);
}
