// The table of the lines that come from packages. A line of the project in it could hide an error.
import assert from "node:assert/strict";
import { symlinkSync } from "node:fs";
import { SourceMap, type SourceMapPayload } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { type BundleOptions, bundle } from "../src/bundle.ts";
import { type PackageLines, packageLines } from "../src/package-lines.ts";
import { engines, project } from "./run-bundle.ts";

type Files = Record<string, string>;
const apiPackage = join(import.meta.dirname, "api-double");
const pkg = (folder: string, files: Files, manifest: object = {}): Files => ({
  [`node_modules/${folder}/package.json`]: JSON.stringify({ name: folder, main: "index.js", ...manifest }),
  ...Object.fromEntries(Object.entries(files).map(([path, code]) => [`node_modules/${folder}/${path}`, code])),
});
const withMap = (code: string, source: string) =>
  `${code}//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify({ version: 3, sources: [source], names: [], mappings: "AAAA;AACA;AACA" })).toString("base64")}\n`;

async function build(root: string, options: Partial<BundleOptions> = {}) {
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage, ...options });
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  const script = Buffer.from(result.files["bundle.js"]).toString();
  const lines = script.split("\n");
  assert.deepEqual(lines.slice(-2), ["//# sourceMappingURL=bundle.js.map", ""]);
  const [, json] = /^bloodVideoDefine\(globalThis, "__bloodVideoLines", \{ value: (.*), configurable: true \}\);$/.exec(lines.at(-4) ?? "") ?? [];
  const table = JSON.parse(json ?? "null") as PackageLines[];
  let end = 0;
  for (const [first, last] of table) {
    assert.ok(first > end && last >= first, "the ranges are sorted and do not overlap");
    end = last;
  }
  assert.ok(end < lines.length - 2);
  const owner = (line: number) => {
    const found = table.find(([first, last]) => first <= line && line <= last);
    return found === undefined ? "project" : found[2];
  };
  return { script, lines, owner, map: Buffer.from(result.files["bundle.js.map"]).toString() };
}

/** Each call of mark("name") must be in a line of that owner, both in the text and for the engine that runs it. */
async function check(root: string, wanted: Record<string, string | null>, options: Partial<BundleOptions> = {}) {
  const built = await build(root, options);
  const seen = new Set<string>();
  for (const [index, line] of built.lines.entries()) {
    for (const [, name = ""] of line.matchAll(/\bmark\("(.*?)"\)/g)) {
      seen.add(name);
      assert.equal(built.owner(index + 1), wanted[name], `${name}: line ${index + 1}: ${line}`);
    }
  }
  assert.deepEqual([...seen].sort(), Object.keys(wanted).sort());
  const before = "globalThis.out = []; globalThis.mark = (name) => { out.push([name, new Error().stack]); return 1; };";
  const calls = JSON.parse(await engines.V8(before, built.script, "JSON.stringify(out)")) as [string, string][];
  assert.ok(calls.length > 0);
  for (const [name, stack] of calls) assert.equal(built.owner(Number(/bundle\.js:(\d+)/.exec(stack)?.[1])), wanted[name], `${name}\n${stack}`);
  return built;
}

const MODULES: Files = {
  "package.json": '{ "name": "mine" }',
  ...pkg("esm", {
    "index.js": `import { shared } from "./shared.js"; import { nested } from "nested";
export const a = () => mark("esm");
export class K { static x = mark("esm");
  async *g() { await mark("esm"); } }
export const text = \`
\${mark("esm")}
// src/index.js
\`;
export default function () { return shared() + nested + mark("esm"); }
`,
    "shared.js": 'export const shared = () =>\n  mark("esm");\nexport * as more from "./more.js";\n',
    "more.js": 'export let q = mark("esm");\nexport const w = ({ a, ...r }) => { using z = null; return r.b ?? a?.b ?? mark("esm"); };\n',
    "node_modules/nested/package.json": '{ "name": "real-name", "main": "index.js" }',
    "node_modules/nested/index.js": 'exports.nested = mark("real-name");\n',
  }, { type: "module" }),
  // require() makes esbuild wrap this ES module and the shared one.
  ...pkg("@scope/wrapped", { "index.js": 'import { shared } from "../../esm/shared.js";\nexport const w = mark("@scope/wrapped");\nexport const f = () => shared() + mark("@scope/wrapped");\n' }, { type: "module" }),
  "src/index.js": `import run, { a, K, text } from "esm"; import { more } from "../node_modules/esm/shared.js"; import * as own from "./own";
[run, a].map((f) => f()); new K().g().next(); more.w({ a: 0 });
mark("project"); own.f(); const p = {}; out.push([text, <b {...p} key="k">{mark("project")}</b>].length && ["project", new Error().stack]);
`,
  "src/own.ts": 'export enum E { A = mark("project") as any }\nexport const f = () => mark("project");\n',
};
const OWNERS = { esm: "esm", "real-name": "real-name", project: "project" };

test("each line of a package is listed with its name, and no line of the project", async (t) => {
  // Without loose files, all is in one bundle.
  const strict = Object.fromEntries(Object.entries(MODULES).map(([path, code]) => [path, path.includes("nested/index") ? `"use strict";\n${code}` : code]));
  const one = await check(project(t, strict), OWNERS);
  assert.doesNotMatch(one.script, /bloodVideoModes/);
});

test("the table is right for both halves of a bundle with loose files", async (t) => {
  const loose = {
    ...MODULES,
    ...pkg("loose", { "index.js": 'exports.a = function () { return mark("loose"); };\nexports.w = require("@scope/wrapped"); exports.j = require("./d.json");\nwith ({}) { exports.z = mark("loose"); }\n', "d.json": '{ "a": 1 }' }),
    "src/index.js": `${MODULES["src/index.js"]}import * as l from "loose"; l.a(); l.w.f(); import { b } from "./b.cjs"; b();\n`,
    "src/b.cjs": 'exports.b = function () { return mark("project"); };\n',
  };
  const two = await check(project(t, loose), { ...OWNERS, loose: "loose", "@scope/wrapped": "@scope/wrapped" });
  assert.match(two.script, /bloodVideoModes/);
});

test("every line with code of a package is covered, and helpers are nobody's", async (t) => {
  const { lines, owner, map } = await build(project(t, { ...MODULES, ...pkg("loose", { "index.js": "var a = 1;\nexports.a = function (b) {\n  if (b) {\n    a++;\n  }\n  return a;\n};\n" }), "src/index.js": `${MODULES["src/index.js"]}import "loose";\n` }));
  const positions = new SourceMap(JSON.parse(map) as SourceMapPayload);
  let covered = 0;
  for (const [index, line] of lines.entries()) {
    const entry = positions.findEntry(index, line.length);
    if (!("originalSource" in entry) || entry.generatedLine !== index) continue;
    const name = /^node_modules\/(?:.*\/node_modules\/)?([^/]+)/.exec(entry.originalSource)?.[1];
    const wanted = entry.originalSource.startsWith("blood-video:") ? null : !name ? "project" : name === "nested" ? "real-name" : name;
    assert.equal(owner(index + 1), wanted, `${index + 1}: ${line}`);
    if (name) covered++;
  }
  assert.ok(covered > 15);
  const helpers = [...lines.entries()].filter(([, line]) => /^\s*var __\w+ = /.test(line));
  assert.ok(helpers.length > 3);
  for (const [index, line] of helpers) assert.equal(owner(index + 1), null, line);
});

test("a source map in a file does not decide who the file belongs to", async (t) => {
  const files: Files = {
    "package.json": "{}",
    ...pkg("lodash", { "lodash.js": 'export const l = mark("lodash");\n' }, { main: "lodash.js" }),
    ...pkg("packed", { "index.js": withMap('export const p = mark("packed");\nexport const q = () => mark("packed");\n', "webpack://packed/./src/a.ts") }),
    ...pkg("escaped", { "index.js": withMap('export const e = mark("escaped");\n', "../../src/index.js") }),
    "src/generated.js": withMap('export const g = mark("project");\n', "../node_modules/lodash/lodash.js"),
    "src/index.js": 'import { l } from "lodash"; import { p, q } from "packed"; import { e } from "escaped"; import { g } from "./generated.js"; out.push([l, p, q(), e, g].length && ["project", new Error().stack]);\n',
  };
  const wanted = { lodash: "lodash", packed: "packed", escaped: "escaped", project: "project" };
  for (const extra of [{}, { "src/loose.cjs": "exports.a = 1;\n", "src/index.js": `${files["src/index.js"]}import "./loose.cjs";\n` }]) {
    const { map } = await check(project(t, { ...files, ...extra }), wanted);
    const { sources } = JSON.parse(map) as SourceMapPayload;
    for (const name of ["node_modules/packed/index.js", "node_modules/escaped/index.js", "src/generated.js"]) assert.ok(sources.includes(name), name);
    assert.ok(!sources.some((name) => name?.startsWith("webpack")));
  }
});

test("what is not sure counts as the project's", (t) => {
  const root = project(t, { "node_modules/a/package.json": '{ "name": "a" }', "node_modules/b/package.json": '{ "name": "b" }' });
  const sources = ["node_modules/a/1.js", "node_modules/a/2.js", "node_modules/b/1.js", "src/index.js", "blood-video:npm/react/index.js"];
  // Each line has the sources of its positions. A step to the next source is "C", one back is "D", three are "G" and "H", and "A" stays.
  const lines = (mappings: string, starts: number[] = []) => packageLines({ version: 3, sources, sourcesContent: [], names: [], mappings } as unknown as SourceMapPayload, starts, (path) => (path.startsWith("blood-video:") ? null : join(root, path)), join(root, "src/index.js"));
  assert.deepEqual(lines("AAAA;AAAA;ACAA;ACAA;ACAA;ACAA"), [[1, 3, "a"], [4, 4, "b"], [6, 6, null]]);
  // An empty line between two lines of one file is that file's. Between two files it is nobody's.
  assert.deepEqual(lines("AAAA;;AAAA;;ACAA"), [[1, 3, "a"], [5, 5, "a"]]);
  // One file of a package, then the project, then the same file again.
  assert.deepEqual(lines("AAAA;;AGAA;;AHAA"), [[1, 1, "a"], [5, 5, "a"]]);
  // A line with two owners.
  assert.deepEqual(lines("ACAA;AAAA,ACAA;AAAA;AAAA,ACAA"), [[1, 1, "a"], [3, 3, "b"]]);
  assert.deepEqual(lines(";;AAAA;;;ACAA", [0, 4]), [[1, 2, null], [3, 3, "a"], [5, 5, null], [6, 6, "a"]]);
});

test("a package that is turned off for one importer only stays empty there, and its source map gives nobody a name", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    ...pkg("lodash", { "index.js": 'mark("lodash");\nexport {};\n' }),
    ...pkg("dep", { "index.js": 'exports.off = Object.keys(require("off")).length;\n' }, { browser: { off: false } }),
    ...pkg("off", { "index.js": withMap('exports.a = mark("off");\n', "../lodash/other.js") }),
    "src/index.js": 'import "lodash"; import { off } from "dep"; import { a } from "off"; if (off !== 0 || a !== 1) throw new Error("wrong file");\n',
  });
  await check(root, { lodash: "lodash", off: "project" });
});

test("a file that a package turns off stays empty, although others have source maps", async (t) => {
  const { script } = await build(
    project(t, {
      "package.json": "{}",
      ...pkg("dep", { "index.js": withMap('import * as off from "./off.js";\nout.push(Object.keys(off.default ?? {}).length);\n', "a.ts"), "off.js": withMap("exports.a = 1;\n", "b.ts") }, { browser: { "./off.js": false } }),
      "src/index.js": 'import "dep";\n',
    }),
  );
  assert.equal(await engines.V8("globalThis.out = [];", script, "JSON.stringify(out)"), "[0]");
});

test("the real place of a file decides, and React is nobody's wherever it is installed", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "tsconfig.json": '{ "compilerOptions": { "paths": { "@dep/*": ["./node_modules/dep/*"], "@own/*": ["./lib/*"] } } }',
    ...pkg("dep", { "index.js": 'export const a = mark("dep");\nimport "scheduler"; import "react-reconciler"; import "./a:b.js";\n', "a:b.js": 'mark("dep");\nexport {};\n', "node_modules/scheduler/package.json": '{ "name": "scheduler" }', "node_modules/scheduler/index.js": 'mark("react");\nexport {};\n' }),
    ...pkg("react", { "copy.js": 'mark("react");\nexport {};\n' }, { version: "19.3.1" }),
    ...pkg("react-reconciler", { "index.js": 'mark("react");\nexport {};\n' }),
    ...pkg("alias", { "index.js": 'mark("real");\nexport {};\n' }, { name: "real" }),
    ...pkg("unnamed", { "index.js": 'mark("unnamed");\nexport {};\n' }, { name: undefined }),
    "node_modules/bare/index.js": 'mark("bare");\nexport {};\n',
    "packages/linked/package.json": '{ "name": "linked", "main": "index.js" }',
    "packages/linked/index.js": 'mark("project");\nexport {};\n',
    "lib/a:b.js": 'mark("project");\nexport {};\n',
    "src/index.js": 'import "@dep/index.js"; import "@own/a:b.js"; import "linked"; import "alias"; import "unnamed"; import "bare"; import "../node_modules/react/copy.js"; import "data:text/javascript,mark(\\"project\\")";\n',
  });
  symlinkSync(join(root, "packages/linked"), join(root, "node_modules/linked"));
  await check(root, { dep: "dep", react: null, real: "real", unnamed: "unnamed", bare: "bare", project: "project" });
});

test("a project that lies in node_modules is still the project", async (t) => {
  const outer = project(t, { "node_modules/video/package.json": '{ "name": "video" }', "node_modules/video/src/index.js": 'import "dep"; mark("project");\n', "node_modules/video/node_modules/dep/index.js": 'mark("dep");\nexport {};\n' });
  await check(join(outer, "node_modules/video"), { project: "project", dep: "dep" });
});

test("a file with a colon in its name keeps its name in positions", async (t) => {
  const { script } = await build(project(t, { "package.json": "{}", "a:b.jsx": 'const p = {};\nout.push(<b {...p} key="k" />);\n', "src/index.js": 'import "../a:b.jsx";\n' }));
  assert.match(script, /bloodVideoKeyedJsx\.positions = \[\["a:b\.jsx",2,10\]\];/);
});

test("the text of a file never changes, also if it speaks of source maps", async (t) => {
  const tricky = `const text = "sourceMappingURL=";
const comment = "//# sourceMappingURL=app.js.map";
const template = \`a
//# sourceMappingURL=\${text}.map
/*# sourceMappingURL=b.map */\`;
const expression = /[#@] sourceMappingURL=(\\S+)/.exec("//@ sourceMappingURL=c.map")[1];
(globalThis.texts ??= []).push(text, comment, template, expression);
`;
  const values = ["sourceMappingURL=", "//# sourceMappingURL=app.js.map", "a\n//# sourceMappingURL=sourceMappingURL=.map\n/*# sourceMappingURL=b.map */", "c.map"];
  const files = {
    "package.json": "{}",
    ...pkg("dep", { "index.js": `${tricky}export {};\n` }),
    ...pkg("mapped", { "index.js": withMap(`${tricky}mark("mapped");\nexport {};\n`, "../dep/index.js") }),
    // Nothing after the last comment, not even a line break.
    ...pkg("block", { "index.js": withMap('mark("block"); export {};\n', "../dep/index.js").replace(/\/\/(#.*)\n$/, "/*$1 */") }),
    "src/index.js": `import "dep"; import "mapped"; import "block";\nglobalThis.texts.push((<p>//# sourceMappingURL=x.map</p>).props.children); mark("project");\n`,
  };
  for (const extra of [{}, { "src/loose.cjs": tricky, "src/index.js": `${files["src/index.js"]}import "./loose.cjs";\n` }]) {
    const { script } = await check(project(t, { ...files, ...extra }), { mapped: "mapped", block: "block", project: "project" });
    const out = JSON.parse(await engines.V8("globalThis.mark = () => {};", script, "JSON.stringify(texts)")) as unknown[];
    const loose = "src/loose.cjs" in extra ? values : [];
    assert.deepEqual(out, [...values, ...values, ...loose, "//# sourceMappingURL=x.map"]);
  }
});

test("the table can be deleted and is not in the way, and a frozen globalThis is an error", async (t) => {
  const { script } = await build(project(t, { "package.json": "{}", "src/index.js": "out.push(1);\n" }));
  for (const run of Object.values(engines)) {
    assert.equal(await run("globalThis.out = [];", script, "[Array.isArray(__bloodVideoLines), Object.keys(globalThis).includes('__bloodVideoLines'), delete globalThis.__bloodVideoLines, typeof __bloodVideoLines].join()"), "true,false,true,undefined");
  }
  const { script: frozen } = await build(project(t, { "package.json": "{}", "src/index.js": "Object.preventExtensions(globalThis);\n" }));
  await assert.rejects(engines.QuickJS("globalThis.out = [];", frozen, "typeof __bloodVideoLines"), /TypeError/);
  const { script: getter } = await build(project(t, { "package.json": "{}", "src/index.js": 'Object.defineProperty(globalThis, "__bloodVideoLines", { get: () => 1 });\n' }));
  for (const run of Object.values(engines)) await assert.rejects(run("globalThis.out = [];", getter, "1"), /TypeError|redefine|configurable/);
});

test("the table is set also if the project has replaced Object.defineProperty, and its function is not called", async (t) => {
  const replaces = "globalThis.ran = 0;\nObject.defineProperty = () => { ran++; };\n";
  // In the second, a loose file gives the bundle its other frame.
  for (const files of [{ "src/index.js": replaces }, { "src/index.js": 'import "./loose.cjs";\n', "src/loose.cjs": replaces }]) {
    const { script } = await build(project(t, { "package.json": "{}", ...files }));
    for (const run of Object.values(engines)) assert.equal(await run("", script, "[Array.isArray(__bloodVideoLines), ran].join()"), "true,0");
  }
});
