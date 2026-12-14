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

test("Bozuk CSV reddedilir", () => {
  for (const input of ['a,a\n1,2', 'a,b\n1', 'a\n"bozuk', 'a\n"x"y']) assert.throws(() => csvToJson(input));
});

test("İç içe değerler, türler, kayıp alanlar ve büyük sayılar korunur", () => {
  const source = '[{"user":{"name":"Ada","name.with.dot":"ö"},"items":[{"id":123456789012345678901},null,[],{}],"empty":"","missing":null,"flag":false},{"user":{"name":"Ali"},"items":[],"num":2.370e+500}]';
  const csv = jsonToCsv(source);
  assert.match(csv, /user\.name/); assert.match(csv, /items\[0\]\.id/);
  const output = csvToJson(csv);
  assert.match(output, /123456789012345678901/); assert.match(output, /2\.370e\+500/);
  assert.deepEqual(JSON.parse(output.replace('123456789012345678901', '123').replace('2.370e+500', '2')), JSON.parse(source.replace('123456789012345678901', '123').replace('2.370e+500', '2')));
});

test("Her kök türü, boş anahtarlar ve tehlikeli özellik adları korunur", () => {
  for (const source of ['[]', '{}', 'null', 'true', '0', '"merhaba"', '[[],{},false,null,1]', '{"":1,"$":2,"a.b":3,"items[0]":4,"__proto__":{"polluted":true},"constructor":{"x":1}}']) {
    assert.deepEqual(JSON.parse(csvToJson(jsonToCsv(source))), JSON.parse(source));
  }
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.deepEqual(JSON.parse(csvToJson(jsonToCsv('[{"only":""}]'))), [{ only: "" }]);
});

test("Yol çakışmaları ve seyrek diziler reddedilir", () => {
  assert.throws(() => csvToJson('__cracknostu_json_v1__:array,a,a.b\n1,1,2'));
  assert.throws(() => csvToJson('__cracknostu_json_v1__:array,a[2]\n1,1'));
});
