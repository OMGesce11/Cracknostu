export type CursorFrames = { frames: string[]; delays: number[] };
const base64 = (bytes: Uint8Array) => { let text = ""; for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(text); };
const fromBase64 = (input: string) => { const text = atob(input); return Uint8Array.from(text, (c) => c.charCodeAt(0)); };
function iconData(input: Uint8Array): string {
  if (input.length < 22) throw new Error("İmleç dosyası eksik.");
  const bytes = Uint8Array.from(input), view = new DataView(bytes.buffer), type = view.getUint16(2, true), count = view.getUint16(4, true);
  if (view.getUint16(0, true) !== 0 || ![1, 2].includes(type) || !count || count > 128 || bytes.length < 6 + count * 16) throw new Error("Geçersiz CUR/ICO dosyası.");
  for (let i = 0; i < count; i++) {
    const pos = 6 + i * 16, length = view.getUint32(pos + 8, true), offset = view.getUint32(pos + 12, true);
    if (!length || offset < 6 + count * 16 || offset + length > bytes.length) throw new Error("CUR kare verisi bozuk.");
    if (type === 2) {
      view.setUint16(pos + 4, 1, true);
      const headerSize = length >= 16 ? view.getUint32(offset, true) : 0;
      const bitDepth = [40, 52, 56, 108, 124].includes(headerSize) ? view.getUint16(offset + 14, true) : 32;
      view.setUint16(pos + 6, [1, 4, 8, 16, 24, 32].includes(bitDepth) ? bitDepth : 32, true);
    }
  }
  view.setUint16(2, 1, true);
  return `data:image/x-icon;base64,${base64(bytes)}`;
}
function ascii(bytes: Uint8Array, offset: number, length: number): string { return String.fromCharCode(...bytes.subarray(offset, offset + length)); }
export function decodeAni(bytes: Uint8Array): CursorFrames {
  if (bytes.length < 12 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "ACON") throw new Error("Geçersiz ANI dosyası.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = view.getUint32(4, true) + 8;
  if (end > bytes.length || end < 12) throw new Error("ANI dosyası eksik.");
  const frames: string[] = [], rates: number[] = [], sequence: number[] = []; let defaultRate = 6;
  function chunks(start: number, limit: number, inFrames = false) {
    let pos = start;
    while (pos + 8 <= limit) {
      const id = ascii(bytes, pos, 4), size = view.getUint32(pos + 4, true), from = pos + 8, to = from + size;
      if (to > limit || to < from) throw new Error("ANI kareleri bozuk.");
      if (id === "LIST" && size >= 4 && ascii(bytes, from, 4) === "fram") chunks(from + 4, to, true);
      else if (id === "icon" && inFrames) { if (frames.length >= 128) throw new Error("ANI çok fazla kare içeriyor."); frames.push(iconData(bytes.slice(from, to))); }
      else if (id === "anih" && size >= 32) defaultRate = view.getUint32(from + 28, true) || 6;
      else if ((id === "rate" || id === "seq ") && size % 4 === 0 && size <= 512) { const target = id === "rate" ? rates : sequence; for (let i = 0; i < size; i += 4) target.push(view.getUint32(from + i, true)); }
      pos = to + (size & 1);
    }
  }
  chunks(12, end);
  if (!frames.length) throw new Error("ANI içinde imleç karesi yok.");
  const order = sequence.length ? sequence : frames.map((_, i) => i);
  if (order.some((i) => i >= frames.length)) throw new Error("ANI kare sırası geçersiz.");
  const delays = order.map((_, i) => {
    const delay = Math.round((rates[i] || defaultRate) * 1000 / 60);
    if (delay < 17 || delay > 2_147_483_647) throw new Error("ANI kare süresi desteklenmiyor.");
    return delay;
  });
  return { frames: order.map((i) => frames[i]), delays };
}
function safeSvg(bytes: Uint8Array): Uint8Array {
  const text = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error("SVG belge türü desteklenmiyor.");
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  if (doc.documentElement.localName !== "svg" || doc.querySelector("parsererror")) throw new Error("SVG okunamadı.");
  doc.querySelectorAll("script,foreignObject,iframe,object,embed,image,style,use,a").forEach((node) => node.remove());
  for (const el of [doc.documentElement, ...doc.querySelectorAll("*")]) for (const attr of [...el.attributes]) {
    if (/^on/i.test(attr.name) || /^(?:href|xlink:href|style)$/i.test(attr.name) || /url\s*\(/i.test(attr.value)) el.removeAttribute(attr.name);
  }
  return new TextEncoder().encode(new XMLSerializer().serializeToString(doc));
}
export function cursorFile(name: string, encoded: string): CursorFrames {
  const ext = name.split(".").pop()?.toLowerCase(); const bytes = fromBase64(encoded);
  if (bytes.length > 600_000) throw new Error("İmleç en fazla 600 KB olabilir.");
  if (ext === "ani") return decodeAni(bytes);
  if (ext === "cur") return { frames: [iconData(bytes)], delays: [100] };
  if (!["png", "svg", "gif"].includes(ext || "")) throw new Error("Desteklenmeyen imleç biçimi.");
  if (ext === "png") {
    if (bytes.length < 24 || ![137,80,78,71,13,10,26,10].every((value, index) => bytes[index] === value)) throw new Error("PNG geçersiz.");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (!view.getUint32(16) || !view.getUint32(20) || view.getUint32(16) * view.getUint32(20) > 16_000_000) throw new Error("PNG boyutu çok büyük.");
  }
  if (ext === "gif") {
    if (bytes.length < 10 || !["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6))) throw new Error("GIF geçersiz.");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (!view.getUint16(6, true) || !view.getUint16(8, true) || view.getUint16(6, true) * view.getUint16(8, true) > 16_000_000) throw new Error("GIF boyutu çok büyük.");
  }
  const data = ext === "svg" ? safeSvg(bytes) : bytes, mime = ext === "svg" ? "svg+xml" : ext;
  return { frames: [`data:image/${mime};base64,${base64(data)}`], delays: [100] };
}
export { base64 as cursorBase64 };
