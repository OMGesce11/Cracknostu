import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { updateBuildMetadata } from "./update-build-meta.mjs";

export async function writeUpdateManifest(directory, metadata = updateBuildMetadata()) {
  const names = [
    `Cracknostu-${metadata.version}-setup.exe`,
    `Cracknostu-${metadata.version}.msi`,
    `Cracknostu-${metadata.version}-x86_64.AppImage`,
    `Cracknostu-${metadata.version}-amd64.deb`,
    `Cracknostu-${metadata.version}-universal.apk`,
  ];
  const files = await readdir(directory);
  const assets = [];
  for (const name of names) {
    if (!files.includes(name)) throw new Error(`Güncelleme bildirimi için paket eksik: ${name}`);
    const file = path.join(directory, name);
    const info = await stat(file);
    if (!info.isFile() || info.size === 0) throw new Error(`Paket boş: ${name}`);
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    assets.push({ name, size: info.size, sha256: hash.digest("hex") });
  }
  const manifest = { schema: 1, ...metadata, assets };
  await writeFile(path.join(directory, "update-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const manifest = await writeUpdateManifest(path.resolve(process.argv[2] || "dist"));
  console.log(`Güncelleme bildirimi: ${manifest.version} / ${manifest.buildId} / ${manifest.assets.length} paket`);
}
