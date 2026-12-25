import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { installGradleRetry, runGradle, DELAY_MS, GRADLE_FLAGS } from "./android-gradle-retry.mjs";

test("Gradle: ilk deneme + üç retry, artan bekleme ve gerçek alt sürece bayraklar", async () => {
  const calls = [], waits = [];
  const result = await runGradle("/project/gradlew.original", [":app:assembleUniversalRelease", "-Pabi=x86_64"], {
    spawn(command, args, options) { calls.push({ command, args, options }); return { status: calls.length === 4 ? 0 : 1 }; },
    sleep: async (ms) => waits.push(ms), log() {},
  });
  assert.equal(result, 0); assert.equal(calls.length, 4); assert.deepEqual(waits, [30000, 60000, 120000]);
  for (const call of calls) {
    assert.equal(call.command, "sh");
    assert.deepEqual(call.args, ["/project/gradlew.original", ":app:assembleUniversalRelease", "-Pabi=x86_64", ...GRADLE_FLAGS]);
    assert.equal(call.options.stdio, "inherit");
  }
  assert.equal(DELAY_MS, 30000);
});

test("Gradle: kalıcı hata dördüncü çıkış kodunu maskesiz döndürür", async () => {
  let calls = 0, waits = 0;
  const status = await runGradle("gradlew", [], { spawn: () => ({ status: ++calls === 4 ? 7 : 1 }), sleep: async () => { waits++; }, log() {} });
  assert.equal(status, 7); assert.equal(calls, 4); assert.equal(waits, 3);
});

test("Gradle: başarı ve SIGINT yeniden denenmez", async () => {
  let calls = 0;
  const options = { spawn: () => { calls++; return { status: 0 }; }, sleep: () => { throw Error("beklenmemeli"); }, log() {} };
  assert.equal(await runGradle("gradlew", [], options), 0); assert.equal(calls, 1);
  assert.equal(await runGradle("gradlew", [], { ...options, spawn: () => ({ status: null, signal: "SIGINT" }) }), 130);
});

test("üretilen gradlew gerçekten sarılır: argümanlar/boşluklar korunur, kurulum idempotent", () => {
  const folder = mkdtempSync(join(tmpdir(), "gradle ' test "));
  try {
    const target = join(folder, "gradlew");
    const original = '#!/usr/bin/env sh\nprintf "<%s>\\n" "$@"\n';
    writeFileSync(target, original, { mode: 0o755 });
    const installed = installGradleRetry(target); installGradleRetry(target);
    assert.equal(readFileSync(installed.original, "utf8"), original);
    const run = spawnSync("sh", [target, ":app:assembleUniversalRelease", "-Ptest=with spaces"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    for (const arg of [":app:assembleUniversalRelease", "-Ptest=with spaces", ...GRADLE_FLAGS]) assert.ok(run.stdout.includes(`<${arg}>`));
    assert.equal((run.stdout.match(/Deneme /g) || []).length, 1);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test("Android işi cache ve gerçek-wrapper kurulumu içerir; sürüm/imza/release korunur", () => {
  const workflow = readFileSync(new URL("../.github/workflows/build.yml", import.meta.url), "utf8");
  const android = workflow.split("  android:\n")[1].split("  release:\n")[0];
  assert.ok(android.includes("uses: actions/cache@v4"));
  assert.ok(android.includes("gradle-v2-") && android.includes("android-gradle-init.gradle"));
  assert.ok(!android.includes("rm -rf ~/.gradle/caches/modules-2/metadata-"));
  assert.ok(!android.includes("for attempt in 1 2 3 4"));
  const init = readFileSync(new URL("./android-gradle-init.gradle", import.meta.url), "utf8");
  assert.ok(init.includes("gradle.beforeSettings") && init.includes("settings.pluginManagement.repositories"));
  assert.ok(init.indexOf("maven-central.storage-download.googleapis.com") < init.indexOf("gradlePluginPortal()"));
  assert.ok(GRADLE_FLAGS.includes("--init-script"));
  for (const path of ["~/.gradle/caches", "~/.gradle/wrapper"]) assert.ok(android.includes(path));
  assert.ok(android.includes("node scripts/android-gradle-retry.mjs install src-tauri/gen/android/gradlew"));
  assert.ok(android.indexOf("android init") < android.indexOf("android-gradle-retry.mjs install"));
  assert.ok(android.indexOf("android-gradle-retry.mjs install") < android.indexOf("tauri android build -- --apk"));
  assert.ok(!/tauri android build[^\n]*(?:--no-daemon|--max-workers)/.test(android));
  assert.ok(android.includes("VERSION_CODE=$((GITHUB_RUN_NUMBER * 100 + GITHUB_RUN_ATTEMPT))"));
  assert.ok(android.includes("apksigner\" sign") && android.includes("status=${PIPESTATUS[0]}"));
});
