/** Sadece kabul düğmesinden çağrılır. Tam dosya Blob'u/RAM biriktirmesi yok. */
import { callCommand, isTauriRuntime } from "./bridge";
import { safeTransferName, type P2PFileOffer, type TransferSink } from "./p2pTransfer";

type FileWriter = { write(data: Uint8Array): Promise<void>; close(): Promise<void>; abort(): Promise<void> };
type SavePicker = (options: { suggestedName: string; startIn: "downloads"; id: string }) => Promise<{
  name: string; createWritable(): Promise<FileWriter>;
}>;
const base64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
};

export async function createDownloadsSink(offer: P2PFileOffer): Promise<TransferSink> {
  if (isTauriRuntime) {
    // Ana süreç rastgele bir yetki belirteci üretir; JS hiçbir zaman yol/URI seçmez.
    const token = await callCommand<string>("p2p_download_begin", { fileName: safeTransferName(offer.fileName), fileSize: offer.fileSize });
    let offset = 0;
    let finished = false;
    return {
      async write(chunk) {
        if (finished) throw new Error("Dosya kapalı");
        await callCommand("p2p_download_write", { token, offset, data: base64(chunk) });
        offset += chunk.byteLength;
      },
      async close() {
        const path = await callCommand<string>("p2p_download_finish", { token });
        finished = true;
        return path;
      },
      async abort() {
        if (finished) return;
        finished = true;
        await callCommand("p2p_download_abort", { token }).catch(() => {});
      },
    };
  }
  // Düz Chromium/web önizlemesinde kullanıcının seçtiği Downloads dosyasına
  // File System Access stream'i. Destek yoksa sınırsız RAM/anchor yedeği YOK.
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (!picker) throw new Error("Bu tarayıcı akışlı dosya kaydını desteklemiyor. Electron/Android uygulamasında açın veya File System Access destekleyen Chromium kullanın.");
  const handle = await picker.call(window, { suggestedName: safeTransferName(offer.fileName), startIn: "downloads", id: "cracknostu-p2p" });
  const writer = await handle.createWritable();
  return { write: (chunk) => writer.write(chunk), close: async () => { await writer.close(); return `İndirilenler/${handle.name}`; }, abort: () => writer.abort() };
}
