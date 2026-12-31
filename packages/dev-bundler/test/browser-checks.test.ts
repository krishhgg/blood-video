// `typeof screen` and other questions for a browser quietly leave out code, so the project is told.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { browserChecks } from "../src/browser-checks.ts";
import { type BundleOptions, bundle, formatDiagnostic } from "../src/bundle.ts";
import { readable } from "../src/loader.ts";
import { project } from "./run-bundle.ts";

const apiPackage = join(import.meta.dirname, "api-double");
async function reports(t: TestContext, files: Record<string, string>, options: Partial<BundleOptions> = {}) {
  const root = project(t, { "package.json": "{}", ...files });
  const result = await bundle({ entry: join(root, "src/index.ts"), root, apiPackage, ...options });
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  return result.diagnostics;
}
const places = async (code: string, file = "a.tsx") => (await browserChecks(file, readable(code))).asks.map(({ at: { line, column } }) => `${line}:${column}`);

test("the check from the survey is a warning with its place", async (t) => {
  const found = await reports(t, { "src/index.ts": '// fonts\nif (typeof screen !== "undefined") document.fonts.add(new FontFace("A", "url(/public/a.ttf)"));\n' });
  assert.deepEqual(found.map(formatDiagnostic), [
    'src/index.ts:2:5: warning[BV1021]: typeof screen: there is no screen here, so this gives "undefined" and the code for a browser does not run\n' +
      "  fix: Remove the check and keep the code that the video needs, or pass the value in as a prop.",
  ]);
});

test("only the project's own files that are in the bundle are checked", async (t) => {
  const check = "export const has = typeof screen;\n";
  const found = await reports(t, {
    "src/index.ts": 'import { has } from "dep"; import { a } from "./used"; import { c } from "../lib/more.cjs"; console.log(has, a, c);\n',
    "src/used.jsx": 'import { b } from "./unused"; export const a = <p>{typeof screen}</p>;\n',
    "src/unused.ts": check + "export const b = 1;\n",
    "lib/more.cjs": "exports.c = typeof screen;\n",
    "node_modules/dep/package.json": '{ "name": "dep", "main": "index.js" }',
    "node_modules/dep/index.js": check,
  });
  // Nothing of unused.ts is used, so esbuild leaves it out.
  assert.deepEqual(found.map(({ code, source }) => `${code} ${source?.file}:${source?.line}:${source?.column}`), ["BV1021 lib/more.cjs:1:13", "BV1021 src/used.jsx:1:52"]);
});

test("every way to write the check is found, at the place of typeof", async () => {
  assert.deepEqual(await places('typeof screen === "undefined";'), ["1:1"]);
  assert.deepEqual(await places("const é = '😀', has = typeof (screen);"), ["1:23"]);
  assert.deepEqual(await places("f(typeof\n  screen, `${typeof screen}`);"), ["1:3"]);
  assert.deepEqual(await places("f(\n  0, `${typeof screen}`);"), ["2:9"]);
  assert.deepEqual(await places("typeof globalThis.screen;"), ["1:1"]);
  assert.deepEqual(await places('a; typeof globalThis["screen"];'), ["1:4"]);
  assert.deepEqual(await places('if ((typeof screen).startsWith("o")) draw();'), ["1:6"]);
  assert.deepEqual(await places("(typeof globalThis.screen)[0]; f(0, typeof navigator).then();"), ["1:2", "1:37"]);
  assert.deepEqual(await places("(typeof (0, globalThis.screen)).length; typeof (0, globalThis.fetch).name;"), ["1:2", "1:41"]);
  assert.deepEqual(await places("const has = typeof screen! as string;"), ["1:13"]);
  assert.deepEqual(await places("const a = <p title={typeof screen}>typeof screen</p>;"), ["1:21"]);
  assert.deepEqual(await places("a = typeof screen ? 1 : 2;"), ["1:5"]);
  assert.deepEqual(await places("c = typeof screen?.name; b = typeof screen?.5:1;"), ["1:30"]);
  assert.deepEqual(await places("return typeof screen;", "a.cjs"), ["1:8"]);
  assert.deepEqual(await places("a = typeof /* c */ screen;"), ["1:5"]);
  assert.deepEqual(await places("b = typeof // d\n  screen;"), ["1:5"]);
  assert.deepEqual(await places("c = typeof /*! e */ (globalThis.screen);"), ["1:5"]);
  assert.deepEqual(await places("\uFEFFtypeof screen;\r\ntypeof screen;"), ["1:1"]);
  assert.deepEqual(await places("\uFEFF1;\r\ntypeof screen;"), ["2:1"]);
  assert.deepEqual(await places("const bloodVideoNo = 1; typeof bloodVideoNo; typeof screen;"), ["1:46"]);
  assert.deepEqual(await places("const a = <T,>(x: T) => typeof screen;", "a.mts"), ["1:25"]);
  assert.deepEqual(await places("const b = <string>typeof screen;", "a.mts"), ["1:19"]);
  assert.deepEqual(await places("class A { constructor(@inject() readonly a: string) { typeof screen } }", "a.ts"), ["1:55"]);
});

test("what only looks like the check is left alone", async () => {
  for (const code of [
    "// typeof screen\nconst a = 'typeof screen', b = <p>typeof screen</p>;",
    "function f(screen: unknown) { return typeof screen; }",
    "type W = typeof screen; declare const w: typeof globalThis.screen;",
    "typeof screen.outerWidth; typeof screen(); typeof screen[0]; typeof screen`x`;",
    "typeof screens; typeof a.screen; const b = { screen: typeof document };",
    // Known gaps: the name is not written as one, or it is not one of a browser.
    'const key = "fetch"; key in globalThis; "performance" in globalThis; "fetch" in globalThis.navigators;',
    // Not declared here, but no question either: it stops with an error that names it.
    "navigator.userAgent; fetch('a'); localStorage; <Image />;",
    // Our engine has these.
    "typeof document; typeof atob; 'btoa' in globalThis; globalThis.DOMException;",
    // A change is no question.
    "globalThis.fetch = f; globalThis.caches ??= f; globalThis.outerHeight ||= 1; delete globalThis.alert; globalThis.scrollX += 1; ++globalThis.scrollY;",
    "import { Image } from './image'; typeof Image; 'Image' in all; const { fetch } = tools; typeof fetch;",
  ]) {
    assert.deepEqual(await places(code), [], code);
  }
});

test("each form is found for each name, once in a file, with its own words", async (t) => {
  const code = [
    'if (typeof navigator === "undefined") out(1);',
    'if (!("sessionStorage" in globalThis)) out(2);',
    'globalThis.requestIdleCallback?.(draw); globalThis["localStorage"].getItem("a"); const a = globalThis.screen <= 5;',
    'if (typeof globalThis.outerWidth.toFixed === "string" || globalThis.outerWidth) out(3);',
    'typeof navigator; "navigator" in globalThis; globalThis.navigator;',
  ].join("\n");
  const found = await reports(t, { "src/index.ts": `import "./more";\ndeclare const out: any, draw: any;\n${code}\nout(a);\n`, "src/more.ts": "console.log(typeof navigator);\n" });
  const gone = "the code for a browser does not run";
  assert.deepEqual(found.map(({ code, severity, feature, message, source }) => [`${severity} ${code}`, feature, message, `${source?.file}:${source?.line}:${source?.column}`]), [
    ["warning BV1021", "typeof navigator", `there is no navigator here, so this gives "undefined" and ${gone}`, "src/index.ts:3:5"],
    ["warning BV1021", '"sessionStorage" in globalThis', `there is no sessionStorage here, so this gives false and ${gone}`, "src/index.ts:4:7"],
    ["warning BV1021", "globalThis.requestIdleCallback", `there is no requestIdleCallback here, so this gives undefined, and ${gone} or stops with an error`, "src/index.ts:5:1"],
    ["warning BV1021", "globalThis.localStorage", `there is no localStorage here, so this gives undefined, and ${gone} or stops with an error`, "src/index.ts:5:41"],
    ["warning BV1021", "globalThis.screen", `there is no screen here, so this gives undefined, and ${gone} or stops with an error`, "src/index.ts:5:92"],
    ["warning BV1021", "globalThis.outerWidth", `there is no outerWidth here, so this gives undefined, and ${gone} or stops with an error`, "src/index.ts:6:5"],
    ["warning BV1021", "typeof navigator", `there is no navigator here, so this gives "undefined" and ${gone}`, "src/more.ts:1:13"],
  ]);
  assert.ok(found.every(({ fix }) => fix === "Remove the check and keep the code that the video needs, or pass the value in as a prop."));
});

test("a question that the render answers or reports itself is left to it, and one for another name is not", async () => {
  for (const name of ["window", "self", "matchMedia", "requestAnimationFrame", "cancelAnimationFrame", "innerWidth", "HTMLCanvasElement", "SVGElement", "Element"]) {
    assert.deepEqual(await places(`typeof ${name}; "${name}" in globalThis; globalThis.${name};`), [], name);
  }
  assert.deepEqual(await places('typeof window !== "undefined" && typeof fetch;'), ["1:34"]);
});

test("a project that brings the part itself is not told", async (t) => {
  for (const own of ["globalThis.sessionStorage = make;", "globalThis.sessionStorage ??= make;", 'Object.defineProperty(globalThis, "sessionStorage", { value: make });']) {
    const found = await reports(t, { "src/index.ts": 'import "./own"; if ("sessionStorage" in globalThis) console.log(typeof navigator, globalThis.sessionStorage);\n', "src/own.ts": `const make = () => ({ matches: true });\n${own}\n` });
    assert.deepEqual(found.map(({ feature }) => feature), ["typeof navigator"], own);
  }
});

test("an assignment that a missing name never gets is a question", async () => {
  const { asks, sets } = await browserChecks("a.js", "typeof navigator; globalThis.navigator &&= f; globalThis.fetch &&= f;");
  assert.deepEqual([asks.map(({ name, form }) => [name, form]), sets], [[["navigator", "typeof"], ["fetch", "read"]], []]);
});

test("a source map inside the file does not change the place", async () => {
  const map = Buffer.from(JSON.stringify({ version: 3, sources: ["other.ts"], names: [], mappings: "AAUA" })).toString("base64");
  assert.deepEqual(await places(`\nconst a = typeof screen;\n//# sourceMappingURL=data:application/json;base64,${map}\n`, "a.js"), ["2:11"]);
});
