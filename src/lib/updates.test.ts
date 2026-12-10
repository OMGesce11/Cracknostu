import test from "node:test";
import assert from "node:assert/strict";
import {
  compareVersions, evaluateUpdate, packageVersion, trustedPackageUrl,
  updateBytes, updatePercent, type UpdateCheck, type InstalledBuild,
} from "./updates.ts";

const installed: InstalledBuild = { version: "1.0.0", buildId: "100.1", builtAt: "2026-12-01T12:00:00Z" };
const base = "https://github.com/OMGesce11/Cracknostu/releases/download/latest/";
function fixture(version = "1.0.0"): UpdateCheck {
  const names = [`Cracknostu-${version}-setup.exe`, `Cracknostu-${version}-x86_64.AppImage`, `Cracknostu-${version}-universal.apk`];
  return {
    platform: "windows", arch: "x64", primary: true, manifest: null,
    release: {
      id: 1, tag_name: "latest", published_at: "2026-12-07T12:00:00Z", draft: false, prerelease: false,
      assets: names.map((name, index) => ({ id: index + 1, name, size: 100, state: "uploaded",
        updated_at: "2026-12-10T12:00:00Z", browser_download_url: base + name, digest: `sha256:${"a".repeat(64)}` })),
    },
  };
}
function withManifest(version = "1.0.0"): UpdateCheck {
  const check = fixture(version);
  check.manifest = { schema: 1, version, buildId: "101.1", builtAt: "2026-12-10T10:00:00Z",
    assets: check.release.assets.map(({ name, size }) => ({ name, size, sha256: "a".repeat(64) })) };
  return check;
}

for (const [left, right, expected] of [
  ["1.10.0", "1.9.9", 1], ["1.0.0", "1.0.0", 0], ["v2.0.0", "1.99.99", 1],
  ["1.0.0-rc.1", "1.0.0", -1], ["1.0.0-alpha.9", "1.0.0-alpha.10", -1],
  ["1.0.0-beta", "1.0.0-alpha", 1], ["1.0.0-beta.2", "1.0.0-beta.2.1", -1],
  ["1.0.0-1", "1.0.0-alpha", -1], ["1.0.0+one", "1.0.0+two", 0],
] as const) test(`SemVer ${left} / ${right}`, () => assert.equal(compareVersions(left, right), expected));
for (const invalid of ["latest", "1.0", "01.0.0", "1.0.0-01", "9007199254740992.0.0", "1.0.0/evil"]) {
  test(`Geçersiz sürüm reddedilir: ${invalid}`, () => assert.equal(compareVersions(invalid, "1.0.0"), null));
}

for (const [platform, suffix] of [["windows", "-setup.exe"], ["linux", "-x86_64.AppImage"], ["android", "-universal.apk"]] as const) {
  test(`${platform}: doğru paket otomatik seçilir`, () => {
    const check = fixture("1.2.0"); check.platform = platform;
    const candidate = evaluateUpdate(check, installed)!;
    assert.equal(candidate.asset.name, `Cracknostu-1.2.0${suffix}`);
    assert.equal(candidate.sameVersion, false);
    assert.equal(packageVersion(candidate.asset.name, platform), "1.2.0");
  });
}

test("rolling latest: eski published_at, yenilenmiş 1.0.0 paketini gizlemez", () => {
  const check = fixture();
  const candidate = evaluateUpdate(check, { ...installed, builtAt: "2026-12-08T00:00:00Z" })!;
  assert.equal(candidate.sameVersion, true);
  assert.equal(candidate.tag, "latest");
  assert.equal(candidate.publishedAt, "2026-12-07T12:00:00Z");
});
test("aynı sürümlü daha yeni CI derlemesi bildirilir", () => assert.ok(evaluateUpdate(withManifest(), installed)));
test("yüklü derleme kendisine güncelleme önermez", () => {
  const check = withManifest();
  assert.equal(evaluateUpdate(check, { ...installed, buildId: "101.1", builtAt: "2026-12-10T09:00:00Z" }), null);
});
test("aynı sürümün eski derlemesi bildirilmez", () => {
  assert.equal(evaluateUpdate(withManifest(), { ...installed, builtAt: "2026-12-11T00:00:00Z" }), null);
});
test("bildirim yoksa paket ve yayın tarihleri karşılaştırılır", () => {
  assert.equal(evaluateUpdate(fixture(), { ...installed, builtAt: "2026-12-11T00:00:00Z" }), null);
});
test("yerel tarih bilinmiyorsa aynı sürüm için yanlış alarm verilmez", () => {
  assert.equal(evaluateUpdate(fixture(), { ...installed, builtAt: "" }), null);
});
test("SemVer daha yüksekse yerel derleme tarihinden bağımsızdır", () => {
  assert.ok(evaluateUpdate(withManifest("2.0.0"), { ...installed, builtAt: "2027-01-01T00:00:00Z" }));
});
test("asla sürüm düşürme önermez", () => assert.equal(evaluateUpdate(fixture("0.9.0"), installed), null));
test("desteklenmeyen mimaride paket seçilmez", () => {
  assert.equal(evaluateUpdate({ ...fixture(), platform: "unsupported" }, installed), null);
});
test("sayısal etiket ile paket sürümü tutarlı olmalı", () => {
  const check = fixture("1.2.0"); check.release.tag_name = "v1.3.0";
  assert.throws(() => evaluateUpdate(check, installed), /paketi bulunamadı/);
});
test("en yeni sürüm önce; API varlık sırası kararı değiştirmez", () => {
  const check = fixture();
  check.release.assets.unshift(...fixture("1.5.0").release.assets.map((asset) => ({ ...asset, id: asset.id + 10 })));
  check.release.assets.reverse();
  assert.equal(evaluateUpdate(check, installed)?.version, "1.5.0");
});
test("atlama kimliği yenilenen dosya veya derleme için değişir", () => {
  const check = withManifest();
  const fingerprint = evaluateUpdate(check, installed)!.fingerprint;
  check.manifest!.buildId = "102.1";
  assert.notEqual(evaluateUpdate(check, installed)!.fingerprint, fingerprint);
  check.manifest!.buildId = "101.1"; check.release.assets[0].updated_at = "2026-12-11T00:00:00Z";
  assert.notEqual(evaluateUpdate(check, installed)!.fingerprint, fingerprint);
});

for (const [label, mutate] of [
  ["bildirim şeması", (check: UpdateCheck) => { check.manifest!.schema = 2; }],
  ["bildirim sürümü", (check: UpdateCheck) => { check.manifest!.version = "9.0.0"; }],
  ["bildirim boyutu", (check: UpdateCheck) => { check.manifest!.assets[0].size++; }],
  ["bildirim özeti", (check: UpdateCheck) => { check.manifest!.assets[0].sha256 = "b".repeat(64); }],
  ["bildirim tarihi", (check: UpdateCheck) => { check.manifest!.builtAt = "bozuk"; }],
  ["bildirim kimliği", (check: UpdateCheck) => { check.manifest!.buildId = ""; }],
  ["eksik bildirim paketi", (check: UpdateCheck) => { check.manifest!.assets = []; }],
] as const) test(`${label}: karışık yayın fail-closed`, () => {
  const check = withManifest(); mutate(check);
  assert.throws(() => evaluateUpdate(check, installed), /eşleşmiyor/);
});
for (const [label, mutate] of [
  ["taslak", (check: UpdateCheck) => { check.release.draft = true; }],
  ["ön sürüm", (check: UpdateCheck) => { check.release.prerelease = true; }],
  ["bozuk yayın tarihi", (check: UpdateCheck) => { check.release.published_at = "bozuk"; }],
  ["boş paketler", (check: UpdateCheck) => { check.release.assets = []; }],
  ["yükleniyor", (check: UpdateCheck) => { check.release.assets[0].state = "new"; }],
  ["aşırı boyut", (check: UpdateCheck) => { check.release.assets[0].size = 3 * 1024 ** 3; }],
  ["yanlış depo", (check: UpdateCheck) => { check.release.assets[0].browser_download_url = base.replace("Cracknostu/", "other/") + check.release.assets[0].name; }],
] as const) test(`${label}: hazır güncelleme değildir`, () => {
  const check = fixture("2.0.0"); mutate(check);
  assert.throws(() => evaluateUpdate(check, installed));
});

for (const raw of [
  "http://github.com/OMGesce11/Cracknostu/releases/download/latest/file.exe",
  "https://github.com.evil.test/OMGesce11/Cracknostu/releases/download/latest/file.exe",
  "https://github.com/other/repo/releases/download/latest/file.exe",
  `${base}file.exe?token=unexpected`, `${base}file.exe#fragment`,
  "https://user:pass@github.com/OMGesce11/Cracknostu/releases/download/latest/file.exe",
]) test(`güvenilmeyen URL: ${raw}`, () => assert.equal(trustedPackageUrl(raw, "file.exe"), false));
test("sabit deponun tam dosya adresi kabul edilir", () => assert.equal(trustedPackageUrl(base + "file.exe", "file.exe"), true));
test("dosya adı ve platform karışamaz", () => {
  assert.equal(packageVersion("../Cracknostu-1.0.0-setup.exe", "windows"), null);
  assert.equal(packageVersion("Cracknostu-1.0.0-setup.exe", "android"), null);
  assert.equal(packageVersion("Cracknostu-1.0.0.msi", "windows"), null);
});
test("ilerleme doğrulamadan önce yüzde 100 göstermez", () => {
  const progress = { assetId: 1, received: 100, total: 100, phase: "verifying" as const };
  assert.equal(updatePercent(progress), 99);
  assert.equal(updatePercent(progress, true), 100);
  assert.equal(updatePercent({ ...progress, received: -1 }), 0);
  assert.equal(updatePercent(null), null);
  assert.equal(updatePercent({ ...progress, total: 0 }), null);
  assert.equal(updatePercent({ ...progress, received: NaN }), null);
});
test("dosya boyutu Türkçe gösterilir", () => {
  assert.equal(updateBytes(0), "0 B");
  assert.equal(updateBytes(1024), "1 KB");
  assert.equal(updateBytes(1.5 * 1024 ** 2), "1,5 MB");
});
