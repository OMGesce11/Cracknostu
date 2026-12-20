/** Build an explicit, one-way open request to the web app. No browsing data is returned. */
export function webAppUrl(target) {
  if (typeof target !== "string" || target.length > 4096 || /[\u0000-\u001f\u007f]/.test(target)) throw new TypeError("Geçersiz adres");
  const url = new URL(target);
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) throw new TypeError("Yalnızca HTTP(S) adresleri desteklenir");
  const app = new URL("./app/", import.meta.url);
  app.hash = new URLSearchParams({ open: url.href }).toString();
  return app.href;
}
/** Must be called from a user gesture; popups can still be blocked by the browser. */
export function openWebApp(target) {
  return window.open(webAppUrl(target), "_blank", "noopener,noreferrer");
}
