import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { onRequestGet } from "../../../functions/api/preview.js";

const root = new URL("../../../", import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, root), "utf8");

test("isolated preview: fail closed, allowlist, redirects, headers and injected navigation", async () => {
  const oldFetch = globalThis.fetch, oldRewriter = globalThis.HTMLRewriter;
  const calls = [], inserted = [];
  globalThis.HTMLRewriter = class {
    on(selector, handlers) { if (selector === "head") handlers.element({ prepend: (html) => inserted.push(html) }); return this; }
    transform(response) { return response; }
  };
  const env = { PREVIEW_ORIGIN: "https://preview.example", PREVIEW_ALLOWED_HOSTS: "www.example.com,example.com,localhost,127.0.0.1" };
  let dnsPrivate = false;
  let handler = async () => new Response("<html><head></head><body>OK</body></html>", { headers: { "content-type": "text/html", "x-frame-options": "DENY", "content-security-policy": "frame-ancestors 'none'", "set-cookie": "secret=1" } });
  globalThis.fetch = async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === "cloudflare-dns.com") {
      const v6 = parsed.searchParams.get("type") === "AAAA";
      return Response.json({ Status: 0, Answer: [{ type: v6 ? 28 : 1, data: dnsPrivate && v6 ? "::1" : v6 ? "2606:2800:220:1:248:1893:25c8:1946" : "93.184.216.34" }] });
    }
    calls.push([url, options]); return handler(url, options);
  };
  const request = (url, host = "https://preview.example") => new Request(`${host}/api/preview?url=${encodeURIComponent(url)}`, { headers: { cookie: "private=1", authorization: "secret" } });
  try {
    assert.equal((await onRequestGet({ request: request("https://example.com/"), env: {} })).status, 503);
    assert.equal((await onRequestGet({ request: request("https://example.com/", "https://app.example"), env })).status, 503);
    for (const url of ["http://localhost/", "http://127.0.0.1/", "http://2130706433/", "https://[::1]/", "https://user:pass@example.com/", "https://unapproved.example/"]) {
      assert.equal((await onRequestGet({ request: request(url), env })).status, 403, url);
    }
    assert.equal(calls.length, 0);
    dnsPrivate = true;
    assert.equal((await onRequestGet({ request: request("https://example.com/"), env })).status, 502);
    assert.equal(calls.length, 0); dnsPrivate = false;
    const response = await onRequestGet({ request: request("https://example.com/path?a=1&b=2"), env });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-frame-options"), null);
    assert.match(response.headers.get("content-security-policy"), /^sandbox /);
    assert.equal(response.headers.get("set-cookie"), null);
    assert.equal(calls[0][1].headers.cookie, undefined); assert.equal(calls[0][1].headers.authorization, undefined);
    assert.match(inserted[0], /<base href="https:\/\/example\.com\/path\?a=1&amp;b=2">/);
    assert.match(inserted[0], /cn-preview:navigate/);
    handler = async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } });
    assert.equal((await onRequestGet({ request: request("https://example.com/"), env })).status, 403);
    assert.equal(calls.length, 2);
    handler = async () => new Response("x", { headers: { "content-type": "application/octet-stream" } });
    assert.equal((await onRequestGet({ request: request("https://example.com/"), env })).status, 415);
    handler = async () => new Response("x".repeat(2 * 1024 * 1024 + 1), { headers: { "content-type": "text/html" } });
    assert.equal((await onRequestGet({ request: request("https://example.com/"), env })).status, 413);
    assert.equal(read("functions/api/preview.js").replace('../../site/app/ipaddr.js', '../../app/ipaddr.js'), read("site/functions/api/preview.js"));
  } finally { globalThis.fetch = oldFetch; globalThis.HTMLRewriter = oldRewriter; }
});

test("snapshot settings, quick bookmarks and frame source validation", async () => {
  const dom = new JSDOM('<div data-toolbar><form data-address-bar><input></form></div><div data-web-stage><iframe data-cn-preview-target="https://example.com/"></iframe></div>', { url: "https://app.example/app/", runScripts: "outside-only" });
  const { window } = dom; window.confirm = () => true; window.alert = () => {}; window.prompt = () => "https://preview.example";
  const form = window.document.querySelector("form"), input = form.querySelector("input"); let submitted = "";
  form.requestSubmit = () => { submitted = input.value; };
  try {
    window.eval(read("site/app/preview-client.js"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(window.CNPreview.frameUrl("https://example.com/"), "https://example.com/");
    const bar = window.document.querySelector("[data-cn-bookmarks]"); assert.ok(bar);
    assert.equal(bar.querySelectorAll("button").length, 6);
    [...bar.querySelectorAll("button")].find((item) => item.textContent === "Önizleme ayarla").click();
    assert.equal(new URL(window.CNPreview.frameUrl("https://example.com/x")).origin, "https://preview.example");
    [...bar.querySelectorAll("button")].find((item) => item.textContent === "İmleç Mağazası").click();
    await new Promise((resolve) => setTimeout(resolve, 10)); assert.equal(submitted, "cracknostu://cursors");
    window.dispatchEvent(new window.MessageEvent("message", { origin: "null", source: window, data: { type: "cn-preview:navigate", url: "https://untrusted.example/" } }));
    await new Promise((resolve) => setTimeout(resolve, 10)); assert.equal(submitted, "cracknostu://cursors");
    const index = read("site/app/index.html");
    const bundlePath = index.match(/src="\.\/(assets\/index-[^"]+\.js)"/)?.[1];
    assert.ok(bundlePath, "snapshot entry bundle is referenced by index.html");
    const bundle = read(`site/app/${bundlePath}`);
    assert.match(bundle, /src:window\.CNPreview\.frameUrl\([a-zA-Z_$][\w$]*\)/);
    assert.match(index, /preview-client\.js/);
  } finally { window.close(); }
});

test("quick bookmarks update a React address draft before submission", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  const dom = new JSDOM('<div id="root"></div>', { url: "https://app.example/app/", runScripts: "outside-only", pretendToBeVisual: true });
  const original = { window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement, flag: globalThis.IS_REACT_ACT_ENVIRONMENT };
  globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.HTMLElement = dom.window.HTMLElement; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const React = require("react"), { act } = React, { createRoot } = require("react-dom/client");
  let submitted = "";
  function Toolbar() {
    const [draft, setDraft] = React.useState("");
    return React.createElement("div", { "data-toolbar": true }, React.createElement("form", { "data-address-bar": true, onSubmit: (event) => { event.preventDefault(); submitted = draft; } }, React.createElement("input", { defaultValue: "", onChange: (event) => setDraft(event.target.value) })));
  }
  const root = createRoot(dom.window.document.getElementById("root"));
  try {
    await act(async () => root.render(React.createElement(Toolbar)));
    dom.window.eval(read("site/app/preview-client.js"));
    await new Promise((resolve) => setTimeout(resolve, 10));
    const button = [...dom.window.document.querySelectorAll("[data-cn-bookmarks] button")].find((item) => item.textContent === "Wikipedia"); assert.ok(button);
    await act(async () => { button.click(); await new Promise((resolve) => setTimeout(resolve, 10)); });
    assert.equal(submitted, "https://tr.wikipedia.org/");
  } finally {
    await act(async () => root.unmount()); dom.window.close();
    globalThis.window = original.window; globalThis.document = original.document; globalThis.HTMLElement = original.HTMLElement; globalThis.IS_REACT_ACT_ENVIRONMENT = original.flag;
  }
});
