import ipaddr from "../../site/app/ipaddr.js";

// Deploy on a separate HTTPS Pages project. Both settings are required:
// PREVIEW_ORIGIN = the exact origin of that project
// PREVIEW_ALLOWED_HOSTS = comma-separated exact public hostnames controlled or trusted by the operator.
// Do not add private-network bindings to this project. The allowlist limits DNS
// rebinding exposure; arbitrary DNS names cannot be safely pinned by Workers fetch.
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 10000;
const RESERVED = /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid|onion)$/i;
const ERROR_HEADERS = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};
const error = (message, status = 400) => new Response(message, { status, headers: ERROR_HEADERS });

function parseOrigin(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password && u.pathname === "/" && !u.search && !u.hash ? u.origin : null;
  } catch { return null; }
}
function hostIsAllowed(url, allowed, ownOrigin) {
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password &&
    (!url.port || (url.protocol === "http:" && url.port === "80") || (url.protocol === "https:" && url.port === "443")) &&
    host.includes(".") && !RESERVED.test(host) && !host.startsWith("[") && !/^\d+(?:\.\d+){3}$/.test(host) &&
    url.origin !== ownOrigin && allowed.has(host);
}
async function assertPublicDns(hostname, signal) {
  const answers = await Promise.all(["A", "AAAA"].map(async (type) => {
    const resolver = new URL("https://cloudflare-dns.com/dns-query");
    resolver.searchParams.set("name", hostname); resolver.searchParams.set("type", type);
    const response = await fetch(resolver.href, { headers: { accept: "application/dns-json" }, signal, redirect: "error" });
    if (!response.ok) throw new Error("dns");
    const json = await response.json();
    if (json.Status !== 0) throw new Error("dns");
    return (Array.isArray(json.Answer) ? json.Answer : []).filter((answer) => answer.type === 1 || answer.type === 28).map((answer) => answer.data);
  }));
  const addresses = answers.flat();
  if (!addresses.length || addresses.some((address) => {
    try { return ipaddr.process(String(address)).range() !== "unicast"; } catch { return true; }
  })) throw new Error("dns");
}

function escapeAttribute(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
const ROUTER = `<script>(function(){document.addEventListener('click',function(e){if(!e.isTrusted||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;var a=e.target instanceof Element&&e.target.closest('a[href]');if(!a||a.hasAttribute('download')||(a.target&&a.target!=='_self'))return;try{var u=new URL(a.getAttribute('href'),document.baseURI);if(!/^https?:$/.test(u.protocol)||u.username||u.password)return;e.preventDefault();window.parent.postMessage({type:'cn-preview:navigate',url:u.href},'*')}catch(_){}},true)})()</script>`;

async function readLimited(body) {
  if (!body) return new Uint8Array();
  const reader = body.getReader(), chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error("size"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const data = new Uint8Array(size); let offset = 0;
  for (const part of chunks) { data.set(part, offset); offset += part.byteLength; }
  return data;
}

export async function onRequestGet({ request, env = {} }) {
  const ownOrigin = parseOrigin(env.PREVIEW_ORIGIN);
  const allowed = new Set(String(env.PREVIEW_ALLOWED_HOSTS || "").split(",").map((x) => x.trim().toLowerCase().replace(/\.$/, "")).filter(Boolean));
  if (!ownOrigin || new URL(request.url).origin !== ownOrigin || !allowed.size) return error("Önizleme servisi ayrı bir HTTPS kökeninde henüz yapılandırılmadı.", 503);
  const raw = new URL(request.url).searchParams.get("url");
  if (!raw || raw.length > 4096 || /[\u0000-\u001f\u007f]/.test(raw)) return error("Geçersiz adres.");
  let target;
  try { target = new URL(raw); } catch { return error("Geçersiz adres."); }
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let response;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!hostIsAllowed(target, allowed, ownOrigin)) return error("Bu adres önizleme için izinli değil.", 403);
      await assertPublicDns(target.hostname, controller.signal);
      response = await fetch(target.href, { method: "GET", redirect: "manual", signal: controller.signal, headers: { accept: "text/html" } });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || hop === MAX_REDIRECTS) return error("Yönlendirme sınırı aşıldı.", 502);
      target = new URL(location, target);
    }
    if (!response?.ok) return error(`Hedef sayfa yüklenemedi (HTTP ${response?.status || 0}).`, 502);
    if (!/^text\/html(?:\s*;|\s*$)/i.test(response.headers.get("content-type") || "")) return error("Yalnız HTML sayfaları önizlenebilir.", 415);
    if (Number(response.headers.get("content-length")) > MAX_BYTES) return error("Sayfa çok büyük.", 413);
    const data = await readLimited(response.body);
    // Start with a new header set: never forward Set-Cookie, CSP, XFO, Location,
    // authentication headers or cache controls from the upstream response.
    const html = new Response(data, { headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "sandbox allow-scripts allow-forms allow-popups",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    } });
    const base = `<base href="${escapeAttribute(target.href)}">`;
    return new HTMLRewriter()
      .on("base", { element(element) { element.remove(); } })
      .on("head", { element(element) { element.prepend(base + ROUTER, { html: true }); } })
      .transform(html);
  } catch (cause) {
    return error(cause?.message === "size" ? "Sayfa çok büyük." : "Önizleme yüklenemedi.", cause?.message === "size" ? 413 : 502);
  } finally { clearTimeout(timer); }
}
