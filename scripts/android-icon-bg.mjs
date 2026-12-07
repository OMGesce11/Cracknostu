/**
 * Android adaptive ikon zeminini marka lacivertine sabitler.
 *
 * `tauri icon` her çalıştığında `values/ic_launcher_background.xml` dosyasını
 * saf beyazla yazar; projede saf beyaz kullanılmadığı ve beyaz korsan
 * kaybolacağı için bu betik rengi #0B2033 yapar.
 *
 * Kullanım: npm run icons   (tauri icon + bu betik)
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const TARGET = "src-tauri/icons/android/values/ic_launcher_background.xml";
const BRAND = "#0B2033";

const xml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="ic_launcher_background">${BRAND}</color>
</resources>
`;

await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, xml, "utf8");
console.log(`Android ikon zemini: ${BRAND}`);
