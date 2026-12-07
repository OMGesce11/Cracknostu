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
 * - 3-4 panel: 2×2 ızgara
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

/** Panel sayısına göre bölme türü. */
export function splitKind(count: number, orientation: "vertical" | "horizontal"): "single" | "vertical" | "horizontal" | "grid" {
  if (count <= 1) return "single";
  if (count >= 3) return "grid";
  return orientation;
}
