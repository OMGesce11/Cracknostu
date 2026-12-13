import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
const require=createRequire(import.meta.url), dom=new JSDOM('<div id="root"></div>',{url:"https://cracknostu.test",pretendToBeVisual:true});
globalThis.window=dom.window; globalThis.document=dom.window.document; globalThis.HTMLElement=dom.window.HTMLElement; globalThis.DOMParser=dom.window.DOMParser; globalThis.XMLSerializer=dom.window.XMLSerializer; globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=require("react"), {act}=React, {createRoot}=require("react-dom/client");
const bundle=await build({entryPoints:["src/components/CursorStorePanel.tsx"],bundle:true,write:false,platform:"node",format:"cjs",jsx:"automatic",external:["react","react-dom","react/jsx-runtime"],logLevel:"silent"});
const cache=path.resolve("node_modules/.cache-cursor-ui-test.cjs");fs.writeFileSync(cache,bundle.outputFiles[0].text);
const {CursorStorePanel}=require(cache); let applied=null;
const root=createRoot(document.getElementById("root"));
try {
  await act(async()=>root.render(React.createElement(CursorStorePanel,{onApply:(roles)=>{applied=roles}})));
  const buttons=[...document.querySelectorAll("button")]; assert.equal(buttons.filter((x)=>x.textContent.includes("Oyun & Pixel-Art") && x.querySelector("img")).length,6);
  await act(async()=>buttons.find((x)=>x.textContent.includes("Piksel Şövalye")).click());
  assert.equal(Object.keys(applied).length,5);
  const bytes=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/XioAAAAASUVORK5CYII=","base64");
  const input=document.querySelector('input[type=file]'); Object.defineProperty(input,"files",{configurable:true,value:[{name:"dot.png",size:bytes.length,arrayBuffer:async()=>bytes}]});
  await act(async()=>input.dispatchEvent(new window.Event("change",{bubbles:true})));
  const select=document.querySelector('select[aria-label="dot.png Bu ne yapacak?"]'); assert.ok(select); select.value="pointer";
  await act(async()=>select.dispatchEvent(new window.Event("change",{bubbles:true})));
  await act(async()=>[...document.querySelectorAll("button")].find((x)=>x.textContent.includes("Rolleri kaydet")).click());
  assert.deepEqual(Object.keys(applied),["pointer"]); assert.match(applied.pointer,/^data:image\/png;base64,/);
  console.log("✓ İmleç arayüzü: kategori, çoklu rol paketi, dosya kartı ve görev seçimi");
} finally {await act(async()=>root.unmount());dom.window.close();}
