import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, symlinkSync } from "node:fs";
import { SourceMap, type SourceMapPayload } from "node:module";
import { join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { createContext, runInContext } from "node:vm";
import * as esbuild from "esbuild";
import { type BundleResult, bundle } from "../src/bundle.ts";
import { makeStrict, type Mode, modeOf } from "../src/strict-mode.ts";
import { BEFORE, moduleGraph, runLater } from "./module-graphs.ts";
import { engines, project } from "./run-bundle.ts";

const apiPackage = join(import.meta.dirname, "api-double");
const modes = resolve(import.meta.dirname, "../../../fixtures/modes");
const read = (name: string) => readFileSync(join(modes, name), "utf8");
const expected = JSON.parse(read("expected.json")) as Record<"loose" | "strict" | "strict through the tsconfig", Record<string, string>>;
const cases = JSON.parse(read("cases.json")) as { name: string; strictTsconfig: boolean; files: Record<string, string>; modes: Record<string, keyof typeof expected> }[];
const checks = read("checks.js").trim();

const strictTsconfig = { "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true } }) };
const TELL_MODE = "(function () { return this === undefined; })() ? 'strict' : 'loose'";

const build = (root: string, entry = "src/index.js") => bundle({ entry: join(root, entry), root, apiPackage });

function script(result: BundleResult): string {
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  return Buffer.from(result.files["bundle.js"]).toString();
}

/** Runs code in Node, in the folder, and gives each line that it prints as JSON. */
function inNode(folder: string, code: string): unknown[] {
  const { stdout } = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", code], { cwd: folder, encoding: "utf8" });
  return stdout.split("\n").filter((line) => line !== "").map((line) => JSON.parse(line) as unknown);
}

function takeOut(values: Record<string, string> | undefined, key: string): string | undefined {
  const value = values?.[key];
  delete values?.[key];
  return value;
}

const secondBuild = /blood-video-modes:first/;

for (const { name, strictTsconfig: isStrict, files, modes } of cases) {
  test(`modes: ${name}`, async (t) => {
    const root = project(t, {
      ...Object.fromEntries(Object.entries(files).map(([path, code]) => [path, code.replaceAll("CHECKS", () => checks)])),
      ...(isStrict && strictTsconfig),
    });
    const wanted = Object.fromEntries(Object.entries(modes).map(([file, mode]) => [file, expected[mode]]));
    const code = script(await build(root));
    for (const [engine, run] of Object.entries(engines)) {
      const results = JSON.parse(await run("globalThis.results = {};", code, "JSON.stringify(results)")) as Record<string, Record<string, string>>;
      for (const [file, mode] of Object.entries(modes)) {
        // Here esbuild gives the same as Remotion. The cases leave it open.
        if (mode === "strict through the tsconfig") assert.equal(takeOut(results[file], "function in a block"), "function");
      }
      assert.deepEqual(results, wanted, engine);
    }
    if (isStrict) return; // Node reads no tsconfig.
    const node = 'globalThis.results = {}; await import("./src/index.js"); await new Promise((done) => setTimeout(done, 100)); console.log(JSON.stringify(results));';
    assert.deepEqual(inNode(root, node), [wanted], "Node");
  });
}

test("the tsconfig counts as TypeScript reads it, and a linked workspace is part of the project", async (t) => {
  const modeFor = async (files: Record<string, string>) => {
    const root = project(t, {
      "package.json": "{}",
      "src/index.js": 'import "linked";\nimport "./own.js";\nexport {};\n',
      "src/own.js": `results.own = ${TELL_MODE};\nexports.a = 1;\n`,
      "packages/linked/package.json": '{ "name": "linked", "main": "index.js" }',
      "packages/linked/index.js": `results.linked = ${TELL_MODE};\nexports.a = 1;\n`,
      "node_modules/.keep": "",
      ...files,
    });
    symlinkSync("../packages/linked", join(root, "node_modules/linked"), "junction");
    return JSON.parse(await engines.V8("globalThis.results = {};", script(await build(root)), "JSON.stringify(results)")) as unknown;
  };
  const strict = { own: "strict", linked: "strict" };
  const loose = { own: "loose", linked: "loose" };
  const options = (compilerOptions: object, more = {}) => JSON.stringify({ compilerOptions, ...more });
  assert.deepEqual(await modeFor({}), loose);
  assert.deepEqual(await modeFor({ "tsconfig.json": options({ strict: true }) }), strict);
  assert.deepEqual(await modeFor({ "tsconfig.json": options({ alwaysStrict: true }) }), strict);
  assert.deepEqual(await modeFor({ "tsconfig.json": options({ strict: true, alwaysStrict: false }) }), loose);
  assert.deepEqual(await modeFor({ "tsconfig.json": options({}, { extends: "./base.json" }), "base.json": options({ strict: true }) }), strict);
});

test("a loose package can require remotion", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "src/index.js": 'import dep from "dep";\nresults.dep = dep;\n',
    "node_modules/dep/package.json": '{ "name": "dep" }',
    "node_modules/dep/index.js": `const { AbsoluteFill } = require("remotion");\nmodule.exports = typeof AbsoluteFill + " " + (${TELL_MODE});\n`,
  });
  const code = script(await build(root));
  assert.match(code, secondBuild);
  for (const run of Object.values(engines)) assert.equal(await run("globalThis.results = {};", code, "results.dep"), "function loose");
});

test("a pattern in a loose package finds CommonJS, JSON and assets, but no ES modules", async (t) => {
  const files = (pattern: string, more = {}) => ({
    "package.json": "{}",
    "src/index.js": 'import dep from "dep";\nresults.dep = dep("a") + dep("b") + dep("c");\n',
    "node_modules/dep/package.json": '{ "name": "dep" }',
    "node_modules/dep/index.js": `const inner = require("./inner.mjs");\nmodule.exports = (name) => ${pattern}.v + " " + (${TELL_MODE}) + inner.end;\n`,
    "node_modules/dep/inner.mjs": 'export const end = ", ";\n',
    "node_modules/dep/parts/a.js": `exports.v = "a " + (${TELL_MODE});\n`,
    "node_modules/dep/parts/b.js": `"use strict";\nexports.v = "b " + (${TELL_MODE});\n`,
    "node_modules/dep/parts/c.js": 'module.exports = require("./c.json");\n',
    "node_modules/dep/parts/c.json": '{ "v": "c" }',
    ...more,
  });
  const code = script(await build(project(t, files('require("./parts/" + name + ".js")'))));
  for (const run of Object.values(engines)) assert.equal(await run("globalThis.results = {};", code, "results.dep"), "a loose loose, b strict loose, c loose, ");

  const module = { "node_modules/dep/parts/d.js": 'export const v = "d";\n' };
  // The column of the path.
  for (const [call, feature, column] of [["require", "require()", 36], ["import", "import()", 35]] as const) {
    const refused = await build(project(t, files(`${call}("./parts/" + name + ".js")`, module)));
    assert.equal(refused.ok, false);
    assert.deepEqual(refused.diagnostics.map(({ code, feature, source }) => ({ code, feature, ...source })), [{ code: "BV1009", feature, file: "node_modules/dep/index.js", line: 2, column }]);
  }
});

test("a loose package that nothing uses is left out, and the sizes are those of the output", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "src/index.js": 'import unused from "unused";\nimport dep from "dep";\nresults.dep = dep;\n',
    "node_modules/unused/package.json": '{ "name": "unused", "sideEffects": false }',
    "node_modules/unused/index.js": "exports.a = 1;\n",
    "node_modules/dep/package.json": '{ "name": "dep" }',
    "node_modules/dep/index.js": 'module.exports = require("./inner.mjs").value;\n',
    "node_modules/dep/inner.mjs": "export const value = 1;\n",
  });
  const result = await build(root);
  const code = script(result);
  assert.match(code, secondBuild);
  assert.ok(result.ok);
  const size = (path: string) => result.inputs.find((input) => input.path === path)?.sizeInOutput;
  assert.equal(size("node_modules/unused/index.js"), 0);
  const [, block] = /\n {2}\/\/ node_modules\/dep\/index\.js\n(.*?\n {2}\}\);\n)/s.exec(code) ?? [];
  assert.equal(size("node_modules/dep/index.js"), block?.length);
});

test("use strict counts only as a directive", () => {
  const mode = (code: string) => modeOf("cjs", code, false);
  for (const code of ['"use strict"', "#!/usr/bin/env node\n'use strict';", '/* a */ // b\n"use other"; "use strict";']) assert.equal(mode(code), "says-strict", code);
  for (const code of ["", '// "use strict"\nf();', 'f(); "use strict";', '("use strict");', '"use  strict";', "`use strict`;"]) assert.equal(mode(code), "loose", code);
  assert.equal(modeOf("esm", "", false), "strict");
  assert.equal(modeOf(undefined, "", true), "strict");
});

async function thrownAt(result: BundleResult): Promise<string[]> {
  const context = createContext({ fails: {} });
  runInContext(script(result), context, { filename: "bundle.js" });
  assert.ok(result.ok);
  const map = new SourceMap(JSON.parse(Buffer.from(result.files["bundle.js.map"]).toString()) as SourceMapPayload);
  return Object.entries(context["fails"] as Record<string, () => void>).map(([name, fail]) => {
    let stack = "";
    try {
      fail();
    } catch (error) {
      stack = (error as Error).stack ?? "";
    }
    const [, line, column] = /bundle\.js:(\d+):(\d+)/.exec(stack.slice(stack.indexOf("    at "))) ?? [];
    const origin = map.findEntry(Number(line) - 1, Number(column) - 1);
    assert.ok("originalSource" in origin, stack);
    return `${name}: ${origin.originalSource}:${origin.originalLine + 1}:${origin.originalColumn + 1}`;
  });
}

// The error is on line 3, column 9.
const throwing = (name: string) => `// ${name}\nfails[${JSON.stringify(name)}] = () => {\n  throw new Error("x");\n};\n`;

test("an error in a strict ES module and in a loose package has its position", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "src/index.js": `import "loose";\nimport "./module.ts";\nexport {};\n`,
    "src/module.ts": `${throwing("strict")}export {};\n`,
    "node_modules/loose/package.json": '{ "name": "loose" }',
    "node_modules/loose/index.js": `${throwing("loose")}exports.a = 1;\n`,
  });
  const result = await build(root);
  assert.deepEqual((await thrownAt(result)).sort(), ["loose: node_modules/loose/index.js:3:9", "strict: src/module.ts:3:9"]);
});

test("an error in an ES module that a loose package requires has its position", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "src/index.js": 'import "loose";\nimport "./last.js";\nexport {};\n',
    "src/last.js": `${throwing("last")}export {};\n`,
    "node_modules/loose/package.json": '{ "name": "loose" }',
    "node_modules/loose/index.js": `${throwing("loose")}require("./required.mjs");\n`,
    "node_modules/loose/required.mjs": `${throwing("required")}export const a = 1;\n`,
  });
  const result = await build(root);
  assert.match(script(result), secondBuild);
  assert.deepEqual((await thrownAt(result)).sort(), ["last: src/last.js:3:9", "loose: node_modules/loose/index.js:3:9", "required: node_modules/loose/required.mjs:3:9"]);
});

interface NodeLog {
  log: string[];
  failed: string | null;
}

/** What each file logs in Node, project by project. */
function nodeLogs(entries: string[]): NodeLog[] {
  const code = (paths: string[]) => `import { writeSync } from "node:fs";
    ${BEFORE}
    const runLater = ${runLater.toString()};
    for (const path of ${JSON.stringify(paths)}) {
      log.length = later.length = 0;
      let failed = null;
      try { await import(path); } catch (error) { failed = error.code ?? error.message; }
      if (failed === null) await runLater(log, later);
      writeSync(1, JSON.stringify({ log, failed }) + "\\n");
    }`;
  const found: NodeLog[] = [];
  while (found.length < entries.length) {
    found.push(...(inNode(import.meta.dirname, code(entries.slice(found.length))) as NodeLog[]));
    // Some circles through require() crash Node 22.24.
    if (found.length < entries.length) found.push({ log: [], failed: "crash" });
  }
  return found;
}

/** What each file logs, in Node, in esbuild's output without our changes, and in our bundle. */
async function logs(t: TestContext, graphs: Record<string, string>[], entry: string) {
  const roots = graphs.map((files) => project(t, files));
  const node = nodeLogs(roots.map((root) => join(root, entry)));
  const inEngine = async (bundled: string) => {
    const context = createContext({});
    runInContext(BEFORE, context);
    runInContext(bundled, context, { filename: "bundle.js" });
    const { log, later, wrong } = context as unknown as { log: string[]; later: (() => unknown)[]; wrong: string[] };
    await runLater(log, later);
    return { log: [...log], wrong: [...wrong] };
  };
  const found = [];
  for (const [index, root] of roots.entries()) {
    const plain = await esbuild.build({ entryPoints: [join(root, entry)], bundle: true, write: false, format: "iife", target: "es2023", tsconfigRaw: {}, logLevel: "silent" });
    const bundled = script(await build(root, entry));
    found.push({ node: node[index], plain: await inEngine(plain.outputFiles[0]?.text ?? ""), ours: await inEngine(bundled), bundled });
  }
  return found;
}

test("files run in the same order as in Node, also in circles and when CommonJS requires an ES module", async (t) => {
  const pkg = { "package.json": "{}", "node_modules/dep/package.json": '{ "name": "dep" }' };
  const wanted = [
    // An ES module that a loose package requires runs at that point, not before, and only once.
    {
      files: {
        ...pkg,
        "src/index.mjs": 'import "./first.mjs";\nimport "dep";\nimport "dep/inner.mjs";\nlog.push("index");\n',
        "src/first.mjs": 'log.push("first");\n',
        "node_modules/dep/index.js": 'log.push("dep starts");\nconst { value } = require("./inner.mjs");\nlog.push("dep ends " + value);\n',
        "node_modules/dep/inner.mjs": 'log.push("inner");\nexport const value = 1;\n',
      },
      log: ["first", "dep starts", "inner", "dep ends 1", "index"],
    },
    // A circle of CommonJS files, one of them loose: the second sees what the first has so far.
    {
      files: {
        ...pkg,
        "src/index.mjs": 'import a from "dep";\nlog.push("index " + a.early + a.late);\n',
        "node_modules/dep/index.js": 'exports.early = 1;\nconst b = require("./b.js");\nexports.late = b.seen;\n',
        "node_modules/dep/b.js": '"use strict";\nconst a = require("./index.js");\nlog.push("b " + a.early + a.late);\nrequire("./c.mjs");\nexports.seen = 2;\n',
        "node_modules/dep/c.mjs": 'log.push("c");\nexport {};\n',
      },
      log: ["b 1undefined", "c", "index 12"],
    },
    // An ES module and a loose package in a circle. esbuild puts the package first by itself.
    {
      files: {
        ...pkg,
        "src/index.mjs": 'import { f } from "./circle.mjs";\nlog.push("index " + f());\n',
        "src/circle.mjs": 'import dep from "dep";\nlog.push("circle " + dep.a);\nexport function f() { return dep.f(); }\n',
        "node_modules/dep/index.js": 'exports.a = 1;\nlog.push("dep");\nlet circle;\nexports.f = () => { circle ??= require("../../src/circle.mjs"); return typeof circle.f; };\n',
      },
      log: ["dep", "circle 1", "index function"],
    },
    // The same, and the package finds the other file through a pattern.
    {
      files: {
        ...pkg,
        "src/index.mjs": 'import circle from "./parts/circle.js";\nlog.push("index " + circle.f());\n',
        "src/parts/circle.js": '"use strict";\nconst dep = require("../../loose.cjs");\nlog.push("circle");\nexports.f = () => dep.f("circle");\n',
        "loose.cjs": 'log.push("loose");\nexports.f = (name) => typeof require("./src/parts/" + name + ".js").f;\n',
      },
      log: ["loose", "circle", "index function"],
    },
    // import() gives the exports and nothing else, from both kinds of files.
    {
      files: {
        ...pkg,
        "src/index.mjs": 'import dep from "dep";\nlater.push(() => import("dep/inner.mjs").then((found) => { log.push("index " + Object.keys(found)); }), dep.load);\n',
        "node_modules/dep/index.js": 'exports.load = () => import("./inner.mjs").then((found) => { log.push("dep " + Object.keys(found) + found.default); });\n',
        "node_modules/dep/inner.mjs": 'log.push("inner");\nexport const value = 1;\n',
      },
      log: ["inner", "index value", "dep valueundefined"],
    },
    // A file that nothing needs until later does not run before.
    {
      files: {
        ...pkg,
        "src/index.mjs": 'import dep from "dep";\nlog.push("index");\nlater.push(() => dep.load());\n',
        "node_modules/dep/index.js": 'log.push("dep");\nexports.load = () => { log.push("load " + require("./lazy.mjs").value); };\n',
        "node_modules/dep/lazy.mjs": 'log.push("lazy");\nexport const value = 3;\n',
      },
      log: ["dep", "index", "lazy", "load 3"],
    },
  ];
  const found = await logs(t, wanted.map(({ files }) => files), "src/index.mjs");
  for (const [index, { node, plain, ours, bundled }] of found.entries()) {
    const { log } = wanted[index] ?? {};
    assert.deepEqual([node, plain.log, ours.log], [{ log, failed: null }, log, log]);
    assert.match(bundled, secondBuild);
  }
});

test("random projects run in the same order as in Node and in esbuild's own output, each file in its mode", async (t) => {
  // MODULE_GRAPHS=5000-5999 runs these seeds.
  const [first = 1, end = 60] = process.env["MODULE_GRAPHS"]?.split("-").map(Number) ?? [];
  const count = end - first + 1;
  // Node refuses some circles through require().
  const isRefused = ({ log, failed }: NodeLog) => failed === "crash" || [failed, ...log].some((line) => line?.endsWith("ERR_REQUIRE_CYCLE_MODULE"));
  const seeds = Array.from({ length: count }, (_, index) => first + index);
  const found = await logs(t, seeds.map(moduleGraph), "src/0.mjs");
  for (const [index, { node, plain, ours }] of found.entries()) {
    const seed = `seed ${seeds[index]}`;
    assert.deepEqual(ours, { log: plain.log, wrong: [] }, seed);
    assert.ok(node);
    if (!isRefused(node)) assert.deepEqual({ log: ours.log, failed: null }, node, seed);
  }
  const second = found.filter(({ bundled }) => secondBuild.test(bundled)).length;
  const refused = found.filter(({ node }) => node && isRefused(node)).length;
  t.diagnostic(`${count} projects, ${second} with a second build, ${refused} refused by Node`);
  assert.ok(second > count / 10 && second < count && refused < count / 10);
});

test("code that is not valid in its mode is an error with its position", async (t) => {
  const errorFor = async (files: Record<string, string>) => {
    const result = await build(project(t, { "package.json": "{}", "src/index.js": 'import "./file.js";\nexport {};\n', ...files }));
    assert.equal(result.ok, false);
    return result.diagnostics.map(({ code, source }) => ({ code, ...source }));
  };
  const at = (line: number, column: number) => [{ code: "BV1017", file: "src/file.js", line, column }];
  const loose = { "src/file.js": "exports.a = 1;\nwith (exports) exports.b = a;\n" };
  assert.deepEqual(await errorFor({ ...loose, ...strictTsconfig }), at(2, 1));
  assert.ok((await build(project(t, { "package.json": "{}", "src/index.js": 'import "./file.js";\n', ...loose }))).ok, "without the setting it is valid");
  // esbuild does not notice this one.
  assert.deepEqual(await errorFor({ "src/file.js": "export {};\nresults.f = function (a, a) {};\n" }), at(2, 26));
});

test("styles keep their order and names when a loose package requires them", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "src/index.js": 'import "./first.css";\nimport dep from "dep";\nimport one from "./one.module.css";\nimport two from "./two.module.css";\nimport "./last.css";\nresults.names = [dep.a, one.a, two.a];\n',
    "src/first.css": ".first { top: 0 }\n",
    "src/last.css": ".last { top: 0 }\n",
    "src/one.module.css": ".a { top: 1px }\n",
    "src/two.module.css": ".a { top: 2px }\n",
    "node_modules/dep/package.json": '{ "name": "dep" }',
    "node_modules/dep/index.js": 'require("./plain.css");\nrequire("./inner.mjs");\nmodule.exports = require("./dep.module.css");\n',
    "node_modules/dep/inner.mjs": "export {};\n",
    "node_modules/dep/plain.css": ".plain { top: 0 }\n",
    "node_modules/dep/dep.module.css": ".a { top: 3px }\n",
  });
  const result = await build(root);
  const code = script(result);
  assert.match(code, secondBuild);
  assert.ok(result.ok);
  const css = Buffer.from(result.files["styles.css"]).toString();
  const names = JSON.parse(await engines.V8("globalThis.results = {};", code, "JSON.stringify(results.names)")) as string[];
  assert.equal(new Set(names).size, 3);
  const rules = [...css.matchAll(/\.(\w+) \{\s*top: (\w+)/g)].map(([, name, top]) => [name, top]);
  assert.deepEqual(rules, [["first", "0"], ["plain", "0"], [names[0], "3px"], [names[1], "1px"], [names[2], "2px"], ["last", "0"]]);
});

test("output of esbuild in another form is refused", () => {
  const input = { bytes: 1, imports: [] };
  const inputs = { "a.js": input, "b.mjs": input };
  const kinds = new Map<string, Mode>([["a.js", "loose"], ["b.mjs", "strict"]]);
  const lines = ["// banner", "(() => {", "  // a.js", "  var require_a = __commonJS({", '    "a.js"() {', "    }", "  });", "  // b.mjs", "  require_a();", "})();", "/*! Licence */", ""];
  const change = (from: string, to: string) => makeStrict(lines.join("\n").replace(from, () => to), inputs, kinds);
  assert.deepEqual(String(change("", "")).split("\n"), lines.with(7, '  (() => { "use strict"; // b.mjs').with(9, "})();})();"));
  // Another build may help here.
  assert.deepEqual(makeStrict(lines.join("\n"), { ...inputs, "a.js": { bytes: 1, imports: [{ path: "b.mjs", kind: "require-call" }] } }, kinds), { pattern: null });
  assert.deepEqual(change("var require_a = __commonJS({", "var a = 1;"), { pattern: null });
  for (const [from, to] of [
    ["(() => {", '"use strict";\n(() => {'],
    ["})();", "}).call();"],
    ["/*! Licence */", "more();"],
    ["  // a.js\n", ""],
    ["  // a.js", "  // a.js\n  var require_x = __commonJS({\n  });\n  // a.js"],
    ["  // b.mjs\n  require_a();\n", ""],
  ] as [string, string][]) {
    assert.throws(() => change(from, to), /does not have the form that the bundler expects: .* Use the esbuild version in package-lock\.json\./, JSON.stringify([from, to]));
  }
});
