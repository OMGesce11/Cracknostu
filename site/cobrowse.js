/* =====================================================================
   Cracknostu — tanıtım sitesi: "Hesap" (yalnızca kimlik) istemcisi

   Site, uygulamadaki `src/lib/identity.ts` ile **aynı** sunucusuz kimliği
   üretir: Web Crypto ECDSA P-256 → CRK-XXXX-XXXX. Kurtarma anahtarı
   (`CRK1.…`) iki yönde de içe aktarılabilir, yani sitede oluşturduğun
   kimliği uygulamaya taşıyabilirsin.

   Ortak Tarayıcı Odası (çoklu imleç), Uçtan Uca Şifreli Sesli Konuşma ve
   canlı ekran paylaşımı **yalnızca uygulamada** çalışır; bu betikte oda
   istemcisi, PeerJS bağlantısı ve medya kodu yoktur.

   Bağımlılık: yok.
   ===================================================================== */
(() => {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Sabitler (uygulamayla birebir aynı)
   * ------------------------------------------------------------------ */

  const CRK_PREFIX = "CRK";
  const RECOVERY_PREFIX = "CRK1";
  const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const CODE_LENGTH = 8;
  const CRK_CODE_PATTERN = /^CRK-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
  const IDENTITY_KEY = "cracknostu.site.identity.v1";
  const NAME_KEY = "cracknostu.site.name.v1";

  const $ = (selector, root = document) => root.querySelector(selector);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  /* ------------------------------------------------------------------ *
   * Küçük yardımcılar
   * ------------------------------------------------------------------ */

  const toBase64Url = (bytes) => {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };

  const fromBase64Url = (text) => {
    const clean = (text || "").trim().replace(/-/g, "+").replace(/_/g, "/");
    const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  };

  /** 5 bitlik alfabeye kodlama (uygulamadaki `encodeAlphabet`). */
  const encodeAlphabet = (bytes, length) => {
    let out = "";
    let buffer = 0;
    let bits = 0;
    for (const byte of bytes) {
      buffer = (buffer << 8) | byte;
      bits += 8;
      while (bits >= 5 && out.length < length) {
        bits -= 5;
        out += ALPHABET[(buffer >> bits) & 31];
      }
      if (out.length >= length) break;
    }
    return out;
  };

  const normalizeCrkCode = (value) => {
    const raw = (value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    const body = raw.startsWith(CRK_PREFIX) ? raw.slice(CRK_PREFIX.length) : raw;
    if (body.length !== CODE_LENGTH) return "";
    return `${CRK_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
  };

  /* ------------------------------------------------------------------ *
   * Sunucusuz kimlik
   * ------------------------------------------------------------------ */

  const deriveCodeFromJwk = (publicJwk) => {
    const material = `${publicJwk.crv}:${publicJwk.x}:${publicJwk.y}`;
    const bytes = encoder.encode(material);
    let hash = 0x811c9dc5;
    const pool = new Uint8Array(16);
    for (let round = 0; round < 4; round += 1) {
      for (let index = 0; index < bytes.length; index += 1) {
        hash ^= bytes[index] + round * 131;
        hash = Math.imul(hash, 0x01000193) >>> 0;
      }
      pool[round * 4] = (hash >>> 24) & 0xff;
      pool[round * 4 + 1] = (hash >>> 16) & 0xff;
      pool[round * 4 + 2] = (hash >>> 8) & 0xff;
      pool[round * 4 + 3] = hash & 0xff;
    }
    const body = encodeAlphabet(pool, CODE_LENGTH);
    return `${CRK_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
  };

  const defaultLabel = (code) => `Gezgin ${code.slice(-4)}`;

  const createIdentity = async (label) => {
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
      "sign",
      "verify",
    ]);
    const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const privateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
    const normalizedPublic = { kty: "EC", crv: "P-256", x: publicJwk.x, y: publicJwk.y };
    const code = deriveCodeFromJwk(normalizedPublic);
    return {
      code,
      label: (label || "").trim() || defaultLabel(code),
      createdAt: Date.now(),
      publicJwk: normalizedPublic,
      privateJwk: { ...normalizedPublic, d: privateJwk.d },
    };
  };

  const recoveryChecksum = (body) => {
    let hash = 0x811c9dc5;
    for (let index = 0; index < body.length; index += 1) {
      hash ^= body.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return encodeAlphabet(
      new Uint8Array([(hash >>> 24) & 0xff, (hash >>> 16) & 0xff, (hash >>> 8) & 0xff, hash & 0xff]),
      4,
    );
  };

  const exportRecoveryKey = (identity) => {
    const body = {
      v: 1,
      label: identity.label,
      createdAt: identity.createdAt,
      x: identity.publicJwk.x,
      y: identity.publicJwk.y,
      d: identity.privateJwk.d,
    };
    const encoded = toBase64Url(encoder.encode(JSON.stringify(body)));
    return `${RECOVERY_PREFIX}.${encoded}.${recoveryChecksum(encoded)}`;
  };

  const parseRecoveryKey = (text) => {
    const match = (text || "").match(/CRK1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{4})/);
    if (!match) return null;
    const [, encoded, checksum] = match;
    if (recoveryChecksum(encoded) !== checksum.toUpperCase()) return null;
    try {
      const body = JSON.parse(decoder.decode(fromBase64Url(encoded)));
      if (!body || body.v !== 1 || !body.x || !body.y || !body.d) return null;
      const publicJwk = { kty: "EC", crv: "P-256", x: body.x, y: body.y };
      const code = deriveCodeFromJwk(publicJwk);
      return {
        code,
        label: typeof body.label === "string" && body.label.trim() ? body.label.trim() : defaultLabel(code),
        createdAt: typeof body.createdAt === "number" ? body.createdAt : Date.now(),
        publicJwk,
        privateJwk: { ...publicJwk, d: body.d },
      };
    } catch {
      return null;
    }
  };

  const handshakeMessage = (code) => `cracknostu-handshake:${code}`;

  const signWithIdentity = async (identity, message) => {
    const key = await crypto.subtle.importKey(
      "jwk",
      identity.privateJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      encoder.encode(message),
    );
    return toBase64Url(new Uint8Array(signature));
  };

  const loadIdentity = () => {
    try {
      const raw = localStorage.getItem(IDENTITY_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !CRK_CODE_PATTERN.test(parsed.code || "")) return null;
      if (!parsed.publicJwk || !parsed.privateJwk) return null;
      return {
        code: parsed.code,
        label: parsed.label || defaultLabel(parsed.code),
        createdAt: parsed.createdAt || Date.now(),
        publicJwk: parsed.publicJwk,
        privateJwk: parsed.privateJwk,
      };
    } catch {
      return null;
    }
  };

  const saveIdentity = (identity) => {
    try {
      if (identity) localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
      else localStorage.removeItem(IDENTITY_KEY);
    } catch {
      /* gizli mod: kimlik yalnızca bu oturumda yaşar */
    }
  };

  /* ------------------------------------------------------------------ *
   * Durum — yalnızca kimlik
   * ------------------------------------------------------------------ */

  const state = {
    identity: loadIdentity(),
    name: "",
    busy: false,
    error: "",
    notice: "",
  };

  let ui = null;
  let lastFocus = null;

  const paint = () => {
    if (!ui) return;
    const hasIdentity = Boolean(state.identity);

    ui.status.textContent = hasIdentity ? "kimlik hazır" : "kimlik yok";
    ui.status.className = `cb-badge cb-badge--${hasIdentity ? "live" : "idle"}`;

    ui.identityCode.hidden = !hasIdentity;
    ui.identityEmpty.hidden = hasIdentity;
    ui.create.hidden = hasIdentity;
    ui.copyCode.hidden = !hasIdentity;
    ui.recovery.hidden = !hasIdentity;

    if (hasIdentity) {
      ui.identityCode.textContent = state.identity.code;
      if (!ui.nameInput.value) ui.nameInput.value = state.identity.label;
    }

    ui.create.disabled = state.busy;
    ui.import.disabled = state.busy;
    ui.import.hidden = ui.import.hidden || state.busy;

    ui.message.textContent = state.error || state.notice || "";
    ui.message.dataset.kind = state.error ? "error" : "notice";
    ui.message.hidden = !(state.error || state.notice);
  };

  const say = (kind, text) => {
    state.error = kind === "error" ? text : "";
    state.notice = kind === "notice" ? text : "";
    paint();
  };

  const copyText = async (text, okText) => {
    try {
      await navigator.clipboard.writeText(text);
      say("notice", okText);
      return true;
    } catch {
      say("error", "Panoya kopyalanamadı; metni elle seçip kopyalayabilirsin.");
      return false;
    }
  };

  const downloadRecovery = () => {
    if (!state.identity) return;
    const key = exportRecoveryKey(state.identity);
    const blob = new Blob([`${key}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${state.identity.code}.crk`;
    link.rel = "noopener";
    link.click();
    URL.revokeObjectURL(url);
    say("notice", "Kurtarma anahtarı indirildi; güvenli bir yerde sakla.");
  };

  const createIdentityFromPanel = async () => {
    if (state.busy) return;
    state.busy = true;
    const label = ui.nameInput.value;
    paint();
    try {
      const identity = await createIdentity(label);
      state.identity = identity;
      state.name = identity.label;
      if ("localStorage" in window) saveIdentity(identity);
      say("notice", `${identity.code} hazır. Kurtarma anahtarını yedeklemeyi unutma.`);
    } catch {
      say("error", "Kimlik oluşturulamadı. Tarayıcı Web Crypto desteğini denetle.");
    } finally {
      state.busy = false;
      paint();
    }
  };

  const importIdentityFromPanel = async () => {
    const raw = ui.importText.value;
    if (!raw.trim()) {
      say("error", "Kurtarma anahtarını yapıştır (CRK1.…).");
      return;
    }
    const parsed = parseRecoveryKey(raw);
    if (!parsed) {
      say("error", "Kurtarma anahtarı geçersiz ya da bozulmuş.");
      return;
    }
    state.identity = { ...parsed, label: parsed.label || defaultLabel(parsed.code) };
    state.name = state.identity.label;
    if ("localStorage" in window) saveIdentity(state.identity);
    ui.importText.value = "";
    ui.importText.hidden = true;
    ui.import.hidden = true;
    say("notice", `${state.identity.code} içe aktarıldı.`);
  };

  const openPanel = () => {
    if (!ui) return;
    lastFocus = document.activeElement;
    ui.panel.hidden = false;
    document.documentElement.classList.add("cb-open");
    ui.nameInput.focus({ preventScroll: true });
  };

  const closePanel = () => {
    if (!ui) return;
    ui.panel.hidden = true;
    document.documentElement.classList.remove("cb-open");
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus({ preventScroll: true });
  };

  const mount = () => {
    const panel = $("#cb-panel");
    if (!panel) return;

    const grab = (selector) => $(selector, panel);
    ui = {
      panel,
      status: grab("#cb-status"),
      identityCode: grab("#cb-identity-code"),
      identityEmpty: grab("#cb-identity-empty"),
      nameInput: grab("#cb-name"),
      create: grab("#cb-create"),
      copyCode: grab("#cb-copy-code"),
      importToggle: grab("#cb-panel-toggle-import"),
      importText: grab("#cb-import-text"),
      import: grab("#cb-import"),
      recovery: grab("#cb-recovery"),
      copyRecovery: grab("#cb-copy-recovery-key"),
      downloadRecovery: grab("#cb-download-recovery"),
      message: grab("#cb-message"),
    };

    const missing = Object.entries(ui).filter(([, element]) => !element);
    if (missing.length) {
      ui = null;
      return;
    }

    ui.create.addEventListener("click", createIdentityFromPanel);
    ui.import.addEventListener("click", importIdentityFromPanel);
    ui.importToggle.addEventListener("click", () => {
      ui.importText.hidden = false;
      ui.import.hidden = false;
      ui.importText.focus({ preventScroll: true });
    });

    ui.copyCode.addEventListener("click", () => {
      if (state.identity) copyText(state.identity.code, "Kimlik kodu kopyalandı.");
    });
    ui.copyRecovery.addEventListener("click", () => {
      if (state.identity) copyText(exportRecoveryKey(state.identity), "Kurtarma anahtarı kopyalandı.");
    });
    ui.downloadRecovery.addEventListener("click", downloadRecovery);

    ui.nameInput.addEventListener("input", () => {
      state.name = ui.nameInput.value;
    });

    for (const opener of document.querySelectorAll("[data-cb-open]")) {
      opener.addEventListener("click", openPanel);
    }
    for (const closer of panel.querySelectorAll("[data-cb-close]")) {
      closer.addEventListener("click", closePanel);
    }
    panel.addEventListener("click", (event) => {
      if (event.target === panel) closePanel();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !panel.hidden) closePanel();
    });

    if (state.identity) state.name = state.identity.label;
    paint();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }

  // Dışa açık küçük yüzey (test/teşhis): yalnızca kimlik API'si.
  window.CracknostuSite = {
    deriveCodeFromJwk,
    createIdentity,
    signWithIdentity,
    handshakeMessage,
    defaultLabel,
    exportRecoveryKey,
    parseRecoveryKey,
    normalizeCrkCode,
    getState: () => ({ ...state, identity: state.identity ? state.identity.code : null }),
  };
})();
