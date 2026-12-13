/**
 * Masaüstü özellik testleri — Tor, yt-dlp ve sekme ölçümü.
 *
 * Üç modül de Electron API'sine **enjekte edilebilir** bağımlılıklarla yazıldı:
 * burada gerçek ağ/süreç açılmadan sözleşmeleri doğrulanır. Ayrıca ana süreç,
 * ön yükleme ve enjeksiyon betiklerinin güvenlik sınırları kaynak üzerinden
 * denetlenir (uzak sayfaya IPC verilmez, indirme yalnız YouTube'dan).
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const require = createRequire(import.meta.url);

const tabMetrics = require(path.join(root, "electron", "lib", "tabmetrics.cjs"));
const torlib = require(path.join(root, "electron", "lib", "tor.cjs"));
const ytdlp = require(path.join(root, "electron", "lib", "ytdlp.cjs"));

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* ---------------- 1) Sekme ölçümü ---------------- */

{
  const index = tabMetrics.processIndex([
    { pid: 4120, type: "Tab", memory: { workingSetSize: 421_888 } },
    { pid: -1, memory: { workingSetSize: 1 } },
    { pid: 77, memory: {} },
  ]);
  check("ölçüm: pid eşlemesi kurulur", index.size === 2, String(index.size));
  const high = tabMetrics.normalize({ label: "t1", pid: 4120, title: "Video" }, index);
  check("ölçüm: süreç çalışma kümesi MB'a çevrilir", high.memoryMB === 412, String(high.memoryMB));
  check("ölçüm: 400 MB üzeri 'yüksek'", high.level === "yüksek", high.level);
  check(
    "ölçüm: kart metni Chrome diliyle",
    tabMetrics.memoryLabel(412) === "Yüksek bellek kullanımı: 412 MB",
    tabMetrics.memoryLabel(412),
  );
  const low = tabMetrics.normalize({ label: "t2", pid: 77, memory: { private: 90 * 1024 } });
  check("ölçüm: özel bellek yedeği kullanılır", low.memoryMB === 90, String(low.memoryMB));
  const shared = tabMetrics.normalize({ label: "t3", pid: 78, memory: { private: 90 * 1024, shared: 10 * 1024 } });
  check("ölçüm: özel + paylaşılan bellek toplanır", shared.memoryMB === 100, String(shared.memoryMB));
  check("ölçüm: düşük bellek 'normal'", low.level === "normal", low.level);
  check("ölçüm: ses satırı", tabMetrics.audioLabel(true, false).includes("ses çalınıyor"));
  check("ölçüm: sessiz satırı", tabMetrics.audioLabel(false, true).includes("ses kapalı"));
  const merged = tabMetrics.merge(
    [
      { label: "a", pid: 1, memory: { private: 10 * 1024 } },
      { label: "b", sleeping: true },
      { label: "a", pid: 2, memory: { private: 99 * 1024 } },
    ],
    null,
  );
  check("ölçüm: uyuyan sekme sona alınır, etiket tekildir", merged.length === 2 && merged[1].sleeping, JSON.stringify(merged.map((m) => m.label)));
  check("ölçüm: uyuyan sekme tasarruf sınıfı", merged[1].level === "tasarruf", merged[1].level);
}

/* ---------------- 2) Tor ---------------- */

{
  const proxy = torlib.proxyFor(9050);
  check("tor: SOCKS5 kuralı", proxy.proxyRules === "socks5://127.0.0.1:9050", JSON.stringify(proxy));
  check("tor: yerel atlama kapatılır", proxy.proxyBypassRules === "<-loopback>");
  check("tor: geçersiz port null", torlib.proxyFor(0) === null && torlib.proxyFor("x") === null);
  check("tor: resmî indirme adresi", torlib.DOWNLOAD_URL === "https://www.torproject.org/download/");
  check("tor: iki standart port", torlib.TOR_PORTS.join(",") === "9050,9150");

  const probed = [];
  const port = await torlib.detectPort({
    probe: async (value) => {
      probed.push(value);
      return value === 9150;
    },
  });
  check("tor: açık port bulunur (Tor Browser 9150)", port === 9150, String(port));
  check("tor: env portu önce denenir", await torlib.detectPort({ envPort: "9999", probe: async (p) => p === 9999 }) === 9999);

  const applied = [];
  const opened = [];
  const engine = torlib.createTor({
    sessions: () => [
      { setProxy: async (config) => applied.push(config) },
      { setProxy: async (config) => applied.push(config) },
    ],
    probe: async (value) => (opened.push(value), value === 9050),
    detect: torlib.detectPort,
    onChange: (snapshot) => applied.push(snapshot.status),
  });
  const active = await engine.start();
  check("tor: başlatma aktif duruma geçer", active.status === "active" && active.port === 9050, JSON.stringify(active));
  check("tor: tüm oturumlara proxy uygulanır", applied.filter((item) => item && item.proxyRules).length === 2, JSON.stringify(applied));
  const stopped = await engine.stop();
  check("tor: kapatma doğrudan bağlantıya döner", stopped.status === "idle" && applied.some((item) => item && item.mode === "direct"));

  const missing = torlib.createTor({
    sessions: () => [],
    probe: async () => false,
    detect: async () => null,
    spawnImpl: () => {
      throw new Error("yok");
    },
    platform: "linux",
    home: "/nonexistent-home",
    env: {},
    log: () => {},
  });
  const none = await missing.start();
  check("tor: yoksa 'missing' + indirme bağlantısı", none.status === "missing" && String(none.downloadUrl).includes("torproject.org"));
  check("tor: ikili adayları Tor Browser yolunu içerir", torlib.binaryCandidates({ platform: "linux", home: "/home/x" }).some((item) => item.endsWith("TorBrowser/Tor/tor")));
}

/* ---------------- 3) yt-dlp ---------------- */

{
  check("yt-dlp: üç kalite", ytdlp.QUALITY_IDS.join(",") === "1080,720,audio");
  const mp4 = ytdlp.buildArgs({ url: "https://www.youtube.com/watch?v=abc", quality: "1080", outputDir: "/tmp/dl", hasFfmpeg: true }).join(" ");
  check("yt-dlp: 1080p birleştirme", mp4.includes("bv*[height<=1080]+ba/b[height<=1080]") && mp4.includes("--merge-output-format"), JSON.stringify(mp4));
  check("yt-dlp: çıktı klasörü", mp4.includes("--paths") && mp4.includes("/tmp/dl"));
  check("yt-dlp: oynatma listesi kapalı", mp4.includes("--no-playlist"));
  const progressive = ytdlp.buildArgs({ url: "https://youtu.be/abc", quality: "720", outputDir: "/tmp", hasFfmpeg: false }).join(" ");
  check("yt-dlp: ffmpeg yoksa progressive MP4", progressive.includes("b[height<=720][ext=mp4]/b[height<=720]/b"), JSON.stringify(progressive));
  check("yt-dlp: ffmpeg yoksa birleştirme argümanı yok", !progressive.includes("--merge-output-format"));
  const audio = ytdlp.buildArgs({ url: "https://www.youtube.com/watch?v=abc", quality: "audio", outputDir: "/tmp", hasFfmpeg: true }).join(" ");
  check("yt-dlp: ses MP3", audio.includes("--audio-format") && audio.includes("mp3"));
  check("yt-dlp: YouTube dışı adres reddedilir", ytdlp.buildArgs({ url: "https://example.com/x", quality: "1080", outputDir: "/tmp" }) === null);
  check("yt-dlp: geçersiz kalite reddedilir", ytdlp.buildArgs({ url: "https://youtube.com/watch?v=a", quality: "4k", outputDir: "/tmp" }) === null);

  const progress = ytdlp.parseProgress("[download]  42.3% of 12.3MiB at 2.1MiB/s ETA 00:04");
  check("yt-dlp: ilerleme yüzdesi", progress && progress.percent === 42.3, JSON.stringify(progress));
  check("yt-dlp: hız ve ETA", progress.speed === "2.1MiB/s" && progress.eta === "00:04");
  check("yt-dlp: ilerleme olmayan satır null", ytdlp.parseProgress("[youtube] abc: Downloading webpage") === null);
  check("yt-dlp: güvenli dosya adı", ytdlp.safeTitle('A/B: "test"?') === "A B test", ytdlp.safeTitle('A/B: "test"?'));

  const win = ytdlp.binaryFor("win32", "x64");
  check("yt-dlp: Windows ikilisi", win.name === "yt-dlp.exe" && win.url.endsWith("/yt-dlp.exe"), JSON.stringify(win));
  const linux = ytdlp.binaryFor("linux", "x64");
  check("yt-dlp: Linux ikilisi (tek dosya)", linux.name === "yt-dlp_linux" && linux.url.endsWith("/yt-dlp_linux"), JSON.stringify(linux));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cn-ytdlp-"));
  const engine = ytdlp.createYtdlp({ userData: dir, downloadsDir: path.join(dir, "dl"), env: { CN_YTDLP: path.join(dir, "yok") } });
  const status = engine.status();
  check("yt-dlp: ikili yoksa 'missing'", status.available === false && status.source === "missing", JSON.stringify(status));
  check("yt-dlp: İndirilenler yolu bildirilir", status.downloadsDir.endsWith("dl"));
  check("yt-dlp: kalite listesi arayüze gider", status.qualities.length === 3);
  fs.rmSync(dir, { recursive: true, force: true });
}

/* ---------------- 4) Ana süreç / ön yükleme sözleşmeleri ---------------- */

{
  const main = read("electron", "main.cjs");
  const preload = read("electron", "tab-preload.cjs");
  const capturePreload = read("electron", "extension-capture-preload.cjs");
  const tabs = read("electron", "lib", "tabs.cjs");
  const scripts = read("electron", "lib", "scripts.cjs");
  const shield = read("electron", "lib", "shield.cjs");
  const cursorScript = read("electron", "pages", "cursor_apply.js");
  const contextMenu = read("src", "components", "TabContextMenu.tsx");
  const app = read("src", "App.tsx");
  const ytScript = read("src-tauri", "scripts", "youtube_download.js");
  const adsScript = read("src-tauri", "scripts", "youtube_ads.js");

  check("main: sekme ölçümü komutu", main.includes("tab_metrics"));
  check("main: sürükle-bırak komutu", main.includes("window_tab_drop") && main.includes("attach-tab"));
  check("main: hedef pencereye olay etiketiyle", /emit\("attach-tab",[^\n]*entry\.label\)/.test(main));
  check("main: Tor komutları", ["tor_status", "tor_start", "tor_stop", "tor_download"].every((name) => main.includes(`${name}:`)));
  check("main: yt-dlp yalnız YouTube ana çerçevesinden", /frame\.parent \|\| !youtubeUrl/.test(main));
  check("main: indirme adresi gönderen sekmedir", main.includes("download({ url: senderUrl"));
  check("tabs: ölçüm metodu", tabs.includes("async function metrics(") && tabs.includes("getProcessMemoryInfo"));
  check("ön yükleme: yt-dlp köprüsü yalnız YouTube", preload.includes("YT_HOSTS") && preload.includes("cn:ytdlp-download"));
  check("ön yükleme: uzak sayfaya IPC yüzeyi yok", !preload.includes("contextBridge") && !preload.includes("exposeInMainWorld"));
  check("ön yükleme: kalite listesi doğrulanır", preload.includes('["1080", "720", "audio"]'));
  check("enjeksiyon: YouTube betikleri ayrı", scripts.includes("youtube_ads.js") && scripts.includes("youtube_download.js"));
  check("enjeksiyon: yalnız YouTube'da eklenir", scripts.includes("if (youtube) bundle.push("));
  check("oynatıcı: indir düğmesi kontrol şeridine", ytScript.includes("ytp-right-controls") && ytScript.includes("cn-dl-btn"));
  check("oynatıcı: üç kalite menüsü", ytScript.includes("1080p MP4") && ytScript.includes("720p MP4") && ytScript.includes("En İyi Ses MP3"));
  check("oynatıcı: DOM özniteliğiyle istek", ytScript.includes("data-cn-ytdlp-request"));
  check("reklam: atla düğmesi + reklam süresini bitir", adsScript.includes("ytp-ad-skip-button") && adsScript.includes("video.currentTime"));
  check("reklam: içerik videosuna dokunmaz", !adsScript.includes("setSuspended"));
  check("kalkan: orta-reklam planlayıcısı sınıflandırılır", shield.includes("get_midroll_info"));
  check("kalkan: ad_break uç noktası", shield.includes("ad_break"));
  check(
    "reklam: oynatıcı yanıtı MAIN world'de temizlenir",
    ["adPlacements", "playerAds", "adSlots", "adBreakHeartbeatParams", "XMLHttpRequest", "JSON.parse"].every((token) => adsScript.includes(token)),
  );
  check(
    "reklam: anti-adblock katmanı kaldırılır ve oynatıcı sürer",
    adsScript.includes("ytd-enforcement-message-view-model") && adsScript.includes("playVideo"),
  );
  check(
    "kalkan: YouTube'da ağ isteği kesilmez (anti-adblock)",
    shield.includes("isYoutubePage(page)") && shield.includes("callback({ cancel: false })"),
  );
  check(
    "enjeksiyon: Tauri de YouTube betiğini yükler",
    read("src-tauri", "src", "browser.rs").includes("youtube_ads.js"),
  );

  // Görünürlük sözleşmeleri: parçalar yalnız kod düzeyinde değil, arayüzde.
  const tabStrip = read("src", "components", "TabStrip.tsx");
  const toolbar = read("src", "components", "Toolbar.tsx");
  const torPanel = read("src", "components", "TorPanel.tsx");
  check(
    "hover kartı: ayrı üst katman penceresi (DOM katmanı değil)",
    tabStrip.includes("showTabCard(") &&
      tabStrip.includes("hideTabCard(") &&
      tabStrip.includes("onMouseEnter") &&
      !tabStrip.includes('useOverlayLayer("tab-hover-card"'),
  );
  check(
    "hover kartı: başlık, alan adı, ses ve gerçek MB",
    tabStrip.includes("hostOf(card.tab.url)") && tabStrip.includes("audible") && tabStrip.includes("memoryMB"),
  );
  check(
    "hover kartı: 150 ms açılış / 120 ms kapanış debounce",
    /HOVER_OPEN_MS = 150/.test(tabStrip) && /HOVER_CLOSE_MS = 120/.test(tabStrip),
  );
  check(
    "hover kartı: sekme sol altında (left + bottom + 4px)",
    tabStrip.includes("rect.left") && tabStrip.includes("rect.bottom + 4"),
    tabStrip.match(/const x =[^\n]+/)?.[0] || "",
  );
  check(
    "hover kartı: × üzerine gelince hemen gizlenir",
    tabStrip.includes("data-tab-close") && tabStrip.includes("onMouseEnter={clearHover}"),
  );
  check(
    "hover kartı: ölçüm gelmezse 'Bellek ölçülemedi' (sonsuz bekleme yok)",
    tabStrip.includes("emptyMetrics") && tabStrip.includes("Bellek ölçülemedi"),
  );
  check(
    "hover kartı: native pencere fareyi yutar (× engellenmez)",
    main.includes("card.setIgnoreMouseEvents(true)") && main.includes("setIgnoreMouseEvents(true)"),
  );
  check(
    "sağ tık menüsü: sağ kenara yakınken sola yaslanır",
    contextMenu.includes("MENU_WIDTH = 228") &&
      contextMenu.includes("window.innerWidth - width - MENU_MARGIN") &&
      contextMenu.includes("window.innerWidth - MENU_WIDTH - MENU_MARGIN"),
  );
  check(
    "Shazam: AudioContext.close idempotent",
    capturePreload.includes("AudioCtor.prototype") &&
      capturePreload.includes('this.state === "closed"') &&
      capturePreload.includes("Promise.resolve()"),
  );
  check(
    "Shazam: tabCapture sessiz MediaStream yedeği",
    capturePreload.includes("silentAudioStream") &&
      capturePreload.includes("createMediaStreamDestination") &&
      capturePreload.includes("Sekme sesi alınamadı"),
  );
  check(
    "popup/yan panel: chrome-extension doğrudan ortak oturumda",
    main.includes("session: sharedTabSession()") &&
      main.includes('popup.loadURL(url)') &&
      main.includes('panel.loadURL(url)') &&
      main.includes('popup.webContents.once("did-finish-load", revealAfterMeasure)') &&
      main.includes('backgroundColor: "#111622"'),
  );
  check(
    "imleç: galeri betiği + güvenli köprü",
    cursorScript.includes("⚡ Cracknostu İmleci Yap") &&
      cursorScript.includes("data-cn-cursor-request") &&
      main.includes('scripts.readPage("cursor_apply.js")') &&
      preload.includes("cn:apply-cursor") &&
      main.includes('ipcMain.handle("cn:apply-cursor"') &&
      main.includes("auto = isCursorSiteHost") &&
      app.includes("item.auto"),
  );
  check(
    "oynatıcı: did-finish-load + did-navigate-in-page enjeksiyonu",
    main.includes("attachYouTubeDownloader(contents)") &&
      main.includes('contents.on("did-finish-load", run)') &&
      main.includes('contents.on("did-navigate-in-page"') &&
      main.includes("youtube_download.js"),
  );
  check("oynatıcı: her 1 saniyede kontrol şeridi", ytScript.includes("setInterval(tick, 1000)"));
  check("oynatıcı: youtu.be kısa bağlantıları", ytScript.includes("youtu\\.be"));
  check("oynatıcı: MutationObserver", ytScript.includes("MutationObserver"));
  check(
    "Tor: pasifken de araç çubuğunda 🧅 düğmesi",
    toolbar.includes("data-tor-button") && toolbar.includes("🧅"),
  );
  check("Tor: aktif mor rozet metni", toolbar.includes("Tor Aktif") && toolbar.includes("violet-500"));
  check(
    "Tor: yoksa hemen altında ⬇ Tor İndir",
    toolbar.includes("data-tor-download") && toolbar.includes("⬇ Tor İndir"),
  );
  check("Tor: Gizlilik kartı başlığı", torPanel.includes("🧅 Tor Ağını Başlat"));
}

/* ---------------- sonuç ---------------- */

let failed = 0;
for (const [ok, name, extra] of results) {
  if (!ok) {
    failed += 1;
    console.log(`✗ ${name}${extra ? ` — ${extra}` : ""}`);
  } else {
    console.log(`✓ ${name}`);
  }
}
console.log(`\n${results.length - failed}/${results.length} kontrol geçti`);
if (failed) process.exit(1);
