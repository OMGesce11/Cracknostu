import test from "node:test";
import assert from "node:assert/strict";
import { createUpdateClient } from "./updateClient.ts";
import { SKIPPED_UPDATES_KEY, type UpdateCheck, type UpdateTransport, type DownloadedUpdate } from "./updates.ts";

function checkResult(): UpdateCheck {
  const name = "Cracknostu-1.1.0-setup.exe";
  return { platform: "windows", arch: "x64", primary: true, manifest: null,
    release: { id: 1, tag_name: "v1.1.0", published_at: "2026-12-10T00:00:00Z", draft: false, prerelease: false,
      assets: [{ id: 10, name, size: 100, state: "uploaded", updated_at: "2026-12-10T00:00:00Z",
        browser_download_url: `https://github.com/OMGesce11/Cracknostu/releases/download/v1.1.0/${name}` }] } };
}
const downloaded: DownloadedUpdate = { path: "/Downloads/verified/setup.exe", name: "Cracknostu-1.1.0-setup.exe", size: 100, sha256: "a".repeat(64) };
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function setup(overrides: Partial<UpdateTransport> = {}, stored = "[]", enabled = true) {
  const calls: { kind: string; value?: unknown }[] = [];
  const scheduled: { callback: () => void; ms: number; canceled: boolean }[] = [];
  const storage = new Map([[SKIPPED_UPDATES_KEY, stored]]);
  const transport: UpdateTransport = {
    check: async (force) => { calls.push({ kind: "check", value: force }); return checkResult(); },
    download: async (id, progress) => { calls.push({ kind: "download", value: id }); progress({ assetId: id, received: 50, total: 100, phase: "downloading" }); return downloaded; },
    open: async () => { calls.push({ kind: "open" }); return "revealed"; }, ...overrides,
  };
  const options = { enabled, installed: { version: "1.0.0", buildId: "old", builtAt: "2026-12-01T00:00:00Z" }, transport,
    storage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } },
    now: () => 123,
    schedule: (callback: () => void, ms: number) => { const timer = { callback, ms, canceled: false }; scheduled.push(timer); return timer; },
    unschedule: (timer: unknown) => { (timer as { canceled: boolean }).canceled = true; },
  };
  return { client: createUpdateClient(options), options, calls, scheduled, storage };
}
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test("açılışta tam 3 saniyelik tek sessiz kontrol planlanır", async () => {
  const { client, scheduled, calls } = setup();
  client.start(); client.start();
  assert.equal(scheduled.length, 1); assert.equal(scheduled[0].ms, 3000); assert.equal(calls.length, 0);
  scheduled[0].callback(); await flush();
  assert.deepEqual(calls, [{ kind: "check", value: false }]);
  assert.equal(client.getSnapshot().noticeOpen, true);
  assert.equal(client.getSnapshot().checkedAt, 123);
  client.start(); assert.equal(scheduled.length, 1);
});
test("StrictMode stop/start birden çok canlı zamanlayıcı bırakmaz", () => {
  const { client, scheduled } = setup();
  client.start(); client.stop(); client.start();
  assert.equal(scheduled.length, 2); assert.equal(scheduled[0].canceled, true); assert.equal(scheduled[1].canceled, false);
  client.stop(); assert.equal(scheduled[1].canceled, true);
});
test("web önizlemesi ağ veya zamanlayıcı başlatmaz", async () => {
  const { client, scheduled, calls } = setup({}, "[]", false);
  client.start(); await client.check();
  assert.equal(scheduled.length, 0); assert.equal(calls.length, 0);
  assert.equal(client.getSnapshot().status, "unsupported");
});
test("erken manuel kontrol açılış isteğini iptal eder", async () => {
  const { client, scheduled, calls } = setup(); client.start(); await client.check(); client.start();
  assert.equal(scheduled[0].canceled, true);
  assert.deepEqual(calls, [{ kind: "check", value: true }]);
});
test("çakışan kontroller tek istektir; manuel talep atlama seçimini aşar", async () => {
  const pending = deferred<UpdateCheck>(); let checks = 0;
  const { client } = setup({ check: () => { checks++; return pending.promise; } });
  const a = client.check(false); const b = client.check(true); await flush();
  pending.resolve(checkResult()); await Promise.all([a, b]); assert.equal(checks, 1);
  assert.equal(client.getSnapshot().noticeOpen, true);
});
test("açılışın ağ/rate-limit hatası bildirim açmaz", async () => {
  const { client } = setup({ check: async () => { throw new Error("403 / offline"); } });
  await client.check(false);
  assert.equal(client.getSnapshot().status, "error"); assert.equal(client.getSnapshot().noticeOpen, false);
  assert.match(client.getSnapshot().message, /403 \/ offline/);
});
test("eşzamanlı fırlatılan taşıyıcı hatasından sonra yeniden kontrol edilebilir", async () => {
  let checks = 0;
  const { client } = setup({ check: () => { if (++checks === 1) throw new Error("sync"); return Promise.resolve(checkResult()); } });
  await client.check(false); await client.check(); assert.equal(checks, 2);
  assert.equal(client.getSnapshot().status, "available");
});
test("güncel sürüm kullanıcıya bildirim açmaz", async () => {
  const result = checkResult(); result.release.assets[0].name = "Cracknostu-0.9.0-setup.exe";
  result.release.assets[0].browser_download_url = `https://github.com/OMGesce11/Cracknostu/releases/download/latest/${result.release.assets[0].name}`;
  result.release.tag_name = "latest";
  const { client } = setup({ check: async () => result }); await client.check(false);
  assert.equal(client.getSnapshot().status, "current"); assert.equal(client.getSnapshot().noticeOpen, false);
});
test("ayrı pencere otomatik bildirim açmaz; elle denetleme açar", async () => {
  const { client } = setup({ check: async () => ({ ...checkResult(), primary: false }) });
  await client.check(false); assert.equal(client.getSnapshot().noticeOpen, false);
  await client.check(); assert.equal(client.getSnapshot().noticeOpen, true);
});
test("Daha Sonra yalnız görünümü kapatır, atlama kaydı yazmaz", async () => {
  const { client, storage } = setup(); await client.check(false); client.dismiss();
  assert.equal(client.getSnapshot().noticeOpen, false); assert.equal(storage.get(SKIPPED_UPDATES_KEY), "[]");
  client.show(); assert.equal(client.getSnapshot().noticeOpen, true);
});
test("Bu sürümü atla kalıcıdır; elle denetleme yine gösterir", async () => {
  const one = setup(); await one.client.check(false); one.client.skip();
  const saved = one.storage.get(SKIPPED_UPDATES_KEY)!;
  assert.equal(JSON.parse(saved).length, 1); assert.equal(one.client.getSnapshot().noticeOpen, false);
  const two = setup({}, saved); await two.client.check(false);
  assert.equal(two.client.getSnapshot().noticeOpen, false);
  await two.client.check(); assert.equal(two.client.getSnapshot().noticeOpen, true);
});
test("atlanan sürümün yeni paket kimliği tekrar bildirilir", async () => {
  const one = setup(); await one.client.check(); one.client.skip();
  const result = checkResult(); result.release.assets[0].id++;
  const two = setup({ check: async () => result }, one.storage.get(SKIPPED_UPDATES_KEY));
  await two.client.check(false); assert.equal(two.client.getSnapshot().noticeOpen, true);
});
test("bozuk yerel depolama güncelleme akışını bozmaz", async () => {
  const { client } = setup({}, "not json"); await client.check(false);
  assert.equal(client.getSnapshot().noticeOpen, true);
});
test("atlama deposu son 20 paket ile sınırlıdır", async () => {
  const { client, storage } = setup({}, JSON.stringify(Array.from({ length: 30 }, (_, i) => `old-${i}`)));
  await client.check(); client.skip();
  const saved = JSON.parse(storage.get(SKIPPED_UPDATES_KEY)!);
  assert.equal(saved.length, 20); assert.equal(saved[0], "old-11");
});
test("engelli depolamada atlama yalnız bu oturum içindir", async () => {
  const { options } = setup();
  const client = createUpdateClient({ ...options, storage: { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } } });
  await client.check(); client.skip(); assert.match(client.getSnapshot().message, /bu oturum/);
});
test("açık onay olmadan paket indirilmez veya açılmaz", async () => {
  const { client, calls } = setup(); await client.download(); await client.open(); await client.check(false);
  assert.deepEqual(calls, [{ kind: "check", value: false }]);
});
test("tek tıklama: paket indirilir, ardından doğrulanmış dosya açılır", async () => {
  const { client, calls } = setup(); await client.check(); await client.download();
  assert.deepEqual(calls.map((call) => call.kind), ["check", "download", "open"]);
  assert.equal(calls[1].value, 10); assert.equal(client.getSnapshot().status, "downloaded");
  assert.equal(client.getSnapshot().downloaded?.path, downloaded.path);
  await client.download(); assert.equal(calls.filter((call) => call.kind === "download").length, 1);
});
test("ilerleme tek yönlüdür; başka paketin ve geçersiz olayın etkisi yoktur", async () => {
  const pending = deferred<DownloadedUpdate>(); let receivedProgress!: Parameters<UpdateTransport["download"]>[1];
  const { client } = setup({ download: (_id, progress) => { receivedProgress = progress; return pending.promise; } });
  await client.check(); const task = client.download(); await flush();
  receivedProgress({ assetId: 99, received: 90, total: 100, phase: "downloading" });
  assert.equal(client.getSnapshot().progress, null);
  for (const received of [50, 20, NaN, -10, 200]) receivedProgress({ assetId: 10, received, total: 10000, phase: "downloading" });
  assert.equal(client.getSnapshot().progress?.received, 100); assert.equal(client.getSnapshot().progress?.total, 100);
  assert.equal(client.getSnapshot().status, "downloading");
  pending.resolve(downloaded); await task; assert.equal(client.getSnapshot().status, "downloaded");
});
test("yinelenen tık ve denetleme ikinci indirme oluşturmaz", async () => {
  const pending = deferred<DownloadedUpdate>(); let downloads = 0;
  const { client, calls } = setup({ download: () => { downloads++; return pending.promise; } });
  await client.check(); const a = client.download(); const b = client.download(); await client.check();
  client.stop(); client.start(); await flush();
  assert.equal(downloads, 1); assert.equal(calls.filter((call) => call.kind === "check").length, 1);
  pending.resolve(downloaded); await Promise.all([a, b]);
});
test("arka plana alma sürmekte olan indirmeyi durdurmaz", async () => {
  const pending = deferred<DownloadedUpdate>();
  const { client } = setup({ download: () => pending.promise }); await client.check();
  const task = client.download(); client.dismiss(); assert.equal(client.getSnapshot().noticeOpen, false);
  pending.resolve(downloaded); await task; assert.equal(client.getSnapshot().status, "downloaded");
});
test("başarısız indirme açılmaz, yeniden denenebilir", async () => {
  let attempts = 0; const { client, calls } = setup({ download: () => { if (++attempts === 1) throw new Error("bad hash"); return Promise.resolve(downloaded); } });
  await client.check(); await client.download(); assert.equal(client.getSnapshot().status, "error");
  assert.equal(calls.some((call) => call.kind === "open"), false);
  await client.download(); assert.equal(client.getSnapshot().status, "downloaded"); assert.equal(attempts, 2);
});
test("taşıyıcının yanlış dosya yanıtı tamamlandı sayılmaz", async () => {
  const { client, calls } = setup({ download: async () => ({ ...downloaded, name: "wrong.exe" }) });
  await client.check(); await client.download(); assert.equal(client.getSnapshot().status, "error");
  assert.equal(calls.some((call) => call.kind === "open"), false);
});
for (const [result, message] of [["permission-required", /izin verin/], ["installer", /Android yükleyicisi/], ["revealed", /klasörde gösterildi/]] as const) {
  test(`yerel açıcı yanıtı: ${result}`, async () => {
    const { client } = setup({ open: async () => result }); await client.check(); await client.download();
    assert.equal(client.getSnapshot().status, "downloaded"); assert.match(client.getSnapshot().message, message);
  });
}
test("açıcı hatası doğrulanmış paketi silmez; açma tekrar denenebilir", async () => {
  let opens = 0;
  const { client } = setup({ open: async () => { if (++opens === 1) throw new Error("missing shell"); return "revealed"; } });
  await client.check(); await client.download(); assert.equal(client.getSnapshot().status, "downloaded");
  assert.match(client.getSnapshot().message, /açılamadı/); await client.open(); assert.equal(opens, 2);
});
test("abonelik temizlenir; snapshot değişim olmadan aynı referanstır", async () => {
  const { client } = setup(); let updates = 0;
  assert.equal(client.getSnapshot(), client.getSnapshot());
  const unsubscribe = client.subscribe(() => updates++); await client.check(); assert.ok(updates > 0);
  unsubscribe(); const old = updates; client.dismiss(); assert.equal(updates, old);
});


test("manuel kontrolde bulunan ve mevcut sürüm açıkça gösterilir", async () => {
  const { client } = setup(); await client.check(true);
  assert.equal(client.getSnapshot().message, "Yeni sürüm bulundu: v1.1.0");
  const current = checkResult(); current.release.tag_name = "v1.0.0";
  current.release.assets[0].name = "Cracknostu-1.0.0-setup.exe";
  current.release.assets[0].browser_download_url = "https://github.com/OMGesce11/Cracknostu/releases/download/v1.0.0/Cracknostu-1.0.0-setup.exe";
  // Unknown build time avoids treating a republished same-version package as newer.
  const opts = setup({ check: async () => current }).options;
  opts.installed.builtAt = "";
  const stable = createUpdateClient(opts); await stable.check(true);
  assert.equal(stable.getSnapshot().message, "Cracknostu güncel (v1.0.0)");
});
