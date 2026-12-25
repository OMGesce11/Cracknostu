import assert from "node:assert/strict";
import test from "node:test";
import worker from "../services/cursor-submission/worker.mjs";
const url = "https://submit.example/";
const env = { TURNSTILE_SITE_KEY: "sitekey_123456789", TURNSTILE_SECRET: "secret", GITHUB_TOKEN: "token", SUBMIT_RATE_LIMITER: { limit: async () => ({ success: true }) } };
const form = { name: "Piksel", author: "Yazar", category: "Oyun", preview: "https://example.com/p.png", downloadUrl: "https://example.com/p.zip", "cf-turnstile-response": "human" };
const request = (data = form, extra = {}) => new Request(url, { method: "POST", headers: { origin: "https://submit.example", "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "203.0.113.2", ...extra }, body: new URLSearchParams(data) });
test("form fails closed without configuration, and rate limits submissions", async () => {
  assert.equal((await worker.fetch(new Request(url), {})).status, 503);
  assert.equal((await worker.fetch(new Request(url), env)).status, 200);
  assert.equal((await worker.fetch(request(form, { origin: "https://evil.example" }), env)).status, 403);
  assert.equal((await worker.fetch(request(), { ...env, SUBMIT_RATE_LIMITER: { limit: async () => ({ success: false }) } })).status, 429);
  assert.equal((await worker.fetch(request({ ...form, downloadUrl: "https://127.0.0.1/x" }), env)).status, 400);
});
test("only verified form opens a review issue and never writes catalog", async () => {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([String(url), options]);
    if (String(url).includes("siteverify")) return Response.json({ success: true, hostname: "submit.example" });
    return Response.json({ number: 12 }, { status: 201 });
  };
  try {
    const result = await worker.fetch(request(), env); assert.equal(result.status, 201);
    assert.equal(calls.length, 2); assert.equal(calls[1][0], "https://api.github.com/repos/OMGesce11/Cracknostu-Cursors/issues");
    const body = JSON.parse(calls[1][1].body); assert.match(body.title, /^\[İnceleme\]/); assert.doesNotMatch(body.title, /^İmleç paketi:/);
    assert.match(body.body, /"name": "Piksel"/); assert.doesNotMatch(await result.text(), /token|secret/);
    globalThis.fetch = async () => Response.json({ success: false });
    assert.equal((await worker.fetch(request(), env)).status, 403);
  } finally { globalThis.fetch = original; }
});
