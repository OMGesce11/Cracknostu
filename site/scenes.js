/* =====================================================================
   Cracknostu — Hero piksel sanatı: üç canlı atmosfer sahnesi

   Sahneler saf canvas 2D ile, **düşük çözünürlükte** çizilir; sayfada
   `image-rendering: pixelated` ile büyütüldüğü için keskin piksel görünümü
   korunur. Her sahne iki aşamalıdır:

     • `build(ctx, W, H)`  → değişmeyen katman (gökyüzü, çardak, oda, mobilya)
     • `frame(ctx, W, H, t)` → animasyonlu katman (yağmur, kar, ekran ışığı…)

   Dosya hem tarayıcıda (`window.CracknostuScenes`) hem Node'da
   (`require("./scenes.js")` → `scripts/render-site-scenes.mjs`) çalışır;
   böylece sahneler tarayıcı açılmadan PNG olarak render edilip kontrol
   edilebilir. Bu yüzden burada DOM'a dokunulmaz.
   ===================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.CracknostuScenes = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * Küçük yardımcılar
   * ------------------------------------------------------------------ */

  /** Deterministik rastgele sayı üreteci (sahneler her açılışta aynı). */
  function makeRng(seed) {
    let value = seed >>> 0 || 1;
    return function rng() {
      value = (value * 1664525 + 1013904223) % 4294967296;
      return value / 4294967296;
    };
  }

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  /** Sahne piksel birimi: küçük ekranda bile 1 px'lik detay korunur. */
  const unit = (W, H) => Math.max(1, Math.round(Math.min(W, H) / 150));

  function hexToRgb(hex) {
    const value = hex.replace("#", "");
    const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
    ];
  }

  /** İki rengi karıştırır (piksel bantlarında yumuşak geçiş için). */
  function mix(a, b, t) {
    const A = hexToRgb(a);
    const B = hexToRgb(b);
    const k = clamp(t, 0, 1);
    return `rgb(${Math.round(A[0] + (B[0] - A[0]) * k)},${Math.round(
      A[1] + (B[1] - A[1]) * k,
    )},${Math.round(A[2] + (B[2] - A[2]) * k)})`;
  }

  /** Pikselli daire (kenarlarda dither yok: keskin piksel). */
  function disc(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    for (let y = -r; y <= r; y += 1) {
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
      if (half <= 0) continue;
      ctx.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, 1);
    }
  }

  const fill = (ctx, x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  };

  /* ================================================================== *
   * 1. SAHNE — Gün batımı ve gece ufku
   * ================================================================== */

  function sunset() {
    const SKY = [
      "#1A1429", "#1F1530", "#261737", "#30193B", "#3D1D3F", "#4E2243", "#612948", "#76314C",
      "#8C3A4D", "#A4434E", "#BC4C4E", "#D9534F", "#E5694C", "#EF7C4A", "#F08A4B", "#F4A458",
      "#F7C566", "#FFD98C",
    ];
    const stars = [];
    const shimmer = [];
    let horizon = 0;
    let sun = { x: 0, y: 0, r: 0 };

    return {
      id: "sunset",
      label: "Gün Batımı",

      build(ctx, W, H) {
        const rnd = makeRng(20260107);
        stars.length = 0;
        shimmer.length = 0;
        ctx.clearRect(0, 0, W, H);

        horizon = Math.round(H * 0.5);
        const radius = Math.max(12, Math.round(Math.min(W, H) * 0.26));
        sun = { x: Math.round(W * 0.5), y: horizon + Math.round(radius * 0.08), r: radius };

        /* Gökyüzü: basamaklı bantlar + dither çentikleri */
        const bands = 26;
        for (let i = 0; i < bands; i += 1) {
          const t0 = i / bands;
          const t1 = (i + 1) / bands;
          const index = Math.min(SKY.length - 1, Math.round(t0 * (SKY.length - 1)));
          const y0 = Math.round(t0 * horizon);
          const y1 = Math.round(t1 * horizon);
          fill(ctx, 0, y0, W, y1 - y0, SKY[index]);

          const next = SKY[Math.min(SKY.length - 1, index + 1)];
          if (i % 2 === 0 && i < bands - 2) {
            ctx.fillStyle = next;
            for (let x = 0; x < W; x += 2) {
              if (rnd() > 0.55) ctx.fillRect(x, y1 - 1, 1, 1);
            }
          }
        }

        /* Güneş çevresi: yalnızca ince, ditherli bir parıltı (halkasız) */
        const glowR = Math.round(sun.r * 1.22);
        for (let y = sun.y - glowR; y <= horizon; y += 1) {
          for (let x = sun.x - glowR; x <= sun.x + glowR; x += 1) {
            const dx = (x - sun.x) / glowR;
            const dy = (y - sun.y) / glowR;
            const distance = Math.sqrt(dx * dx + dy * dy);
            if (distance > 1 || distance < 0.72) continue;
            if (((x + y) & 1) !== 0) continue;
            ctx.fillStyle = `rgba(255, 226, 158, ${(0.16 - (distance - 0.72) * 0.3).toFixed(3)})`;
            ctx.fillRect(x, y, 1, 1);
          }
        }
        /* Ufukta sıcak pus bantları */
        for (let i = 0; i < 4; i += 1) {
          ctx.fillStyle = `rgba(255, 214, 138, ${(0.06 - i * 0.013).toFixed(3)})`;
          ctx.fillRect(0, horizon - 2 - i * 3, W, 2 + i);
        }

        /* Bulutlar: piksel şeritleri */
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
          fill(ctx, cx, cy, cw, ch, mix(SKY[2], SKY[5], 0.45 + i * 0.08));
          fill(ctx, cx + Math.round(cw * 0.2), cy - ch, Math.round(cw * 0.55), ch, mix(SKY[2], SKY[5], 0.45 + i * 0.08));
          fill(ctx, cx + Math.round(cw * 0.2), cy - ch, Math.round(cw * 0.5), 1, mix(SKY[8], "#FFE3A8", 0.4));
        });

        /* Yıldızlar */
        for (let i = 0; i < 22; i += 1) {
          const tone = rnd();
          stars.push({
            x: Math.round(rnd() * W),
            y: Math.round(rnd() * horizon * 0.42),
            color: tone > 0.7 ? "#FFFFFF" : tone > 0.4 ? "#FFE9C9" : "#D9CCFF",
            phase: rnd() * Math.PI * 2,
          });
        }

        /* Güneş: pikselli daire, yarısı ufkun altında */
        const { x: cx, y: cy, r } = sun;
        for (let y = cy - r; y <= horizon; y += 1) {
          for (let x = cx - r; x <= cx + r; x += 1) {
            const dx = x - cx + 0.5;
            const dy = y - cy + 0.5;
            const distance = Math.sqrt(dx * dx + dy * dy);
            if (distance > r) continue;
            if (distance > r - 1.8 && (x + y) % 2 === 0) continue;
            const t = clamp((y - (cy - r)) / (2 * r), 0, 1);
            ctx.fillStyle =
              t < 0.28
                ? mix("#FFFBEA", "#FFF0B8", t / 0.28)
                : t < 0.62
                  ? mix("#FFF0B8", "#F7C566", (t - 0.28) / 0.34)
                  : mix("#F7C566", "#F08A4B", (t - 0.62) / 0.38);
            ctx.fillRect(x, y, 1, 1);
          }
        }

        /* Gece denizi: bantlı koyu mavi */
        const seaBands = ["#101827", "#0E1523", "#0C131E", "#0A111A", "#090C12"];
        const seaHeight = H - horizon;
        seaBands.forEach((color, i) => {
          const y = horizon + Math.round((i / seaBands.length) * seaHeight);
          const h = Math.round(seaHeight / seaBands.length) + 1;
          fill(ctx, 0, y, W, h, color);
        });

        /* Yakamoz: güneşin altında yatay altın çizgiler */
        const rows = Math.max(10, Math.round(seaHeight / 2.6));
        for (let i = 0; i < rows; i += 1) {
          const t = i / rows;
          const width = Math.max(1, Math.round(r * 1.15 * (1 - t * 0.8) * (0.3 + rnd() * 0.85)));
          shimmer.push({
            y: horizon + 2 + Math.round(i * (seaHeight / rows)),
            width,
            x: cx - Math.round(width / 2) + Math.round((rnd() - 0.5) * r * 0.9),
            phase: rnd() * Math.PI * 2,
            factor: 0.55 + rnd() * 0.45,
          });
        }

        /* Denizde hafif piksel dokusu */
        for (let i = 0; i < Math.round(W * 0.35); i += 1) {
          const x = Math.round(rnd() * W);
          const y = horizon + Math.round(rnd() * seaHeight);
          ctx.fillStyle = `rgba(120, 150, 190, ${(0.05 + rnd() * 0.06).toFixed(3)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      },

      frame(ctx, W, H, time) {
        /* Yakamoz: genişlik ve parlaklık nefes alır */
        shimmer.forEach((row, i) => {
          const wave = 0.55 + 0.45 * Math.sin(time * 1.4 + row.phase);
          const w = Math.max(1, Math.round(row.width * (0.75 + wave * 0.5)));
          const alpha = 0.18 + wave * 0.5 * row.factor * (1 - i / shimmer.length / 1.3);
          ctx.fillStyle = `rgba(247, 197, 102, ${Math.min(0.95, alpha).toFixed(3)})`;
          ctx.fillRect(row.x, row.y, w, 1);
        });

        /* Yıldızlar: yavaş parıltı */
        stars.forEach((star) => {
          const alpha = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.9 + star.phase));
          ctx.globalAlpha = alpha;
          ctx.fillStyle = star.color;
          ctx.fillRect(star.x, star.y, 1, 1);
        });
        ctx.globalAlpha = 1;
      },
    };
  }

  /* ================================================================== *
   * 2. SAHNE — Yağmurlu havada çardak ve bilgisayar
   * ================================================================== */

  function rainPavilion() {
    const drops = [];
    const splashes = [];
    let roofEdge = 0;
    let deckY = 0;

    return {
      id: "rain",
      label: "Yağmurlu Çardak",

      build(ctx, W, H) {
        const rnd = makeRng(7413);
        const P = unit(W, H);
        drops.length = 0;
        splashes.length = 0;
        ctx.clearRect(0, 0, W, H);

        const horizon = Math.round(H * 0.64);

        /* Fırtınalı gökyüzü: koyu bantlar */
        const sky = ["#070B12", "#0A1018", "#0D151F", "#111A26", "#16202D", "#1A2634"];
        sky.forEach((color, i) => {
          const y0 = Math.round((i / sky.length) * horizon);
          const y1 = Math.round(((i + 1) / sky.length) * horizon);
          fill(ctx, 0, y0, W, y1 - y0, color);
        });

        /* Ufukta yağmur perdesi (hafif mavi aydınlık) */
        ctx.fillStyle = "rgba(96, 165, 250, 0.055)";
        ctx.fillRect(0, Math.round(horizon * 0.7), W, Math.round(horizon * 0.3));

        /* Yağmur bulutları: üst üste koyu şeritler */
        const cloudRows = [
          { y: 0.03, h: 4, alpha: 0.5, w: 0.46, x: 0.02 },
          { y: 0.075, h: 3, alpha: 0.42, w: 0.6, x: 0.3 },
          { y: 0.11, h: 4, alpha: 0.34, w: 0.5, x: 0.55 },
          { y: 0.15, h: 2, alpha: 0.26, w: 0.72, x: 0.06 },
        ];
        cloudRows.forEach((row) => {
          const y = Math.round(row.y * horizon);
          const h = Math.max(1, Math.round(row.h * P * 0.9));
          ctx.fillStyle = `rgba(34, 47, 64, ${row.alpha})`;
          ctx.fillRect(Math.round(row.x * W), y, Math.round(row.w * W), h);
          ctx.fillStyle = `rgba(58, 78, 102, ${(row.alpha * 0.45).toFixed(3)})`;
          ctx.fillRect(Math.round((row.x + 0.05) * W), y - h, Math.round(row.w * 0.55 * W), h);
        });

        /* Uzak ağaç siluetleri: basamaklı üçgenler */
        for (let i = 0; i < 15; i += 1) {
          const x = Math.round((i / 15) * W + rnd() * W * 0.03);
          const treeH = Math.round(H * (0.05 + rnd() * 0.08));
          const treeW = Math.round(P * (2.2 + rnd() * 2.2));
          const color = i % 3 === 0 ? "#070D14" : "#0A1219";
          const stepH = Math.max(1, Math.round(P * 0.9));
          for (let step = 0; step < treeH; step += stepH) {
            const t = step / treeH;
            const half = Math.max(1, Math.round((treeW / 2) * (0.22 + t * 0.78)));
            fill(ctx, x - half, horizon - step, half * 2, stepH, color);
          }
        }

        /* Islak zemin ve tahta güverte */
        fill(ctx, 0, horizon, W, H - horizon, "#0A1119");
        deckY = Math.round(H * 0.85);
        fill(ctx, 0, deckY, W, H - deckY, "#0E1620");
        for (let x = Math.round(P * 2); x < W; x += Math.round(P * 12)) {
          fill(ctx, x, deckY, 1, H - deckY, "#0A1119");
        }
        for (let i = 0; i < 20; i += 1) {
          const y = deckY + Math.round(rnd() * (H - deckY));
          const w = Math.round((0.03 + rnd() * 0.12) * W);
          ctx.fillStyle = `rgba(96, 165, 250, ${(0.04 + rnd() * 0.1).toFixed(3)})`;
          ctx.fillRect(Math.round(rnd() * W), y, w, 1);
        }

        /* ---- Çardak ---- */
        const roofTop = Math.round(H * 0.12);
        const roofBottom = Math.round(H * 0.29);
        const left = Math.round(W * 0.18);
        const right = Math.round(W * 0.76);
        roofEdge = roofBottom;

        /* Çatı: basamaklı (pikselli) üçgen, kiremit aralıklı */
        const steps = 9;
        for (let i = 0; i < steps; i += 1) {
          const t = i / (steps - 1);
          const y = roofTop + Math.round(t * (roofBottom - roofTop));
          const stepH = Math.max(2, Math.round((roofBottom - roofTop) / steps) + 1);
          const half = Math.round(((right - left) / 2) * (0.3 + t * 0.7));
          const cx = Math.round((left + right) / 2);
          fill(ctx, cx - half, y, half * 2, stepH, i % 2 ? "#2E2118" : "#382A1D");
          fill(ctx, cx - half, y, half * 2, 1, "#6B523A");
          for (let x = cx - half; x < cx + half; x += Math.round(P * 2.4)) {
            fill(ctx, x, y, 1, stepH, "rgba(18, 11, 7, 0.45)");
          }
        }
        /* Çatı altı koyu gölge */
        fill(ctx, left - P, roofBottom, right - left + P * 2, Math.round(P * 2), "#150E09");

        /* Arka duvar: tahta dokusu + alta doğru koyulaşan gölge */
        fill(ctx, left, roofBottom, right - left, deckY - roofBottom, "#1C130B");
        for (let i = 0; i < 4; i += 1) {
          const y = roofBottom + Math.round(((i + 1) / 5) * (deckY - roofBottom));
          ctx.fillStyle = `rgba(0, 0, 0, ${0.08 + i * 0.05})`;
          ctx.fillRect(left, y, right - left, Math.round((deckY - y) / (4 - i)) + 1);
        }
        for (let y = roofBottom + Math.round(P * 3); y < deckY; y += Math.round(P * 4)) {
          fill(ctx, left, y, right - left, 1, "rgba(0, 0, 0, 0.4)");
          fill(ctx, left, y + 1, right - left, 1, "rgba(90, 66, 42, 0.18)");
        }

        /* Sütunlar */
        const postW = Math.max(2, Math.round(P * 1.8));
        [left + Math.round(P * 2), right - Math.round(P * 4)].forEach((x) => {
          fill(ctx, x, roofBottom, postW, deckY - roofBottom, "#3B2A1C");
          fill(ctx, x, roofBottom, Math.max(1, Math.round(postW * 0.4)), deckY - roofBottom, "#543D28");
          fill(ctx, x - P, deckY - P, postW + P * 2, P, "#2A1D12");
        });

        /* Fener: sıcak turuncu vurgu (çatı altında asılı) */
        const lampX = right - Math.round((right - left) * 0.22);
        const lampY = roofBottom + Math.round(P * 6);
        fill(ctx, lampX + Math.round(P), roofBottom, 1, lampY - roofBottom, "#1B120C");
        for (let i = 3; i >= 1; i -= 1) {
          ctx.fillStyle = `rgba(245, 158, 11, ${(0.02 + i * 0.008).toFixed(3)})`;
          disc(ctx, lampX + Math.round(P), lampY + Math.round(P), Math.round(P * (3 + i * 2.4)), ctx.fillStyle);
        }
        fill(ctx, lampX - P, lampY - Math.round(P * 1.6), Math.round(P * 4), Math.round(P * 1.6), "#4A3320");
        fill(ctx, lampX, lampY, Math.round(P * 2), Math.round(P * 2.6), "#F59E0B");
        fill(ctx, lampX + Math.round(P * 0.6), lampY + Math.round(P * 0.8), Math.round(P * 0.8), Math.round(P * 1), "#FEF3C7");

        /* ---- Masa ---- */
        const deskY = Math.round(H * 0.74);
        const deskLeft = Math.round(W * 0.28);
        const deskRight = Math.round(W * 0.64);
        const deskWidth = deskRight - deskLeft;
        fill(ctx, deskLeft, deskY, deskWidth, Math.round(P * 1.6), "#2C1E13");
        fill(ctx, deskLeft, deskY, deskWidth, 1, "#4A3423");
        fill(ctx, deskLeft + Math.round(P), deskY + Math.round(P * 2), Math.round(P * 1.2), deckY - deskY, "#241808");
        fill(ctx, deskRight - Math.round(P * 2.4), deskY + Math.round(P * 2), Math.round(P * 1.2), deckY - deskY, "#241808");

        /* ---- Bilgisayar: monitör ---- */
        const screenW = Math.round(deskWidth * 0.38);
        const screenH = Math.round(screenW * 0.64);
        const screenX = deskLeft + Math.round(deskWidth * 0.54);
        const screenY = deskY - screenH - Math.round(P * 1.6);

        /* Ekran ışığı: masaya düşen yansıma (halkasız) */
        const screenCx = screenX + Math.round(screenW / 2);
        const screenCy = screenY + Math.round(screenH / 2);
        const spillW = Math.round(screenW * 1.5);
        for (let i = 3; i >= 1; i -= 1) {
          ctx.fillStyle = `rgba(96, 165, 250, ${(0.02 * i).toFixed(3)})`;
          ctx.fillRect(screenCx - Math.round(spillW / 2), deskY, spillW, Math.round(P * 1.4) + i * 2);
        }

        fill(
          ctx,
          screenX - Math.round(P * 0.6),
          screenY - Math.round(P * 0.6),
          screenW + Math.round(P * 1.2),
          screenH + Math.round(P * 1.2),
          "#080C12",
        );
        fill(ctx, screenX, screenY, screenW, screenH, "#0B2130");
        /* Kod satırları */
        const lineColors = ["#7DD3FC", "#60A5FA", "#38BDF8", "#93C5FD"];
        const lines = 6;
        for (let i = 0; i < lines; i += 1) {
          const y = screenY + Math.round(P * 1.2) + i * Math.round((screenH - P * 3) / lines);
          const w = Math.round((0.3 + rnd() * 0.55) * screenW);
          fill(ctx, screenX + Math.round(P * 1.2), y, w, Math.max(1, Math.round(P * 0.9)), lineColors[i % lineColors.length]);
        }
        /* İmleç çizgisi */
        fill(ctx, screenX + Math.round(screenW * 0.46), screenY + screenH - Math.round(P * 3), Math.max(1, Math.round(P * 0.9)), Math.round(P * 1.4), "#E0F2FE");

        /* Monitör ayağı */
        fill(ctx, screenX + Math.round(screenW * 0.46), screenY + screenH, Math.round(P * 1.4), Math.round(P * 1.8), "#0B1016");
        fill(ctx, screenX + Math.round(screenW * 0.3), deskY - Math.round(P * 0.6), Math.round(screenW * 0.42), Math.round(P * 0.8), "#0B1016");

        /* Klavye + kupa */
        fill(ctx, screenX - Math.round(P * 1.5), deskY - Math.round(P * 0.9), Math.round(screenW * 0.7), Math.round(P * 0.8), "#111A24");
        for (let i = 0; i < 6; i += 1) {
          fill(ctx, screenX - Math.round(P * 1.2) + i * Math.round(P * 1.6), deskY - Math.round(P * 0.8), 1, 1, "#334155");
        }
        fill(ctx, deskRight - Math.round(P * 3.6), deskY - Math.round(P * 2.8), Math.round(P * 1.6), Math.round(P * 2.4), "#334155");
        fill(ctx, deskRight - Math.round(P * 3.6), deskY - Math.round(P * 2.8), Math.round(P * 1.6), Math.round(P * 0.6), "#475569");

        /* ---- İnsan: ekrana dönük oturan figür, yüzünde ekran ışığı ---- */
        const headR = Math.max(4, Math.round(H * 0.028));
        const headX = Math.round(deskLeft + deskWidth * 0.2);
        const headY = deskY - Math.round(headR * 3.4);
        const seatY = deckY - Math.round(P * 1.5);

        /* Sandalye arkalığı (arkada, koyu ahşap) */
        fill(
          ctx,
          headX - Math.round(headR * 3.1),
          headY + Math.round(headR * 1.2),
          Math.max(2, Math.round(P * 2)),
          seatY - headY - Math.round(headR * 1.2),
          "#241708",
        );
        fill(
          ctx,
          headX - Math.round(headR * 3.1),
          headY + Math.round(headR * 1.2),
          Math.max(1, Math.round(P * 0.8)),
          seatY - headY - Math.round(headR * 1.2),
          "#3A2716",
        );

        /* Gövde: omuzdan beline doğru daralan üç katman */
        const torsoTop = headY + Math.round(headR * 0.9);
        const torsoHeight = seatY - torsoTop;
        fill(ctx, headX - Math.round(headR * 2.1), torsoTop, Math.round(headR * 4.2), Math.round(torsoHeight * 0.42), "#0A101A");
        fill(ctx, headX - Math.round(headR * 1.9), torsoTop + Math.round(torsoHeight * 0.42), Math.round(headR * 3.8), Math.round(torsoHeight * 0.3), "#090E16");
        fill(ctx, headX - Math.round(headR * 1.7), torsoTop + Math.round(torsoHeight * 0.72), Math.round(headR * 3.4), Math.round(torsoHeight * 0.28), "#080C12");
        /* Omuz üst kenarı: ekran ışığı */
        fill(ctx, headX - Math.round(headR * 0.5), torsoTop, Math.round(headR * 2.6), Math.max(1, Math.round(P * 0.8)), "#1E3346");
        /* Kol → klavyeye doğru */
        fill(
          ctx,
          headX + Math.round(headR * 1.2),
          headY + Math.round(headR * 2.3),
          Math.round(headR * 4.6),
          Math.max(1, Math.round(P * 1.4)),
          "#0C141F",
        );
        fill(
          ctx,
          headX + Math.round(headR * 4.6),
          headY + Math.round(headR * 2.3),
          Math.round(P * 2),
          Math.max(1, Math.round(P * 1.4)),
          "#16212F",
        );

        /* Baş */
        disc(ctx, headX, headY, headR, "#0F0906");
        /* Profil: burun ve çene (ekrana bakıyor) */
        fill(ctx, headX + headR - 1, headY - Math.round(P * 0.8), Math.max(1, Math.round(P * 0.9)), Math.round(P * 1.2), "#0F0906");
        fill(ctx, headX + headR - 1, headY + Math.round(P * 0.9), Math.max(1, Math.round(P * 0.8)), Math.round(P * 1.2), "#0F0906");
        /* Yüzün ekrana bakan kenarı: ince mavi ışık (alın değil, yanak/çene) */
        for (let y = -Math.round(headR * 0.15); y <= headR - 2; y += 1) {
          const half = Math.floor(Math.sqrt(Math.max(0, headR * headR - y * y)));
          if (half - 1 < headR * 0.6) continue;
          ctx.fillStyle = y > headR * 0.45 ? "#CBE7FA" : "#8FC4E6";
          ctx.fillRect(headX + half - 1, headY + y, 1, 1);
          ctx.fillRect(headX + half - 2, headY + y, 1, 1);
        }
        /* Alında hafif serin ışık */
        fill(ctx, headX + Math.round(headR * 0.3), headY - Math.round(headR * 0.55), Math.max(1, Math.round(P * 1.2)), Math.max(1, Math.round(P * 0.8)), "#5B93BF");
        /* Saç / ense */
        for (let y = -headR; y <= headR; y += 1) {
          const half = Math.floor(Math.sqrt(Math.max(0, headR * headR - y * y)));
          const hairHalf = y < 0 ? half : Math.max(0, half - Math.round(P * 0.6));
          if (hairHalf > 0) fill(ctx, headX - hairHalf, headY + y, hairHalf, 1, "#080605");
        }
        /* Omuzda ekran yansıması */
        fill(
          ctx,
          headX + Math.round(headR * 1.5),
          torsoTop + Math.round(P * 0.4),
          Math.max(1, Math.round(P * 1.2)),
          Math.round(P * 2),
          "rgba(143, 199, 240, 0.45)",
        );

        /* ---- Yağmur ---- */
        const count = Math.round((W * H) / 3600);
        for (let i = 0; i < count; i += 1) {
          drops.push({
            x: rnd() * W,
            y: rnd() * H,
            len: Math.max(3, Math.round((0.7 + rnd() * 1.4) * P * 2.4)),
            speed: (0.75 + rnd() * 0.85) * H * 0.7,
            alpha: 0.16 + rnd() * 0.36,
          });
        }
        for (let i = 0; i < 12; i += 1) {
          splashes.push({
            x: left + rnd() * (right - left),
            y: roofEdge + rnd() * (deckY - roofEdge),
            phase: rnd() * Math.PI * 2,
          });
        }
      },

      frame(ctx, W, H, time) {
        const P = unit(W, H);
        /* Yağmur: eğik çizgiler (çatının altında daha soluk) */
        drops.forEach((drop) => {
          const y = (drop.y + time * drop.speed) % (H + drop.len);
          const underRoof = y > roofEdge && drop.x > W * 0.2 && drop.x < W * 0.74;
          ctx.strokeStyle = `rgba(165, 205, 255, ${(drop.alpha * (underRoof ? 0.35 : 1)).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(Math.round(drop.x), Math.round(y));
          ctx.lineTo(Math.round(drop.x) - Math.round(P * 0.5), Math.round(y + drop.len));
          ctx.stroke();
        });

        /* Çatı kenarından damlayan sular */
        splashes.forEach((splash) => {
          const phase = Math.abs(Math.sin(time * 2.4 + splash.phase));
          ctx.fillStyle = `rgba(165, 205, 255, ${(0.1 + phase * 0.3).toFixed(3)})`;
          ctx.fillRect(Math.round(splash.x), Math.round(splash.y), 1, Math.max(1, Math.round(1 + phase * P)));
        });

        /* Ekran titremesi: kod imleci + hafif parlaklık */
        const flicker = 0.06 + Math.abs(Math.sin(time * 5.2)) * 0.05;
        ctx.fillStyle = `rgba(147, 197, 253, ${flicker.toFixed(3)})`;
        ctx.fillRect(Math.round(W * 0.31), Math.round(H * 0.63), Math.round(W * 0.2), Math.round(Math.max(1, P)));

        /* Fener nefesi */
        const lamp = 0.05 + Math.abs(Math.sin(time * 1.6)) * 0.035;
        ctx.fillStyle = `rgba(245, 158, 11, ${lamp.toFixed(3)})`;
        ctx.fillRect(Math.round(W * 0.6), Math.round(H * 0.32), Math.round(W * 0.16), Math.round(H * 0.1));

        /* Zemindeki yağmur halkaları */
        for (let i = 0; i < 5; i += 1) {
          const t = (time * 0.65 + i * 0.23) % 1;
          const rx = Math.round(t * P * 7);
          ctx.fillStyle = `rgba(96, 165, 250, ${(0.22 * (1 - t)).toFixed(3)})`;
          ctx.fillRect(Math.round((0.22 + i * 0.14) * W) - rx, Math.round(H * 0.915), Math.max(1, rx * 2), 1);
        }
      },
    };
  }

  /* ================================================================== *
   * 3. SAHNE — Karlı havada pencere önünde bilgisayar
   * ================================================================== */

  function snowWindow() {
    const flakes = [];
    const steam = [];
    let glass = { x: 0, y: 0, w: 0, h: 0 };
    let lampPos = { x: 0, y: 0 };

    return {
      id: "snow",
      label: "Karlı Oda",

      build(ctx, W, H) {
        const rnd = makeRng(22117);
        const P = unit(W, H);
        flakes.length = 0;
        steam.length = 0;
        ctx.clearRect(0, 0, W, H);

        /* Sıcak oda duvarı: bantlı ahşap */
        const wall = ["#181009", "#1B120C", "#1E150F", "#221812"];
        wall.forEach((color, i) => {
          const y = Math.round((i / wall.length) * H);
          fill(ctx, 0, y, W, Math.ceil(H / wall.length) + 1, color);
        });
        for (let y = 0; y < H; y += Math.round(P * 7)) {
          fill(ctx, 0, y, W, 1, "rgba(0, 0, 0, 0.28)");
        }

        /* ---- Pencere ---- */
        glass = {
          x: Math.round(W * 0.1),
          y: Math.round(H * 0.12),
          w: Math.round(W * 0.44),
          h: Math.round(H * 0.5),
        };

        /* Dış gece gökyüzü */
        const night = ["#08101C", "#0A1524", "#0C1A2D", "#0F2036"];
        night.forEach((color, i) => {
          const y = glass.y + Math.round((i / night.length) * glass.h);
          fill(ctx, glass.x, y, glass.w, Math.ceil(glass.h / night.length) + 1, color);
        });

        /* Ay: soluk hilal */
        disc(ctx, glass.x + Math.round(glass.w * 0.74), glass.y + Math.round(glass.h * 0.22), Math.max(3, Math.round(P * 3.4)), "#E8F2FF");
        disc(ctx, glass.x + Math.round(glass.w * 0.74) + Math.round(P * 1.6), glass.y + Math.round(glass.h * 0.22) - Math.round(P * 0.6), Math.max(2, Math.round(P * 3)), "#0A1424");

        /* Uzak şehir: görünür binalar + pencere ışıkları + kar örtüsü */
        const cityY = glass.y + Math.round(glass.h * 0.66);
        for (let i = 0; i < 9; i += 1) {
          const bw = Math.round(glass.w * (0.09 + rnd() * 0.06));
          const bx = glass.x + Math.round((i / 9) * glass.w);
          const bh = Math.round(glass.h * (0.16 + rnd() * 0.22));
          const by = cityY - bh;
          fill(ctx, bx, by, bw, bh + Math.round(glass.h * 0.34), i % 2 ? "#13233D" : "#162A47");
          /* kar örtüsü */
          fill(ctx, bx, by, bw, Math.max(1, Math.round(P * 0.9)), "#DBEAFE");
          /* pencere ışıkları */
          for (let wy = by + Math.round(P * 2); wy < cityY + Math.round(glass.h * 0.16); wy += Math.round(P * 3.4)) {
            for (let wx = bx + Math.round(P * 1.4); wx < bx + bw - P * 2; wx += Math.round(P * 2.6)) {
              if (rnd() > 0.55) fill(ctx, wx, wy, Math.max(1, Math.round(P * 0.8)), Math.max(1, Math.round(P * 0.8)), rnd() > 0.4 ? "#FCD34D" : "#93C5FD");
            }
          }
        }
        /* Camda soğuk yansıma */
        ctx.fillStyle = "rgba(96, 165, 250, 0.05)";
        ctx.fillRect(glass.x, glass.y, glass.w, glass.h);

        /* Cam bölmeleri + çerçeve */
        fill(ctx, glass.x + Math.round(glass.w / 2) - Math.round(P * 0.6), glass.y, Math.round(P * 1.4), glass.h, "#2B2018");
        fill(ctx, glass.x, glass.y + Math.round(glass.h / 2) - Math.round(P * 0.6), glass.w, Math.round(P * 1.4), "#2B2018");
        const frame = Math.round(P * 2.4);
        fill(ctx, glass.x - frame, glass.y - frame, glass.w + frame * 2, frame, "#3A2B1E");
        fill(ctx, glass.x - frame, glass.y + glass.h, glass.w + frame * 2, frame, "#3A2B1E");
        fill(ctx, glass.x - frame, glass.y - frame, frame, glass.h + frame * 2, "#3A2B1E");
        fill(ctx, glass.x + glass.w, glass.y - frame, frame, glass.h + frame * 2, "#3A2B1E");
        /* Pervaz */
        fill(ctx, glass.x - Math.round(frame * 1.6), glass.y + glass.h + frame, glass.w + Math.round(frame * 3.2), Math.round(P * 2.6), "#3F2F22");
        fill(ctx, glass.x - Math.round(frame * 1.6), glass.y + glass.h + frame, glass.w + Math.round(frame * 3.2), 1, "#5C4530");
        /* Pervazda kar birikintisi */
        for (let x = glass.x; x < glass.x + glass.w; x += Math.round(P * 2)) {
          const pileH = Math.round(P * (1 + rnd() * 1.8));
          fill(ctx, x, glass.y + glass.h - pileH, Math.round(P * 2), pileH, rnd() > 0.55 ? "#F8FAFC" : "#DBEAFE");
        }

        /* ---- Lamba (sağ üst, içeride) ---- */
        lampPos = { x: W - Math.round(W * 0.11), y: Math.round(H * 0.12) };
        fill(ctx, lampPos.x + Math.round(P * 0.6), 0, Math.max(1, Math.round(P * 0.5)), lampPos.y, "#2A1D12");
        for (let i = 4; i >= 1; i -= 1) {
          const spread = Math.round(P * i * 7);
          ctx.fillStyle = `rgba(245, 158, 11, ${(0.03 * i).toFixed(3)})`;
          ctx.fillRect(lampPos.x - spread, lampPos.y - spread * 0.6, Math.round(P * 7) + spread * 1.6, Math.round(P * 6) + spread * 1.2);
        }
        fill(ctx, lampPos.x - Math.round(P * 2.6), lampPos.y - Math.round(P * 1.4), Math.round(P * 6.4), Math.round(P * 1.6), "#43301D");
        fill(ctx, lampPos.x - Math.round(P * 1.2), lampPos.y + Math.round(P * 0.2), Math.round(P * 3.2), Math.round(P * 2.2), "#F59E0B");
        fill(ctx, lampPos.x - Math.round(P * 0.4), lampPos.y + Math.round(P * 0.6), Math.round(P * 1.4), Math.round(P * 1.2), "#FEF3C7");

        /* Duvarda küçük çerçeve (kompozisyon dengesi) */
        const artX = Math.round(W * 0.018);
        const artY = Math.round(H * 0.045);
        const artW = Math.round(W * 0.075);
        const artH = Math.round(artW * 0.8);
        fill(ctx, artX, artY, artW, artH, "#2A1D12");
        fill(ctx, artX + Math.round(P), artY + Math.round(P), artW - Math.round(P * 2), artH - Math.round(P * 2), "#0E1118");
        fill(ctx, artX + Math.round(P * 2), artY + Math.round(artH * 0.62), artW - Math.round(P * 4), Math.max(1, Math.round(P)), "#F59E0B");
        fill(ctx, artX + Math.round(P * 3), artY + Math.round(artH * 0.34), Math.round(P * 2.4), Math.round(P * 2.4), "#60A5FA");
        fill(ctx, artX + Math.round(P * 6), artY + Math.round(artH * 0.22), Math.round(P * 1.6), Math.round(P * 1.6), "#93C5FD");

        /* ---- Zemin + halı (pencerenin altında) ---- */
        const floorY = Math.round(H * 0.8);
        fill(ctx, 0, floorY, W, H - floorY, "#150E09");
        for (let x = 0; x < W; x += Math.round(P * 6)) {
          fill(ctx, x, floorY, 1, H - floorY, "rgba(0, 0, 0, 0.28)");
        }
        for (let i = 0; i < 3; i += 1) {
          fill(ctx, 0, floorY + Math.round(((i + 1) / 4) * (H - floorY)), W, 1, "rgba(90, 62, 38, 0.16)");
        }

        /* Halı: koyu kırmızı, ince desenli */
        const rugY = Math.round(H * 0.855);
        const rugH = Math.round(H * 0.115);
        fill(ctx, Math.round(W * 0.045), rugY, Math.round(W * 0.29), rugH, "#2A1510");
        fill(ctx, Math.round(W * 0.045), rugY, Math.round(W * 0.29), 1, "#4A241A");
        fill(ctx, Math.round(W * 0.045), rugY + rugH, Math.round(W * 0.29), 1, "#1A0D0A");
        for (let i = 0; i < 3; i += 1) {
          fill(
            ctx,
            Math.round(W * 0.075) + i * Math.round(W * 0.085),
            rugY + Math.round(rugH * 0.35),
            Math.round(W * 0.045),
            1,
            "#4A241A",
          );
        }

        /* ---- Masa (sağ yarı) ---- */
        const deskY = Math.round(H * 0.79);
        const deskX = Math.round(W * 0.36);
        fill(ctx, deskX, deskY, W - deskX, Math.round(P * 2.6), "#332415");
        fill(ctx, deskX, deskY, W - deskX, 1, "#573C22");
        fill(ctx, deskX, deskY, 1, Math.round(P * 0.9), "#1D1409");
        fill(ctx, deskX + Math.round(P * 2), deskY + Math.round(P * 2.6), Math.round(P * 1.8), H - deskY, "#241708");
        fill(ctx, W - Math.round(P * 5), deskY + Math.round(P * 2.6), Math.round(P * 1.8), H - deskY, "#241708");

        /* ---- Monitör (arkadan): sıcak ışık taşması ---- */
        const monW = Math.round(W * 0.19);
        const monH = Math.round(monW * 0.64);
        const monX = Math.round(W * 0.56);
        const monY = deskY - monH - Math.round(P * 3);

        /* Işık: monitörün arkasında kademeli sıcak bloom (dikdörtgen katmanlar) */
        const monCx = monX + Math.round(monW / 2);
        const monCy = monY + Math.round(monH / 2);
        for (let i = 6; i >= 1; i -= 1) {
          const spread = Math.round(P * 1.6 * i);
          ctx.fillStyle = `rgba(245, 158, 11, ${(0.028 - i * 0.0022).toFixed(3)})`;
          ctx.fillRect(
            monX - spread,
            monY - Math.round(spread * 0.7),
            monW + spread * 2,
            monH + Math.round(spread * 1.1),
          );
        }

        /* Masa yüzeyinde ışık havuzu */
        for (let i = 3; i >= 1; i -= 1) {
          ctx.fillStyle = `rgba(245, 158, 11, ${(0.02 * i).toFixed(3)})`;
          ctx.fillRect(
            monX - Math.round(monW * 0.4),
            deskY + Math.max(1, Math.round(P * 0.4)),
            Math.round(monW * 1.8),
            Math.round(P * 1.2) + i,
          );
        }

        fill(ctx, monX, monY, monW, monH, "#0B0F14");
        fill(ctx, monX + Math.round(P), monY + Math.round(P), monW - Math.round(P * 2), monH - Math.round(P * 2), "#151B22");
        fill(ctx, monX + Math.round(P * 1.4), monY + Math.round(P * 1.4), Math.round(monW * 0.3), Math.round(P * 1.2), "#1C232D");
        /* Ekranın kenarından sızan soğuk ışık şeridi */
        fill(ctx, monX + monW - Math.round(P * 1.6), monY + Math.round(P * 2.2), 1, monH - Math.round(P * 3.4), "#3B5C7A");
        /* Monitör ayağı */
        fill(ctx, monX + Math.round(monW * 0.44), monY + monH, Math.round(P * 1.6), Math.round(P * 2.6), "#0A0E13");
        fill(
          ctx,
          monX + Math.round(monW * 0.26),
          monY + monH + Math.round(P * 2.6),
          Math.round(monW * 0.48),
          Math.max(1, Math.round(P * 1)),
          "#0A0E13",
        );

        /* Klavye + kupa */
        fill(
          ctx,
          monX - Math.round(P * 6),
          deskY - Math.round(P * 1.4),
          Math.round(P * 4.6),
          Math.max(1, Math.round(P * 1)),
          "#11181F",
        );
        for (let i = 0; i < 5; i += 1) {
          fill(ctx, monX - Math.round(P * 5.6) + i * Math.round(P * 0.9), deskY - Math.round(P * 1.2), 1, 1, "#334155");
        }
        fill(ctx, monX + monW + Math.round(P * 4), deskY - Math.round(P * 2.8), Math.round(P * 1.8), Math.round(P * 2.8), "#334155");
        fill(ctx, monX + monW + Math.round(P * 4), deskY - Math.round(P * 2.8), Math.round(P * 1.8), Math.round(P * 0.5), "#475569");

        /* Masanın sağında kitap yığını */
        const bookX = W - Math.round(P * 11);
        ["#7C2D12", "#1E3A5F", "#7C5C12"].forEach((color, i) => {
          fill(
            ctx,
            bookX + i * Math.round(P * 0.8),
            deskY - Math.round(P * (1.4 + i * 1.3)),
            Math.round(P * 6),
            Math.max(1, Math.round(P * 1.2)),
            color,
          );
          fill(ctx, bookX + i * Math.round(P * 0.8), deskY - Math.round(P * (1.4 + i * 1.3)), Math.round(P * 6), 1, "#E7D9B7");
        });

        /* ---- İnsan: masada oturmuş, sıcak kenar ışıklı siluet ---- */
        const headR = Math.max(5, Math.round(H * 0.036));
        const headX = monX - Math.round(headR * 3.2);
        const headY = deskY - Math.round(headR * 4);
        const seatY = H - Math.round(P * 1.5);

        /* Sandalye arkalığı */
        fill(
          ctx,
          headX - Math.round(headR * 2.4),
          headY + Math.round(headR * 1.1),
          Math.max(2, Math.round(P * 2)),
          seatY - headY - Math.round(headR * 1.1),
          "#1C1309",
        );
        fill(
          ctx,
          headX - Math.round(headR * 2.4),
          headY + Math.round(headR * 1.1),
          Math.max(1, Math.round(P * 0.7)),
          seatY - headY - Math.round(headR * 1.1),
          "#33220F",
        );

        /* Gövde: omuzdan bele doğru daralan katmanlar */
        const torsoTop = headY + Math.round(headR * 0.85);
        const torsoH = seatY - torsoTop;
        fill(ctx, headX - Math.round(headR * 2), torsoTop, Math.round(headR * 4), Math.round(torsoH * 0.45), "#0A0806");
        fill(ctx, headX - Math.round(headR * 1.8), torsoTop + Math.round(torsoH * 0.45), Math.round(headR * 3.6), Math.round(torsoH * 0.55), "#080605");

        /* Kol: klavyeye uzanır */
        fill(
          ctx,
          headX + Math.round(headR * 1.6),
          headY + Math.round(headR * 2.1),
          Math.round(headR * 3.6),
          Math.max(1, Math.round(P * 1.4)),
          "#0B0907",
        );

        /* Baş */
        disc(ctx, headX, headY, headR, "#0B0806");
        /* Saç */
        for (let y = -headR; y <= 0; y += 1) {
          const half = Math.floor(Math.sqrt(Math.max(0, headR * headR - y * y)));
          fill(ctx, headX - half, headY + y, half * 2, 1, "#060404");
        }
        /* Lamba kenar ışığı: ensenin sağ kenarı */
        for (let y = -headR + 1; y <= headR - 1; y += 1) {
          const half = Math.floor(Math.sqrt(Math.max(0, headR * headR - y * y)));
          ctx.fillStyle = y < 0 ? "rgba(245, 158, 11, 0.5)" : "rgba(245, 158, 11, 0.75)";
          ctx.fillRect(headX + half - 1, headY + y, 1, 1);
        }
        /* Omuz + sırt kenarında sıcak yansıma (lamba sağdan vuruyor) */
        fill(
          ctx,
          headX + Math.round(headR * 1.2),
          torsoTop + Math.round(P * 0.5),
          Math.max(1, Math.round(P * 1.1)),
          Math.round(P * 3),
          "rgba(245, 158, 11, 0.42)",
        );
        for (let y = torsoTop; y < torsoTop + Math.round(torsoH * 0.5); y += 1) {
          const t = (y - torsoTop) / Math.max(1, torsoH * 0.5);
          if (Math.round(y * 3) % 4 === 0 && t > 0.15) continue;
          ctx.fillStyle = `rgba(245, 158, 11, ${(0.5 - t * 0.32).toFixed(3)})`;
          ctx.fillRect(headX + Math.round(headR * 1.95), y, 1, 1);
        }
        /* Monitörden gelen soğuk ışık masaya düşer */
        fill(
          ctx,
          monX + Math.round(P * 2),
          deskY + Math.round(P * 2.7),
          Math.round(monW * 0.7),
          Math.max(1, Math.round(P * 0.6)),
          "rgba(96, 165, 250, 0.16)",
        );

        /* ---- Kar taneleri (pencere içi) ---- */
        for (let i = 0; i < 95; i += 1) {
          flakes.push({
            x: glass.x + rnd() * glass.w,
            y: glass.y + rnd() * glass.h,
            size: rnd() > 0.82 ? 2 : 1,
            speed: 5 + rnd() * 13,
            drift: 3 + rnd() * 9,
            phase: rnd() * Math.PI * 2,
            alpha: 0.4 + rnd() * 0.55,
          });
        }
        /* ---- Kupa buharı ---- */
        for (let i = 0; i < 7; i += 1) {
          steam.push({
            phase: rnd() * Math.PI * 2,
            offset: rnd(),
            x: monX + monW + Math.round(P * 4.9),
            baseY: deskY - Math.round(P * 2.8),
          });
        }
      },

      frame(ctx, W, H, time) {
        const P = unit(W, H);

        /* Kar: yavaş süzülme + salınım (yalnız pencere camında) */
        flakes.forEach((flake) => {
          const localY = (flake.y - glass.y + time * flake.speed) % glass.h;
          const localX =
            (flake.x - glass.x + Math.sin(time * 0.55 + flake.phase) * flake.drift + glass.w) % glass.w;
          ctx.fillStyle = `rgba(226, 232, 240, ${flake.alpha.toFixed(3)})`;
          ctx.fillRect(Math.round(glass.x + localX), Math.round(glass.y + localY), flake.size, flake.size);
        });

        /* Camda soğuk parıltı */
        ctx.fillStyle = `rgba(147, 197, 253, ${(0.02 + Math.abs(Math.sin(time * 0.6)) * 0.03).toFixed(3)})`;
        ctx.fillRect(glass.x, glass.y, glass.w, glass.h);

        /* Kupa buharı */
        steam.forEach((puff) => {
          const t = (time * 0.3 + puff.offset) % 1;
          const alpha = 0.2 * (1 - t);
          const x = puff.x + Math.sin(t * 6 + puff.phase) * P * 1.4;
          const y = puff.baseY - Math.round(t * P * 10);
          ctx.fillStyle = `rgba(226, 232, 240, ${alpha.toFixed(3)})`;
          ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(P * 0.8)), Math.max(1, Math.round(P * 0.8)));
        });

        /* Lamba ve monitör ışığı nefesi */
        const breath = 0.03 + Math.abs(Math.sin(time * 1.1)) * 0.03;
        ctx.fillStyle = `rgba(245, 158, 11, ${breath.toFixed(3)})`;
        ctx.fillRect(0, Math.round(H * 0.62), W, Math.round(H * 0.18));
        ctx.fillStyle = `rgba(245, 158, 11, ${(breath * 1.4).toFixed(3)})`;
        ctx.fillRect(lampPos.x - Math.round(P * 6), lampPos.y - Math.round(P * 4), Math.round(P * 16), Math.round(P * 18));
      },
    };
  }


  // Ekstra piksel-sanat derinlik ve detay katmanları
  const origSunsetFrame = sunset.frame;
  sunset.frame = function (ctx, W, H, t) {
    origSunsetFrame(ctx, W, H, t);
    // Yavaşça süzülen pikselli bulutlar
    ctx.fillStyle = "rgba(255, 196, 150, 0.22)";
    for (let i = 0; i < 4; i++) {
      const cx = Math.floor(((t * (3 + i) + i * 70) % (W + 40)) - 20);
      const cy = 18 + i * 9;
      ctx.fillRect(cx, cy, 18 + i * 4, 3);
      ctx.fillRect(cx + 4, cy - 2, 10 + i * 2, 2);
    }
    // Deniz üzerinde titreşen yakamozlar
    for (let i = 0; i < 14; i++) {
      const rx = Math.floor(W * 0.35 + ((i * 19 + Math.sin(t * 2 + i) * 6) % (W * 0.3)));
      const ry = Math.floor(H * 0.68 + (i % 5) * 4);
      const alpha = 0.25 + 0.25 * Math.sin(t * 3.5 + i * 1.3);
      ctx.fillStyle = `rgba(255, 210, 130, ${alpha.toFixed(2)})`;
      ctx.fillRect(rx, ry, 4 + (i % 3), 1);
    }
    // Uzaktan geçen pikselli martı silüetleri
    ctx.fillStyle = "rgba(25, 18, 35, 0.75)";
    for (let b = 0; b < 3; b++) {
      const bx = Math.floor(((t * 8 + b * 45) % (W + 20)) - 10);
      const by = 26 + b * 7 + Math.round(Math.sin(t * 4 + b) * 1.5);
      const flap = Math.sin(t * 7 + b) > 0 ? -1 : 1;
      ctx.fillRect(bx, by, 1, 1);
      ctx.fillRect(bx - 2, by + flap, 2, 1);
      ctx.fillRect(bx + 1, by + flap, 2, 1);
    }
  };

  const origRainFrame = rainPavilion.frame;
  rainPavilion.frame = function (ctx, W, H, t) {
    origRainFrame(ctx, W, H, t);
    // Çardak çatısından süzülen su damlaları & su birikintisi halkaları
    for (let i = 0; i < 6; i++) {
      const dx = Math.floor(W * 0.24 + i * 26);
      const dy = Math.floor((t * 36 + i * 17) % (H * 0.55)) + Math.floor(H * 0.32);
      ctx.fillStyle = "rgba(165, 215, 255, 0.45)";
      ctx.fillRect(dx, dy, 1, 2);
      const ring = Math.floor((t * 6 + i * 0.7) % 4);
      ctx.fillStyle = `rgba(165, 215, 255, ${(0.32 - ring * 0.07).toFixed(2)})`;
      ctx.fillRect(dx - ring, Math.floor(H * 0.88), ring * 2 + 1, 1);
    }
    // Rüzgârla sallanan sarmaşık yaprakları
    const sway = Math.round(Math.sin(t * 2.2) * 1.5);
    ctx.fillStyle = "rgba(42, 92, 62, 0.85)";
    for (let l = 0; l < 5; l++) {
      ctx.fillRect(Math.floor(W * 0.22) + l * 4 + sway, Math.floor(H * 0.28) + (l % 2) * 3, 2, 2);
    }
    // Ekran ışığının masa ve yüze vuran canlı parıltısı
    const glow = 0.08 + 0.05 * Math.sin(t * 5.2);
    ctx.fillStyle = `rgba(120, 210, 255, ${glow.toFixed(2)})`;
    ctx.fillRect(Math.floor(W * 0.44), Math.floor(H * 0.56), 22, 10);
  };

  const origSnowFrame = snowWindow.frame;
  snowWindow.frame = function (ctx, W, H, t) {
    origSnowFrame(ctx, W, H, t);
    // Pencere pervazında dumanı tüten sıcak kupa
    const mx = Math.floor(W * 0.32);
    const my = Math.floor(H * 0.64);
    ctx.fillStyle = "#d9c3b0";
    ctx.fillRect(mx, my, 5, 5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    for (let s = 0; s < 3; s++) {
      const sy = my - 2 - Math.floor((t * 5 + s * 2) % 7);
      const sx = mx + 1 + Math.round(Math.sin(t * 3 + s) * 1);
      ctx.fillRect(sx, sy, 1, 1);
    }
    // Rüzgârla savrulan farklı boyutlarda kar taneleri
    ctx.fillStyle = "rgba(240, 248, 255, 0.72)";
    for (let f = 0; f < 10; f++) {
      const fx = Math.floor((f * 23 + t * 11 + Math.sin(t + f) * 5) % (W * 0.45)) + Math.floor(W * 0.14);
      const fy = Math.floor((f * 13 + t * 14) % (H * 0.46)) + Math.floor(H * 0.16);
      ctx.fillRect(fx, fy, f % 3 === 0 ? 2 : 1, f % 3 === 0 ? 2 : 1);
    }
  };

  return {
    sunset: sunset,
    rain: rainPavilion,
    snow: snowWindow,
    /** Sahne sırası ve etiketleri (arayüz düğmeleri buradan üretilir). */
    list: [
      { id: "sunset", label: "Gün Batımı" },
      { id: "rain", label: "Yağmurlu Çardak" },
      { id: "snow", label: "Karlı Oda" },
    ],
    create(id) {
      if (id === "rain") return rainPavilion();
      if (id === "snow") return snowWindow();
      return sunset();
    },
  };
});
