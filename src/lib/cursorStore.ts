import bundled from "../data/cursor-store.json";
import { useSyncExternalStore } from "react";

export { CURSOR_ROLES, CURSOR_ROLE_LABELS, normalizeCursorRoles, validCursorData } from "./cursorRoles";
export type { CursorRole, CursorRoles, CursorAnimations } from "./cursorRoles";
import { normalizeCursorRoles, type CursorRoles } from "./cursorRoles";
export type CursorPackage = { id: string; name: string; category: string; roles: CursorRoles; author?: string; previewUrl?: string; downloadUrl?: string };
export function validPublicUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && !/^(?:localhost|.*\.localhost|.*\.local|\[.*\]|[\d.]+)$/i.test(url.hostname); } catch { return false; }
}
export function validateCatalog(value: unknown): CursorPackage[] {
  const list = Array.isArray(value) ? value : value && typeof value === "object" && (value as { version?: unknown }).version === 1 ? (value as { packages?: unknown }).packages : null;
  if (!Array.isArray(list)) return [];
  const result: CursorPackage[] = [], seen = new Set<string>();
  for (const item of list.slice(0, 500)) {
    if (!item || typeof item !== "object") continue;
    const p = item as Record<string, unknown>;
    if (typeof p.id !== "string" || !/^[a-z0-9-]{1,64}$/i.test(p.id) || seen.has(p.id) || typeof p.name !== "string" || !p.name.trim() || p.name.length > 80 || typeof p.category !== "string" || !p.category.trim() || p.category.length > 80) continue;
    const roles = normalizeCursorRoles(p.roles);
    const downloadUrl = p.downloadUrl ?? p.download_url;
    const previewUrl = p.previewUrl ?? p.preview_url;
    const remote = validPublicUrl(downloadUrl) && /\.(zip|ani|cur|png)$/i.test(new URL(downloadUrl).pathname) && validPublicUrl(previewUrl);
    if (Object.keys(roles).length < 2 && !remote) continue;
    const author = typeof p.author === "string" ? p.author.slice(0, 80) : undefined;
    seen.add(p.id); result.push({ id: p.id, name: p.name, category: p.category, roles, ...(remote ? { author, downloadUrl: downloadUrl as string, previewUrl: previewUrl as string } : {}) });
  }
  return result;
}
const CATALOG_URL = "https://raw.githubusercontent.com/OMGesce11/Cracknostu-Cursors/main/cursors/store.json";
let catalog = validateCatalog(bundled);
const listeners = new Set<() => void>(); let started = false;
export function useCursorCatalog(): CursorPackage[] { return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => catalog, () => catalog); }
/** Background refresh uses a bounded, fixed GitHub URL and never replaces the offline catalog with invalid data. */
export function refreshCursorCatalog(): void {
  if (started || typeof fetch !== "function") return; started = true;
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 10_000);
  void (async () => {
    try {
      const response = await fetch(CATALOG_URL, { signal: controller.signal, redirect: "error", credentials: "omit", cache: "no-cache" });
      if (!response.ok || !response.body) return;
      const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
      while (true) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > 3_000_000) { await reader.cancel(); return; } chunks.push(value); }
      const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      const next = validateCatalog(JSON.parse(new TextDecoder().decode(bytes))); if (!next.length) return;
      const builtins = validateCatalog(bundled), ids = new Set(builtins.map((item) => item.id));
      catalog = [...builtins, ...next.filter((item) => !ids.has(item.id))]; for (const listener of listeners) listener();
    } catch { /* offline catalog remains available */ } finally { clearTimeout(timer); }
  })();
}
