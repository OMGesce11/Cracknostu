/** Exercise the real hook callback with mocked React and bridge functions. */
import assert from "node:assert/strict";
import Module from "node:module";
import { build } from "esbuild";

const virtual = {
  react: `
    export const useCallback = (fn) => fn;
    export const useEffect = () => {};
    export const useRef = (current) => (globalThis.__shieldTest.ref = { current });
    export const useState = (initial) => {
      const slot = globalThis.__shieldTest.states.length;
      globalThis.__shieldTest.states.push(initial);
      return [initial, value => globalThis.__shieldTest.states[slot] = value];
    };
  `,
  bridge: `
    export const isTauriRuntime = true;
    export const onEvent = () => () => {};
    export const reloadTabWebview = async label => { globalThis.__shieldTest.reloads.push(label); };
  `,
  shield: `
    export const fetchShieldSnapshot = async () => null;
    export const toggleShield = async (...args) => globalThis.__shieldTest.toggle(...args);
  `,
};
const bundle = await build({
  entryPoints: ["src/hooks/useShieldStats.ts"], bundle: true, platform: "node", format: "cjs", write: false,
  plugins: [{ name: "shield-mocks", setup(build) {
    build.onResolve({ filter: /^(react|\.\.\/lib\/(bridge|shield))$/ }, ({ path }) => ({ path: path === "react" ? path : path.split("/").at(-1), namespace: "mock" }));
    build.onLoad({ filter: /.*/, namespace: "mock" }, ({ path }) => ({ contents: virtual[path], loader: "js" }));
  } }],
});
const mod = new Module("shield-hook-test");
mod.filename = process.cwd() + "/shield-hook-test.cjs";
mod.paths = Module._nodeModulePaths(process.cwd());
mod._compile(bundle.outputFiles[0].text, mod.filename);
const { useShieldStats } = mod.exports;
try {
  const t = globalThis.__shieldTest = { states: [], reloads: [], toggle: async (_label, enabled) => ({ paused: !enabled }) };
  const hook = useShieldStats("tab-1", true);
  await hook.setShield(false);
  assert.deepEqual(t.reloads, ["tab-1"]);
  assert.equal(t.states[0].paused, true);
  await hook.setShield(true);
  assert.deepEqual(t.reloads, ["tab-1", "tab-1"]);
  assert.equal(t.states[0].paused, false);
  t.toggle = async () => null;
  await hook.setShield(false);
  assert.equal(t.reloads.length, 2, "failed toggle must not reload");
  t.toggle = async () => { t.ref.current = "tab-2"; return { paused: true }; };
  await hook.setShield(false);
  assert.equal(t.reloads.length, 2, "switching tabs must not reload the wrong tab");
  assert.equal(t.states[1], false);
  t.ref.current = "tab-1";
  t.toggle = async () => { throw new Error("IPC failure"); };
  await assert.rejects(hook.setShield(true));
  assert.equal(t.states[1], false, "busy state is cleared even on error");
  console.log("✓ Kalkan anahtarı: aç/kapat sonrası hedef sekme yenilenir; hata ve sekme geçişleri güvenli");
} finally { delete globalThis.__shieldTest; }
