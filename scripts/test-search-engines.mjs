import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFileSync, rmSync } from "node:fs";
import { build } from "esbuild";
const output = await build({ entryPoints: ["src/lib/smartUrl.ts"], bundle: true, platform: "node", format: "cjs", write: false, logLevel: "silent" });
const file = "node_modules/.cache-search-engines.cjs"; writeFileSync(file, output.outputFiles[0].text);
try {
  const { SEARCH_ENGINES, resolveInput } = createRequire(import.meta.url)(`../${file}`);
  for (const id of ["brave", "ecosia", "startpage", "qwant", "yahoo", "yandex", "mojeek"]) {
    const result = resolveInput("kedi & köpek", id);
    assert.equal(result.kind, "search"); assert.equal(result.engine.id, id);
    const url = new URL(result.url); assert.equal(url.protocol, "https:");
    assert.equal([...url.searchParams.values()].at(-1), "kedi & köpek");
    assert.ok(SEARCH_ENGINES[id].home.startsWith("https://"));
  }
  assert.equal(resolveInput("example.com", "brave").kind, "url");
  assert.equal(resolveInput("arama denemesi", "not-an-engine").engine.id, "google");
  console.log("✓ Yeni arama motorları: sorgu kodlama ve URL yönlendirmesi");
} finally { rmSync(file, { force: true }); }
