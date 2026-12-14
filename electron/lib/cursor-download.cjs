"use strict";
const https = require("node:https");
const dns = require("node:dns/promises");
const ipaddr = require("ipaddr.js");

/** Resolve and pin every HTTPS hop; private addresses, credentials and redirects to them are forbidden. */
async function downloadCursor(raw) {
  const deadline = Date.now() + 15000;
  async function get(input, hops) {
    if (hops > 4 || Date.now() >= deadline) throw new Error("İndirme yönlendirme veya süre sınırını aştı.");
    let url; try { url = new URL(input); } catch { throw new Error("Geçersiz indirme adresi."); }
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") || url.hostname.length > 253 || /^(localhost|.*\.localhost|.*\.local)$/i.test(url.hostname)) throw new Error("Güvensiz indirme adresi.");
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    let addresses;
    if (ipaddr.isValid(hostname)) addresses = [{ address: hostname, family: ipaddr.parse(hostname).kind() === "ipv6" ? 6 : 4 }];
    else {
      let timer;
      try { addresses = await Promise.race([dns.lookup(hostname, { all: true, verbatim: true }), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("DNS sorgusu zaman aşımına uğradı.")), Math.max(1, deadline - Date.now())); })]); }
      finally { clearTimeout(timer); }
    }
    if (!addresses.length || addresses.some(({ address }) => { try { let parsed = ipaddr.parse(address); if (parsed.kind() === "ipv6" && parsed.isIPv4MappedAddress()) parsed = parsed.toIPv4Address(); return parsed.range() !== "unicast"; } catch { return true; } })) throw new Error("Özel ağ adresine indirme yapılamaz.");
    return new Promise((resolve, reject) => {
      const req = https.get(url, { autoSelectFamily: false, signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())), headers: { "User-Agent": "Cracknostu-Cursor-Store", Accept: "application/octet-stream,*/*" }, lookup: (_host, _opts, cb) => cb(null, addresses[0].address, addresses[0].family) }, (res) => {
        if ([301,302,303,307,308].includes(res.statusCode)) {
          const location = res.headers.location; res.resume();
          if (!location) return reject(new Error("Geçersiz yönlendirme."));
          return resolve(get(new URL(location, url).href, hops + 1));
        }
        if (res.statusCode !== 200) { res.resume(); return reject(new Error(`İndirme başarısız (HTTP ${res.statusCode}).`)); }
        let size = 0; const chunks = [];
        res.on("data", (chunk) => { size += chunk.length; if (size > 8_000_000) { req.destroy(new Error("Paket en fazla 8 MB olabilir.")); return; } chunks.push(chunk); });
        res.on("error", reject);
        res.on("end", () => {
          const bytes = Buffer.concat(chunks); let ext = "";
          if (bytes.subarray(0, 4).equals(Buffer.from([0x50,0x4b,0x03,0x04]))) ext = "zip";
          else if (bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8,12).toString() === "ACON") ext = "ani";
          else if (bytes.length >= 4 && bytes.readUInt16LE(0) === 0 && bytes.readUInt16LE(2) === 2) ext = "cur";
          else if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) ext = "png";
          else if (/^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(bytes.subarray(0,1024).toString("utf8"))) ext = "svg";
          if (!ext) return reject(new Error("Paket desteklenen bir imleç biçimi değil."));
          resolve({ name: `cursor.${ext}`, base64: bytes.toString("base64") });
        });
      });
      req.setTimeout(Math.max(1, deadline - Date.now()), () => req.destroy(new Error("İndirme zaman aşımına uğradı.")));
      req.on("error", reject);
    });
  }
  return get(raw, 0);
}
module.exports = { downloadCursor };
