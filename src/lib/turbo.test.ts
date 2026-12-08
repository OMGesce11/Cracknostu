import test from "node:test";
import assert from "node:assert/strict";

import {
  CACHE_TTL_MS,
  DEFAULT_TURBO,
  HEAVY_RESOURCE_BYTES,
  RECOVERY_TIMEOUT_MS,
  RETRY_INTERVAL_MS,
  SLOW_LOAD_MS,
  archiveUrl,
  buildRecoveryOffer,
  cacheKey,
  classifyFailure,
  emptyStats,
  formatBytes,
  heavyHostFor,
  isArchiveUrl,
  isCacheFresh,
  isCacheableAsset,
  isSlowLoading,
  loadProgress,
  normalizeErrorCode,
  normalizeStats,
  normalizeTurbo,
  normalizeTurboEvent,
  probeSummary,
  recoveryOptions,
  retryLabel,
  shouldBlockRequest,
  statsSummary,
  turboSummary,
} from "./turbo.ts";

/* ------------------------------------------------------------- ayarlar */

test("turbo: varsayılanlar 10 sn zaman aşımı ve 3 sn deneme aralığı", () => {
  assert.equal(DEFAULT_TURBO.timeoutMs, 10_000);
  assert.equal(DEFAULT_TURBO.retryMs, 3_000);
  assert.equal(RECOVERY_TIMEOUT_MS, 10_000);
  assert.equal(RETRY_INTERVAL_MS, 3_000);
  assert.equal(SLOW_LOAD_MS, 4_000);
  assert.equal(DEFAULT_TURBO.enabled, true);
  assert.equal(DEFAULT_TURBO.autoRecover, true);
});

test("turbo: bozuk ayar kaydı güvenli aralığa çekilir", () => {
  const fixed = normalizeTurbo({ timeoutMs: 5, retryMs: 900_000, enabled: "evet" });
  assert.equal(fixed.timeoutMs, 3_000);
  assert.equal(fixed.retryMs, 30_000);
  assert.equal(fixed.enabled, DEFAULT_TURBO.enabled);
  assert.equal(fixed.autoRecover, true);
  assert.deepEqual(normalizeTurbo(null), DEFAULT_TURBO);
});

test("turbo: özet satırı ayarları anlatır", () => {
  assert.match(turboSummary(DEFAULT_TURBO), /Turbo açık/);
  assert.match(turboSummary(DEFAULT_TURBO), /10 sn zaman aşımı/);
  assert.match(turboSummary(DEFAULT_TURBO), /yerel önbellek/);
  assert.match(turboSummary({ ...DEFAULT_TURBO, enabled: false }), /Turbo kapalı/);
});

/* ---------------------------------------------------- hata sınıflandırma */

test("kurtarma: DNS hatası tanınır", () => {
  for (const code of ["net::ERR_NAME_NOT_RESOLVED", "ERR_NAME_RESOLUTION_FAILED", "dns_probe_finished_nxdomain"]) {
    const failure = classifyFailure(code);
    assert.equal(failure.kind, "dns", code);
    assert.equal(failure.title, "Alan adı çözümlenemedi");
    assert.equal(failure.retryable, true);
  }
});

test("kurtarma: 10 saniyelik zaman aşımı tanınır", () => {
  for (const code of ["ERR_CONNECTION_TIMED_OUT", "net::ERR_TIMED_OUT", "ETIMEDOUT"]) {
    const failure = classifyFailure(code);
    assert.equal(failure.kind, "timeout", code);
    assert.match(failure.detail, /10 saniye/);
  }
});

test("kurtarma: 502/503/504 sunucu hataları tanınır", () => {
  for (const code of [502, 503, 504, "HTTP 504", "502 Bad Gateway"]) {
    const failure = classifyFailure(code);
    assert.equal(failure.kind, "server", String(code));
    assert.ok(failure.httpStatus && failure.httpStatus >= 500, String(code));
    assert.match(failure.code, /^HTTP_5\d\d$/);
  }
  assert.match(classifyFailure(503).detail, /503/);
});

test("kurtarma: TLS, çevrimdışı ve reddedilen bağlantı ayrılır", () => {
  assert.equal(classifyFailure("net::ERR_CERT_DATE_INVALID").kind, "tls");
  assert.equal(classifyFailure("net::ERR_CERT_DATE_INVALID").retryable, false);
  assert.equal(classifyFailure("ERR_INTERNET_DISCONNECTED").kind, "offline");
  assert.equal(classifyFailure("ERR_CONNECTION_REFUSED").kind, "connection");
  assert.equal(classifyFailure("").kind, "unknown");
});

test("kurtarma: hata kodu normalleştirilir", () => {
  assert.equal(normalizeErrorCode("net::ERR_NAME_NOT_RESOLVED"), "ERR_NAME_NOT_RESOLVED");
  assert.equal(normalizeErrorCode("503 Service Unavailable"), "HTTP_503");
  assert.equal(normalizeErrorCode(""), "");
});

/* ------------------------------------------------------- 3 kurtarma yolu */

test("kurtarma: üç seçenek sabit sırada gelir", () => {
  const options = recoveryOptions({ url: "https://ornek.com", hasVault: true, autoRecover: true });
  assert.deepEqual(
    options.map((option) => option.id),
    ["vault", "archive", "retry"],
  );
  assert.deepEqual(
    options.map((option) => option.index),
    [1, 2, 3],
  );
  assert.equal(options[0].title, "1. Çevrimdışı Kasadan Aç");
  assert.equal(options[1].title, "2. Web Arşivinden (Wayback Machine) Getir");
  assert.equal(options[2].title, "3. Akıllı Otomatik Yeniden Deneme");
  assert.match(options[2].description, /3 saniyede bir/);
});

test("kurtarma: kasa kaydı yoksa 1. seçenek kapalı, otomatik deneme açılır", () => {
  const options = recoveryOptions({ url: "https://ornek.com", hasVault: false, autoRecover: true });
  assert.equal(options[0].available, false);
  assert.equal(options[0].auto, false);
  assert.match(options[0].hint, /kasa kaydı yok/);
  assert.equal(options[2].auto, true);

  const withVault = recoveryOptions({ url: "https://ornek.com", hasVault: true, autoRecover: true });
  assert.equal(withVault[0].available, true);
  assert.equal(withVault[0].auto, true);
});

test("kurtarma: otomatik kurtarma kapalıyken hiçbir seçenek kendiliğinden başlamaz", () => {
  const options = recoveryOptions({ url: "https://ornek.com", hasVault: true, autoRecover: false });
  assert.deepEqual(
    options.filter((option) => option.auto),
    [],
  );
});

test("kurtarma: arşiv adresi Wayback Machine'e işaret eder", () => {
  assert.equal(archiveUrl("https://ornek.com/yazi"), "https://web.archive.org/web/https://ornek.com/yazi");
  assert.equal(
    archiveUrl("https://ornek.com", "20240101120000"),
    "https://web.archive.org/web/20240101120000/https://ornek.com",
  );
  assert.equal(archiveUrl("ornek.com"), null);
  assert.equal(archiveUrl("https://web.archive.org/web/https://ornek.com"), "https://web.archive.org/web/https://ornek.com");
  assert.equal(isArchiveUrl("https://web.archive.org/web/2020/https://x.com"), true);
  assert.equal(isArchiveUrl("https://archive.org/details/x"), true);
  assert.equal(isArchiveUrl("https://ornek.com"), false);
});

test("kurtarma: teklif modeli sınıflandırma + seçenekleri birleştirir", () => {
  const offer = buildRecoveryOffer({
    url: "https://ornek.com",
    code: "HTTP_504",
    hasVault: true,
    autoRecover: true,
    vault: { id: "abc", title: "Örnek", savedAt: "2026-01-01" },
  });
  assert.equal(offer.failure.kind, "server");
  assert.equal(offer.failure.httpStatus, 504);
  assert.equal(offer.vault?.id, "abc");
  assert.equal(offer.archiveUrl, "https://web.archive.org/web/https://ornek.com");
  assert.equal(offer.auto, "vault");
  assert.equal(offer.options.length, 3);
});

/* ------------------------------------------------------ yükleme çubuğu */

test("şerit: 4 saniyeye kadar görünmez, sonrasında görünür", () => {
  const start = 1_000_000;
  assert.equal(isSlowLoading(null), false);
  assert.equal(isSlowLoading(start, start + 3_999), false);
  assert.equal(isSlowLoading(start, start + 4_000), true);
  assert.equal(isSlowLoading(start, start + 12_000), true);
});

test("şerit: ilerleme asimptotik ve %96'da durur", () => {
  const start = 5_000_000;
  assert.equal(loadProgress(null), 0);
  assert.equal(loadProgress(start, start), 0);
  const quarter = loadProgress(start, start + 1_300);
  const long = loadProgress(start, start + 30_000);
  const mid = loadProgress(start, start + 6_000);
  assert.ok(quarter > 0 && quarter < mid, `${quarter} < ${mid}`);
  assert.ok(mid < 96);
  assert.equal(long, 96);
});

/* -------------------------------------------------------- engel/önbellek */

test("turbo: reklam ve izleyici alan adları engellenir", () => {
  assert.equal(heavyHostFor("https://ads.doubleclick.net/pixel"), "doubleclick.net");
  assert.equal(heavyHostFor("https://www.googletagmanager.com/gtm.js"), "googletagmanager.com");
  assert.equal(heavyHostFor("https://ornek.com/makale"), null);
  assert.equal(shouldBlockRequest("https://stats.example.com/collect?x=1", { blockHeavy: true }), true);
  assert.equal(shouldBlockRequest("https://stats.example.com/collect?x=1", { blockHeavy: false }), false);
  assert.equal(shouldBlockRequest("https://ornek.com/ad/leaderboard.js", { blockHeavy: true }), true);
  assert.equal(shouldBlockRequest("https://ornek.com/makale", { blockHeavy: true }), false);
  assert.equal(shouldBlockRequest("/goreli/yol", { blockHeavy: true }), false);
});

test("turbo: ağır kaynak eşiği 1,5 MB", () => {
  assert.equal(HEAVY_RESOURCE_BYTES, 1_500_000);
});

test("turbo: yalnızca statik bileşenler önbelleğe alınır", () => {
  for (const url of [
    "https://ornek.com/style.css",
    "https://ornek.com/app.js",
    "https://ornek.com/font.woff2",
    "https://ornek.com/logo.png?v=2",
  ]) {
    assert.equal(isCacheableAsset(url), true, url);
  }
  for (const url of [
    "https://ornek.com/makale",
    "https://ornek.com/api/veri",
    "https://ads.doubleclick.net/x.js",
    "veri.json",
  ]) {
    assert.equal(isCacheableAsset(url), false, url);
  }
  assert.equal(cacheKey("https://ornek.com/app.js"), "__cn_turbo__:https://ornek.com/app.js");
  const now = 1_700_000_000_000;
  assert.equal(isCacheFresh(now - 1_000, now), true);
  assert.equal(isCacheFresh(now - CACHE_TTL_MS - 1, now), false);
  assert.equal(isCacheFresh(0, now), false);
});

/* ----------------------------------------------------------- sayaçlar */

test("sayaçlar: boş ve ham yük güvenli biçime çekilir", () => {
  assert.deepEqual(emptyStats(), {
    blocked: 0,
    heavyBlocked: 0,
    cacheHits: 0,
    savedBytes: 0,
    textMode: false,
    site: "",
    enabled: false,
  });
  const stats = normalizeStats({
    blocked: 12.4,
    heavyBlocked: -3,
    cacheHits: "7",
    savedBytes: 2_500_000,
    textMode: true,
    site: "ornek.com",
    enabled: true,
  });
  assert.equal(stats.blocked, 12);
  assert.equal(stats.heavyBlocked, 0);
  assert.equal(stats.cacheHits, 0);
  assert.equal(stats.savedBytes, 2_500_000);
  assert.equal(stats.textMode, true);
});

test("sayaçlar: okunabilir biçim", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
  assert.match(statsSummary(normalizeStats({ enabled: true, blocked: 9, cacheHits: 3, savedBytes: 4096 })), /9 engel/);
  assert.match(statsSummary(normalizeStats({ enabled: true, blocked: 9, cacheHits: 3, savedBytes: 4096 })), /önbellek isabeti/);
  assert.equal(statsSummary(emptyStats()), "Turbo bu sayfada etkin değil");
});

test("bağlantı: sınama özeti ve deneme etiketi", () => {
  assert.equal(probeSummary(null), "Henüz sınanmadı");
  assert.match(probeSummary({ online: true, host: "ornek.com", port: 443, latencyMs: 42, at: 1, message: "" }), /42 ms/);
  assert.match(probeSummary({ online: false, host: "ornek.com", port: 443, latencyMs: 0, at: 1, message: "" }), /yanıt vermiyor/);
  assert.equal(retryLabel(2), "2. deneme · 3 sn aralıkla");
  assert.equal(retryLabel(0), "1. deneme · 3 sn aralıkla");
});

test("olay: Rust yükü normalleştirilir", () => {
  const event = normalizeTurboEvent({
    label: "tab-1",
    kind: "failed",
    url: "https://ornek.com",
    code: "ERR_CONNECTION_TIMED_OUT",
    attempt: 2,
    latencyMs: 0,
  });
  assert.equal(event.kind, "failed");
  assert.equal(event.label, "tab-1");
  assert.equal(event.attempt, 2);
  assert.ok(event.at > 0);

  const fallback = normalizeTurboEvent({ kind: "saçma" });
  assert.equal(fallback.kind, "slow");
  assert.equal(fallback.url, "");
});
