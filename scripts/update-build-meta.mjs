import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Aynı CI çalışmasının üç paketi ve yayın bildirimi aynı kimliği taşır. */
export function updateBuildMetadata(env = process.env, now = Date.now()) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  let commit = env.GITHUB_SHA || "";
  if (!commit) {
    try {
      commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch { /* Kaynak arşivinden yapılan yerel derleme. */ }
  }
  const epoch = Number(env.SOURCE_DATE_EPOCH);
  const builtAt = new Date(Number.isFinite(epoch) && epoch > 0 ? epoch * 1000 : now).toISOString();
  return {
    version,
    commit,
    buildId: env.CRACKNOSTU_BUILD_ID || (env.GITHUB_RUN_ID
      ? `${env.GITHUB_RUN_ID}.${env.GITHUB_RUN_ATTEMPT || "1"}`
      : `local:${commit || "archive"}:${builtAt}`),
    builtAt,
  };
}
