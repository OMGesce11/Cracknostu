// An isolated, separately deployed submission form. It creates review issues,
// never commits to the catalog. Secrets remain exclusively in the Worker.
const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
};
const page = (body, status = 200) => new Response(`<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>İmleç gönderimi</title><style>body{font:15px system-ui;max-width:36rem;margin:1.5rem auto;padding:0 1rem;color:#162a3d}label{display:block;margin:1rem 0}input,select{box-sizing:border-box;display:block;width:100%;padding:.6rem}button{padding:.7rem 1rem}</style>${body}</html>`, { status, headers: HEADERS });
function validUrl(value) {
  try {
    const url = new URL(value);
    return value.length <= 2048 && url.protocol === "https:" && !url.username && !url.password && !url.port && url.hostname.includes(".") && !/^(?:localhost|.*\.localhost|.*\.local|\[.*\]|[\d.]+)$/i.test(url.hostname);
  } catch { return false; }
}
async function readSmall(request) {
  if (!request.body) return null;
  const reader = request.body.getReader(); const parts = []; let size = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 12000) { await reader.cancel(); return null; } parts.push(value); } }
  finally { reader.releaseLock(); }
  const all = new Uint8Array(size); let offset = 0; for (const part of parts) { all.set(part, offset); offset += part.length; }
  return new URLSearchParams(new TextDecoder().decode(all));
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/") return page("<p>Bulunamadı.</p>", 404);
    if (!env.TURNSTILE_SITE_KEY || !/^[a-zA-Z0-9_-]{10,120}$/.test(env.TURNSTILE_SITE_KEY) || !env.TURNSTILE_SECRET || !env.GITHUB_TOKEN || !env.SUBMIT_RATE_LIMITER) return page("<p>Gönderim servisi henüz yapılandırılmadı.</p>", 503);
    if (request.method === "GET") return page(`<h1>Topluluk imleci gönder</h1><p>GitHub hesabı gerekmez. Gönderim önce yönetici incelemesine gider; anında yayınlanmaz.</p><form method="post" action="/"><label>Paket adı<input name="name" maxlength="80" required></label><label>Yazar adı<input name="author" maxlength="80" required></label><label>Kategori<input name="category" maxlength="80" required></label><label>Önizleme HTTPS bağlantısı<input name="preview" type="url" maxlength="2048" required></label><label>İndirme HTTPS bağlantısı<input name="downloadUrl" type="url" maxlength="2048" required></label><div class="cf-turnstile" data-sitekey="${env.TURNSTILE_SITE_KEY}"></div><button type="submit">İncelemeye gönder</button></form><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`);
    if (request.method !== "POST") return page("<p>Yöntem desteklenmiyor.</p>", 405);
    if (request.headers.get("origin") !== url.origin || !/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get("content-type") || "")) return page("<p>Geçersiz istek.</p>", 403);
    const ip = request.headers.get("cf-connecting-ip");
    if (!ip || !(await env.SUBMIT_RATE_LIMITER.limit({ key: ip })).success) return page("<p>Çok fazla istek; daha sonra yeniden deneyin.</p>", 429);
    const form = await readSmall(request);
    if (!form) return page("<p>Gönderim çok büyük.</p>", 413);
    const field = (name) => (form.get(name) || "").trim();
    const name = field("name"), author = field("author"), category = field("category"), preview = field("preview"), downloadUrl = field("downloadUrl"), token = field("cf-turnstile-response");
    if (![name, author, category].every((s) => s.length > 0 && s.length <= 80 && !/[\u0000-\u001f\u007f]/.test(s)) || !validUrl(preview) || !validUrl(downloadUrl) || !token || token.length > 2048) return page("<p>Alanları ve HTTPS bağlantılarını kontrol edin.</p>", 400);
    try {
      const verify = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }) });
      const result = await verify.json();
      if (!verify.ok || !result.success || result.hostname !== url.hostname) return page("<p>İnsan doğrulaması başarısız. Lütfen yeniden deneyin.</p>", 403);
      const id = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 55) || "cursor-package";
      const item = { id, name, author, category, preview, downloadUrl };
      const payload = { title: `[İnceleme] İmleç paketi: ${name}`, body: `Bu gönderim herkese açık formdan geldi. Bağlantıları ve dosyayı inceleyin; onaylamadan kataloğa eklemeyin.\n\n\`\`\`json\n${JSON.stringify([item], null, 2).replace(/`/g, "\\u0060")}\n\`\`\`\n` };
      const github = await fetch("https://api.github.com/repos/OMGesce11/Cracknostu-Cursors/issues", { method: "POST", headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "content-type": "application/json", "user-agent": "Cracknostu-Cursor-Review", "x-github-api-version": "2022-11-28" }, body: JSON.stringify(payload) });
      if (!github.ok) return page("<p>Gönderim kaydedilemedi. Lütfen daha sonra tekrar deneyin.</p>", 502);
      return page("<h1>Gönderildi</h1><p>İmleç paketi yönetici incelemesine gönderildi. Onaylanmadan mağazada görünmez.</p>", 201);
    } catch { return page("<p>Servise ulaşılamadı. Lütfen daha sonra tekrar deneyin.</p>", 502); }
  },
};
