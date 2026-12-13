/** BMP V4, uncompressed 32-bit BGRA with explicit alpha masks, bottom-up. */
export function rgbaToBmp(width: number, height: number, rgba: Uint8ClampedArray): Uint8Array {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 16_000_000 || rgba.length !== width * height * 4) throw new Error("Geçersiz görsel boyutu");
  const offset = 14 + 108, bytes = new Uint8Array(offset + rgba.length), view = new DataView(bytes.buffer);
  bytes[0] = 0x42; bytes[1] = 0x4d;
  view.setUint32(2, bytes.length, true); view.setUint32(10, offset, true); view.setUint32(14, 108, true);
  view.setInt32(18, width, true); view.setInt32(22, height, true); view.setUint16(26, 1, true); view.setUint16(28, 32, true);
  view.setUint32(30, 3, true); view.setUint32(34, rgba.length, true);
  view.setUint32(54, 0x00ff0000, true); view.setUint32(58, 0x0000ff00, true); view.setUint32(62, 0x000000ff, true); view.setUint32(66, 0xff000000, true); view.setUint32(70, 0x73524742, true);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const src = (y * width + x) * 4, dst = offset + ((height - y - 1) * width + x) * 4;
    bytes[dst] = rgba[src + 2]; bytes[dst + 1] = rgba[src + 1]; bytes[dst + 2] = rgba[src]; bytes[dst + 3] = rgba[src + 3];
  }
  return bytes;
}
/** ICO container with one PNG-compressed image (Vista+ and modern browsers). */
export function pngToIco(png: Uint8Array, width: number, height: number): Uint8Array {
  if (width < 1 || height < 1 || width > 256 || height > 256 || !Number.isInteger(width) || !Number.isInteger(height) || png.length < 8 || ![137,80,78,71,13,10,26,10].every((b, i) => png[i] === b)) throw new Error("Geçersiz ICO görseli");
  const bytes = new Uint8Array(22 + png.length), view = new DataView(bytes.buffer);
  view.setUint16(2, 1, true); view.setUint16(4, 1, true); bytes[6] = width === 256 ? 0 : width; bytes[7] = height === 256 ? 0 : height;
  view.setUint16(10, 1, true); view.setUint16(12, 32, true); view.setUint32(14, png.length, true); view.setUint32(18, 22, true); bytes.set(png, 22);
  return bytes;
}
