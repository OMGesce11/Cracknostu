/**
 * Ortak Oturum arayüzünün **gerçek** render testi.
 *
 * `CoBrowsePanel` (kimlik kartı dâhil) `react-dom/server` ile HTML'e çevrilir
 * ve iki durumda denetlenir: oda yok (kimlik + katılma) ve yayında (oda kodu,
 * katılımcılar, izin modu, ses/ekran, site bağlantısı).
 *
 * Ayrıca araç çubuğundaki 1.5 px çizgili **Kullanıcılar** düğmesinin ve
 * `App` bağlantısının (imleç katmanı + panel) yerinde olduğu kaynak üzerinden
 * doğrulanır — Tauri/Chromium gerekmez.
 */
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const bundle = await build({
  entryPoints: [path.join(root, "src", "components", "CoBrowsePanel.tsx")],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"],
  logLevel: "silent",
});

const fs = await import("node:fs");
const moduleFile = path.join(root, "node_modules", ".cache-cracknostu-cobrowse.cjs");
fs.mkdirSync(path.dirname(moduleFile), { recursive: true });
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const { CoBrowsePanel } = require(moduleFile);

/* ----------------------------- sahte API ----------------------------- */

const publicJwk = { kty: "EC", crv: "P-256", x: "x".repeat(43), y: "y".repeat(43) };
const identity = {
  code: "CRK-2345-6789",
  label: "Ada",
  createdAt: 1700000000000,
  publicJwk,
  privateJwk: { ...publicJwk, d: "d".repeat(43) },
};

const host = {
  id: "crk-room-8q2m7t",
  name: "Ada",
  code: identity.code,
  color: "#d9534f",
  host: true,
  mode: "control",
  voice: true,
  verified: true,
  joinedAt: 1,
};
const guest = {
  id: "crk-site-abc",
  name: "Mert",
  code: "",
  color: "#1f5ea8",
  host: false,
  mode: "watch",
  voice: false,
  verified: false,
  joinedAt: 2,
};

/** Doğrudan (sinyal sunucusuz) bağlantı varsayılanı — testte boş. */
const directIdle = {
  state: "idle",
  role: null,
  offerCode: "",
  answerCode: "",
  peerName: "",
  cursors: {},
  frame: null,
  error: null,
};

const makeApi = (patch = {}) => {
  const calls = [];
  const api = {
    state: {
      status: "idle",
      role: null,
      roomCode: "",
      selfId: "",
      self: null,
      participants: [],
      cursors: {},
      mode: "watch",
      peers: 0,
      signalReady: false,
      voiceOn: false,
      screenOn: false,
      remoteFrame: null,
      error: null,
    },
    identity: null,
    name: "",
    busy: null,
    error: null,
    cursors: {},
    remoteStreams: [],
    direct: { ...directIdle },
    startDirectHost: async () => calls.push(["direct-host"]),
    joinDirectRoom: async (code) => {
      calls.push(["direct-join", code]);
      return true;
    },
    applyDirectAnswer: async (code) => {
      calls.push(["direct-answer", code]);
      return true;
    },
    leaveDirect: () => calls.push(["direct-leave"]),
    createNewIdentity: async () => null,
    importKey: () => ({ ok: true, identity }),
    recoveryKey: () => "CRK1.govde.sagla",
    recoveryFile: () => "dosya",
    setName: (value) => calls.push(["name", value]),
    startHost: async () => {
      calls.push(["host"]);
      return "CRK-8Q2M-7T";
    },
    joinRoom: async (code) => {
      calls.push(["join", code]);
      return true;
    },
    leave: () => calls.push(["leave"]),
    setMode: (mode) => calls.push(["mode", mode]),
    toggleVoice: async () => calls.push(["voice"]),
    toggleScreen: async () => calls.push(["screen"]),
    ...patch,
  };
  return { api, calls };
};

const render = (api) => renderToStaticMarkup(React.createElement(CoBrowsePanel, { api, onClose: () => {} }));
const friendsSource = fs.readFileSync(path.join(root, "src", "components", "FriendsPanel.tsx"), "utf8");
const sourcePanel = fs.readFileSync(path.join(root, "src", "components", "CoBrowsePanel.tsx"), "utf8");

/* --------------------------- 1. kapalı hâl --------------------------- */

{
  const { api } = makeApi();
  const html = render(api);
  check("panel: başlık ve durum rozeti", html.includes("Ortak Oturum") && html.includes("kapalı"));
  check("panel: kimlik yokken sunucusuz açıklama", html.includes("sunucusuz") && html.includes("CRK-XXXX-XXXX"));
  check("panel: kimlik oluşturma düğmesi", html.includes("data-create-identity") && html.includes("Oluştur"));
  check("panel: oda açma düğmesi", html.includes("Ortak Tarayıcı Başlat") && html.includes("data-cobrowse-host"));
  check("panel: oda kodu girişi", html.includes('placeholder="CRK-XXXX-XX"') && html.includes("data-cobrowse-join"));
  check("panel: site yönlendirmesi", html.includes("cracknostu.pages.dev"));
  check(
    "panel: doğrudan bağlantı/offer-answer kutuları kaldırıldı",
    !html.includes("Doğrudan bağlantı") &&
      !html.includes("data-cobrowse-direct") &&
      !html.includes("data-cobrowse-offer") &&
      !html.includes("CRK-DIRECT") &&
      !html.includes("Otomatik arkadaş eşleşmesi"),
    html.slice(0, 140),
  );
  check("panel: hazır değilken yeşil rozet yok", !html.includes("data-cobrowse-ready"));
  check(
    "panel: oda sadeleştirmesi korunur",
    html.includes("Ortak Tarayıcı Başlat") && html.includes("Oda Koduyla Katıl") && html.includes("data-cobrowse-join"),
    html.slice(0, 140),
  );
  check(
    "panel: Arkadaşlarım bölümü (CRK kodu + dosya/ses/davet) korunur",
    friendsSource.includes("Arkadaşlarım") &&
      friendsSource.includes("CRK") &&
      friendsSource.includes("Dosya Gönder") &&
      friendsSource.includes("Sesli Ara") &&
      friendsSource.includes("Davet Et"),
  );
}

/* --------------------------- 2. yayında ------------------------------ */

{
  const { api } = makeApi({
    identity,
    name: "Ada",
    state: {
      status: "live",
      role: "host",
      roomCode: "CRK-8Q2M-7T",
      selfId: host.id,
      self: host,
      participants: [host, guest],
      cursors: {},
      mode: "control",
      peers: 1,
      signalReady: true,
      voiceOn: true,
      screenOn: false,
      error: null,
    },
  });
  const html = render(api);
  check("yayında: oda kodu görünür", html.includes("CRK-8Q2M-7T") && html.includes("data-cobrowse-room"));
  check("yayında: kimlik kodu ve kurtarma", html.includes("CRK-2345-6789") && html.includes("Kurtarmayı kopyala"));
  check("yayında: iki katılımcı", html.includes('data-participant="crk-room-8q2m7t"') && html.includes('data-participant="crk-site-abc"'));
  check("yayında: host rozeti ve (sen) işareti", html.includes("host") && html.includes("(sen)"));
  check(
    "yayında: uzaktan tıklama izni anahtarı",
    html.includes("data-cobrowse-click-permission") &&
      html.includes("Karşı tarafın sayfada tıklama yapmasına izin ver") &&
      html.includes('role="switch"') &&
      html.includes('aria-checked="true"'),
  );
  check("yayında: kontrol modu açıklaması", html.includes("Açık · tıklama ve kaydırma iletilir"));
  check("yayında: ses ve ekran düğmeleri", html.includes("data-cobrowse-voice") && html.includes("data-cobrowse-screen"));
  check("yayında: site bağlantısı kopyalama", html.includes("data-cobrowse-copy-link") && html.includes("Bağlantıyı kopyala"));
  check("yayında: DTLS-SRTP açıklaması", html.includes("DTLS-SRTP") && html.includes("kaydedilmez"));
  check("yayında: katılımcı sayısı", html.includes(">2<"));
  check(
    "yayında: yeşil Bağlantıya Hazır rozeti",
    html.includes("data-cobrowse-ready") && html.includes("Bağlantıya Hazır"),
  );
}

/* ------------------- 2b. teknik kutular hiçbir durumda yok ------------ */

{
  const offer = "CRK-DIRECT-1.eyJ2IjoxLCJraW5kIjoib2ZmZXIifQ";
  const { api } = makeApi({
    name: "Ada",
    direct: { ...directIdle, state: "waiting", role: "host", offerCode: offer },
  });
  const html = render(api);
  check("doğrudan host: teknik kod arayüzde yok", !html.includes("CRK-DIRECT") && !html.includes(offer));
  check("doğrudan host: teklif/yanıt girişi yok", !html.includes("data-cobrowse-answer-input") && !html.includes("data-cobrowse-apply-answer"));
}

{
  const answer = "CRK-DIRECT-1.eyJ2IjoxLCJraW5kIjoiYW5zd2VyIn0";
  const { api } = makeApi({
    name: "Mert",
    direct: {
      ...directIdle,
      state: "ready",
      role: "guest",
      answerCode: answer,
      peerName: "Ada",
      frame: "data:image/jpeg;base64,AAAA",
    },
  });
  const html = render(api);
  check("doğrudan konuk: yanıt kodu/kopyalama yok", !html.includes("data-cobrowse-answer-code") && !html.includes("data-cobrowse-copy-answer"));
  check("doğrudan konuk: ayrı doğrudan panel yok", !html.includes("data-cobrowse-direct-leave") && !html.includes("data-cobrowse-frame"));
}

/* ----------------------- 3. tarayıcıda gezinti ------------------------ */

{
  const { api } = makeApi({
    state: {
      status: "live",
      role: "guest",
      roomCode: "CRK-8Q2M-7T",
      selfId: guest.id,
      self: guest,
      participants: [host, guest],
      cursors: {},
      mode: "watch",
      peers: 1,
      signalReady: true,
      voiceOn: false,
      screenOn: false,
      error: "Oda bulunamadı: kod yanlış",
    },
    error: "Oda bulunamadı: kod yanlış",
  });
  const html = render(api);
  check("konuk: mod düğmesi yok (yalnız host değiştirir)", !html.includes("data-cobrowse-mode"));
  check(
    "varsayılan: uzaktan tıklama izni kapalı",
    sourcePanel.includes("Kapalı · varsayılan, yalnızca izleme") &&
      sourcePanel.includes("state.mode === \"control\" ? \"watch\" : \"control\""),
  );
  check("konuk: hata mesajı gösterilir", html.includes("Oda bulunamadı") && html.includes("data-cobrowse-message"));
}

/* --------------------------- 4. kaynak kontrolü ----------------------- */

{
  const toolbar = readFileSync(path.join(root, "src", "components", "Toolbar.tsx"), "utf8");
  const trLocale = readFileSync(path.join(root, "src", "i18n", "locales", "tr.ts"), "utf8");
  check(
    "araç çubuğu: 1.5px çizgili Kullanıcılar düğmesi",
    toolbar.includes("data-cobrowse-toggle") &&
      toolbar.includes("<Users size={16} strokeWidth={1.5}") &&
      toolbar.includes('t("toolbar.cobrowse")') &&
      trLocale.includes("Ortak Oturum"),
  );
  check(
    "araç çubuğu: katılımcı rozeti",
    toolbar.includes("coBrowseCount > 1") && toolbar.includes("coBrowseOpen"),
  );

  const appSource = readFileSync(path.join(root, "src", "App.tsx"), "utf8");
  check("App: panel + imleç katmanı bağlı", appSource.includes("<CoBrowsePanel") && appSource.includes("<CoBrowseCursors"));
  check("App: uzak ses/ekran katmanı", appSource.includes("<CoBrowseMedia"));
  check(
    "App: imleç katmanı canlı odada **ve** doğrudan bağlantıda çizilir",
    appSource.includes('coBrowse.state.status === "live" || coBrowse.direct.state === "ready"'),
  );
  check(
    "App: konuk için canlı sekme sahnesi",
    appSource.includes("<CoBrowseStage") && appSource.includes('coBrowse.direct.role === "guest"'),
  );
  const hookSource = readFileSync(path.join(root, "src", "hooks", "useCoBrowse.ts"), "utf8");
  check(
    "hook: imleç yayını mikrofon durumundan bağımsız",
    hookSource.includes("direct.state === \"ready\"") && hookSource.includes("directRef.current?.send(cursorMessage"),
  );
  check(
    "hook: canlı kareler captureTabFrame ile (ekran izni yok)",
    hookSource.includes("captureTabFrame(label") && hookSource.includes("sendFrame(frame)"),
  );
  check(
    "hook: ses yalnızca Mikrofonu Aç ile (addVoice)",
    hookSource.includes("directRef.current?.addVoice(stream)") &&
      !hookSource.includes("getUserMedia({ audio: true, video: true"),
  );
  check("App: sayfa etiketleri hook'a geçiyor", appSource.includes("pageLabels: coBrowsePageLabels"));
}

/* ------------------------------- rapor ------------------------------- */

let failed = 0;
console.log("Ortak Oturum arayüzü — render + kaynak denetimleri\n");
for (const [ok, name, extra] of results) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  (${extra})` : ""}`);
}
console.log("─".repeat(58));
console.log(`${results.length - failed}/${results.length} kontrol geçti`);
if (failed > 0) process.exitCode = 1;
