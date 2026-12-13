import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { build } from "esbuild";
const require=createRequire(import.meta.url), dom=new JSDOM('<div data-media-player><video data-media-title="ornek.mp4"></video></div><div id="root"></div>',{url:"https://cracknostu.test",pretendToBeVisual:true});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.HTMLVideoElement=dom.window.HTMLVideoElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=require("react"),{act}=React,{createRoot}=require("react-dom/client");
const bundle=await build({entryPoints:["src/components/MediaControlsPopover.tsx"],bundle:true,write:false,platform:"node",format:"cjs",jsx:"automatic",external:["react","react-dom","react/jsx-runtime"],logLevel:"silent"});
const cache=path.resolve("node_modules/.cache-media-controls-ui-test.cjs");fs.writeFileSync(cache,bundle.outputFiles[0].text);const {MediaControlsPopover}=require(cache);
const media=document.querySelector("video");let paused=false,current=15;
Object.defineProperties(media,{paused:{get:()=>paused},ended:{get:()=>false},readyState:{get:()=>4},duration:{get:()=>40},currentTime:{get:()=>current,set:(x)=>{current=x}}});
media.pause=()=>{paused=true;media.dispatchEvent(new window.Event("pause"));};media.play=()=>{paused=false;media.dispatchEvent(new window.Event("play"));return Promise.resolve();};
const root=createRoot(document.getElementById("root"));
try {
  await act(async()=>root.render(React.createElement(MediaControlsPopover,{openUp:true})));
  await act(async()=>document.querySelector('button[aria-label="Medya Kontrol"]').click());
  assert.ok(document.querySelector('[role="dialog"]').className.includes("bottom-[calc(100%+8px)]"));
  assert.match(document.querySelector('[role="dialog"]').textContent,/ornek\.mp4/);
  await act(async()=>document.querySelector('button[aria-label="10 saniye geri"]').click());assert.equal(current,5);
  await act(async()=>document.querySelector('button[aria-label="10 saniye ileri"]').click());assert.equal(current,15);
  await act(async()=>document.querySelector('button[aria-label="Duraklat"]').click());assert.equal(paused,true);assert.ok(document.querySelector('button[aria-label="Oynat"]'));
  await act(async()=>document.querySelector('button[aria-label="Oynat"]').click());assert.equal(paused,false);
  await act(async()=>media.pause());assert.equal(document.querySelector('button[aria-label="Medya Kontrol"]'),null);
  console.log("✓ Medya kartı: yerel oynatıcı, konum, 10 saniye, duraklat/devam ve gizleme");
}finally{await act(async()=>root.unmount());dom.window.close();}
