import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { DownloadedUpdate, UpdateCheck, UpdateOpenResult, UpdateProgress, UpdateTransport } from "./updates";

/** URL/dosya yolu arayüzden native katmana taşınmaz; yalnızca yayın asset kimliği. */
export const updateTransport: UpdateTransport = {
  check: (force) => invoke<UpdateCheck>("update_check", { force }),
  async download(assetId, progress) {
    // Dinleyici hazır olmadan indirme başlamaz; ilk/son ilerleme olayı kaybolmaz.
    const unlisten = await listen<UpdateProgress>("update-progress", (event) => progress(event.payload));
    try { return await invoke<DownloadedUpdate>("update_download", { assetId }); }
    finally {
      try { await unlisten(); } catch { /* Pencere kapanmışsa indirme sonucu yine geçerlidir. */ }
    }
  },
  open: () => invoke<UpdateOpenResult>("update_open"),
};
