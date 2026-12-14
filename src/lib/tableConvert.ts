import { isLosslessNumber, parse as parseJson, stringify as stringifyJson } from "lossless-json";

/** A reserved header marks a typed, reversible CSV; ordinary CSV stays interoperable. */
const MARKER = "__cracknostu_json_v1__:";
type Token = string | number;
const scalar = (value: unknown) => value === null || typeof value !== "object" || isLosslessNumber(value);
const escapeCsv = (value: string) => !value || /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
const stringify = (value: unknown) => { const result = stringifyJson(value); if (result === undefined) throw new Error("JSON değeri yazılamadı."); return result; };

/** Paths use ordinary dotted names and numeric array indices; unusual names use JSON bracket notation. */
function propertyPath(parent: string, key: string): string {
  if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) && key !== "$") return parent ? `${parent}.${key}` : key;
  return `${parent}[${JSON.stringify(key)}]`;
}
function flatten(value: unknown, path: string, out: Map<string, string>, depth = 0): void {
  if (depth > 100) throw new Error("JSON çok fazla iç içe seviye içeriyor.");
  if (scalar(value)) { out.set(path || "$", stringify(value)); return; }
  if (Array.isArray(value)) {
    if (value.length > 100_001) throw new Error("JSON dizisi güvenli indis sınırını aşıyor.");
    if (!value.length) { out.set(path || "$", "[]"); return; }
    value.forEach((item, i) => flatten(item, `${path}[${i}]`, out, depth + 1)); return;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (!entries.length) { out.set(path || "$", "{}"); return; }
  for (const [key, item] of entries) flatten(item, propertyPath(path, key), out, depth + 1);
}
function pathTokens(path: string): Token[] {
  if (path === "$") return [];
  const tokens: Token[] = []; let offset = 0;
  while (offset < path.length) {
    if (tokens.length > 100) throw new Error("CSV yolu çok derin.");
    if (path[offset] === "[") {
      const rest = path.slice(offset), quoted = /^\[("(?:\\.|[^"\\])*")\]/.exec(rest);
      if (quoted) { tokens.push(JSON.parse(quoted[1]) as string); offset += quoted[0].length; continue; }
      const index = /^\[(0|[1-9]\d*)\]/.exec(rest);
      if (!index || Number(index[1]) > 100_000) throw new Error("Geçersiz CSV dizi yolu.");
      tokens.push(Number(index[1])); offset += index[0].length; continue;
    }
    if (tokens.length) { if (path[offset] !== ".") throw new Error("Geçersiz CSV nesne yolu."); offset++; }
    const match = /^[a-zA-Z_$][a-zA-Z0-9_$]*/.exec(path.slice(offset));
    if (!match || match[0] === "$") throw new Error("Geçersiz CSV nesne yolu.");
    tokens.push(match[0]); offset += match[0].length;
  }
  if (!tokens.length) throw new Error("Boş CSV yolu.");
  return tokens;
}
function decodeRow(headers: string[], row: string[]): unknown {
  let root: unknown; let present = false;
  for (let column = 0; column < headers.length; column++) {
    if (!row[column]) continue;
    const path = pathTokens(headers[column]), value: unknown = parseJson(row[column]);
    if (!scalar(value) && Object.keys(value as object).length) throw new Error("CSV hücresinde yalnızca yaprak veya boş kapsayıcı olabilir.");
    if (!path.length) { if (present) throw new Error("Çakışan CSV yolları."); root = value; present = true; continue; }
    if (!present) { root = typeof path[0] === "number" ? [] : Object.create(null); present = true; }
    let node = root;
    for (let i = 0; i < path.length; i++) {
      const key = path[i], last = i === path.length - 1;
      if (!node || typeof node !== "object" || isLosslessNumber(node) || Array.isArray(node) !== (typeof key === "number")) throw new Error("Çakışan CSV yolları.");
      const target = node as Record<string | number, unknown>;
      if (last) {
        if (Object.hasOwn(target, key)) throw new Error("Çakışan CSV yolları.");
        Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
      } else {
        if (!Object.hasOwn(target, key)) Object.defineProperty(target, key, { value: typeof path[i + 1] === "number" ? [] : Object.create(null), writable: true, enumerable: true, configurable: true });
        node = target[key];
      }
    }
  }
  if (!present) throw new Error("CSV satırında JSON değeri yok.");
  const validate = (value: unknown): void => {
    if (scalar(value)) return;
    if (Array.isArray(value)) for (let i = 0; i < value.length; i++) { if (!Object.hasOwn(value, i)) throw new Error("CSV dizi indisleri eksik."); validate(value[i]); }
    else for (const child of Object.values(value as Record<string, unknown>)) validate(child);
  };
  validate(root); return root;
}

/** Lossless nested JSON uses typed cells; legacy flat string records retain their familiar CSV. */
export function jsonToCsv(text: string): string {
  const data: unknown = parseJson(text);
  if (Array.isArray(data) && data.length && data.every((item) => item && typeof item === "object" && !Array.isArray(item) && !isLosslessNumber(item))) {
    const records = data as Record<string, unknown>[]; const keys = Object.keys(records[0]);
    const simple = keys.length > 0 && keys.every(Boolean) && ![`${MARKER}array`, `${MARKER}value`].includes(keys[0]) && records.every((row) => Object.keys(row).length === keys.length && keys.every((key) => Object.hasOwn(row, key) && typeof row[key] === "string"));
    if (simple) return [keys.map(escapeCsv).join(","), ...records.map((row) => keys.map((key) => escapeCsv(row[key] as string)).join(","))].join("\r\n");
  }
  const isArray = Array.isArray(data), rows = isArray ? data : [data];
  const maps = rows.map((item) => { const result = new Map<string, string>(); flatten(item, "", result); return result; });
  const paths = [...new Set(maps.flatMap((map) => [...map.keys()]))];
  if (maps.length * Math.max(1, paths.length) > 2_000_000) throw new Error("JSON, güvenli CSV tablo sınırını aşıyor.");
  return [[`${MARKER}${isArray ? "array" : "value"}`, ...paths], ...maps.map((map) => ["1", ...paths.map((path) => map.get(path) ?? "")])].map((row) => row.map(escapeCsv).join(",")).join("\r\n");
}
function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, ""); const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false, closed = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) { if (ch === '"' && input[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') { quoted = false; closed = true; } else cell += ch; }
    else if (ch === '"') { if (cell || closed) throw new Error("Geçersiz CSV tırnağı."); quoted = true; }
    else if (ch === "," || ch === "\r" || ch === "\n") { row.push(cell); cell = ""; closed = false; if (ch !== ",") { rows.push(row); row = []; if (ch === "\r" && input[i + 1] === "\n") i++; } }
    else { if (closed) throw new Error("Kapanan tırnaktan sonra geçersiz karakter."); cell += ch; }
  }
  if (quoted) throw new Error("Kapatılmamış CSV tırnağı.");
  if (cell || row.length || closed) { row.push(cell); rows.push(row); }
  return rows;
}
export function csvToJson(text: string): string {
  const rows = parseCsv(text), headers = rows.shift();
  if (!headers?.length || headers.some((key) => !key) || new Set(headers).size !== headers.length) throw new Error("CSV başlıkları boş veya tekrarlı olamaz.");
  if (rows.some((values) => values.length !== headers.length)) throw new Error("CSV satırlarındaki alan sayısı başlıkla eşleşmiyor.");
  if (headers[0] === `${MARKER}array` || headers[0] === `${MARKER}value`) {
    if (rows.some((row) => row[0] !== "1")) throw new Error("Geçersiz tipli CSV satırı.");
    const result = rows.map((row) => decodeRow(headers.slice(1), row.slice(1)));
    if (headers[0] === `${MARKER}value` && result.length !== 1) throw new Error("CSV tek bir JSON değeri içermeli.");
    return stringify(headers[0] === `${MARKER}array` ? result : result[0]);
  }
  return JSON.stringify(rows.map((values) => {
    const object: Record<string, string> = Object.create(null);
    headers.forEach((header, index) => { object[header] = values[index]; }); return object;
  }), null, 2);
}
