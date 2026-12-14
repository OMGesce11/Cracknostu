/* =====================================================================
   Cracknostu — tanıtım sitesi motoru (saf JavaScript, sıfır bağımlılık)

   1. Pikselli gün batımı sahnesi (canvas, düşük çözünürlük + pixelated)
   2. Pikselli daktilo slogan motoru (yaz 75 ms · bekle 1.6 s · sil 40 ms)
   3. GitHub canlı indirme sayacı + işletim sistemi algılama
   4. Yukarıdan aşağıya süzülme (IntersectionObserver)
   5. Video yedek demoları (video dosyası yoksa canlı simülasyon)
   ===================================================================== */
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  /** Çeviri köprüsü: site i18n yüklenmemişse Türkçe kaynak metne düşer. */
  const i18nApi = () => window.CracknostuI18n;
  const tr = (key, fallback, vars) => {
    const api = i18nApi();
    return api ? api.t(key, vars) : fallback;
  };
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.documentElement.classList.add("js");

  /* ==================================================================
     1. PİKSEL GÜN BATIMI
     Sanat tuvali, hero'nun CSS ölçüsünün ~1/3'ü kadar çözünürlükte çizilir
     ve `image-rendering: pixelated` ile büyütülür: keskin pikseller elde
     edilir, ufuk çizgisi her ekranda tam ortada kalır.
     ================================================================== */
  const SCENE_W = 480;
  const SCENE_H = 270;

  const scenes = (() => {
    const canvas = $("#sunset");
    const previousCanvas = $("#sunset-previous");
    const buttons = $$("[data-scene]");
    const library = window.CracknostuScenes;
    if (!canvas || !library) return { available: false, mount: () => false, current: () => null };

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return { available: false, mount: () => false, current: () => null };

    /* Statik katman bir kez çizilir; her karede offscreen tuvalden kopyalanır
       (aksi halde yağmur/kar katmanları üst üste birikir). */
    const base = document.createElement("canvas");
    base.width = SCENE_W;
    base.height = SCENE_H;
    const baseCtx = base.getContext("2d", { alpha: false });

    canvas.width = SCENE_W;
    canvas.height = SCENE_H;
    if (previousCanvas) {
      previousCanvas.width = SCENE_W;
      previousCanvas.height = SCENE_H;
    }

    let scene = null;
    let currentId = null;
    let raf = 0;
    let transitionTimer = 0;
    let startedAt = 0;
    const previousCtx = previousCanvas && previousCanvas.getContext("2d");

    const tick = (now) => {
      const t = reduceMotion ? 0 : (now - startedAt) / 1000;
      ctx.drawImage(base, 0, 0);
      scene.frame(ctx, SCENE_W, SCENE_H, t);
      raf = window.requestAnimationFrame(tick);
    };

    const mount = (id) => {
      const next = typeof library.create === "function" ? library.create(id) : null;
      if (!next || !ctx) return false;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(transitionTimer);
      raf = 0;

      // Sakla ve üst üste bindir: yeni piksel sahnesi eskisinin üzerine
      // yumuşakça çözünür; düşük çözünürlüklü çizim keskinliğini korur.
      const crossfade = Boolean(currentId && previousCanvas && previousCtx);
      if (crossfade) {
        previousCtx.clearRect(0, 0, SCENE_W, SCENE_H);
        previousCtx.drawImage(canvas, 0, 0);
        previousCanvas.classList.add("is-visible");
        canvas.classList.add("is-scene-hidden");
      }

      scene = next;
      currentId = id;
      scene.build(baseCtx, SCENE_W, SCENE_H);
      ctx.drawImage(base, 0, 0);
      scene.frame(ctx, SCENE_W, SCENE_H, 0);

      if (crossfade) {
        window.requestAnimationFrame(() => {
          canvas.classList.remove("is-scene-hidden");
          previousCanvas.classList.remove("is-visible");
        });
        transitionTimer = window.setTimeout(() => {
          previousCtx.clearRect(0, 0, SCENE_W, SCENE_H);
        }, 820);
      }

      if (!reduceMotion) {
        startedAt = window.performance.now();
        raf = window.requestAnimationFrame(tick);
      }

      canvas.dataset.scene = id;
      buttons.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.scene === id)));
      return true;
    };

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => mount(btn.dataset.scene));
    });

    return {
      available: true,
      mount,
      current: () => currentId,
      stop() {
        window.cancelAnimationFrame(raf);
      },
    };
  })();

  /* ==================================================================
     2. PİKSEL DAKTİLO (typewriter)
     ================================================================== */
  const SLOGANS = [
    { a: "[özgür] olmalısın neden mi", b: "çünkü [özgürlük] senin hakkın" },
    { a: "[gizli] olmalısın neden mi", b: "çünkü [gizlilik] senin hakkın" },
    { a: "[sınır tanımaz] olmalısın neden mi", b: "çünkü [hız] senin hakkın" },
    { a: "[kontrol sahibi] olmalısın neden mi", b: "çünkü [internet] senin hakkın" },
  ];

  const SLOGAN_KEYS = [
    ["site.slogan.freeA", "site.slogan.freeB"],
    ["site.slogan.privateA", "site.slogan.privateB"],
    ["site.slogan.limitlessA", "site.slogan.limitlessB"],
    ["site.slogan.controlA", "site.slogan.controlB"],
  ];
  const localizedSlogans = () =>
    SLOGANS.map((slogan, index) => {
      const pair = SLOGAN_KEYS[index] || [];
      return { a: tr(pair[0], slogan.a), b: tr(pair[1], slogan.b) };
    });

  const typewriter = (() => {
    const line1 = $("#tw-line-1");
    const line2 = $("#tw-line-2");
    if (!line1 || !line2) return { slogan: 0, text: "" };

    const TYPE_MS = 75;
    const HOLD_MS = 1600;
    const DELETE_MS = 40;
    const GAP_MS = 260;

    const tokenize = (text) => {
      const out = [];
      let accent = false;
      for (const ch of text) {
        if (ch === "[") {
          out.push({ ch, cls: "tw-bracket" });
          accent = true;
          continue;
        }
        if (ch === "]") {
          out.push({ ch, cls: "tw-bracket" });
          accent = false;
          continue;
        }
        out.push({ ch, cls: accent ? "tw-accent" : "tw-text" });
      }
      return out;
    };

    let TOKENS = localizedSlogans().map((s) => [tokenize(s.a), tokenize(s.b)]);
    const textOf = (tokens) => tokens.map((t) => t.ch).join("");

    const render = (line, tokens, count) => {
      let html = "";
      let current = null;
      for (let i = 0; i < count; i++) {
        const token = tokens[i];
        const ch = token.ch === "&" ? "&amp;" : token.ch === "<" ? "&lt;" : token.ch;
        if (token.cls !== current) {
          if (current) html += "</span>";
          html += `<span class="${token.cls}">`;
          current = token.cls;
        }
        html += ch;
      }
      if (current) html += "</span>";
      line.innerHTML = html;
    };

    const textEl = (line) => {
      let holder = $(".tw-text", line);
      if (!holder) {
        holder = document.createElement("span");
        holder.className = "tw-text";
        line.appendChild(holder);
      }
      return holder;
    };

    const caret = document.createElement("span");
    caret.className = "caret";
    caret.setAttribute("aria-hidden", "true");

    let index = 0;
    let phase = "type";
    let typed = 0;
    let timer = 0;

    const totalOf = (i) => TOKENS[i][0].length + TOKENS[i][1].length;

    const paint = () => {
      const [a, b] = TOKENS[index];
      const aCount = Math.min(typed, a.length);
      const bCount = Math.max(0, typed - a.length);
      render(textEl(line1), a, aCount);
      render(textEl(line2), b, bCount);

      // imleç yazılmakta olan satırın sonunda durur
      const active = bCount > 0 || aCount === a.length ? line2 : line1;
      active.appendChild(caret);
      line2.classList.toggle("is-active", active === line2);
      line1.classList.toggle("is-active", active === line1);
    };

    const tick = () => {
      if (phase === "type") {
        typed += 1;
        paint();
        if (typed >= totalOf(index)) {
          phase = "hold";
          timer = window.setTimeout(tick, HOLD_MS);
        } else {
          timer = window.setTimeout(tick, TYPE_MS);
        }
        return;
      }

      if (phase === "hold") {
        phase = "delete";
        timer = window.setTimeout(tick, DELETE_MS);
        return;
      }

      typed -= 1;
      paint();
      if (typed <= 0) {
        typed = 0;
        index = (index + 1) % TOKENS.length;
        phase = "type";
        timer = window.setTimeout(tick, GAP_MS);
      } else {
        timer = window.setTimeout(tick, DELETE_MS);
      }
    };

    paint();

    if (reduceMotion) {
      // Hareket azaltma: yazma animasyonu yok, sloganlar sabit sırayla döner.
      const show = (i) => {
        index = i;
        typed = totalOf(i);
        paint();
      };
      show(0);
      window.setInterval(() => show((index + 1) % TOKENS.length), 5000);
    } else {
      timer = window.setTimeout(tick, 420);
    }

    return {
      refresh() {
        window.clearTimeout(timer);
        TOKENS = localizedSlogans().map((s) => [tokenize(s.a), tokenize(s.b)]);
        index = 0;
        phase = "type";
        typed = 0;
        paint();
        if (!reduceMotion) timer = window.setTimeout(tick, 420);
      },
      get slogan() {
        return index;
      },
      get text() {
        return [line1.textContent.trim(), line2.textContent.trim()].join(" / ");
      },
      get fullText() {
        return [textOf(TOKENS[index][0]), textOf(TOKENS[index][1])].join(" / ");
      },
      stop() {
        window.clearTimeout(timer);
      },
    };
  })();

  /* ==================================================================
     3. İNDİRME: işletim sistemi algılama + GitHub canlı sayaç
     ================================================================== */
  // Sürüm dosyaları: **tek doğruluk kaynağı**. `site/index.html` bağlantıları
  // ve CI'daki yayın adımları aynı adları kullanır (tireli, sürüm önekli).
  const RELEASE_BASE = "https://github.com/OMGesce11/Cracknostu/releases/download/latest/";
  const RELEASE_FILES = {
    "windows/exe": "Cracknostu-1.0.0-setup.exe",
    "windows/msi": "Cracknostu-1.0.0.msi",
    "linux/appimage": "Cracknostu-1.0.0-x86_64.AppImage",
    "linux/deb": "Cracknostu-1.0.0-amd64.deb",
    "android/apk": "Cracknostu-1.0.0-universal.apk",
  };
  const releaseUrlFor = (platform, file) => {
    const name = RELEASE_FILES[`${platform}/${file}`];
    return name ? `${RELEASE_BASE}${name}` : null;
  };

  const PLATFORM_TEXT = {
    windows: { name: "Windows", primary: "Windows için indir (.exe)" },
    linux: { name: "Linux", primary: "Linux için indir (.AppImage)" },
    android: { name: "Android", primary: "Android için indir (.apk)" },
    mac: { name: "macOS", primary: "GitHub sürümlerini aç" },
    unknown: { name: "bilinmeyen cihaz", primary: "Tüm sürümleri GitHub'da aç" },
  };

  const platformText = () => ({
    windows: { name: "Windows", primary: tr("site.downloadFor", PLATFORM_TEXT.windows.primary) },
    linux: { name: "Linux", primary: tr("site.platform.linux", PLATFORM_TEXT.linux.primary) },
    android: { name: "Android", primary: tr("site.platform.android", PLATFORM_TEXT.android.primary) },
    mac: { name: "macOS", primary: tr("site.platform.mac", PLATFORM_TEXT.mac.primary) },
    unknown: { name: tr("site.platform.unknownDevice", PLATFORM_TEXT.unknown.name), primary: tr("site.platform.unknown", PLATFORM_TEXT.unknown.primary) },
  });

  const detectOS = () => {
    const ua = navigator.userAgent || "";
    const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
    const all = `${ua} ${platform}`;

    if (/android/i.test(ua)) return "android";
    if (/iphone|ipad|ipod/i.test(ua)) return "mac";
    if (/windows|win32|win64|wow64/i.test(all)) return "windows";
    if (/mac os x|macintosh/i.test(all)) return "mac";
    if (/android/i.test(all)) return "android";
    if (/linux|x11|cros|ubuntu|fedora/i.test(all)) return "linux";
    return "unknown";
  };

  const detectedOS = detectOS();

  const initDownloads = () => {
    $$("[data-dl-root]").forEach((root) => {
      const buttons = $$(".dl-btn", root);
      const detect = $("[data-dl-detect]", root);
      const primary = $("[data-dl-primary]", root);
      const primaryText = $("[data-dl-primary-text]", root);

      buttons.forEach((btn) => {
        const href = releaseUrlFor(btn.dataset.platform, btn.dataset.file);
        if (href) btn.href = href;
        const sameOS = btn.dataset.platform === detectedOS;
        btn.classList.toggle("is-platform", sameOS);
        btn.setAttribute("aria-label", `${btn.querySelector("strong").textContent} ${btn.querySelector("small").textContent} indir`);
      });

      const recommended = buttons.find((btn) => btn.dataset.platform === detectedOS);
      const chosenFile = detectedOS === "windows" ? "exe" : detectedOS === "linux" ? "appimage" : detectedOS === "android" ? "apk" : "";
      buttons.forEach((btn) => {
        const isPrimary = Boolean(chosenFile) && btn.dataset.platform === detectedOS && btn.dataset.file === chosenFile;
        btn.classList.toggle("is-primary", isPrimary);
        btn.classList.toggle("is-recommended", isPrimary);
      });
      const texts = platformText();
      if (detectedOS === "windows" || detectedOS === "linux") {
        const wanted = detectedOS === "windows" ? "exe" : "appimage";
        const chosen = buttons.find((b) => b.dataset.platform === detectedOS && b.dataset.file === wanted);
        if (primary && chosen) {
          primary.href = chosen.href;
          if (primaryText) primaryText.textContent = texts[detectedOS].primary;
        }
        if (detect) detect.textContent = tr("site.platform.detected", `Cihazın: ${texts[detectedOS].name} · doğrudan indirme hazır`, { device: texts[detectedOS].name });
      } else if (detectedOS === "android") {
        if (primary && recommended) {
          primary.href = recommended.href;
          if (primaryText) primaryText.textContent = texts.android.primary;
        }
        if (detect) detect.textContent = tr("site.platform.androidReady", "Cihazın: Android · .apk doğrudan indirilebilir");
      } else if (detectedOS === "mac") {
        if (primary) primary.href = "https://github.com/OMGesce11/Cracknostu/releases";
        if (primaryText) primaryText.textContent = texts.mac.primary;
        if (detect) detect.textContent = tr("site.platform.macNote", "Cihazın: macOS · masaüstü paketi Windows ve Linux için yayında");
      } else {
        if (primary) primary.href = "https://github.com/OMGesce11/Cracknostu/releases";
        if (primaryText) primaryText.textContent = texts.unknown.primary;
        if (detect) detect.textContent = tr("site.platform.unknownDetect", "Cihazın algılanamadı · tüm paketler aşağıda");
      }
    });
  };

  const counter = (() => {
    const badge = $("#download-counter");
    const number = $("#counter-num");
    const source = $("#counter-src");
    const state = { value: 0, status: "loading" };

    const format = (n) => n.toLocaleString("tr-TR");
    const setStatus = (status, label) => {
      state.status = status;
      if (badge) {
        badge.dataset.state = status;
        badge.classList.toggle("is-offline", status !== "live" && status !== "cached");
      }
      if (source) source.textContent = label;
    };

    const animate = (target) => {
      if (!number) return;
      if (reduceMotion || target === 0) {
        number.textContent = format(target);
        state.value = target;
        return;
      }
      const start = performance.now();
      const duration = 1500;
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const value = Math.round(target * eased);
        number.textContent = format(value);
        state.value = value;
        if (t < 1) window.requestAnimationFrame(step);
      };
      window.requestAnimationFrame(step);
    };

    const sumReleases = (releases) =>
      releases.reduce(
        (total, release) =>
          total + (release.assets || []).reduce((sum, asset) => sum + (Number(asset.download_count) || 0), 0),
        0,
      );

    const run = async () => {
      setStatus("loading", tr("site.counter.loading", "GitHub · yükleniyor"));
      try {
        const response = await fetch("https://api.github.com/repos/OMGesce11/Cracknostu/releases?per_page=100", {
          headers: { Accept: "application/vnd.github+json" },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const releases = await response.json();
        if (!Array.isArray(releases)) throw new Error("beklenmeyen yanıt");
        const total = sumReleases(releases);
        animate(total);
        setStatus("live", tr("site.githubLive", "GitHub · canlı"));
        try {
          window.localStorage.setItem("cracknostu.downloads", String(total));
        } catch {
          /* depolama kapalı olabilir */
        }
      } catch {
        let cached = 0;
        try {
          cached = Number(window.localStorage.getItem("cracknostu.downloads") || 0);
        } catch {
          cached = 0;
        }
        if (cached > 0) {
          animate(cached);
          setStatus("cached", tr("site.counter.lastKnown", "GitHub · son bilinen"));
        } else {
          if (number) number.textContent = "—";
          setStatus("offline", "GitHub verisi şu an alınamadı");
        }
      }
    };

    return { run, state: () => ({ ...state, text: number ? number.textContent : "" }) };
  })();

  /* ==================================================================
     4. YUKARIDAN AŞAĞIYA SÜZÜLME
     ================================================================== */
  const reveal = (() => {
    const items = $$("[data-reveal]");
    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return { total: items.length, visible: () => items.length };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        // Aynı anda görünen öğeler 100 ms'lik adımlarla, yukarıdan aşağıya süzülür.
        entries.forEach((entry, i) => {
          if (!entry.isIntersecting) return;
          if (!reduceMotion) entry.target.style.transitionDelay = `${Math.min(i * 100, 400)}ms`;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
    );

    items.forEach((el) => observer.observe(el));
    return {
      total: items.length,
      visible: () => items.filter((el) => el.classList.contains("is-visible")).length,
    };
  })();

  /* ==================================================================
     5. DEMOLAR: video varsa video, yoksa canlı simülasyon
     ================================================================== */
  const initVideos = () => {
    $$("[data-demo]").forEach((frame) => {
      const video = $("[data-demo-video]", frame);
      if (!video) return;

      let settled = false;
      const useVideo = () => {
        if (settled) return;
        settled = true;
        frame.classList.add("has-video");
      };
      const useFallback = () => {
        if (settled) return;
        settled = true;
        frame.classList.remove("has-video");
      };

      video.addEventListener("canplay", useVideo, { once: true });
      video.addEventListener("loadeddata", useVideo, { once: true });
      video.addEventListener("error", useFallback, { once: true });

      const src = video.getAttribute("src");
      if (src) {
        video.load();
        const play = video.play();
        if (play && typeof play.catch === "function") play.catch(() => {});
      } else {
        useFallback();
      }

      // Dosya yoksa tarayıcı her zaman `error` vermeyebilir: sessiz bekleme sonrası kontrol.
      window.setTimeout(() => {
        if (!settled && (video.readyState || 0) < 2) useFallback();
      }, 2600);
    });
  };

  /* Yeni vitrinler tek bir zaman çizelgesinden çizilir. Ekran dışında veya
     gizli sekmede rAF yoktur; dönüşte süre atlamaz, kaldığı kareden sürer.
     Video yedeği sonradan gelirse alttaki simülasyon da durur. */
  const demoControllers = [];
  const animateDemo = (frame, duration, paint, cleanup = () => {}) => {
    let elapsed = 0;
    let lastTime = 0;
    let raf = 0;
    let inView = !("IntersectionObserver" in window);
    let pageActive = true;
    let stopped = false;
    let observer = null;
    let videoObserver = null;

    const tick = (now) => {
      elapsed += Math.max(0, now - lastTime);
      lastTime = now;
      paint(elapsed % duration);
      raf = window.requestAnimationFrame(tick);
    };

    const sync = () => {
      if (stopped) return;
      const running = inView && pageActive && !document.hidden && !frame.classList.contains("has-video");
      frame.dataset.demoRunning = String(running);
      if (running && !raf) {
        lastTime = window.performance.now();
        raf = window.requestAnimationFrame(tick);
      } else if (!running && raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const hide = () => { pageActive = false; sync(); };
    const show = () => { pageActive = true; sync(); };

    paint(0);
    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.target !== frame) return;
          inView = entry.isIntersecting;
          sync();
        });
      }, { threshold: 0 });
      observer.observe(frame);
    }
    if ("MutationObserver" in window && $("[data-demo-video]", frame)) {
      videoObserver = new MutationObserver(sync);
      videoObserver.observe(frame, { attributes: true, attributeFilter: ["class"] });
    }
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    sync();

    const controller = {
      stop() {
        stopped = true;
        window.cancelAnimationFrame(raf);
        raf = 0;
        frame.dataset.demoRunning = "false";
        if (observer) observer.disconnect();
        if (videoObserver) videoObserver.disconnect();
        document.removeEventListener("visibilitychange", sync);
        window.removeEventListener("pagehide", hide);
        window.removeEventListener("pageshow", show);
        cleanup();
      },
    };
    demoControllers.push(controller);
    return controller;
  };

  const demos = {
    studio(frame) {
      const photo = $("[data-studio-photo]", frame);
      const title = $("[data-studio-title]", frame);
      const sub = $("[data-studio-sub]", frame);
      const cursor = $("[data-studio-cursor]", frame);
      const tools = $$(".studio-tools span", frame);
      if (!photo || !title) return;

      const words = ["Yazıyı değiştir", "Başlık artık senin", "Bu sayfa senin"];
      const colors = ["#D9534F", "#F08A4B", "#2E7D6B"];
      const poses = [
        { x: 0, y: 0, r: 0, cx: -4, cy: -10 },
        { x: 88, y: 10, r: 6, cx: 96, cy: 24 },
        { x: 34, y: -4, r: -5, cx: 40, cy: 4 },
      ];
      let manual = false, x = 0, y = 0, pointer = null, lastIndex = -1;
      const paint = (time) => {
        if (manual) return;
        const i = Math.floor(time / 2400) % poses.length;
        const next = poses[(i + 1) % poses.length];
        const pose = poses[i];
        const progress = Math.max(0, Math.min(1, (time % 2400 - 1200) / 1000));
        const smooth = progress * progress * (3 - 2 * progress);
        const lerp = (a, b) => a + (b - a) * smooth;
        photo.style.transform = `translate(${lerp(pose.x, next.x)}px, ${lerp(pose.y, next.y)}px) rotate(${lerp(pose.r, next.r)}deg)`;
        if (cursor) cursor.style.transform = `translate(${lerp(pose.cx, next.cx)}px, ${lerp(pose.cy, next.cy)}px)`;
        if (lastIndex !== i) {
          title.textContent = words[i]; title.style.color = colors[i];
          if (sub) sub.textContent = i % 2 ? "sürükle · bırak · kaydet" : "tıkla · yaz · kaydet";
          tools.forEach((tool, k) => tool.classList.toggle("is-active", k === i % tools.length));
          lastIndex = i;
        }
      };
      const move = () => { photo.style.transform = `translate(${x}px, ${y}px)`; };
      photo.addEventListener("pointerdown", (event) => {
        manual = true; pointer = { x: event.clientX - x, y: event.clientY - y };
        photo.setPointerCapture?.(event.pointerId); event.preventDefault();
      });
      photo.addEventListener("pointermove", (event) => {
        if (!pointer) return;
        x = Math.max(-10, Math.min(120, event.clientX - pointer.x));
        y = Math.max(-15, Math.min(35, event.clientY - pointer.y)); move();
      });
      const release = () => { pointer = null; };
      photo.addEventListener("pointerup", release); photo.addEventListener("pointercancel", release);
      photo.addEventListener("keydown", (event) => {
        const moves = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] };
        const delta = moves[event.key]; if (!delta) return;
        manual = true; x = Math.max(-10, Math.min(120, x + delta[0])); y = Math.max(-15, Math.min(35, y + delta[1])); move(); event.preventDefault();
      });
      if (reduceMotion) { paint(0); frame.dataset.demoRunning = "false"; }
      else animateDemo(frame, poses.length * 2400, paint);
    },

    cipher(frame) {
      const panel = $("[data-cipher-panel]", frame);
      const plain = $("[data-cipher-plain]", frame);
      const symbols = $("[data-cipher-symbols]", frame);
      const status = $("[data-cipher-status]", frame);
      if (!panel || !plain || !symbols || !status) return;

      // Yalnızca görsel anlatım; gerçek AES-256-GCM motoru uygulamadadır.
      // Bu alfabenin tüm glifleri yerel piksel fontunun Latin alt kümesindedir.
      const alphabet = ["§", "¶", "¤", "¥", "#", "%", "&", "*", "+", "=", "<", ">"];
      const chars = Array.from(plain.textContent);
      const encoded = chars.map((ch, i) => /\s/.test(ch) ? ch : alphabet[(ch.codePointAt(0) + i) % alphabet.length]);
      const cells = chars.map(() => {
        const cell = document.createElement("span");
        cell.className = "cipher-glyph";
        return cell;
      });
      symbols.replaceChildren(...cells);

      const TYPE_MS = chars.length * 75;
      const ENCODE_AT = TYPE_MS + 650;
      const SEAL_AT = ENCODE_AT + chars.length * 110;
      const SEALED_AT = SEAL_AT + 420;
      const DURATION = SEALED_AT + 2200;
      let previousTyped = -1;
      let previousEncoded = -1;

      const paint = (time) => {
        const typed = reduceMotion ? chars.length : Math.min(chars.length, Math.floor(time / 75));
        const count = reduceMotion ? chars.length : Math.max(0, Math.min(chars.length, Math.floor((time - ENCODE_AT) / 110)));
        const stage = reduceMotion || time >= SEALED_AT ? "sealed"
          : time >= SEAL_AT ? "sealing" : time >= ENCODE_AT ? "encoding"
          : time >= TYPE_MS ? "plain" : "typing";

        if (typed !== previousTyped) {
          plain.textContent = chars.slice(0, typed).join("");
          previousTyped = typed;
        }
        if (typed !== Number(panel.dataset.typed) || count !== previousEncoded) {
          cells.forEach((cell, i) => {
            cell.textContent = i < typed ? (i < count ? encoded[i] : chars[i]) : "";
            cell.classList.toggle("is-encoded", i < count);
          });
          previousEncoded = count;
          panel.dataset.typed = String(typed);
          panel.dataset.encoded = String(count);
        }
        if (panel.dataset.cipherStage !== stage) {
          panel.dataset.cipherStage = stage;
          status.textContent = {
            typing: "Not yazılıyor",
            plain: "Düz not · bu cihazda",
            encoding: "Sembollere dönüşüyor",
            sealing: "Kilit mühürleniyor",
            sealed: "Mühürlü",
          }[stage];
        }
      };

      if (reduceMotion) {
        // HTML'in ilk aşamasıyla aynı olsa da sabit son durum mutlaka çizilir.
        panel.dataset.cipherStage = "";
        paint(SEALED_AT);
        frame.dataset.demoRunning = "false";
      } else {
        panel.dataset.cipherStage = "";
        animateDemo(frame, DURATION, paint);
      }
    },

    offline(frame) {
      const net = $(".offline-net", frame);
      const label = $("[data-offline-label]", frame);
      const ribbon = $("[data-offline-ribbon]", frame);
      const text = $("[data-offline-text]", frame);
      const skeletons = $$("[data-skeleton]", frame);
      if (!net || !label) return;

      const run = () => {
        net.classList.remove("is-off");
        label.textContent = "bağlantı var";
        if (ribbon) ribbon.classList.remove("is-on");
        if (text) text.classList.remove("is-on");
        skeletons.forEach((s) => (s.style.opacity = "1"));

        window.setTimeout(() => {
          net.classList.add("is-off");
          label.textContent = "bağlantı yok · uçak modu";
        }, 1500);

        window.setTimeout(() => {
          if (ribbon) ribbon.classList.add("is-on");
          if (text) text.classList.add("is-on");
          skeletons.forEach((s) => (s.style.opacity = "0.25"));
        }, 2200);
      };

      run();
      if (!reduceMotion) window.setInterval(run, 6000);
    },

    split(frame) {
      const scene = $("[data-split-scene]", frame);
      if (!scene) return;
      const modes = ["v", "h", "4"];
      let i = 0;
      const apply = () => {
        scene.dataset.mode = modes[i % modes.length];
        i += 1;
      };
      apply();
      if (!reduceMotion) window.setInterval(apply, 2800);
    },

    p2p(frame) {
      const packet = $(".p2p-packet", frame);
      const lane = $(".p2p-lane", frame);
      const sender = $(".p2p-node--sender .demo-avatar", frame);
      const receiver = $(".p2p-node--receiver .demo-avatar", frame);
      const line = $(".p2p-lane-line", frame);
      const progressbar = $("[data-p2p-progressbar]", frame);
      const progressFill = $("[data-p2p-progress]", frame);
      const percentLabel = $("[data-p2p-percent]", frame);
      const statusLabel = $("[data-p2p-status]", frame);
      const fileCheck = $("[data-p2p-check]", frame);
      const downloadBadge = $("[data-p2p-badge]", frame);
      if (!packet || !lane || !sender || !receiver || !progressbar || !progressFill || !percentLabel || !statusLabel) return;

      // Uçlar gerçek avatar merkezlerinden ölçülür: sabit ±34px uçuş yoktur.
      let path = { x1: 0, y1: 0, x2: 100, y2: 0 };
      let ratio = 0;
      const positionPacket = () => {
        const x = path.x1 + (path.x2 - path.x1) * ratio;
        const y = path.y1 + (path.y2 - path.y1) * ratio - Math.sin(ratio * Math.PI) * 14;
        packet.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
      };
      const measure = () => {
        const area = lane.getBoundingClientRect();
        const left = sender.getBoundingClientRect();
        const right = receiver.getBoundingClientRect();
        if (!area.width) return;
        // Reveal'ın üst katmandaki scale geçişi ölçümü küçültmesin.
        const scaleX = lane.offsetWidth ? area.width / lane.offsetWidth : 1;
        const scaleY = lane.offsetHeight ? area.height / lane.offsetHeight : 1;
        path = {
          x1: (left.left + left.width / 2 - area.left) / scaleX,
          y1: (left.top + left.height / 2 - area.top) / scaleY,
          x2: (right.left + right.width / 2 - area.left) / scaleX,
          y2: (right.top + right.height / 2 - area.top) / scaleY,
        };
        if (line) {
          line.style.left = `${path.x1}px`;
          line.style.width = `${Math.max(0, path.x2 - path.x1)}px`;
          line.style.top = `${path.y1}px`;
        }
        positionPacket();
      };
      const FLIGHT_AT = 650 + 520;
      const COMPLETE_AT = FLIGHT_AT + 4800;
      const DURATION = COMPLETE_AT + 2600;
      let previousProgress = -1;

      const paint = (time) => {
        ratio = Math.max(0, Math.min(1, (time - FLIGHT_AT) / 4800));
        const stage = time < 650 ? "ready" : time < FLIGHT_AT ? "paste"
          : time < COMPLETE_AT ? "transferring" : "complete";
        const progress = Math.floor(ratio * 100);
        if (previousProgress !== progress) {
          progressFill.style.width = `${progress}%`;
          percentLabel.textContent = `${progress}%`;
          progressbar.setAttribute("aria-valuenow", String(progress));
          previousProgress = progress;
        }
        positionPacket();
        if (frame.dataset.demoPhase !== stage) {
          frame.dataset.demoPhase = stage;
          packet.classList.toggle("is-paste", stage === "paste");
          packet.classList.toggle("is-transferring", stage === "transferring");
          packet.classList.toggle("is-complete", stage === "complete");
          statusLabel.textContent = reduceMotion ? "Ctrl+V · aktarım simülasyonu hazır" : {
            ready: "Ctrl+V · gönderilmeye hazır",
            paste: "Ctrl+V · dosya yapıştırılıyor",
            transferring: "WebRTC · doğrudan gönderiliyor",
            complete: "Aktarım tamamlandı · İndirildi",
          }[stage];
          if (fileCheck) fileCheck.classList.toggle("is-visible", stage === "complete");
          if (downloadBadge) downloadBadge.hidden = stage !== "complete";
        }
        if (downloadBadge) {
          downloadBadge.style.opacity = stage === "complete" && Math.floor((time - COMPLETE_AT) / 400) % 2 ? "0.35" : "1";
        }
      };

      measure();
      let resizeObserver = null;
      if ("ResizeObserver" in window) {
        resizeObserver = new ResizeObserver(measure);
        resizeObserver.observe(lane);
      } else {
        window.addEventListener("resize", measure);
      }
      if (reduceMotion) {
        paint(0);
        frame.dataset.demoRunning = "false";
      } else {
        animateDemo(frame, DURATION, paint, () => {
          if (resizeObserver) resizeObserver.disconnect();
          else window.removeEventListener("resize", measure);
        });
      }
    },

    cobrowse(frame) {
      const cursors = $$(".room-cursor", frame);
      const rings = $$(".room-click-ring", frame);
      const bars = $$(".voice-bars i", frame);
      const paths = [
        [[18, 54], [43, 35], [64, 64], [31, 72]],
        [[66, 30], [52, 66], [24, 43], [58, 24]],
      ];
      const SEGMENT_MS = 2100;
      const paint = (time) => {
        cursors.forEach((cursor, index) => {
          const path = paths[index % paths.length];
          const clock = reduceMotion ? 0 : (time + index * 730) / SEGMENT_MS;
          const segment = Math.floor(clock) % path.length;
          const part = clock % 1;
          const from = path[segment];
          const to = path[(segment + 1) % path.length];
          const t = Math.min(1, part / 0.65);
          const eased = t * t * (3 - 2 * t);
          cursor.style.left = `${(from[0] + (to[0] - from[0]) * eased).toFixed(2)}%`;
          cursor.style.top = `${(from[1] + (to[1] - from[1]) * eased).toFixed(2)}%`;
          const click = (part - 0.7) / 0.28;
          const clicking = !reduceMotion && click >= 0 && click < 1;
          cursor.classList.toggle("is-clicking", clicking);
          const ring = rings[index];
          if (ring) {
            ring.style.left = `${to[0]}%`;
            ring.style.top = `${to[1]}%`;
            ring.style.opacity = clicking ? String(1 - click) : "0";
            ring.style.transform = `translate(-50%, -50%) scale(${clicking ? 0.35 + click * 1.5 : 0.35})`;
          }
        });
        bars.forEach((bar, index) => {
          const wave = reduceMotion ? [0, 0.5, 1, 0.5, 0][index % 5]
            : (Math.sin(time / 135 + index * 1.7) + Math.sin(time / 237 + index)) / 4 + 0.5;
          bar.style.height = `${4 + Math.round(wave * 9)}px`;
        });
      };
      if (reduceMotion) {
        paint(0);
        frame.dataset.demoRunning = "false";
      } else {
        animateDemo(frame, paths[0].length * SEGMENT_MS, paint);
      }
    },
  };

  const initDemos = () => {
    $$("[data-demo]").forEach((frame) => {
      const kind = frame.dataset.demo;
      if (demos[kind]) demos[kind](frame);
    });
  };

  /* ==================================================================
     6. ARKA PLAN YILDIZLARI
     Tam ekran, düşük çözünürlüklü sabit tuval: piksel yıldızlar yavaşça
     süzülür ve parıldar. `image-rendering: pixelated` ile keskin kalır.
     ================================================================== */
  const stars = (() => {
    const canvas = $("#site-stars");
    if (!canvas) return { available: false };
    const ctx = canvas.getContext("2d");
    if (!ctx) return { available: false };

    const SCALE = 3; // bir yıldız pikseli = 3 CSS piksel
    const palette = ["#60a5fa", "#93c5fd", "#f59e0b", "#e2e8f0"];
    let particles = [];
    let raf = 0;
    let startedAt = 0;
    let W = 0;
    let H = 0;

    const seed = (count) => {
      particles = Array.from({ length: count }, (_, index) => ({
        x: Math.random() * W,
        y: Math.random() * H,
        speed: 1.5 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
        drift: (Math.random() - 0.5) * 0.5,
        color: palette[index % palette.length],
        size: Math.random() > 0.86 ? 2 : 1,
      }));
    };

    const resize = () => {
      W = Math.max(80, Math.round(window.innerWidth / SCALE));
      H = Math.max(80, Math.round(window.innerHeight / SCALE));
      canvas.width = W;
      canvas.height = H;
      const density = Math.min(190, Math.max(70, Math.round((W * H) / 2600)));
      seed(density);
    };

    const paint = (now) => {
      const t = (now - startedAt) / 1000;
      ctx.clearRect(0, 0, W, H);
      particles.forEach((star) => {
        const y = ((star.y - t * star.speed) % H + H) % H;
        const x = ((star.x + Math.sin(t * 0.25 + star.phase) * 6 + t * star.drift) % W + W) % W;
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.8 + star.phase));
        ctx.globalAlpha = twinkle * 0.75;
        ctx.fillStyle = star.color;
        ctx.fillRect(Math.round(x), Math.round(y), star.size, star.size);
      });
      ctx.globalAlpha = 1;
      raf = window.requestAnimationFrame(paint);
    };

    resize();
    window.addEventListener("resize", () => {
      window.clearTimeout(resize._timer);
      resize._timer = window.setTimeout(resize, 180);
    });

    if (!reduceMotion) {
      startedAt = window.performance.now();
      raf = window.requestAnimationFrame(paint);
    } else {
      ctx.clearRect(0, 0, W, H);
      particles.forEach((star) => {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = star.color;
        ctx.fillRect(Math.round(star.x), Math.round(star.y), star.size, star.size);
      });
      ctx.globalAlpha = 1;
    }

    return {
      available: true,
      get count() {
        return particles.length;
      },
      stop() {
        window.cancelAnimationFrame(raf);
      },
    };
  })();

  /* ==================================================================
     7. CTA DAKTİLO DÖNGÜSÜ (yaz / bekle / sil, yanıp sönen kalın imleç)
     ================================================================== */
  const CTA_LINES = [
    "Senin özgürlüğün çok önemli.",
    "Senin mutlu olman çok değerli.",
    "Sınırlarla uğraşma; sınır istemiyorsan burası senin evin gibi hisset.",
  ];

  const ctaLines = () => [
    tr("site.cta.line1", CTA_LINES[0]),
    tr("site.cta.line2", CTA_LINES[1]),
    tr("site.cta.line3", CTA_LINES[2]),
  ];

  const ctaType = (() => {
    const target = $("#cta-type-text");
    let lines = ctaLines();
    if (!target) return { available: false, lines, text: "" };

    const TYPE_MS = 46;
    const HOLD_MS = 2100;
    const DELETE_MS = 24;
    const GAP_MS = 420;

    let line = 0;
    let caret = 0;
    let deleting = false;

    const step = () => {
      const text = lines[line];
      if (!deleting) {
        caret += 1;
        target.textContent = text.slice(0, caret);
        if (caret >= text.length) {
          deleting = true;
          window.setTimeout(step, HOLD_MS);
          return;
        }
        window.setTimeout(step, TYPE_MS);
        return;
      }
      caret -= 1;
      target.textContent = text.slice(0, Math.max(0, caret));
      if (caret <= 0) {
        deleting = false;
        line = (line + 1) % lines.length;
        window.setTimeout(step, GAP_MS);
        return;
      }
      window.setTimeout(step, DELETE_MS);
    };

    target.textContent = lines[0].slice(0, 1);
    caret = 1;
    if (!reduceMotion) window.setTimeout(step, TYPE_MS);
    else target.textContent = lines.join(" ");

    return {
      available: true,
      get lines() {
        return lines;
      },
      refresh() {
        lines = ctaLines();
        line = 0;
        caret = 0;
        deleting = false;
        target.textContent = reduceMotion ? lines.join(" ") : lines[0].slice(0, 1);
        if (!reduceMotion) {
          caret = 1;
          window.setTimeout(step, TYPE_MS);
        }
      },
      get text() {
        return target.textContent || "";
      },
    };
  })();

  /* ==================================================================
     BAŞLAT
     ================================================================== */
  const boot = () => {
    scenes.mount("sunset");
    initDownloads();
    initVideos();
    initDemos();
    counter.run();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }

  /* Otomatik testler ve hata ayıklama için küçük, salt okunur köprü. */
  window.cracknostuSite = {
    os: detectedOS,
    refreshLanguage() {
      if (typewriter.refresh) typewriter.refresh();
      if (ctaType.refresh) ctaType.refresh();
      initDownloads();
      const source = $("#counter-src");
      if (source) source.textContent = tr("site.githubLive", "GitHub · canlı");
    },
    sunset: scenes,
    scenes,
    stars,
    ctaType,
    typewriter,
    reveal,
    counter,
    demos: {
      stop() { demoControllers.forEach((controller) => controller.stop()); },
    },
    get hasVideo() {
      return Boolean($(".browser.has-video"));
    },
    get demoMode() {
      const frame = $(".browser");
      return frame && frame.classList.contains("has-video") ? "video" : "simulation";
    },
  };
})();

/* Kart ve düğme ışığı fare/kalemle izler; dokunmatik ekranda statiktir. */
(() => {
  document.querySelectorAll(".browser, .dl-btn, .dl-primary, .nav-session, .session-cta, .cb-btn").forEach((item) => {
    if (item.matches(".browser")) item.classList.add("spotlight-card");
    else item.classList.add("spotlight-control");
    item.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      const rect = item.getBoundingClientRect();
      item.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
      item.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
    });
  });
})();
