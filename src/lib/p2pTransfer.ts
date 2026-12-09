/**
 * Doğrudan P2P Dosya Transferi (WebRTC RTCDataChannel — ikili parça aktarımı).
 *
 * Link oluşturma veya buluta yükleme olmadan, seçilen / sürüklenen /
 * Ctrl+V ile yapıştırılan dosyaları 16 KB'lık ikili parçalara bölerek
 * doğrudan alıcıya aktarır ve Downloads klasörüne kaydeder.
 */

export const CHUNK_SIZE = 16 * 1024;

export type P2PFileOffer = {
  id: string;
  senderName: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}

/**
 * Bir `File` nesnesini `RTCDataChannel` üzerinden 16 KB ikili parçalar halinde gönderir.
 */
export async function sendFileOverDataChannel(
  channel: RTCDataChannel,
  file: File,
  onProgress: (percent: number) => void,
): Promise<void> {
  channel.binaryType = "arraybuffer";
  const buffer = await file.arrayBuffer();
  const total = buffer.byteLength;
  let offset = 0;

  while (offset < total) {
    const slice = buffer.slice(offset, offset + CHUNK_SIZE);
    channel.send(slice);
    offset += slice.byteLength;
    onProgress(total > 0 ? Math.min(100, Math.round((offset / total) * 100)) : 100);
  }
  onProgress(100);
}

/**
 * Gelen ikili parçaları birleştirip tamamlandığında `Blob` döndüren alıcı.
 */
export function createFileReceiver(
  offer: P2PFileOffer,
  onProgress: (percent: number) => void,
  onComplete: (blob: Blob, fileName: string) => void,
) {
  const chunks: ArrayBuffer[] = [];
  let received = 0;

  return {
    pushChunk(chunk: ArrayBuffer) {
      chunks.push(chunk);
      received += chunk.byteLength;
      const pct =
        offer.fileSize > 0
          ? Math.min(100, Math.round((received / offer.fileSize) * 100))
          : 100;
      onProgress(pct);
      if (received >= offer.fileSize) {
        const blob = new Blob(chunks, {
          type: offer.mimeType || "application/octet-stream",
        });
        onComplete(blob, offer.fileName);
      }
    },
  };
}

/**
 * Tamamlanan dosyayı doğrudan kullanıcının İndirilenler (Downloads) klasörüne indirir.
 */
export function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName || "dosya";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
