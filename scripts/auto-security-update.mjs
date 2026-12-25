/**
 * İki haftalık güvenli Electron (Chromium) güncelleme otomasyonu.
 *
 * GitHub Actions `auto-security-update.yml` tarafından çağrılır. İki modu var:
 *   • `cadence` — yalnızca iki haftada bir Pazartesi çalışması için kapı;
 *     manuel tetiklemede her zaman açılır.
 *   • `run` — en son kararlı Electron sürümünü `npm view electron version`
 *     ile sorar. Ana sürüm değişiyorsa paket dosyalarına dokunmaz, uyumluluk
 *     kontrol listesi içeren bir Issue açar. Aynı ana sürümdeki minor/patch
 *     güncellemesinde ise sürümü yükseltir, `npm run build` ile doğrular ve
 *     **otomatik merge yapmadan** PR oluşturur.
 *
 * Bu dosya test edilebilir saf yardımcıları dışa aktarır; gerçek işlemler
 * yalnızca doğrudan çalıştırıldığında başlar.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE_PATH = path.join(ROOT, "package.json");
const LOCK_PATH = path.join(ROOT, "package-lock.json");

export function parseVersion(value) {
  const match = String(value || "").trim().match(/(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    raw: `${match[1]}.${match[2]}.${match[3]}`,
  };
}

export function compareVersions(left, right) {
  for (const key of ["major", "minor", "patch"]) {
    if (left[key] > right[key]) return 1;
    if (left[key] < right[key]) return -1;
  }
  return 0;
}

/** `none`, `major`, `minor` veya `patch`. Geriye dönük sürüm `none` sayılır. */
export function updateKind(current, latest) {
  if (!current || !latest || compareVersions(latest, current) <= 0) return "none";
  if (latest.major !== current.major) return "major";
  return latest.minor !== current.minor ? "minor" : "patch";
}

/**
 * Haftalık cron'un her iki haftada bir çalışmasını sağlar. Epoch haftaları
 * yıl sınırında sıfırlanmadığı için ISO hafta sayımından daha kararlıdır.
 * Manuel tetikleme bu kapıyı atlar.
 */
export function shouldRunScheduled(now = Date.now(), eventName = process.env.GITHUB_EVENT_NAME || "") {
  if (eventName !== "schedule") return true;
  const week = Math.floor(now / (7 * 24 * 60 * 60 * 1000));
  return week % 2 === 0;
}

function command(name) {
  return process.platform === "win32" && name === "npm" ? "npm.cmd" : name;
}

function run(name, args, { allowFailure = false, env = {} } = {}) {
  const result = spawnSync(command(name), args, {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, ...env, ELECTRON_SKIP_BINARY_DOWNLOAD: "1" },
    maxBuffer: 16 * 1024 * 1024,
  });
  const status = typeof result.status === "number" ? result.status : 1;
  const stdout = String(result.stdout || "").trim();
  const stderr = String(result.stderr || "").trim();
  if (status !== 0 && !allowFailure) {
    throw new Error(`${name} ${args.join(" ")} başarısız (${status})\n${stderr || stdout}`);
  }
  return { status, stdout, stderr };
}

function output(key, value) {
  const target = process.env.GITHUB_OUTPUT;
  if (target) fs.appendFileSync(target, `${key}=${value}\n`, "utf8");
}

function repo() {
  return String(process.env.GITHUB_REPOSITORY || "").trim();
}

function gh(args, options = {}) {
  if (!repo()) throw new Error("GITHUB_REPOSITORY tanımlı değil");
  return run("gh", args, options);
}

function openIssues() {
  try {
    const result = gh(["issue", "list", "--state", "open", "--limit", "100", "--json", "title,number"]);
    const parsed = JSON.parse(result.stdout || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function ensureIssue(title, body) {
  const existing = openIssues().find((issue) => String(issue.title || "") === title);
  if (existing) {
    console.log(`Issue zaten açık: #${existing.number} — ${title}`);
    return existing.number;
  }
  const bodyFile = path.join(os.tmpdir(), `cracknostu-issue-${Date.now()}.md`);
  fs.writeFileSync(bodyFile, body, "utf8");
  const result = gh(["issue", "create", "--title", title, "--body-file", bodyFile]);
  console.log(result.stdout || `Issue açıldı: ${title}`);
  return null;
}

function hasOpenPullRequest(branch) {
  try {
    const result = gh(["pr", "list", "--state", "open", "--head", branch, "--json", "number,url"]);
    const parsed = JSON.parse(result.stdout || "[]");
    return Array.isArray(parsed) && parsed.length > 0 ? parsed[0] : null;
  } catch {
    return null;
  }
}

/** Reuse a previously pushed update branch only when its patch is exactly ours. */
export function reusableUpdateBranch(branch, execute = run) {
  const reference = `refs/heads/${branch}`;
  const remote = execute("git", ["ls-remote", "--exit-code", "--heads", "origin", reference], { allowFailure: true });
  if (remote.status === 2) return false;
  if (remote.status !== 0) throw new Error(`Güncelleme dalı kontrol edilemedi: ${remote.stderr || remote.stdout}`);
  const tracking = `refs/remotes/origin/${branch}`;
  execute("git", ["fetch", "origin", `${reference}:${tracking}`]);
  const files = execute("git", ["diff", "--name-only", `main...${tracking}`]).stdout.split("\n").filter(Boolean);
  if (!files.length || files.some((name) => !["package.json", "package-lock.json"].includes(name))) {
    throw new Error(`Mevcut ${branch} dalı beklenmeyen değişiklikler içeriyor; üzerine yazılmadı.`);
  }
  const identical = execute("git", ["diff", "--quiet", tracking, "--", "package.json", "package-lock.json"], { allowFailure: true });
  if (identical.status !== 0) throw new Error(`Mevcut ${branch} dalı farklı paket değişiklikleri içeriyor; üzerine yazılmadı.`);
  return true;
}

/** Keep genuine PR creation errors visible; explain the repository policy denial. */
export function createUpdatePullRequest(branch, title, bodyFile, callGh = gh) {
  const result = callGh(["pr", "create", "--base", "main", "--head", branch, "--title", title, "--body-file", bodyFile], { allowFailure: true });
  if (result.status === 0) return result.stdout;
  const message = result.stderr || result.stdout || "Bilinmeyen GitHub hatası";
  if (/GitHub Actions is not permitted to create or approve pull requests/i.test(message)) {
    const guidance = "Depo yöneticisi Settings → Actions → General → Workflow permissions altında 'Allow GitHub Actions to create and approve pull requests' ayarını açmalı (kuruluş politikası da izin vermeli). Alternatif olarak gönderilmiş güncelleme dalından PR elle açılabilir. Yetki açılınca iş yeniden çalıştırılabilir; mevcut dal kontrol edilip yeniden kullanılır.";
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Electron PR yetkisi eksik\n\n${guidance}\n`, "utf8");
    throw new Error(`${guidance}\n${message}`);
  }
  throw new Error(`Electron PR oluşturulamadı:\n${message}`);
}

function readPackage() {
  return JSON.parse(fs.readFileSync(PACKAGE_PATH, "utf8"));
}

function electronSpec(pkg) {
  return String(pkg?.devDependencies?.electron || pkg?.dependencies?.electron || "");
}

function majorIssueBody(current, latest) {
  return `## Electron ana sürüm uyumluluk kontrolü

Yeni kararlı Electron sürümü **${latest.raw}** algılandı. Mevcut sürüm **${current.raw}**.
Ana (major) sürüm atlaması olduğu için \`package.json\` **otomatik değiştirilmedi**:
Chromium/Electron API değişiklikleri \`electron-chrome-extensions\` uzantı motorunu
bozabilir.

### Kontrol listesi

- [ ] \`electron-chrome-extensions\` sürümü yeni Electron ile uyumlu (upstream sürüm notları)
- [ ] MV2/MV3 uzantı yükleme, kaldırma ve yeniden yükleme çalışıyor
- [ ] Uzantı popup'ı, options sayfası ve yan panel açılıyor
- [ ] MV3 service worker, \`chrome.tabs\` / \`chrome.storage\` / DNR köprüsü çalışıyor
- [ ] \`npm run build\` 0 hata
- [ ] \`npm test\` yeşil (özellikle \`test:crx\`, \`test:chrome-platform\`, \`test:tor-surfaces\`)
- [ ] Linux/Windows paketleri ve Android Tauri derlemesi etkilenmedi

Uyumluluk doğrulanmadan sürüm yükseltilmemelidir.`;
}

function buildFailureBody(current, latest, outputText) {
  return `## Electron ${latest.raw} güncellemesi derlenemedi

Mevcut sürüm: **${current.raw}**
Yeni sürüm: **${latest.raw}**

\`npm run build\` sıfırdan farklı çıktı verdi; \`package.json\` / \`package-lock.json\`
değişiklikleri geri alındı ve PR açılmadı.

\`\`\`text
${String(outputText || "").slice(-12000)}
\`\`\``;
}

function pullRequestBody(current, latest, buildOutput) {
  return `## Electron ${current.raw} → ${latest.raw}

Aynı ana sürüm içindeki güvenlik/hata yaması otomatik olarak uygulandı.

- [x] \`npm view electron version\` ile en son kararlı sürüm kontrol edildi
- [x] \`npm run build\` 0 hata ile tamamlandı
- [ ] İnceleme ve birleştirme (bu PR **otomatik merge edilmez**)

### Derleme özeti

\`\`\`text
${String(buildOutput || "").slice(-8000)}
\`\`\`

> Ana sürüm atlamaları bu iş akışında PR'a dönüşmez; uyumluluk kontrolü için
> ayrı bir Issue açılır.`;
}

export async function main(mode = "run") {
  if (mode === "cadence") {
    const runNow = shouldRunScheduled();
    output("run", runNow ? "true" : "false");
    console.log(runNow ? "Zamanlama uygun." : "Bu hafta atlandı (iki haftada bir).");
    return 0;
  }

  const pkg = readPackage();
  const current = parseVersion(electronSpec(pkg));
  if (!current) throw new Error("package.json içinde Electron sürümü bulunamadı");

  const latestResult = run("npm", ["view", "electron", "version"]);
  const latest = parseVersion(latestResult.stdout);
  if (!latest) throw new Error(`Geçersiz Electron sürümü: ${latestResult.stdout}`);

  const kind = updateKind(current, latest);
  console.log(`Electron: ${current.raw} → ${latest.raw} (${kind})`);
  if (kind === "none") return 0;

  if (kind === "major") {
    ensureIssue(
      `Electron ${latest.raw} ana sürüm uyumluluk kontrolü`,
      majorIssueBody(current, latest),
    );
    console.log("Ana sürüm atlaması: PR oluşturulmadı, Issue açıldı.");
    return 0;
  }

  const branch = `auto/electron-${latest.raw}`;
  const existing = hasOpenPullRequest(branch);
  if (existing) {
    console.log(`Bu sürüm için açık PR zaten var: ${existing.url || `#${existing.number}`}`);
    return 0;
  }

  const install = run("npm", [
    "install",
    "--save-dev",
    "--save-exact",
    `electron@${latest.raw}`,
    "--no-audit",
    "--no-fund",
  ], { allowFailure: true });
  if (install.status !== 0) {
    run("git", ["checkout", "--", "package.json", "package-lock.json"], { allowFailure: true });
    ensureIssue(
      `Electron ${latest.raw} kurulumu başarısız`,
      `## Electron ${latest.raw} kurulumu başarısız\n\n\`\`\`text\n${(install.stderr || install.stdout).slice(-12000)}\n\`\`\``,
    );
    return 1;
  }

  const changed = run("git", ["diff", "--quiet", "--", "package.json", "package-lock.json"], {
    allowFailure: true,
  });
  if (changed.status === 0) {
    console.log("Paket dosyalarında değişiklik yok.");
    return 0;
  }

  const build = run("npm", ["run", "build"], { allowFailure: true });
  if (build.status !== 0) {
    run("git", ["checkout", "--", "package.json", "package-lock.json"], { allowFailure: true });
    ensureIssue(
      `Electron ${latest.raw} güncellemesi derlenemedi`,
      buildFailureBody(current, latest, `${build.stdout}\n${build.stderr}`),
    );
    return 1;
  }

  if (reusableUpdateBranch(branch)) {
    console.log(`Önceden gönderilmiş ${branch} dalı doğrulandı ve yeniden kullanılacak.`);
  } else {
    run("git", ["config", "user.name", "github-actions[bot]"]);
    run("git", ["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
    run("git", ["checkout", "-B", branch]);
    run("git", ["add", "package.json", "package-lock.json"]);
    run("git", ["commit", "-m", `Electron ${latest.raw} güvenlik güncellemesi`]);
    run("git", ["push", "-u", "origin", branch]);
  }

  const bodyFile = path.join(os.tmpdir(), `cracknostu-pr-${Date.now()}.md`);
  fs.writeFileSync(bodyFile, pullRequestBody(current, latest, build.stdout), "utf8");
  const pr = createUpdatePullRequest(branch, `Electron ${latest.raw} güvenlik güncellemesi`, bodyFile);
  console.log(pr || "PR oluşturuldu.");
  return 0;
}

const invokedDirectly =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  main(process.argv[2] || "run")
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error?.message || error);
      process.exitCode = 1;
    });
}
