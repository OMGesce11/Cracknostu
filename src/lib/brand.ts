/**
 * Marka görselleri.
 *
 * Logo **modül olarak, `?inline` ile içe aktarılır**: Vite dosyayı derleme
 * sırasında `data:image/png;base64,…` gömülü varlığa çevirir. Böylece:
 *
 *  • Electron üretim paketinde mutlak `/logo-ink.png` yolu dosya sistemi
 *    köküne gitmez (kırık görsel yok) — `file://`, `asar` ve `http` altında
 *    aynı şekilde görünür.
 *  • Geliştirme (`vite`) ve paketlenmiş `.AppImage` / `.exe` birebir aynı
 *    görüntüyü kullanır; ayrı bir istek/ağ turu yoktur.
 */
import logoInk from "../assets/logo-ink.png?inline";

/** Korsan mürekkep logosu (sol üst köşe, ana sayfa, sekme şeridi). */
export const LOGO_INK: string = logoInk;
