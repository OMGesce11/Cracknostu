"use strict";

// Only proxy settings we can translate without silently changing semantics.
function translateProxy(value) {
  if (!value || typeof value !== "object") throw new Error("Geçersiz proxy ayarı");
  if (value.mode === "direct") return { mode: "direct" };
  if (value.mode !== "fixed_servers" || !value.rules || typeof value.rules !== "object") throw new Error("Yalnız direct ve fixed_servers desteklenir");
  const rules = value.rules;
  const server = (entry) => {
    if (!entry || typeof entry !== "object") throw new Error("Geçersiz proxy sunucusu");
    const scheme = entry.scheme || "http";
    const host = entry.host;
    const port = entry.port === undefined ? (scheme === "https" ? 443 : scheme.startsWith("socks") ? 1080 : 80) : entry.port;
    if (!["http", "https", "socks4", "socks5"].includes(scheme) || typeof host !== "string" || host.length > 253 || !/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])$/i.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Geçersiz proxy sunucusu");
    return `${scheme}://${host}:${port}`;
  };
  const fields = [["proxyForHttp", "http"], ["proxyForHttps", "https"], ["fallbackProxy", "fallback"]];
  if (rules.proxyForFtp) throw new Error("FTP proxy desteklenmiyor");
  let proxyRules;
  if (rules.singleProxy) {
    if (fields.some(([name]) => rules[name])) throw new Error("Proxy kuralları birleştirilemez");
    proxyRules = server(rules.singleProxy);
  } else {
    proxyRules = fields.filter(([name]) => rules[name]).map(([name, prefix]) => `${prefix === "fallback" ? "" : `${prefix}=`}${server(rules[name])}`).join(";");
    if (!proxyRules) throw new Error("Proxy sunucusu belirtilmedi");
  }
  let proxyBypassRules;
  if (rules.bypassList !== undefined) {
    if (!Array.isArray(rules.bypassList) || rules.bypassList.length > 100 || rules.bypassList.some((v) => typeof v !== "string" || !/^[a-z0-9.*:\-\[\]<>/]+$/i.test(v) || v.length > 255)) throw new Error("Geçersiz bypass listesi");
    proxyBypassRules = rules.bypassList.join(",");
  }
  return { mode: "fixed_servers", proxyRules, ...(proxyBypassRules ? { proxyBypassRules } : {}) };
}

function createExtensionProxy({ session, extensionFor, torSnapshot, torProxy }) {
  let owner = null, value = { mode: "direct" }, queue = Promise.resolve();
  const serialize = (fn) => { const next = queue.then(fn, fn); queue = next.catch(() => {}); return next; };
  function caller(event) {
    const origin = event?.type === "service-worker" ? event.serviceWorker?.scope : event?.senderFrame?.url;
    const actualSession = event?.type === "service-worker" ? event.session : event?.sender?.session;
    const extension = actualSession === session && extensionFor(origin || "");
    if (!extension || !Array.isArray(extension.manifest?.permissions) || !extension.manifest.permissions.includes("proxy")) throw new Error("Uzantının proxy izni yok");
    return extension.id;
  }
  async function apply(config) {
    if (["active", "starting"].includes(torSnapshot().status)) throw new Error("Tor etkin veya başlatılıyor; uzantı proxy ayarı değiştirilemez");
    await session.setProxy(config);
    const tor = torSnapshot();
    if (tor.active && tor.port) {
      await session.setProxy(torProxy(tor.port));
      try { await session.closeAllConnections?.(); } catch { /* proxy was already changed */ }
      throw new Error("Tor etkin; proxy ayarı uygulanmadı");
    }
    try { await session.closeAllConnections?.(); } catch { /* proxy was already changed */ }
  }
  function handle(event, action, details = {}) {
    return serialize(async () => {
      const id = caller(event);
      if (details.scope && details.scope !== "regular") throw new Error("Bu proxy kapsamı desteklenmiyor");
      if (action === "get") return { value, levelOfControl: owner === id ? "controlled_by_this_extension" : owner ? "controlled_by_other_extensions" : "controllable_by_this_extension" };
      if (owner && owner !== id) throw new Error("Proxy başka bir uzantı tarafından kontrol ediliyor");
      if (action === "set") {
        const config = translateProxy(details.value);
        await apply(config); owner = id; value = structuredClone(details.value); return;
      }
      if (action === "clear") { if (owner === id) { await apply({ mode: "direct" }); owner = null; value = { mode: "direct" }; } return; }
      throw new Error("Bilinmeyen proxy işlemi");
    });
  }
  function remove(id) { return serialize(async () => { if (owner !== id) return; if (!["active", "starting"].includes(torSnapshot().status)) { await session.setProxy({ mode: "direct" }); try { await session.closeAllConnections?.(); } catch { /* already reset */ } } owner = null; value = { mode: "direct" }; }); }
  // Tor takes over the shared session; never leave stale extension ownership.
  function forget() { return serialize(() => { owner = null; value = { mode: "direct" }; }); }
  return { handle, remove, forget };
}
module.exports = { translateProxy, createExtensionProxy };
