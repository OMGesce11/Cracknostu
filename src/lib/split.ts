/** Bölünmüş ekran geometrisi — hem DOM hem de Tauri webview'leri için tek kaynak. */

export type Size = { width: number; height: number };
export type PaneRect = { x: number; y: number; width: number; height: number };

export const SPLIT_GAP = 8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Panel dikdörtgenlerini üretir.
 *
 * - 1 panel: tüm alan
 * - 2 panel: dikey (sol/sağ) veya yatay (üst/alt) bölme
 * - 3-4 panel: ayarlanabilir 2×2 ızgara
 * - 5+ panel: sayıya göre otomatik, sınırsız ızgara
 */
export function computePaneRects(
  count: number,
  orientation: "vertical" | "horizontal",
  ratio: number,
  rowRatio: number,
  size: Size,
  gap = SPLIT_GAP,
): PaneRect[] {
  const width = Math.max(0, Math.round(size.width));
  const height = Math.max(0, Math.round(size.height));

  if (count <= 1) {
    return [{ x: 0, y: 0, width, height }];
  }

  if (count > 4) {
    // Kareye yakın bir ızgara; son satır da genişliği tamamen kullanır.
    // Bölme sayısına yapay bir üst sınır koyulmaz.
    const total = Math.max(1, Math.floor(count));
    const columns = Math.ceil(Math.sqrt(total));
    const rows = Math.ceil(total / columns);
    const gx = Math.min(Math.max(0, gap), width / Math.max(1, columns * 2));
    const gy = Math.min(Math.max(0, gap), height / Math.max(1, rows * 2));
    return Array.from({ length: total }, (_, index) => {
      const row = Math.floor(index / columns);
      const inRow = Math.min(columns, total - row * columns);
      const column = index % columns;
      const cellWidth = Math.max(0, (width - gx * (inRow - 1)) / inRow);
      const cellHeight = Math.max(0, (height - gy * (rows - 1)) / rows);
      const x = Math.round(column * (cellWidth + gx));
      const y = Math.round(row * (cellHeight + gy));
      return {
        x, y,
        width: Math.max(0, (column === inRow - 1 ? width : Math.round(x + cellWidth)) - x),
        height: Math.max(0, (row === rows - 1 ? height : Math.round(y + cellHeight)) - y),
      };
    });
  }

  const safeRatio = clamp(ratio, 0.2, 0.8);
  const safeRow = clamp(rowRatio, 0.2, 0.8);

  if (count === 2) {
    if (orientation === "horizontal") {
      const top = Math.round((height - gap) * safeRatio);
      return [
        { x: 0, y: 0, width, height: top },
        { x: 0, y: top + gap, width, height: Math.round(height - top - gap) },
      ];
    }
    const left = Math.round((width - gap) * safeRatio);
    return [
      { x: 0, y: 0, width: left, height },
      { x: left + gap, y: 0, width: Math.round(width - left - gap), height },
    ];
  }

  const left = Math.round((width - gap) * safeRatio);
  const top = Math.round((height - gap) * safeRow);
  const right = Math.round(width - left - gap);
  const bottom = Math.round(height - top - gap);

  return [
    { x: 0, y: 0, width: left, height: top },
    { x: left + gap, y: 0, width: right, height: top },
    { x: 0, y: top + gap, width: left, height: bottom },
    { x: left + gap, y: top + gap, width: right, height: bottom },
  ].slice(0, Math.max(1, count));
}


/**
 * Alt webview'i **güvenli alanın** içine oturtur.
 *
 * Alt webview'ler pencere üzerinde ayrı bir yerel katman olarak çizilir; bu
 * yüzden arayüzün üstündeki araç çubuğu, sekme şeridi ve şeritleri (çevrimdışı
 * kasa, zapper, eklenti köprüsü, bildirim) **her zaman** onların altında
 * kalmalıdır. Konum `y` değeri güvenli alanın üst kenarından küçük olamaz;
 * genişlik ve yükseklik de alanın dışına taşamaz.
 *
 * Ölçüm bir kare gecikirse (ya da tarayıcı DPI yuvarlaması 1-2 px kaydırırsa)
 * bile araç çubuğu örtülmez: kırpma burada, geometride yapılır.
 *
 * Sığmayan (en az `minSize` px kalmayan) panel için `null` döner; çağıran taraf
 * o paneli gizler.
 */
export function clampPaneRect(rect: PaneRect, safe: PaneRect, minSize = 2): PaneRect | null {
  const safeX = Math.max(0, Math.round(safe.x));
  const safeY = Math.max(0, Math.round(safe.y));
  const safeRight = Math.max(safeX, Math.round(safe.x + safe.width));
  const safeBottom = Math.max(safeY, Math.round(safe.y + safe.height));

  // Önce başlangıç noktası güvenli alana çekilir (panel kayar, küçülmez),
  // sonra boyut alanda kalan yere kırpılır.
  const x = clamp(Math.round(rect.x), safeX, safeRight);
  const y = clamp(Math.round(rect.y), safeY, safeBottom);
  const width = Math.min(Math.max(0, Math.round(rect.width)), safeRight - x);
  const height = Math.min(Math.max(0, Math.round(rect.height)), safeBottom - y);
  if (width < minSize || height < minSize) return null;

  return { x, y, width, height };
}

/** Panel sayısına göre bölme türü. */
export function splitKind(count: number, orientation: "vertical" | "horizontal"): "single" | "vertical" | "horizontal" | "grid" {
  if (count <= 1) return "single";
  if (count >= 3) return "grid";
  return orientation;
}

/* ------------------------------------------------------------------ *
 * Yapay zekâ yan paneli (Duck.ai)
 * ------------------------------------------------------------------ */

/** Ana içerik ile yan panel arasındaki boşluk (CSS `gap-2`). */
export const AI_GAP = 8;
/** Panelin en dar hâli. */
export const AI_MIN = 280;
/** Açılıştaki varsayılan genişlik. */
export const AI_DEFAULT = 380;
/** Panelin en geniş hâli. */
export const AI_MAX = 720;
/** Panel başlığının yüksekliği; alt webview bu başlığın altına yerleşir. */
export const AI_HEADER = 36;
/** Ana içeriğin panel yüzünden inebileceği en dar genişlik. */
const AI_MAIN_MIN = 320;

/** Panel genişliğini pencereye göre güvenli aralığa çeker. */
export function clampAiWidth(width: number, available: number): number {
  const upperByWindow = Math.max(AI_MIN, Math.min(AI_MAX, Math.round(available - AI_GAP - AI_MAIN_MIN)));
  const value = Number.isFinite(width) ? width : AI_DEFAULT;
  return Math.round(Math.min(upperByWindow, Math.max(AI_MIN, value)));
}

export type AiLayout = {
  /** Yan panel açıkken ana içeriğin (sekmelerin) kullanabileceği alan. */
  main: Size;
  /** Alt webview'in yerleşeceği dikdörtgen; panel kapalıysa `null`. */
  panel: PaneRect | null;
};

/**
 * Yan panel açık/kapalı durumuna göre yerleşimi hesaplar.
 *
 * Aynı sonuç hem DOM yerleşiminde (ana içerik alanı) hem de alt webview'in
 * konumlandırılmasında kullanılır; böylece iki katman birbirinin üstüne binmez.
 */
export function layoutWithAi(
  size: Size,
  width: number | null,
  gap = AI_GAP,
  header = AI_HEADER,
): AiLayout {
  const totalWidth = Math.max(0, Math.round(size.width));
  const totalHeight = Math.max(0, Math.round(size.height));

  if (width === null) {
    return { main: { width: totalWidth, height: totalHeight }, panel: null };
  }

  const panelWidth = clampAiWidth(width, totalWidth);
  const mainWidth = Math.max(0, totalWidth - panelWidth - gap);

  return {
    main: { width: mainWidth, height: totalHeight },
    panel: {
      x: Math.max(0, totalWidth - panelWidth),
      y: Math.max(0, header),
      width: panelWidth,
      height: Math.max(0, totalHeight - header),
    },
  };
}
