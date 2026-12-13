import { test } from "node:test";
import assert from "node:assert/strict";
import { jsonToCsv, csvToJson } from "./tableConvert.ts";

test("JSON ve CSV: tırnak, virgül ve satır sonları korunur", () => {
  const csv = jsonToCsv(JSON.stringify([{ name: 'a,"b"', info: "ilk\nikinci" }, { name: "x", info: "y" }]));
  assert.equal(csv, 'name,info\r\n"a,""b""","ilk\nikinci"\r\nx,y');
  assert.deepEqual(JSON.parse(csvToJson(csv)), [{ name: 'a,"b"', info: "ilk\nikinci" }, { name: "x", info: "y" }]);
});

test("CSV: Unicode, BOM, boş değer ve güvenli prototip", () => {
  assert.deepEqual(JSON.parse(csvToJson("\ufeff__proto__,ad\r\ngüvenli,\"\"\r\n")), [{ ["__proto__"]: "güvenli", ad: "" }]);
  assert.equal({}.toString instanceof Function, true);
});

test("Bozuk ve iç içe veriler reddedilir", () => {
  for (const input of ['a,a\n1,2', 'a,b\n1', 'a\n"bozuk', 'a\n"x"y']) assert.throws(() => csvToJson(input));
  for (const input of ['{}', '[{"a":{}}]', '[]']) assert.throws(() => jsonToCsv(input));
});
