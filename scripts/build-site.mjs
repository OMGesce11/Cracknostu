/** Combine the independent marketing site and the Vite application for Pages. */
import { cp, mkdir, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
const result = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "build"], { stdio: "inherit" });
if (result.status !== 0) process.exit(result.status || 1);
await rm("site-dist", { recursive: true, force: true });
await mkdir("site-dist", { recursive: true });
await cp("site", "site-dist", { recursive: true });
// The checked-in zero-build snapshot may contain older hashed assets.
await rm("site-dist/app", { recursive: true, force: true });
await cp("dist", "site-dist/app", { recursive: true });
console.log("Site ve web uygulaması site-dist/ içine hazırlandı.");
