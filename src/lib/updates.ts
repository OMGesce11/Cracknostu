/** Güncelleme politikası. Ağ/disk erişimi yoktur; iki kabuk aynı kararı kullanır. */
export const RELEASES_PAGE = "https://github.com/OMGesce11/Cracknostu/releases/latest";
export const UPDATE_DELAY_MS = 3_000;
export const SKIPPED_UPDATES_KEY = "cracknostu.updates.skipped.v1";
export const MAX_PACKAGE_BYTES = 2 * 1024 * 1024 * 1024;

export type UpdatePlatform = "windows" | "linux" | "android" | "unsupported";
export type InstalledBuild = { version: string; buildId: string; builtAt: string; commit?: string };
export type ReleaseAsset = {
  id: number;
  name: string;
  size: number;
  state: string;
  updated_at: string;
  browser_download_url: string;
  digest?: string | null;
};
export type GitHubRelease = {
  id: number;
  tag_name: string;
  published_at: string;
  draft: boolean;
  prerelease: boolean;
  assets: ReleaseAsset[];
};
export type UpdateManifest = InstalledBuild & {
  schema: number;
  assets: { name: string; size: number; sha256: string }[];
};
export type UpdateCheck = {
  platform: UpdatePlatform;
  arch: string;
  primary: boolean;
  release: GitHubRelease;
  manifest: UpdateManifest | null;
};
export type UpdateCandidate = {
  version: string;
  tag: string;
  publishedAt: string;
  updatedAt: string;
  asset: ReleaseAsset;
  fingerprint: string;
  sameVersion: boolean;
};
export type UpdateProgress = {
  assetId: number;
  received: number;
  total: number;
  phase: "downloading" | "verifying";
};
export type DownloadedUpdate = { path: string; name: string; sha256: string; size: number };
export type UpdateOpenResult = "revealed" | "installer" | "permission-required";
export type UpdateTransport = {
  check: (force: boolean) => Promise<UpdateCheck>;
  download: (assetId: number, progress: (value: UpdateProgress) => void) => Promise<DownloadedUpdate>;
  open: () => Promise<UpdateOpenResult>;
};

type SemVer = { core: number[]; pre: string[] };
function semver(raw: string): SemVer | null {
  const match = /^[vV]?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*))?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/.exec(raw);
  if (!match) return null;
  const core = match.slice(1, 4).map(Number);
  const pre = match[4]?.split(".") ?? [];
  if (core.some((value) => !Number.isSafeInteger(value))) return null;
  if (pre.some((value) => /^\d+$/.test(value) && (value.length > 1 && value.startsWith("0")))) return null;
  return { core, pre };
}

/** SemVer: 1.10 > 1.9; sürüm öncesi etiketler kararlı sürümden küçüktür. */
export function compareVersions(left: string, right: string): number | null {
  const a = semver(left);
  const b = semver(right);
  if (!a || !b) return null;
  for (let i = 0; i < 3; i += 1) {
    if (a.core[i] !== b.core[i]) return a.core[i] > b.core[i] ? 1 : -1;
  }
  if (!a.pre.length || !b.pre.length) return a.pre.length === b.pre.length ? 0 : a.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i += 1) {
    const x = a.pre[i];
    const y = b.pre[i];
    if (x === y) continue;
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    const xn = /^\d+$/.test(x);
    const yn = /^\d+$/.test(y);
    if (xn && yn) return BigInt(x) > BigInt(y) ? 1 : -1;
    if (xn !== yn) return xn ? -1 : 1;
    return x > y ? 1 : -1;
  }
  return 0;
}

const SUFFIX: Record<Exclude<UpdatePlatform, "unsupported">, string> = {
  windows: "-setup.exe",
  linux: "-x86_64.AppImage",
  android: "-universal.apk",
};

export function packageVersion(name: string, platform: UpdatePlatform): string | null {
  if (platform === "unsupported") return null;
  const suffix = SUFFIX[platform];
  if (!name.startsWith("Cracknostu-") || !name.endsWith(suffix) || name.length > 160) return null;
  const version = name.slice("Cracknostu-".length, -suffix.length);
  return semver(version) ? version : null;
}

export function trustedPackageUrl(raw: string, name: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname === "github.com" && !url.port &&
      !url.username && !url.password && !url.search && !url.hash &&
      /^\/OMGesce11\/Cracknostu\/releases\/download\/[^/]+\/[^/]+$/.test(url.pathname) &&
      decodeURIComponent(url.pathname.split("/").at(-1) || "") === name;
  } catch { return false; }
}

function timestamp(value: string): number {
  const time = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time > 0 ? time : 0;
}

/**
 * `latest` değişmeyen bir etikettir; published_at da yeniden yüklemede değişmez.
 * Aynı sürümlü paketler bu nedenle CI buildId + paket updated_at ile ayırt edilir.
 * Aynı derlemenin kendi yayın zamanı asla kendisine güncelleme sayılmaz.
 */
export function evaluateUpdate(check: UpdateCheck, installed: InstalledBuild): UpdateCandidate | null {
  const { platform, release, manifest } = check;
  if (platform === "unsupported") return null;
  if (!release || release.draft || release.prerelease || !Array.isArray(release.assets) ||
      !Number.isSafeInteger(release.id) || !timestamp(release.published_at)) {
    throw new Error("GitHub yayın bilgisi geçersiz veya henüz hazır değil.");
  }
  const tagVersion = semver(release.tag_name) ? release.tag_name.replace(/^[vV]/, "") : null;
  const assets = release.assets.filter((asset) => {
    const version = packageVersion(asset.name, platform);
    return version && (!tagVersion || compareVersions(version, tagVersion) === 0) &&
      asset.state === "uploaded" && Number.isSafeInteger(asset.id) && asset.id > 0 &&
      Number.isSafeInteger(asset.size) && asset.size > 0 && asset.size <= MAX_PACKAGE_BYTES &&
      timestamp(asset.updated_at) && trustedPackageUrl(asset.browser_download_url, asset.name);
  }).sort((a, b) => {
    const version = compareVersions(packageVersion(b.name, platform)!, packageVersion(a.name, platform)!);
    return version || timestamp(b.updated_at) - timestamp(a.updated_at) || b.id - a.id;
  });
  const asset = assets[0];
  if (!asset) throw new Error("Bu işletim sistemi/mimari için hazır güncelleme paketi bulunamadı.");
  const version = packageVersion(asset.name, platform)!;
  const comparison = compareVersions(version, installed.version);
  if (comparison === null) throw new Error("Yüklü sürüm bilgisi okunamadı.");

  if (manifest) {
    const entry = Array.isArray(manifest.assets) ? manifest.assets.find((item) => item.name === asset.name) : null;
    if (manifest.schema !== 1 || compareVersions(manifest.version, version) !== 0 ||
        typeof manifest.buildId !== "string" || !manifest.buildId || manifest.buildId.length > 200 ||
        !timestamp(manifest.builtAt) || !entry || entry.size !== asset.size || !/^[a-f0-9]{64}$/.test(entry.sha256) ||
        (asset.digest?.startsWith("sha256:") && asset.digest.slice(7) !== entry.sha256)) {
      throw new Error("Yayın dosyaları henüz eşleşmiyor. Lütfen biraz sonra yeniden denetleyin.");
    }
  }
  if (comparison < 0) return null; // Asla eski sürüme yönlendirme.
  if (comparison === 0) {
    if (!timestamp(installed.builtAt)) return null; // Tarih bilinmiyorsa yanlış alarm verme.
    if (manifest) {
      if (manifest.buildId === installed.buildId || timestamp(manifest.builtAt) <= timestamp(installed.builtAt)) return null;
    } else if (Math.max(timestamp(asset.updated_at), timestamp(release.published_at)) <= timestamp(installed.builtAt)) {
      return null;
    }
  }
  return {
    version,
    tag: release.tag_name,
    publishedAt: release.published_at,
    updatedAt: asset.updated_at,
    asset,
    fingerprint: [release.id, release.tag_name, manifest?.buildId || "", asset.id, asset.updated_at, asset.digest || ""].join("|"),
    sameVersion: comparison === 0,
  };
}

export function updatePercent(progress: UpdateProgress | null, complete = false): number | null {
  if (complete) return 100;
  if (!progress || !Number.isFinite(progress.total) || !Number.isFinite(progress.received) || progress.total <= 0) return null;
  return Math.min(99, Math.max(0, Math.floor(progress.received * 100 / progress.total)));
}

export function updateBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const unit = bytes >= 1024 * 1024 ? "MB" : bytes >= 1024 ? "KB" : "B";
  const divisor = unit === "MB" ? 1024 * 1024 : unit === "KB" ? 1024 : 1;
  return `${(bytes / divisor).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} ${unit}`;
}
