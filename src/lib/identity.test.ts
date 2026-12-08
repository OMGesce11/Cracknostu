import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createIdentity,
  CRK_CODE_PATTERN,
  deriveCodeFromJwk,
  exportRecoveryKey,
  fromBase64Url,
  identityFingerprint,
  isCrkCode,
  isCracknostuIdentity,
  normalizeCrkCode,
  parseRecoveryKey,
  recoveryFileText,
  recoveryFileName,
  signWithIdentity,
  toBase64Url,
  verifySignature,
} from "./identity.ts";
import {
  clearIdentity,
  importIdentityFromText,
  loadIdentity,
  saveIdentity,
  type StorageLike,
} from "./identityStore.ts";

const memoryStorage = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
};

test("base64url gidiş-dönüş", () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
  const encoded = toBase64Url(bytes);
  assert.ok(!/[+/=]/.test(encoded), encoded);
  assert.deepEqual(Array.from(fromBase64Url(encoded)), Array.from(bytes));
});

test("kimlik üretilir ve kod biçimi doğrudur", async () => {
  const identity = await createIdentity({ label: "Kaptan", now: 1_700_000_000_000 });
  assert.match(identity.code, CRK_CODE_PATTERN);
  assert.equal(identity.label, "Kaptan");
  assert.equal(identity.createdAt, 1_700_000_000_000);
  assert.equal(identity.publicJwk.crv, "P-256");
  assert.ok(identity.privateJwk.d && identity.privateJwk.d.length > 20);
  assert.ok(isCracknostuIdentity(identity));
});

test("kod açık anahtardan deterministik türetilir", async () => {
  const identity = await createIdentity();
  assert.equal(deriveCodeFromJwk(identity.publicJwk), identity.code);
  // Aynı açık anahtar → aynı kod (kurtarma sonrası kod değişmez).
  assert.equal(
    deriveCodeFromJwk({ ...identity.publicJwk }),
    identity.code,
  );
});

test("imza üretilir ve doğrulanır; kurcalama reddedilir", async () => {
  const identity = await createIdentity();
  const message = `cracknostu-handshake:${identity.code}`;
  const signature = await signWithIdentity(identity, message);

  assert.equal(await verifySignature(identity.publicJwk, message, signature), true);
  assert.equal(await verifySignature(identity.publicJwk, `${message}!`, signature), false);

  const other = await createIdentity();
  assert.equal(await verifySignature(other.publicJwk, message, signature), false);
  assert.equal(await verifySignature(identity.publicJwk, message, "bozuk-imza"), false);
});

test("kurtarma anahtarı aynı kimliği geri getirir", async () => {
  const identity = await createIdentity({ label: "İkinci Cihaz" });
  const key = exportRecoveryKey(identity);
  assert.ok(key.startsWith("CRK1."));

  const restored = parseRecoveryKey(key);
  assert.ok(restored);
  assert.equal(restored!.code, identity.code);
  assert.equal(restored!.label, identity.label);
  assert.equal(restored!.privateJwk.d, identity.privateJwk.d);

  // Geri yüklenen anahtar da imza üretebilir.
  const signature = await signWithIdentity(restored!, "merhaba");
  assert.equal(await verifySignature(identity.publicJwk, "merhaba", signature), true);
});

test("kurtarma dosyası metni ve dosya adı", async () => {
  const identity = await createIdentity();
  const text = recoveryFileText(identity);
  assert.ok(text.includes(exportRecoveryKey(identity)));
  assert.ok(text.includes(identity.code));
  assert.equal(recoveryFileName(identity), `cracknostu-${identity.code}.crk`);
  // Dosyanın tamamı yapıştırıldığında da ayrıştırılır.
  assert.equal(parseRecoveryKey(text)?.code, identity.code);
});

test("bozuk kurtarma anahtarı reddedilir", async () => {
  const identity = await createIdentity();
  const key = exportRecoveryKey(identity);
  const tampered = `${key.slice(0, -1)}${key.endsWith("2") ? "3" : "2"}`;
  assert.equal(parseRecoveryKey(tampered), null);
  assert.equal(parseRecoveryKey("CRK1.sadecegovde"), null);
  assert.equal(parseRecoveryKey(""), null);
});

test("CRK kodu normalizasyonu ve doğrulaması", () => {
  assert.equal(normalizeCrkCode("crk-ab2d-ef7h"), "CRK-AB2D-EF7H");
  assert.equal(normalizeCrkCode("AB2DEF7H"), "CRK-AB2D-EF7H");
  assert.equal(normalizeCrkCode("CRK-AB2D-EF7"), "");
  assert.equal(isCrkCode("CRK-AB2D-EF7H"), true);
  // Karışan karakterler (O, I, 1, 0) alfabede yok.
  assert.equal(isCrkCode("CRK-AB0D-EF7H"), false);
});

test("kimlik doğrulama: eksik alanlar reddedilir", async () => {
  const identity = await createIdentity();
  assert.equal(isCracknostuIdentity({ ...identity, code: "CRK-AAAA-AAAA" }), false);
  assert.equal(isCracknostuIdentity({ ...identity, privateJwk: undefined }), false);
  assert.equal(isCracknostuIdentity({ ...identity, publicJwk: { ...identity.publicJwk, x: "kisa" } }), false);
  assert.equal(isCracknostuIdentity("metin"), false);
  assert.equal(isCracknostuIdentity(null), false);
});

test("kimlik deposu: kaydet, yükle, sil", async () => {
  const storage = memoryStorage();
  const identity = await createIdentity({ label: "Depo" });

  assert.equal(loadIdentity(storage), null);
  assert.equal(saveIdentity(storage, identity), true);
  assert.equal(loadIdentity(storage)?.code, identity.code);
  assert.equal(loadIdentity(storage)?.label, "Depo");

  clearIdentity(storage);
  assert.equal(loadIdentity(storage), null);
});

test("depo: bozuk kayıt temizlenir", () => {
  const storage = memoryStorage();
  storage.setItem("cracknostu.identity.v1", "{bozuk json");
  assert.equal(loadIdentity(storage), null);
  assert.equal(storage.getItem("cracknostu.identity.v1"), null);
});

test("içe aktarma: kurtarma anahtarı başarılı, kod ise açıklayıcı hata", async () => {
  const storage = memoryStorage();
  const identity = await createIdentity();
  const key = exportRecoveryKey(identity);

  const ok = importIdentityFromText(storage, key);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.identity.code, identity.code);
  assert.equal(loadIdentity(storage)?.code, identity.code);

  const byCode = importIdentityFromText(storage, identity.code);
  assert.equal(byCode.ok, false);
  if (!byCode.ok) assert.ok(byCode.error.includes("kurtarma anahtarı"));

  const broken = importIdentityFromText(storage, "CRK1.abc.");
  assert.equal(broken.ok, false);

  const empty = importIdentityFromText(storage, "   ");
  assert.equal(empty.ok, false);
});

test("parmak izi kodun son bloğunu verir", async () => {
  const identity = await createIdentity();
  assert.equal(identityFingerprint(identity), identity.code.slice(4));
});
