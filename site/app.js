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
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.documentElement.classList.add("js");

  /* ==================================================================
     1. PİKSEL GÜN BATIMI
     Sanat tuvali, hero'nun CSS ölçüsünün ~1/3'ü kadar çözünürlükte çizilir
     ve `image-rendering: pixelated` ile büyütülür: keskin pikseller elde
     edilir, ufuk çizgisi her ekranda tam ortada kalır.
     ================================================================== */
  const sunset = (() => {
    const canvas = $("#sunset");
    if (!canvas) return { drawn: false };
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return { drawn: false };

    const PIXEL = 3; // bir sanat pikseli kaç CSS pikseli
    const sky = [
      "#1A1429", "#1F1530", "#261737", "#30193B", "#3D1D3F", "#4E2243", "#612948", "#76314C",
      "#8C3A4D", "#A4434E", "#BC4C4E", "#D9534F", "#E5694C", "#EF7C4A", "#F08A4B", "#F4A458",
      "#F7C566", "#FFD98C",
    ];
    const RNG_SEED = 20260107;

    let base = document.createElement("canvas");
    let baseCtx = base.getContext("2d");
    let W = 0;
    let H = 0;
    let horizon = 0;
    let sun = { x: 0, y: 0, r: 0 };
    let shimmer = [];
    let stars = [];
    let frame = 0;
    let raf = 0;

    const rgb = (hex) => [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ];
    const mix = (a, b, t) => {
      const A = rgb(a);
      const B = rgb(b);
      const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    };
    const rngFactory = (seed) => () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    /* --- statik sahne: gökyüzü bantları, güneş, bulutlar, yıldızlar --- */
    function paintStatic() {
      const rnd = rngFactory(RNG_SEED);
      base.width = W;
      base.height = H;
      baseCtx = base.getContext("2d");
      baseCtx.clearRect(0, 0, W, H);

      horizon = Math.round(H * 0.5);
      const radius = Math.max(16, Math.round(Math.min(W, H) * 0.26));
      // Merkez ufkun hemen altında: güneşin yarısından biraz fazlası batmış olur.
      sun = { x: Math.round(W * 0.5), y: horizon + Math.round(radius * 0.08), r: radius };

      /* Gün batımı gökyüzü: basamaklı bantlar (piksel geçiş) */
      const bands = 26;
      for (let i = 0; i < bands; i++) {
        const t0 = i / bands;
        const t1 = (i + 1) / bands;
        const idx = Math.min(sky.length - 1, Math.round(t0 * (sky.length - 1)));
        const y0 = Math.round(t0 * horizon);
        const y1 = Math.round(t1 * horizon);
        baseCtx.fillStyle = sky[idx];
        baseCtx.fillRect(0, y0, W, y1 - y0);

        // bandın alt kenarında 1 piksellik dither çentikleri
        const next = sky[Math.min(sky.length - 1, idx + 1)];
        if (i % 2 === 0 && i < bands - 2) {
          baseCtx.fillStyle = next;
          for (let x = 0; x < W; x += 2) {
            if (rnd() > 0.55) baseCtx.fillRect(x, y1 - 1, 1, 1);
          }
        }
      }

      /* Güneş halesi (ufkun hemen üstünde sıcak parıltı) */
      const glow = baseCtx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, sun.r * 2.4);
      glow.addColorStop(0, "rgba(255, 226, 158, 0.72)");
      glow.addColorStop(0.35, "rgba(247, 197, 102, 0.38)");
      glow.addColorStop(0.7, "rgba(240, 138, 75, 0.16)");
      glow.addColorStop(1, "rgba(240, 138, 75, 0)");
      baseCtx.fillStyle = glow;
      baseCtx.fillRect(0, 0, W, horizon);

      /* Bulutlar: yatay piksel şeritleri */
      const clouds = [
        { y: 0.2, x: 0.16, w: 64, h: 3 },
        { y: 0.29, x: 0.62, w: 52, h: 2 },
        { y: 0.15, x: 0.78, w: 40, h: 2 },
        { y: 0.38, x: 0.3, w: 74, h: 3 },
        { y: 0.44, x: 0.74, w: 46, h: 2 },
      ];
      clouds.forEach((cloud, i) => {
        const cx = Math.round(cloud.x * W);
        const cy = Math.round(cloud.y * horizon);
        const cw = Math.round((cloud.w / 384) * W);
        const ch = Math.max(1, Math.round((cloud.h / 216) * H));
        const tint = mix(sky[2], sky[5], 0.45 + i * 0.08);
        baseCtx.fillStyle = tint;
        baseCtx.fillRect(cx, cy, cw, ch);
        baseCtx.fillRect(cx + Math.round(cw * 0.2), cy - ch, Math.round(cw * 0.55), ch);
        baseCtx.fillStyle = mix(sky[8], "#FFE3A8", 0.4);
        baseCtx.fillRect(cx + Math.round(cw * 0.2), cy - ch, Math.round(cw * 0.5), 1);
      });

      /* Yıldızlar: tek piksellik noktalar (üst bölge) */
      stars = [];
      for (let i = 0; i < 22; i++) {
        const x = Math.round(rnd() * W);
        const y = Math.round(rnd() * horizon * 0.42);
        const tone = rnd();
        stars.push({
          x,
          y,
          color: tone > 0.7 ? "#FFFFFF" : tone > 0.4 ? "#FFE9C9" : "#D9CCFF",
          phase: rnd() * Math.PI * 2,
        });
      }

      /* Güneş: pikselli daire, yarısı ufkun altında */
      const { x: cx, y: cy, r } = sun;
      for (let y = cy - r; y <= horizon; y++) {
        for (let x = cx - r; x <= cx + r; x++) {
          const dx = x - cx + 0.5;
          const dy = y - cy + 0.5;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d > r) continue;
          // kenarda dither → pikselli yuvarlak
          if (d > r - 1.8 && (x + y) % 2 === 0) continue;
          const t = Math.max(0, Math.min(1, (y - (cy - r)) / (2 * r))); // 0 üst · 1 ufuk
          baseCtx.fillStyle =
            t < 0.28
              ? mix("#FFFBEA", "#FFF0B8", t / 0.28)
              : t < 0.62
                ? mix("#FFF0B8", "#F7C566", (t - 0.28) / 0.34)
                : mix("#F7C566", "#F08A4B", (t - 0.62) / 0.38);
          baseCtx.fillRect(x, y, 1, 1);
        }
      }

      /* Gece ufku: derin siyah deniz */
      const sea = baseCtx.createLinearGradient(0, horizon, 0, H);
      sea.addColorStop(0, "#101827");
      sea.addColorStop(0.35, "#0B111C");
      sea.addColorStop(1, "#090C12");
      baseCtx.fillStyle = sea;
      baseCtx.fillRect(0, horizon, W, H - horizon);

      /* Yakamoz: güneşin altında yatay altın çizgiler */
      shimmer = [];
      const rows = Math.max(10, Math.round((H - horizon) / 2.6));
      for (let i = 0; i < rows; i++) {
        const t = i / rows;
        const width = Math.max(1, Math.round(r * 1.15 * (1 - t * 0.8) * (0.3 + rnd() * 0.85)));
        shimmer.push({
          y: horizon + 2 + Math.round(i * ((H - horizon) / rows)),
          width,
          x: cx - Math.round(width / 2) + Math.round((rnd() - 0.5) * r * 0.9),
          phase: rnd() * Math.PI * 2,
          factor: 0.55 + rnd() * 0.45,
        });
      }

      /* Denizin geri kalanına çok hafif piksel dokusu */
      for (let i = 0; i < Math.round(W * 0.35); i++) {
        const x = Math.round(rnd() * W);
        const y = horizon + Math.round(rnd() * (H - horizon));
        baseCtx.fillStyle = `rgba(120, 150, 190, ${0.05 + rnd() * 0.06})`;
        baseCtx.fillRect(x, y, 1, 1);
      }
    }

    /* --- animasyonlu katman: yakamoz + yıldız parıltısı --- */
    function paintFrame() {
      ctx.drawImage(base, 0, 0);
      const t = frame / 12;

      // yakamoz: genişlik ve parlaklık nefes alır
      shimmer.forEach((row, i) => {
        const wave = 0.55 + 0.45 * Math.sin(t * 1.4 + row.phase);
        const w = Math.max(1, Math.round(row.width * (0.75 + wave * 0.5)));
        const alpha = 0.18 + wave * 0.5 * row.factor * (1 - i / shimmer.length / 1.3);
        ctx.fillStyle = `rgba(247, 197, 102, ${Math.min(0.95, alpha)})`;
        ctx.fillRect(row.x, row.y, w, 1);
      });

      // yıldızlar: yavaş parıltı
      stars.forEach((star) => {
        const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.9 + star.phase));
        ctx.globalAlpha = a;
        ctx.fillStyle = star.color;
        ctx.fillRect(star.x, star.y, 1, 1);
        ctx.globalAlpha = 1;
      });

      frame += 1;
    }

    function loop() {
      paintFrame();
      raf = window.setTimeout(() => {
        raf = window.requestAnimationFrame(loop);
      }, 1000 / 12); // ~12 fps: pikselli, hafif
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(160, Math.round(rect.width / PIXEL));
      const h = Math.max(120, Math.round(rect.height / PIXEL));
      if (w === W && h === H) return;
      W = w;
      H = h;
      canvas.width = W;
      canvas.height = H;
      paintStatic();
      paintFrame();
    }

    resize();

    if (!reduceMotion) {
      window.addEventListener("resize", () => {
        window.clearTimeout(resize._timer);
        resize._timer = window.setTimeout(resize, 160);
      });
      loop();
    } else {
      window.addEventListener("resize", resize);
    }

    return {
      get drawn() {
        return W > 0;
      },
      stop() {
        window.clearTimeout(raf);
      },
    };
  })();

  /* ==================================================================
     2. PİKSEL DAKTİLO (typewriter)
     ================================================================== */
  const SLOGANS = [
    { a: "[özgür] olmalısın neden mi", b: "çünkü [özgürlük] senin hakkın" },
    { a: "[hesapsız] olmalısın neden mi", b: "çünkü [gizlilik] senin hakkın" },
    { a: "[sınır tanımaz] olmalısın neden mi", b: "çünkü [hız] senin hakkın" },
    { a: "[kontrol sahibi] olmalısın neden mi", b: "çünkü [internet] senin hakkın" },
  ];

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

    const TOKENS = SLOGANS.map((s) => [tokenize(s.a), tokenize(s.b)]);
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
        index = (index + 1) % SLOGANS.length;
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
      window.setInterval(() => show((index + 1) % SLOGANS.length), 5000);
    } else {
      timer = window.setTimeout(tick, 420);
    }

    return {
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
  const PLATFORM_TEXT = {
    windows: { name: "Windows", primary: "Windows için indir (.exe)" },
    linux: { name: "Linux", primary: "Linux için indir (.AppImage)" },
    android: { name: "Android", primary: "Android için indir (.apk)" },
    mac: { name: "macOS", primary: "GitHub sürümlerini aç" },
    unknown: { name: "bilinmeyen cihaz", primary: "Tüm sürümleri GitHub'da aç" },
  };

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
      if (detectedOS === "windows" || detectedOS === "linux") {
        const wanted = detectedOS === "windows" ? "exe" : "appimage";
        const chosen = buttons.find((b) => b.dataset.platform === detectedOS && b.dataset.file === wanted);
        if (primary && chosen) {
          primary.href = chosen.href;
          if (primaryText) primaryText.textContent = PLATFORM_TEXT[detectedOS].primary;
        }
        if (detect) detect.textContent = `Cihazın: ${PLATFORM_TEXT[detectedOS].name} · doğrudan indirme hazır`;
      } else if (detectedOS === "android") {
        if (primary && recommended) {
          primary.href = recommended.href;
          if (primaryText) primaryText.textContent = PLATFORM_TEXT.android.primary;
        }
        if (detect) detect.textContent = "Cihazın: Android · .apk doğrudan indirilebilir";
      } else if (detectedOS === "mac") {
        if (primary) primary.href = "https://github.com/OMGesce11/Cracknostu/releases";
        if (primaryText) primaryText.textContent = PLATFORM_TEXT.mac.primary;
        if (detect) detect.textContent = "Cihazın: macOS · masaüstü paketi Windows ve Linux için yayında";
      } else {
        if (primary) primary.href = "https://github.com/OMGesce11/Cracknostu/releases";
        if (primaryText) primaryText.textContent = PLATFORM_TEXT.unknown.primary;
        if (detect) detect.textContent = "Cihazın algılanamadı · tüm paketler aşağıda";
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
      setStatus("loading", "GitHub · yükleniyor");
      try {
        const response = await fetch("https://api.github.com/repos/OMGesce11/Cracknostu/releases?per_page=100", {
          headers: { Accept: "application/vnd.github+json" },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const releases = await response.json();
        if (!Array.isArray(releases)) throw new Error("beklenmeyen yanıt");
        const total = sumReleases(releases);
        animate(total);
        setStatus("live", "GitHub · canlı");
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
          setStatus("cached", "GitHub · son bilinen");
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
        entries.forEach((entry, i) => {
          if (!entry.isIntersecting) return;
          if (!reduceMotion) entry.target.style.transitionDelay = `${Math.min(i * 70, 210)}ms`;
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
      let i = 0;

      const apply = () => {
        const pose = poses[i % poses.length];
        photo.style.transform = `translate(${pose.x}px, ${pose.y}px) rotate(${pose.r}deg)`;
        if (cursor) cursor.style.transform = `translate(${pose.cx}px, ${pose.cy}px)`;
        title.textContent = words[i % words.length];
        title.style.color = colors[i % colors.length];
        if (sub) sub.textContent = i % 2 ? "sürükle · bırak · kaydet" : "tıkla · yaz · kaydet";
        tools.forEach((tool, k) => tool.classList.toggle("is-active", k === i % tools.length));
        i += 1;
      };

      apply();
      window.setInterval(apply, 2400);
    },

    vault(frame) {
      const plain = $("[data-vault-plain]", frame);
      const status = $("[data-vault-status]", frame);
      const code = $("[data-vault-code]", frame);
      if (!plain || !code) return;

      const message = "gizli not: yarın 09:00 toplantı";
      const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
      const randomCode = (len) =>
        Array.from({ length: len }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");

      let timer = 0;
      let typed = 0;

      const reset = () => {
        window.clearTimeout(timer);
        typed = 0;
        plain.textContent = "";
        code.textContent = "";
        if (status) status.textContent = "düz metin · cihazda";
        typePlain();
      };

      const typePlain = () => {
        if (typed <= message.length) {
          plain.textContent = message.slice(0, typed);
          typed += 1;
          timer = window.setTimeout(typePlain, 55);
          return;
        }
        timer = window.setTimeout(encrypt, 720);
      };

      const encrypt = () => {
        if (status) status.textContent = "AES-256-GCM + zeroize · 64+ karakter";
        let filled = 0;
        const step = () => {
          filled = Math.min(64, filled + 8);
          code.textContent = randomCode(filled);
          if (filled < 64) {
            timer = window.setTimeout(step, 70);
          } else {
            timer = window.setTimeout(() => {
              code.textContent = "";
              plain.textContent = "";
              reset();
            }, 2600);
          }
        };
        step();
      };

      reset();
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
      window.setInterval(run, 6000);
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
      window.setInterval(apply, 2800);
    },
  };

  const initDemos = () => {
    $$("[data-demo]").forEach((frame) => {
      const kind = frame.dataset.demo;
      if (demos[kind]) demos[kind](frame);
    });
  };

  /* ==================================================================
     BAŞLAT
     ================================================================== */
  const boot = () => {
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
    sunset,
    typewriter,
    reveal,
    counter,
    get hasVideo() {
      return Boolean($(".browser.has-video"));
    },
    get demoMode() {
      const frame = $(".browser");
      return frame && frame.classList.contains("has-video") ? "video" : "simulation";
    },
  };
})();
