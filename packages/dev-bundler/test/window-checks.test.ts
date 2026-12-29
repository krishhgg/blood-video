// `typeof window` quietly leaves out the code for a browser, so the project is told.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { type BundleOptions, bundle, formatDiagnostic } from "../src/bundle.ts";
import { readable } from "../src/loader.ts";
import { windowChecks } from "../src/window-checks.ts";
import { project } from "./run-bundle.ts";

const apiPackage = join(import.meta.dirname, "api-double");
async function reports(t: TestContext, files: Record<string, string>, options: Partial<BundleOptions> = {}) {
  const root = project(t, { "package.json": "{}", ...files });
  const result = await bundle({ entry: join(root, "src/index.ts"), root, apiPackage, ...options });
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  return result.diagnostics;
}
const places = async (code: string, file = "a.tsx") => (await windowChecks(file, readable(code))).map(({ line, column }) => `${line}:${column}`);

test("the check from the survey is a warning with its place", async (t) => {
  const found = await reports(t, { "src/index.ts": '// fonts\nif (typeof window !== "undefined") document.fonts.add(new FontFace("A", "url(/public/a.ttf)"));\n' });
  assert.deepEqual(found.map(formatDiagnostic), [
    'src/index.ts:2:5: warning[BV1021]: typeof window: there is no window here, so this gives "undefined" and the code for a browser does not run\n' +
      "  fix: Remove the check and keep the code that the video needs. FontFace and document.fonts.add() work without a window.",
  ]);
});

test("only the project's own files that are in the bundle are checked", async (t) => {
  const check = "export const has = typeof window;\n";
  const found = await reports(t, {
    "src/index.ts": 'import { has } from "dep"; import { a } from "./used"; import { c } from "../lib/more.cjs"; console.log(has, a, c);\n',
    "src/used.jsx": 'import { b } from "./unused"; export const a = <p>{typeof window}</p>;\n',
    "src/unused.ts": check + "export const b = 1;\n",
    "lib/more.cjs": "exports.c = typeof window;\n",
    "node_modules/dep/package.json": '{ "name": "dep", "main": "index.js" }',
    "node_modules/dep/index.js": check,
  });
  // Nothing of unused.ts is used, so esbuild leaves it out.
  assert.deepEqual(found.map(({ code, source }) => `${code} ${source?.file}:${source?.line}:${source?.column}`), ["BV1021 lib/more.cjs:1:13", "BV1021 src/used.jsx:1:52"]);
});

test("every way to write the check is found, at the place of typeof", async () => {
  assert.deepEqual(await places('typeof window === "undefined";'), ["1:1"]);
  assert.deepEqual(await places("const é = '😀', has = typeof (window);"), ["1:23"]);
  assert.deepEqual(await places("f(typeof\n  window, `${typeof window}`);"), ["1:3", "2:14"]);
  assert.deepEqual(await places('typeof globalThis.window; typeof globalThis["window"];'), ["1:1", "1:27"]);
  assert.deepEqual(await places("const has = typeof window! as string;"), ["1:13"]);
  assert.deepEqual(await places("const a = <p title={typeof window}>typeof window</p>;"), ["1:21"]);
  assert.deepEqual(await places("a = typeof window ? 1 : 2; b = typeof window?.5:1; c = typeof window?.name;"), ["1:5", "1:32"]);
  assert.deepEqual(await places("return typeof window;", "a.cjs"), ["1:8"]);
  assert.deepEqual(await places("a = typeof /* c */ window; b = typeof // d\n  window; c = typeof /*! e */ (globalThis.window);"), ["1:5", "1:32", "2:15"]);
  assert.deepEqual(await places("\uFEFFtypeof window;\r\ntypeof window;"), ["1:1", "2:1"]);
  assert.deepEqual(await places("const bloodVideoNoWindow = 1; typeof bloodVideoNoWindow; typeof window;"), ["1:58"]);
  assert.deepEqual(await places("const a = <T,>(x: T) => typeof window; const b = <string>typeof window;", "a.mts"), ["1:25", "1:58"]);
  assert.deepEqual(await places("class A { constructor(@inject() readonly a: string) { typeof window } }", "a.ts"), ["1:55"]);
});

test("what only looks like the check is left alone", async () => {
  for (const code of [
    "// typeof window\nconst a = 'typeof window', b = <p>typeof window</p>;",
    "function f(window: unknown) { return typeof window; }",
    "type W = typeof window; declare const w: typeof globalThis.window;",
    "typeof window.innerWidth; typeof window(); typeof window[0]; typeof window`x`;",
    "typeof windows; typeof a.window; const b = { window: typeof document };",
  ]) {
    assert.deepEqual(await places(code), [], code);
  }
});

test("a source map inside the file does not change the place", async () => {
  const map = Buffer.from(JSON.stringify({ version: 3, sources: ["other.ts"], names: [], mappings: "AAUA" })).toString("base64");
  assert.deepEqual(await places(`\nconst a = typeof window;\n//# sourceMappingURL=data:application/json;base64,${map}\n`, "a.js"), ["2:11"]);
});
