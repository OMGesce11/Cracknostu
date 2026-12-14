import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { updateBuildMetadata } from "./update-build-meta.mjs";
import { writeUpdateManifest } from "./write-update-manifest.mjs";

const require = createRequire(import.meta.url);
const { createUpdater, platformFor, packageMatches, safeReleaseUrl, safeRedirect, trustedUiUrl, checksumFromList, RELEASE_API } = require("../electron/lib/updates.cjs");
const base = "https://github.com/OMGesce11/Cracknostu/releases/download/latest/";
const payload = Buffer.from("verified package content, streamed to disk");
const hash = createHash("sha256").update(payload).digest("hex");
function fixture({ manifest = true, digest = true } = {}) {
  const name = "Cracknostu-1.0.0-setup.exe";
  const asset = { id: 10, name, state: "uploaded", size: payload.length, updated_at: "2026-12-10T00:00:00Z",
    browser_download_url: base + name, ...(digest ? { digest: `sha256:${hash}` } : {}) };
  const build = { schema: 1, version: "1.0.0", buildId: "123.1", builtAt: "2026-12-10T00:00:00Z", assets: [{ name, size: payload.length, sha256: hash }] };
  const content = new Map([[base + name, payload]]);
  const assets = [asset];
  for (const [id, name, text] of [
    ...(manifest ? [[20, "update-manifest.json", JSON.stringify(build)]] : []),
    [21, "SHA256SUMS.txt", `${hash}  ${asset.name}\n`],
  ]) {
    assets.push({ id, name, size: Buffer.byteLength(text), state: "uploaded", browser_download_url: base + name });
    content.set(base + name, text);
  }
  return { asset, build, content, release: { id: 1, tag_name: "latest", published_at: "2026-12-07T00:00:00Z", draft: false, prerelease: false, assets } };
}
async function harness(t, data = fixture(), customFetch, extra = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), "cracknostu-update-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const requests = [];
  const revealed = [];
  const fallback = async (url) => {
    if (url === RELEASE_API) return Response.json(data.release);
    if (data.content.has(url)) return new Response(data.content.get(url));
    throw new Error(`Unexpected URL: ${url}`);
  };
  const updater = createUpdater({ directory, platform: "win32", arch: "x64", reveal: async (file) => { revealed.push(file); },
    fetch: async (url, options) => {
      assert.equal(options.redirect, "manual"); assert.equal(options.credentials, "omit"); assert.ok(options.signal);
      requests.push(url); return customFetch ? customFetch(url, options, fallback) : fallback(url);
    }, ...extra });
  return { updater, requests, revealed, directory, data };
}

test("platform algılama x64 ve evrensel Android dışında paket önermez", () => {
  assert.equal(platformFor("win32", "x64"), "windows"); assert.equal(platformFor("linux", "x64"), "linux");
  assert.equal(platformFor("android", "aarch64"), "android"); assert.equal(platformFor("darwin", "x64"), "unsupported");
  assert.equal(platformFor("linux", "arm64"), "unsupported");
});
test("dosya adları yol veya yanlış platform kabul etmez", () => {
  assert.equal(packageMatches("Cracknostu-1.0.0-setup.exe", "windows"), true);
  for (const name of ["../Cracknostu-1.0.0-setup.exe", "Cracknostu-1.0.0.exe", "Cracknostu-1.0.0-setup.exe.bat", "Cracknostu-1.0.0-universal.apk"]) {
    assert.equal(packageMatches(name, "windows"), false);
  }
});
test("metadata URL'si tam sabit depo ile sınırlıdır", () => {
  assert.equal(safeReleaseUrl(base + "update-manifest.json", "update-manifest.json"), true);
  for (const url of [base.replace("https:", "http:") + "file", base.replace("github.com", "github.com.evil.test") + "file",
    base.replace("OMGesce11", "other") + "file", base + "file?x=1", base + "file#x"]) assert.equal(safeReleaseUrl(url, "file"), false);
});
test("yönlendirmeler yalnız HTTPS GitHub dağıtım sunucularına gider", () => {
  assert.equal(safeRedirect("https://release-assets.githubusercontent.com/blob?signature=github"), true);
  for (const url of ["http://github.com/a", "https://evil.test/a", "https://github.com.evil.test/a", "file:///tmp/a", "https://user:pass@github.com/a"]) assert.equal(safeRedirect(url), false);
});
test("IPC arayüz URL sınırı file girişi veya yapılandırılmış dev origin'idir", () => {
  const entry = "file:///app/dist/index.html";
  assert.equal(trustedUiUrl(entry + "?mobile=1#about", entry), true);
  assert.equal(trustedUiUrl("file:///other/index.html", entry), false);
  assert.equal(trustedUiUrl("https://evil.test/", entry), false);
  assert.equal(trustedUiUrl("http://localhost:1420/?mobile=1", entry, "http://localhost:1420"), true);
  assert.equal(trustedUiUrl("http://evil.test:1420/", entry, "http://localhost:1420"), false);
});
test("checksum listesinde tam bir eşleşme gerekir", () => {
  assert.equal(checksumFromList(`${hash}  ./file.exe\n`, "file.exe"), hash);
  assert.equal(checksumFromList(`${hash.toUpperCase()} *file.exe`, "file.exe"), hash);
  assert.throws(() => checksumFromList(`${hash} file.exe\n${hash} file.exe`, "file.exe"));
  assert.throws(() => checksumFromList(`${hash} other.exe`, "file.exe"));
});
test("denetleme yalnız metadata alır; paket kullanıcı onayına kadar indirilmez", async (t) => {
  const { updater, requests, revealed } = await harness(t);
  const result = await updater.check(); assert.equal(result.platform, "windows"); assert.equal(result.manifest.buildId, "123.1");
  assert.deepEqual(requests, [RELEASE_API, base + "update-manifest.json"]); assert.equal(revealed.length, 0);
});
test("çakışan denetlemeler ve kısa önbellek API kotasını korur", async (t) => {
  const { updater, requests } = await harness(t);
  await Promise.all([updater.check(), updater.check()]); await updater.check();
  assert.equal(requests.filter((url) => url === RELEASE_API).length, 1);
  await updater.check(true); assert.equal(requests.filter((url) => url === RELEASE_API).length, 2);
});
test("çevrimdışı / HTTP 403 hatası açıcıyı çalıştırmaz; tekrar denenebilir", async (t) => {
  let first = true;
  const { updater, revealed } = await harness(t, fixture(), (url, _options, fallback) => {
    if (first) { first = false; return new Response("rate limited", { status: 403 }); } return fallback(url);
  });
  await assert.rejects(updater.check(), /403/); await updater.check(); assert.equal(revealed.length, 0);
});
test("büyük metadata içerik uzunluğu ve akış sınırı ile reddedilir", async (t) => {
  const { updater } = await harness(t, fixture(), async () => new Response("{}", { headers: { "content-length": "3000000" } }));
  await assert.rejects(updater.check(), /fazla büyük/);
});
test("kararlı olmayan yayın kullanılmaz", async (t) => {
  const data = fixture(); data.release.prerelease = true;
  const { updater } = await harness(t, data); await assert.rejects(updater.check(), /Kararlı yayın/);
});
test("önceden denetlenmemiş veya renderer'ın uydurduğu asset indirilemez", async (t) => {
  const { updater, requests } = await harness(t);
  await assert.rejects(updater.download(10), /Önce/); await assert.rejects(updater.open(), /Doğrulanmış/);
  await updater.check(); const before = requests.length; await assert.rejects(updater.download(999), /Geçersiz/);
  assert.equal(requests.length, before);
});
test("native download akışlı yazar, SHA-256 doğrular, kendiliğinden çalıştırmaz", async (t) => {
  const { updater, revealed, directory } = await harness(t); await updater.check(); const progress = [];
  const saved = await updater.download(10, (event) => progress.push(event));
  assert.equal(saved.sha256, hash); assert.equal(saved.size, payload.length);
  assert.deepEqual(await readFile(saved.path), payload); assert.equal(path.dirname(path.dirname(saved.path)), directory);
  assert.equal(progress[0].received, 0); assert.equal(progress.at(-1).phase, "verifying");
  assert.equal(progress.at(-1).received, payload.length); assert.equal(revealed.length, 0);
  assert.equal(await updater.open(), "revealed"); assert.deepEqual(revealed, [saved.path]);
  assert.equal((await readdir(path.dirname(saved.path))).some((name) => name.endsWith(".part")), false);
});
test("bozuk hash dosyayı ve yarım klasörü siler; açılamaz", async (t) => {
  const data = fixture(); data.content.set(base + data.asset.name, Buffer.alloc(payload.length, 0));
  const { updater, directory, revealed } = await harness(t, data); await updater.check();
  await assert.rejects(updater.download(10), /SHA-256/); assert.deepEqual(await readdir(directory), []);
  await assert.rejects(updater.open(), /Doğrulanmış/); assert.equal(revealed.length, 0);
});
for (const delta of [-1, 1]) test(`kesik/aşırı indirme (${delta}) tamamlandı sayılmaz`, async (t) => {
  const data = fixture(); data.content.set(base + data.asset.name, Buffer.alloc(payload.length + delta));
  const { updater, directory } = await harness(t, data); await updater.check();
  await assert.rejects(updater.download(10), /boyut|SHA-256/); assert.deepEqual(await readdir(directory), []);
});
test("ağ akışı kesilince kısmi paket temizlenir", async (t) => {
  const data = fixture(); const { updater, directory } = await harness(t, data, (url, _options, fallback) => {
    if (url !== base + data.asset.name) return fallback(url);
    let pushed = false;
    return new Response(new ReadableStream({ pull(controller) {
      if (!pushed) { controller.enqueue(payload.subarray(0, 3)); pushed = true; }
      else controller.error(new Error("network lost"));
    } }));
  });
  await updater.check(); await assert.rejects(updater.download(10), /network lost/); assert.deepEqual(await readdir(directory), []);
});
test("bildirim veya GitHub digest yoksa SHA256SUMS yedeği kullanılır", async (t) => {
  const { updater, requests } = await harness(t, fixture({ manifest: false, digest: false }));
  await updater.check(); assert.equal((await updater.download(10)).sha256, hash);
  assert.ok(requests.includes(base + "SHA256SUMS.txt"));
});
test("hash bilgisi olmayan paket açılmaz ve indirilmez", async (t) => {
  const data = fixture({ manifest: false, digest: false }); data.release.assets = [data.asset];
  const { updater, requests } = await harness(t, data); await updater.check();
  await assert.rejects(updater.download(10), /SHA-256 bilgisi/); assert.equal(requests.includes(base + data.asset.name), false);
});
test("manifest / digest uyuşmazlığı paket isteğinden önce reddedilir", async (t) => {
  const data = fixture(); data.build.assets[0].sha256 = "b".repeat(64);
  data.content.set(base + "update-manifest.json", JSON.stringify(data.build));
  const { updater, requests } = await harness(t, data); await updater.check();
  await assert.rejects(updater.download(10), /eşleşmiyor/); assert.equal(requests.includes(base + data.asset.name), false);
});
test("izinli GitHub CDN yönlendirmesi izlenir", async (t) => {
  const data = fixture(); const cdn = "https://release-assets.githubusercontent.com/blob?sig=example";
  const { updater, requests } = await harness(t, data, (url, _options, fallback) => {
    if (url === base + data.asset.name) return new Response(null, { status: 302, headers: { location: cdn } });
    if (url === cdn) return new Response(payload); return fallback(url);
  });
  await updater.check(); await updater.download(10); assert.ok(requests.includes(cdn));
});
test("kötü yönlendirme hedefi hiç istenmez", async (t) => {
  const data = fixture(); const evil = "https://evil.test/payload.exe";
  const { updater, requests, directory } = await harness(t, data, (url, _options, fallback) => {
    if (url === base + data.asset.name) return new Response(null, { status: 302, headers: { location: evil } });
    return fallback(url);
  });
  await updater.check(); await assert.rejects(updater.download(10), /Güvenilmeyen/);
  assert.equal(requests.includes(evil), false); assert.deepEqual(await readdir(directory), []);
});
test("eşzamanlı indirme veya zorunlu kontrol tek paket işlemini bozamaz", async (t) => {
  const data = fixture(); let send; const waiting = new Promise((resolve) => { send = resolve; });
  const { updater, requests } = await harness(t, data, async (url, _options, fallback) => {
    if (url === base + data.asset.name) { await waiting; return new Response(payload); } return fallback(url);
  });
  await updater.check(); const first = updater.download(10);
  await assert.rejects(updater.download(10), /zaten sürüyor/); await assert.rejects(updater.check(true), /sürerken/);
  send(); await first; assert.equal(requests.filter((url) => url === base + data.asset.name).length, 1);
});
test("diskte aynı boyutla değiştirilen paket açılmadan yeniden hash'lenir", async (t) => {
  const { updater, revealed } = await harness(t); await updater.check(); const saved = await updater.download(10);
  await writeFile(saved.path, Buffer.alloc(payload.length));
  await assert.rejects(updater.open(), /bütünlüğü değişmiş/); assert.equal(revealed.length, 0);
});
test("yanlış işletim sistemi veya mimari için indirme reddedilir", async (t) => {
  const { updater } = await harness(t, fixture(), null, { arch: "arm64" });
  assert.equal((await updater.check()).platform, "unsupported"); await assert.rejects(updater.download(10), /desteklenmeyen/);
});
test("CI meta verisi tüm platformlarda ve kısmi rerun'da aynıdır", () => {
  const env = { GITHUB_SHA: "a".repeat(40), GITHUB_RUN_ID: "123", GITHUB_RUN_ATTEMPT: "2", CRACKNOSTU_BUILD_ID: "123.1", SOURCE_DATE_EPOCH: "1796860800" };
  assert.deepEqual(updateBuildMetadata(env, 0), updateBuildMetadata(env, 123456789));
  assert.equal(updateBuildMetadata(env).buildId, "123.1"); assert.equal(updateBuildMetadata(env).builtAt, new Date(1796860800 * 1000).toISOString());
  assert.equal(updateBuildMetadata({ ...env, CRACKNOSTU_BUILD_ID: "" }).buildId, "123.2");
});
test("yayın bildirimi tam beş paketin gerçek hash ve boyutunu taşır", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "cn-update-manifest-")); t.after(() => rm(directory, { recursive: true, force: true }));
  const names = ["Cracknostu-1.0.0-setup.exe", "Cracknostu-1.0.0.msi", "Cracknostu-1.0.0-x86_64.AppImage", "Cracknostu-1.0.0-amd64.deb", "Cracknostu-1.0.0-universal.apk"];
  for (const name of names) await writeFile(path.join(directory, name), payload);
  const metadata = { version: "1.0.0", buildId: "123.1", builtAt: "2026-12-10T00:00:00Z", commit: "a".repeat(40) };
  const manifest = await writeUpdateManifest(directory, metadata);
  assert.equal(manifest.schema, 1); assert.equal(manifest.assets.length, 5);
  assert.ok(manifest.assets.every((entry) => entry.sha256 === hash && entry.size === payload.length));
  assert.deepEqual(JSON.parse(await readFile(path.join(directory, "update-manifest.json"), "utf8")), manifest);
  await rm(path.join(directory, names[4])); await assert.rejects(writeUpdateManifest(directory, metadata), /paket eksik/);
});

test("Android kaynak sözleşmesi: özel cache FileProvider + sistem izni", async () => {
  const read = async (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const manifest = await read("src-tauri/plugins/update-installer/android/src/main/AndroidManifest.xml");
  const paths = await read("src-tauri/plugins/update-installer/android/src/main/res/xml/cracknostu_update_paths.xml");
  const kotlin = await read("src-tauri/plugins/update-installer/android/src/main/java/UpdateInstallerPlugin.kt");
  assert.match(kotlin, /import app\.tauri\.plugin\.JSObject/);
  assert.doesNotMatch(kotlin, /import app\.tauri\.JSObject/);
  assert.match(manifest, /android.permission.REQUEST_INSTALL_PACKAGES/);
  assert.match(manifest, /android:exported="false"/); assert.match(manifest, /android:grantUriPermissions="true"/);
  assert.match(paths, /<cache-path[^>]+path="updates\/"/); assert.doesNotMatch(paths, /<root-path|<external-path|<files-path/);
  for (const value of ["FileProvider.getUriForFile", "application/vnd.android.package-archive", "FLAG_GRANT_READ_URI_PERMISSION",
    "canRequestPackageInstalls", "ACTION_MANAGE_UNKNOWN_APP_SOURCES", "file.path.startsWith(root.path + File.separator)"]) assert.ok(kotlin.includes(value), value);
  assert.doesNotMatch(kotlin, /Uri.fromFile|file:\/\//);
});
test("Rust kaynak sözleşmesi: native üç komut, aynı olay, stream ve hash kontrolü", async () => {
  const code = await readFile(new URL("../src-tauri/src/updates.rs", import.meta.url), "utf8");
  const lib = await readFile(new URL("../src-tauri/src/lib.rs", import.meta.url), "utf8");
  for (const command of ["update_check", "update_download", "update_open"]) {
    assert.match(code, new RegExp(`pub async fn ${command}\\(`)); assert.ok(lib.includes(`updates::${command}`));
  }
  assert.equal((code.match(/require_ui\(&webview\)\?/g) || []).length, 3);
  for (const value of ["response.chunk().await", "digest.update(&chunk)", '"update-progress"', "verify_download(&download, root)", "app_cache_dir()"]) assert.ok(code.includes(value), value);
});
test("CI: ortak kimlik ve bildirim yayınlanır; PR yalnız doğrular", async () => {
  const workflow = await readFile(new URL("../.github/workflows/build.yml", import.meta.url), "utf8");
  assert.equal((workflow.match(/SOURCE_DATE_EPOCH: \$\{\{ needs.metadata.outputs.epoch \}\}/g) || []).length, 5);
  assert.equal((workflow.match(/CRACKNOSTU_BUILD_ID: \$\{\{ needs.metadata.outputs.build_id \}\}/g) || []).length, 5);
  for (const value of ["pull_request:", "if: github.event_name != 'pull_request'", "needs: [metadata, quality, linux, windows, android]",
    "node scripts/write-update-manifest.mjs dist", "dist/update-manifest.json", "ANDROID_KEYSTORE_BASE64", "--ks-pass env:ANDROID_KEYSTORE_PASSWORD", "GITHUB_RUN_NUMBER * 100 + GITHUB_RUN_ATTEMPT"]) assert.ok(workflow.includes(value), value);
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.scripts.test.includes("npm run test:updates"));
});


test("GitHub varlığı yönlendirmeleri tek tek güvenilir sunucuya izlenir", async (t) => {
  const data = fixture(); const redirected = "https://release-assets.githubusercontent.com/test";
  const { updater, requests } = await harness(t, data, (url, options, fallback) => {
    assert.equal(options.redirect, "manual");
    if (url === base + "update-manifest.json") return new Response(null, { status: 302, headers: { location: redirected } });
    if (url === redirected) return new Response(data.content.get(base + "update-manifest.json"));
    return fallback(url);
  });
  assert.equal((await updater.check()).manifest.buildId, "123.1");
  assert.ok(requests.includes(redirected));
});

test("güvenilmeyen yönlendirme izlenmez", async (t) => {
  const { updater, requests } = await harness(t, fixture(), (url, _options, fallback) => url === RELEASE_API
    ? new Response(null, { status: 302, headers: { location: "https://evil.test/path" } }) : fallback(url));
  await assert.rejects(updater.check(), /Güvenilmeyen/);
  assert.equal(requests.includes("https://evil.test/path"), false);
});
