import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isVideoKind,
  isVideoSupported,
  unsupportedVideoMessage,
  videoExtension,
  videoFailureMessage,
  videoLoaderName,
  videoMimeFor,
  VIDEO_LOAD_TIMEOUT,
  VIDEO_LOADER_TITLE,
  VIDEO_LOADER_HINT,
} from "./videoBackground.ts";

test("uzantı adres/sorgu parametrelerinden ayrıştırılır", () => {
  assert.equal(videoExtension("klip.MP4"), "mp4");
  assert.equal(videoExtension("/home/a/video.webm?raw=1#t=2"), "webm");
  assert.equal(videoExtension("https://x.test/a/b.mov"), "mov");
  assert.equal(videoExtension("foto.jpg"), "jpg");
  assert.equal(videoExtension(""), "");
});

test("MIME eşlemesi doğru", () => {
  assert.equal(videoMimeFor("a.mp4"), "video/mp4");
  assert.equal(videoMimeFor("a.m4v"), "video/mp4");
  assert.equal(videoMimeFor("a.webm"), "video/webm");
  assert.equal(videoMimeFor("a.ogv"), "video/ogg");
  assert.equal(videoMimeFor("a.mov"), "video/quicktime");
  assert.equal(videoMimeFor("a.jpg"), "");
});

test("destek denetimi canPlayType sonucuna uyar", () => {
  // Chrome/WebKit: mp4 → "probably"
  assert.equal(isVideoSupported("klip.mp4", () => "probably"), true);
  // WebM desteği olmayan motor: boş metin → desteklenmez
  assert.equal(isVideoSupported("klip.webm", () => ""), false);
});

test("uzantı bilinmiyorsa engellenmez (çalışma anında denenir)", () => {
  assert.equal(isVideoSupported("klip.xyz", () => ""), true);
  assert.equal(isVideoSupported("klip", () => ""), true);
});

test("MIME ipucu uzantı yokken kullanılır", () => {
  // Dosya adı uzantısız ama tarayıcı MIME veriyor → yine denetlenir.
  assert.equal(isVideoSupported("klip", (mime) => (mime === "video/mp4" ? "probably" : ""), "video/mp4; codecs=h264"), true);
  assert.equal(isVideoSupported("klip", () => "", "video/x-matroska"), false);
});

test("denetim verilmezse (SSR/test) destekli varsayılır", () => {
  assert.equal(isVideoSupported("klip.mp4"), true);
  assert.equal(isVideoSupported("klip.mkv"), true);
});

test("desteklenmeyen biçim uyarısı nettir", () => {
  const message = unsupportedVideoMessage("tuhaf.mkv");
  assert.ok(message.includes("tuhaf.mkv"));
  assert.ok(message.includes("MP4"));
  assert.ok(message.includes("WebM"));
});

test("zaman aşımı / kod çözme / eksik dosya mesajları ayrışır", () => {
  const timeout = videoFailureMessage("a.mp4", "timeout");
  const decode = videoFailureMessage("a.mp4", "decode");
  const missing = videoFailureMessage("a.mp4", "missing");
  assert.notEqual(timeout, decode);
  assert.notEqual(decode, missing);
  assert.ok(timeout.includes("zamanında"));
  assert.ok(missing.includes("bulunamadı"));
  assert.ok(decode.includes("desteklenmiyor"));
});

test("katman metinleri Türkçe ve sabit", () => {
  assert.equal(VIDEO_LOADER_TITLE, "⏳ Video Arka Planı Yükleniyor...");
  assert.ok(VIDEO_LOADER_HINT.length > 0);
  assert.equal(videoLoaderName(""), "Video");
  assert.equal(videoLoaderName("  klip.mp4 "), "klip.mp4");
});

test("yükleme zaman aşımı makul aralıkta", () => {
  assert.ok(VIDEO_LOAD_TIMEOUT >= 5000 && VIDEO_LOAD_TIMEOUT <= 20000, String(VIDEO_LOAD_TIMEOUT));
});

test("tür denetimi", () => {
  assert.equal(isVideoKind("video"), true);
  assert.equal(isVideoKind("image"), false);
  assert.equal(isVideoKind("none"), false);
});
