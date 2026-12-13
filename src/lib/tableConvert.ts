/** Flat JSON records <-> RFC-style CSV. Values read from CSV remain strings. */
export function jsonToCsv(text: string): string {
  const records: unknown = JSON.parse(text);
  if (!Array.isArray(records) || records.length === 0 || records.some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
    throw new Error("JSON, en az bir düz nesne içeren bir dizi olmalı.");
  }
  const rows = records as Record<string, unknown>[];
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  if (!keys.length) throw new Error("Nesnelerde en az bir alan olmalı.");
  const escape = (value: unknown) => {
    if (value !== null && value !== undefined && typeof value === "object") throw new Error("İç içe JSON değerleri desteklenmiyor.");
    const string = value == null ? "" : String(value);
    return /[",\r\n]/.test(string) ? `"${string.replace(/"/g, '""')}"` : string;
  };
  return [keys.map(escape).join(","), ...rows.map((row) => keys.map((key) => escape(Object.hasOwn(row, key) ? row[key] : "")).join(","))].join("\r\n");
}

export function csvToJson(text: string): string {
  const input = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else cell += ch;
    } else if (ch === '"') {
      if (cell || closed) throw new Error("Geçersiz CSV tırnağı.");
      quoted = true;
    } else if (ch === "," || ch === "\r" || ch === "\n") {
      row.push(cell); cell = ""; closed = false;
      if (ch !== ",") {
        rows.push(row); row = [];
        if (ch === "\r" && input[i + 1] === "\n") i++;
      }
    } else {
      if (closed) throw new Error("Kapanan tırnaktan sonra geçersiz karakter.");
      cell += ch;
    }
  }
  if (quoted) throw new Error("Kapatılmamış CSV tırnağı.");
  if (cell || row.length || closed) { row.push(cell); rows.push(row); }
  const headers = rows.shift();
  if (!headers?.length || headers.some((key) => !key) || new Set(headers).size !== headers.length) throw new Error("CSV başlıkları boş veya tekrarlı olamaz.");
  return JSON.stringify(rows.map((values) => {
    if (values.length !== headers.length) throw new Error("CSV satırlarındaki alan sayısı başlıkla eşleşmiyor.");
    const object: Record<string, string> = Object.create(null);
    headers.forEach((header, index) => { object[header] = values[index]; });
    return object;
  }), null, 2);
}
