/** Refresh the web app bundled in site/ for the existing zero-build Pages project. */
import { cp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
const result = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], { stdio: "inherit" });
if (result.status !== 0) process.exit(result.status || 1);
await rm("site/app", { recursive: true, force: true });
await cp("dist", "site/app", { recursive: true });
console.log("site/app/ yenilendi; değişiklikleri site kaynaklarıyla birlikte gönderin.");
