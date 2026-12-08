/**
 * Panoya kopyalama — `navigator.clipboard` yoksa (veya izin yoksa) sessiz
 * yedek: gizli bir `<textarea>` seçilip `document.execCommand("copy")` denenir.
 *
 * Kopyalama başarısızsa `false` döner; arayüz kullanıcıya metni seçtirir.
 */
export async function copyText(text: string): Promise<boolean> {
  const value = text ?? "";
  if (!value) return false;

  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* izin yok: yedeğe düş */
  }

  try {
    if (typeof document === "undefined") return false;
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "true");
    area.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand?.("copy") ?? false;
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/** Metni dosya olarak indirir (kurtarma anahtarı). */
export function downloadText(fileName: string, text: string): boolean {
  try {
    if (typeof document === "undefined") return false;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Nesne adresini hemen serbest bırakma: indirme bazı tarayıcılarda gecikir.
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}
