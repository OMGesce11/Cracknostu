import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const task = pdfjs.getDocument({ data: bytes, useSystemFonts: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 1000) throw new Error("PDF en fazla 1000 sayfa olabilir.");
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i), content = await page.getTextContent();
      let text = "";
      for (const item of content.items) if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
      pages.push(text.trim()); page.cleanup();
      if (pages.reduce((n, item) => n + item.length, 0) > 10_000_000) throw new Error("PDF metni çok büyük.");
    }
    return pages.join("\n\n");
  } finally { await task.destroy(); }
}
