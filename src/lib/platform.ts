/**
 * Platform algılama.
 *
 * Cracknostu iki kabukta çalışır:
 *
 *  • **Masaüstü** (Windows/macOS/Linux): her sekme ayrı bir alt webview'de açılır.
 *  • **Mobil** (Android/iOS): Tauri'nin alt webview API'si bulunmadığı için sayfa,
 *    arayüzün kendi katmanında çerçeve (iframe) ile gösterilir.
 *
 * Telefon görünümünü masaüstü tarayıcı önizlemesinde denemek için adrese
 * `?mobile=1` eklenebilir (ekran görüntüleri ve testler bunu kullanır).
 */
import { isTauriRuntime } from "./bridge";

const MOBILE_AGENT = /android|iphone|ipad|ipod|iemobile|mobile/i;

function forcedMobile(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("mobile") === "1";
  } catch {
    return false;
  }
}

/** Kullanıcının cihazı telefon/tablet mi? */
export const isMobileDevice: boolean =
  typeof navigator !== "undefined" && MOBILE_AGENT.test(navigator.userAgent);

/** Kullanıcı arayüzü mobil kabuğa göre daraltılmalı mı? */
export const isMobileShell: boolean = forcedMobile() || (isTauriRuntime && isMobileDevice);
