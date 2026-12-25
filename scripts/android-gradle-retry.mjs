/** Tauri CLI runnerargs Cargo'ya gider. Bayrak/retry doğrudan gradlew sınırında uygulanır. */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as pause } from "node:timers/promises";

export const RETRIES = 3;
export const DELAY_MS = 30_000;
export const GRADLE_FLAGS = ["--no-daemon", "--max-workers=2", "--init-script", fileURLToPath(new URL("./android-gradle-init.gradle", import.meta.url))];
const MARKER = "# cracknostu-gradle-retry-v1";
const quote = (text) => `'${text.replace(/'/g, `'"'"'`)}'`;

export function installGradleRetry(wrapper) {
  const target = resolve(wrapper);
  const original = join(dirname(target), "gradlew.cracknostu-original");
  if (!statSync(target).isFile()) throw new Error("Gradle sarmalayıcısı bulunamadı");
  const installed = readFileSync(target, "utf8").includes(MARKER);
  if (!installed) {
    if (existsSync(original)) throw new Error("Gradle yedeği var ama sarmalayıcı değişmiş; özgün dosyayı doğrulayın");
    renameSync(target, original);
  } else if (!existsSync(original)) throw new Error("Özgün Gradle sarmalayıcısı eksik");
  writeFileSync(target, `#!/usr/bin/env sh\n${MARKER}\nexec node ${quote(fileURLToPath(import.meta.url))} run ${quote(original)} "$@"\n`, { mode: 0o755 });
  return { target, original };
}

export async function runGradle(original, args, { spawn = spawnSync, sleep = pause, log = console.log } = {}) {
  let status = 1;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    log(`[Gradle] Deneme ${attempt + 1}/${RETRIES + 1} (--no-daemon --max-workers=2)`);
    const result = spawn("sh", [original, ...args, ...GRADLE_FLAGS], { stdio: "inherit", env: process.env });
    if (result.signal) return result.signal === "SIGINT" ? 130 : 143;
    status = Number.isInteger(result.status) && result.status > 0 ? result.status : result.status === 0 ? 0 : 1;
    if (status === 0) return 0;
    if (attempt < RETRIES) {
      const delay = DELAY_MS * (2 ** attempt);
      log(`[Gradle] Çıkış ${status}; ${delay / 1000} saniye sonra yeniden denenecek.`);
      await sleep(delay);
    }
  }
  return status;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, file, ...args] = process.argv.slice(2);
  try {
    if (mode === "install" && file) installGradleRetry(file);
    else if (mode === "run" && file) process.exitCode = await runGradle(file, args);
    else throw new Error("Kullanım: android-gradle-retry.mjs install <gradlew> | run <özgün-gradlew> [args…]");
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
