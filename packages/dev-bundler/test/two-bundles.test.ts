// Loose files and all others are bundled apart. Nothing that a project can see may tell that.
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync } from "node:fs";
import { SourceMap, type SourceMapPayload, type SourceMapping } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import * as esbuild from "esbuild";
import { type BundleResult, bundle } from "../src/bundle.ts";
import { joinMaps, sourcePath } from "../src/source-map.ts";
import { Sides } from "../src/strict-mode.ts";
import { engines, project } from "./run-bundle.ts";

type Files = Record<string, string>;
const apiPackage = join(import.meta.dirname, "api-double");
const build = (root: string, entry = "src/index.js") => bundle({ entry: join(root, entry), root, apiPackage });
const text = (contents: Uint8Array | undefined) => Buffer.from(contents ?? []).toString();
const BEFORE = "globalThis.out = [];";
const LOOSE = "(function () { return this !== undefined; })()";

function succeeded(result: BundleResult): Extract<BundleResult, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  return result;
}
const pkg = (name: string, files: Files, manifest = {}): Files => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({ name, main: "index.js", ...manifest }),
  ...Object.fromEntries(Object.entries(files).map(([path, code]) => [`node_modules/${name}/${path}`, code])),
});

/** What the project puts into `out`, which must be the same in both engines and in esbuild's own output. */
async function outOf(root: string, plugins: esbuild.Plugin[] = []): Promise<unknown[]> {
  const result = succeeded(await build(root));
  const script = text(result.files["bundle.js"]);
  assert.match(script, /\bbloodVideoModes\b/, "the project must have loose files");
  const plain = await esbuild.build({ entryPoints: [join(root, "src/index.js")], outdir: root, bundle: true, write: false, format: "iife", target: "es2023", tsconfigRaw: {}, logLevel: "silent", loader: { ".js": "jsx" }, jsx: "automatic", plugins });
  const wanted = await engines.V8(BEFORE, text(plain.outputFiles.find(({ path }) => path.endsWith(".js"))?.contents), "JSON.stringify(out)");
  for (const [name, run] of Object.entries(engines)) assert.equal(await run(BEFORE, script, "JSON.stringify(out)"), wanted, name);
  return JSON.parse(wanted) as unknown[];
}

test("each file runs once and is one object, also if both sides use it", async (t) => {
  const runs = (name: string) => `out.push(${JSON.stringify(name)});\n`;
  const root = project(t, {
    "package.json": "{}",
    ...pkg("loose", {
      "index.js": `${runs("loose")}exports.own = [require("shared"), require("shared-strict"), require("shared-loose"), require("shared-esm").object, require("./data.json"), require("./a.module.css"), require("react"), require("react").useState, require("linked").object, require("linked")];\n`,
      "data.json": '{ "a": 1 }',
      "a.module.css": ".a { top: 0 }",
    }),
    ...pkg("shared", { "index.js": `"use strict";\n${runs("shared")}module.exports = {};\n` }),
    ...pkg("shared-strict", { "index.js": `"use strict";\n${runs("shared-strict")}exports.a = require("shared");\n` }),
    ...pkg("shared-loose", { "index.js": `${runs("shared-loose")}module.exports = {};\n` }),
    ...pkg("shared-esm", { "index.js": `${runs("shared-esm")}export const object = {};\n` }),
    "packages/linked/package.json": '{ "name": "linked", "main": "index.js" }',
    "packages/linked/index.js": `${runs("linked")}exports.object = {};\n`,
    "src/index.js": `
      import shared from "shared"; import strict from "shared-strict"; import loose from "shared-loose"; import { object } from "shared-esm";
      import data from "../node_modules/loose/data.json"; import css from "../node_modules/loose/a.module.css"; import React, { useState } from "react";
      import linked from "linked"; import byPath from "../packages/linked/index.js"; import { own } from "loose";
      ${runs("index")}
      const mine = [shared, strict, loose, object, data, css, React, useState, linked.object, byPath];
      out.push(mine.map((one, index) => one === own[index]), strict.a === shared, linked === byPath);
    `,
    ...pkg("react", { "index.js": '"use strict";\nexports.useState = () => {};\n' }, { version: "19.3.1" }),
  });
  symlinkSync("../packages/linked", join(root, "node_modules/linked"), "junction");
  const out = await outOf(root);
  assert.deepEqual(out.slice(-3), [Array(10).fill(true), true, true]);
  assert.deepEqual(out.slice(0, -3).sort(), ["index", "linked", "loose", "shared", "shared-esm", "shared-loose", "shared-strict"]);
});

const STRICT = '"use strict";\n';
const asks = 'out.push(["off", Object.keys(require("dep")), Object.keys(require("dep/more.js")), require("dep").a === undefined]);\n';
const OFF: Files = {
  loose: asks,
  strict: STRICT + asks,
  "an ES module": 'import * as all from "dep";\nimport one, { a } from "dep";\nimport more from "dep/more.js";\nout.push(["off", Object.keys(one), Object.keys(more), a === undefined && all.b === undefined]);\n',
};
const DEP: Record<string, Files> = {
  loose: { "index.js": 'out.push("dep runs");\nexports.a = 1;\nexports.b = 2;\n', "more.js": "exports.more = 1;\n" },
  strict: { "index.js": `${STRICT}out.push("dep runs");\nexports.a = 1;\nexports.b = 2;\n`, "more.js": `${STRICT}exports.more = 1;\n` },
  "an ES module": { "index.js": 'out.push("dep runs");\nexport const a = 1;\nexport const b = 2;\n', "more.js": "export const more = 1;\n" },
};
for (const [offKind, offCode] of Object.entries(OFF)) {
  for (const [depKind, depFiles] of Object.entries(DEP)) {
    test(`a package turned off for browsers is empty for the one that does it, and real for others: off is ${offKind}, dep is ${depKind}`, async (t) => {
      for (const order of [["off", "dep", "loose", "strict"], ["strict", "loose", "dep", "off"]]) {
        const user = "exports.sees = (a) => [a === require(\"dep\").a, require(\"dep\").b, require(\"dep/more.js\").more];\n";
        const files = {
          "package.json": "{}",
          "src/index.js": `${order.map((one) => `import * as ${one} from "${one}";\n`).join("")}out.push(["project", dep.a, loose.sees(dep.a), strict.sees(dep.a)]);\n`,
          ...pkg("off", { "index.js": offCode }, { browser: { dep: false, "dep/more.js": false } }),
          ...pkg("dep", depFiles),
          ...pkg("loose", { "index.js": user }),
          ...pkg("strict", { "index.js": STRICT + user }),
        };
        const out = await outOf(project(t, files));
        assert.deepEqual(out.filter((one) => one === "dep runs"), ["dep runs"]);
        assert.deepEqual(out.filter((one) => one !== "dep runs"), [["off", [], [], true], ["project", 1, [true, 2, 1], [true, 2, 1]]]);
      }
    });
  }
}

test("a file that several packages turn off for browsers is one empty object for all of them, and each file has its own", async (t) => {
  const browser = { dep: false, "dep/more.js": false };
  const files = {
    "package.json": "{}",
    ...pkg("loose", { "index.js": 'module.exports = require("dep");\n', "more.js": 'module.exports = require("dep/more.js");\n' }, { browser }),
    ...pkg("strict", { "index.js": `${STRICT}module.exports = require("dep");\n` }, { browser }),
    ...pkg("module", { "index.js": 'import dep from "dep";\nimport more from "dep/more.js";\nexport { more };\nexport default dep;\n' }, { browser }),
    ...pkg("dep", { "index.js": "exports.a = 1;\n", "more.js": "exports.b = 1;\n" }),
  };
  for (const order of [["loose", "strict", "module"], ["module", "strict", "loose"], ["strict", "module", "loose"]]) {
    const start = `${order.map((one) => `import ${one === "module" ? "esm" : one} from "${one}";\n`).join("")}import { more } from "module";\nimport looseMore from "loose/more.js";\nloose.mark = 1;\nout.push(loose === strict, loose === esm, esm.mark, more === looseMore, more === loose, Object.keys(more));\n`;
    assert.deepEqual(await outOf(project(t, { ...files, "src/index.js": start })), [true, true, 1, true, false, []], order.join());
  }
});

test("a circle over the border in the middle of a start gives what there is so far", async (t) => {
  const files = {
    "package.json": "{}",
    "src/index.js": 'import a from "loose";\nimport { late } from "../node_modules/loose/module.js";\nimport s from "strict";\nout.push(["index", a.early, a.late, late(), s.done]);\n',
    ...pkg("loose", {
      "index.js": 'exports.early = 1;\nout.push("loose starts");\nconst m = require("./module.js");\nout.push(["loose", typeof m.late, m.value]);\nexports.late = 2;\n',
      "module.js": 'import a from "./index.js";\nout.push(["module", a.early, a.late]);\nexport const late = () => a.late;\nexport const value = 3;\n',
    }),
    ...pkg("strict", {
      "index.js": '"use strict";\nexports.half = 1;\nout.push("strict starts");\nconst back = require("./loose.js");\nout.push(["strict", back.saw, back.again().done]);\nexports.done = true;\nout.push(["strict", back.again().done]);\n',
      "loose.js": 'const s = require("./index.js");\nexports.saw = [s.half, s.done];\nexports.again = () => require("./index.js");\n',
    }),
  };
  assert.deepEqual(await outOf(project(t, files)), [
    "loose starts",
    ["module", 1, null],
    ["loose", "function", 3],
    "strict starts",
    ["strict", [1, null], null],
    ["strict", true],
    ["index", 1, 2, 2, true],
  ]);
});

test("a file that throws while it starts throws in the same way on both sides", async (t) => {
  const throws = (name: string) => `out.push(${JSON.stringify(name)});\nif (out.length < 9) throw new Error(${JSON.stringify(name)});\n`;
  const files = {
    "package.json": "{}",
    "src/index.js": 'import { load } from "loose";\nfor (const name of ["loose", "strict", "module", "loose", "strict", "module"]) try { out.push(Object.keys(load[name]())); } catch (error) { out.push("failed " + error.message); }\n',
    ...pkg("loose", {
      "index.js": 'exports.load = { loose: () => require("./loose.js"), strict: () => require("./strict.js"), module: () => require("./module.mjs") };\n',
      "loose.js": `${throws("a")}exports.a = 1;\n`,
      "strict.js": `"use strict";\n${throws("b")}exports.b = 1;\n`,
      "module.mjs": `${throws("c")}export const c = 1;\n`,
    }),
  };
  const out = await outOf(project(t, files));
  assert.deepEqual(out.slice(0, 6), ["a", "failed a", "b", "failed b", "c", "failed c"]);
});

test("a loose file sees an export that changes later", async (t) => {
  const files = {
    "package.json": "{}",
    "src/index.js": 'import { read } from "loose";\nimport { add, count } from "../node_modules/loose/count.mjs";\nout.push(read()); add(); out.push(read(), count);\nimport("loose").then((found) => out.push(Object.keys(found)));\n',
    ...pkg("loose", {
      "index.js": 'const live = require("./count.mjs");\nconst { add } = live;\nexports.read = () => { add(); return [live.count, live.default, require("./count.mjs").count]; };\n',
      "count.mjs": "export let count = 0;\nexport const add = () => { count++; };\nexport default function named() {}\n",
    }),
  };
  assert.deepEqual((await outOf(project(t, files))).slice(0, 3), [[1, null, 1], [3, null, 3], 3]);
});

test("the default of a loose file is as without the border, from every kind of ES module", async (t) => {
  const look = (name: string, from: string) => `import plain, { a as plainA } from "${from}plain.js";\nimport marked, { a as markedA } from "${from}marked.js";\nimport * as all from "${from}marked.js";\nout.push(["${name}", plain, plainA, marked, markedA, Object.keys(all).sort()]);\n`;
  const files = {
    "package.json": "{}",
    "src/index.js": `import "./a.mjs";\nimport "typed";\n${look("index", "loose/")}`,
    "src/a.mjs": look("mjs", "loose/"),
    ...pkg("typed", { "index.js": look("typed", "loose/") }, { type: "module" }),
    ...pkg("loose", {
      "plain.js": 'exports.a = 1;\nexports.default = "own default";\n',
      "marked.js": 'Object.defineProperty(exports, "__esModule", { value: true });\nexports.a = 2;\nexports.default = "own default";\n',
    }),
  };
  const plain = { a: 1, default: "own default" };
  const marked = { a: 2, default: "own default" };
  assert.deepEqual(await outOf(project(t, files)), [
    ["mjs", plain, 1, marked, 2, ["a", "default"]],
    ["typed", plain, 1, marked, 2, ["a", "default"]],
    ["index", plain, 1, "own default", 2, ["a", "default"]],
  ]);
});

test("the same code is left out as in one bundle, and no side effect is lost or runs twice", async (t) => {
  const files = {
    "package.json": "{}",
    "src/index.js": 'import "loose";\nimport { used } from "pure";\nimport { nothing } from "pure/unused.js";\nimport "pure/only-effects.js";\nimport "effects";\nout.push(used);\n',
    ...pkg("loose", { "index.js": 'out.push("loose");\nif (process.env.NODE_ENV !== "production") require("./development.js");\nrequire("pure/unused.js").nothing;\n', "development.js": 'out.push("development");\n' }),
    ...pkg("pure", { "index.js": 'export * from "./used.js";\nexport * from "./dropped.js";\n', "used.js": 'export const used = "used";\nexport const other = "OTHER";\n', "dropped.js": 'out.push("dropped");\nexport const dropped = 1;\n', "unused.js": 'out.push("required, so not dropped");\nexport const nothing = 1;\n', "only-effects.js": 'out.push("only effects");\n' }, { sideEffects: false }),
    ...pkg("effects", { "index.js": 'out.push("effects");\nexports.a = 1;\n' }),
  };
  const root = project(t, files);
  const define: esbuild.Plugin = { name: "production", setup: (one) => void (one.initialOptions.define = { "process.env.NODE_ENV": '"production"' }) };
  assert.deepEqual(await outOf(root, [define]), ["loose", "required, so not dropped", "effects", "used"]);
  const { inputs, files: written } = succeeded(await build(root));
  const used = inputs.filter(({ path, sizeInOutput }) => sizeInOutput > 0 && !path.startsWith("blood-video:")).map(({ path }) => path);
  assert.deepEqual(used, ["node_modules/effects/index.js", "node_modules/loose/index.js", "node_modules/pure/unused.js", "node_modules/pure/used.js", "src/index.js"]);
  assert.doesNotMatch(text(written["bundle.js"]), /OTHER/);
});

test("stylesheets keep their order and names, also if many have the same file name", async (t) => {
  const css = (name: string) => `.${name} { top: 0 }\n`;
  const files = {
    "package.json": "{}",
    "src/index.js": 'import "./first.css";\nimport dep from "loose";\nimport a from "./a/s.module.css";\nimport b from "./b/s.module.css";\nimport "./last.css";\nout.push([...dep, a.a, b.a]);\n',
    "src/first.css": css("first"),
    "src/last.css": css("last"),
    "src/a/s.module.css": ".a { top: 1px }\n",
    "src/b/s.module.css": ".a { top: 2px }\n",
    ...pkg("loose", {
      "index.js": 'require("./plain.css");\nconst inner = require("./inner.js");\nrequire("./module.mjs");\nmodule.exports = [require("./s.module.css").a, inner];\n',
      "inner.js": 'require("./inner.css");\nmodule.exports = require("./deep/s.module.css").a;\n',
      "module.mjs": "export {};\n",
      "plain.css": css("plain"),
      "inner.css": css("inner"),
      "s.module.css": ".a { top: 3px }\n",
      "deep/s.module.css": ".a { top: 4px }\n",
    }),
  };
  const root = project(t, files);
  const [names] = (await outOf(root)) as [string[]];
  const rules = [...text(succeeded(await build(root)).files["styles.css"]).matchAll(/\.(\w+) \{\s*top: (\w+)/g)].map(([, name, top]) => [name, top]);
  assert.deepEqual(rules, [["first", "0"], ["plain", "0"], ["inner", "0"], [names[1], "4px"], [names[0], "3px"], [names[2], "1px"], [names[3], "2px"], ["last", "0"]]);
});

test("text that looks like esbuild's output changes nothing", async (t) => {
  const files = {
    "package.json": "{}",
    "src/index.js": 'import loose from "loose";\nimport "./require(\\"x\\") in nope.mjs";\nimport a from "loose/a.js";\nimport { a as inner } from "../node_modules/loose/init_a.mjs";\nout.push(`\n  // src/index.js\n`, `\n  // node_modules/loose/index.js\n  });\n})();\n`, loose, a.a(), inner);\n',
    'src/require("x") in nope.mjs': `out.push(${LOOSE});\nexport {};\n`,
    ...pkg("loose", {
      "index.js": `/*! Licence\n  // src/index.js\n*/\nconst find = (name) => require("./" + name + ".js");\nmodule.exports = [\`\n  // src/index.js\n  // node_modules/loose/index.js\n  });\n\`, ${LOOSE}, find("a").a(), require("./init_a.mjs").a];\n`,
      "a.js": "exports.a = function a() { return a.name; };\n",
      "init_a.mjs": `export const a = ${LOOSE};\n`,
    }),
  };
  const script = text(succeeded(await build(project(t, files))).files["bundle.js"]);
  for (const run of Object.values(engines)) assert.deepEqual(JSON.parse(await run(BEFORE, script, "JSON.stringify(out)")), [false, "\n  // src/index.js\n", "\n  // node_modules/loose/index.js\n  });\n})();\n", ["\n  // src/index.js\n  // node_modules/loose/index.js\n  });\n", true, "a", false], "a", false]);
});

test("a data: URL works from a loose file", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "src/index.js": 'import value from "loose";\nout.push(value);\n',
    ...pkg("loose", { "index.js": 'module.exports = [require("data:text/javascript,export const v = 1").v, require("data:application/json,{}")];\n' }),
  });
  assert.deepEqual(await outOf(root), [[1, {}]]);
});

test("an import with attributes works from a loose file", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "src/index.js": 'import value from "loose";\nvalue.then((found) => out.push(found.default));\n',
    ...pkg("loose", { "index.js": 'module.exports = import("./a.json", { with: { type: "json" } });\n', "a.json": '{ "a": 1 }' }),
  });
  assert.deepEqual(await outOf(root), [{ a: 1 }]);
});

test("import conditions and files turned off for browsers are those of the loose file", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "src/index.js": 'import value from "loose";\nimport both from "both";\nout.push(value.off, value.both, both);\nvalue.later().then((found) => out.push(found.default));\n',
    ...pkg("loose", { "index.js": 'exports.off = require("./off.js");\nexports.both = require("both");\nexports.later = () => import("both");\n', "off.js": 'out.push("not for browsers");\n' }, { browser: { "./off.js": false } }),
    ...pkg("both", { "import.mjs": 'export default "import";\n', "require.js": '"use strict";\nmodule.exports = "require";\n' }, { exports: { import: "./import.mjs", require: "./require.js" } }),
  });
  assert.deepEqual(await outOf(root), [{}, "require", "import", "import"]);
});

/** Each `mark("…")` in the script must lead to the same text in the file with that name. */
function checkMarks(result: Extract<BundleResult, { ok: true }>, files: Files): string[] {
  const map = new SourceMap(JSON.parse(text(result.files["bundle.js.map"])) as SourceMapPayload);
  const found: string[] = [];
  for (const [line, code] of text(result.files["bundle.js"]).split("\n").entries()) {
    for (const { index, 0: mark, 1: name = "" } of code.matchAll(/\bmark\("([^"]+)"/g)) {
      const origin = map.findEntry(line, index);
      assert.ok("originalSource" in origin, code);
      assert.equal(origin.originalSource, name.split("#")[0]);
      assert.ok(files[origin.originalSource]?.split("\n")[origin.originalLine]?.slice(origin.originalColumn).startsWith(mark), code);
      found.push(name);
    }
  }
  return found.sort();
}

test("the joined source map is right in every kind of file and at the border", async (t) => {
  const marks = (path: string, end = "") => `/* é🎬 */ mark(${JSON.stringify(`${path}#first`)});\nconst value = 1;\n\n    mark(${JSON.stringify(`${path}#last`)});${end}`;
  const paths = ["src/index.tsx", "src/a.mjs", "src/b.js", "src/c.ts", "node_modules/loose/index.js", "node_modules/loose/jsx.js", "node_modules/loose/strict.js", "node_modules/loose/module.mjs", "node_modules/zero/index.js"];
  const files: Files = {
    "package.json": "{}",
    ...pkg("loose", {}),
    ...pkg("zero", {}),
    // The first file of the strict bundle and the last one of the loose bundle have no line break at their ends.
    "src/index.tsx": `import "zero";\nimport "loose";\nimport "./a.mjs";\nimport "./b.js";\nimport "./c";\nconst typed: number = 1;\n${marks("src/index.tsx")}`,
    "src/a.mjs": marks("src/a.mjs"),
    "src/b.js": marks("src/b.js", "\nexports.b = value;"),
    "src/c.ts": marks("src/c.ts"),
    "node_modules/loose/index.js": `require("./jsx.js"); require("./strict.js"); require("./module.mjs");\n${marks("node_modules/loose/index.js")}`,
    "node_modules/loose/jsx.js": `exports.a = (p) => <b {...p} key="k"><i /></b>;\n${marks("node_modules/loose/jsx.js")}`,
    "node_modules/loose/strict.js": `"use strict";\n${marks("node_modules/loose/strict.js")}`,
    "node_modules/loose/module.mjs": `${marks("node_modules/loose/module.mjs")}\nexport {};`,
    // esbuild moves this comment to the end of the loose bundle.
    "node_modules/zero/index.js": `/*! Licence\n * with\n * lines */\n${marks("node_modules/zero/index.js")}`,
  };
  const result = succeeded(await build(project(t, files), "src/index.tsx"));
  assert.deepEqual(checkMarks(result, files), paths.flatMap((path) => [`${path}#first`, `${path}#last`]).sort());
  const { sources } = JSON.parse(text(result.files["bundle.js.map"])) as SourceMapPayload;
  assert.equal(new Set(sources).size, sources.length, "each file is there once");
  assert.deepEqual(sources.filter((source) => source?.includes("modes")), [], "and nothing that we made up for this");
  // The code around the two bundles belongs to no file.
  const map = new SourceMap(JSON.parse(text(result.files["bundle.js.map"])) as SourceMapPayload);
  const lines = text(result.files["bundle.js"]).split("\n");
  const border = lines.findIndex((line, index) => index > 1 && line.includes('(() => { "use strict";'));
  for (const line of [0, border]) {
    const entry = map.findEntry(line, 0);
    assert.ok(!("originalSource" in entry) || entry.generatedLine < line, `line ${line}`);
  }
});

test("any file name keeps its positions on both sides of the border", async (t) => {
  // The last one is what esbuild writes into the map for the first one.
  const names = ["café.js", "scene#1.js", "100%.js", "日本語.js", "a b.js", "caf%C3%A9.js"];
  const code = (name: string) => `// ${name}\nexports.make = (p) => <b {...p} key="k" />;\nexports.fail = () => {\n  throw new Error("x");\n};\n`;
  const files: Files = { "package.json": "{}", ...pkg("loose", {}) };
  const paths: string[] = [];
  for (const name of names) {
    files[`src/${name}`] = code(name).replaceAll("exports.", "export const ");
    files[`node_modules/loose/${name}`] = code(name);
    paths.push(`src/${name}`, `node_modules/loose/${name}`);
  }
  const imports = paths.map((path, index) => `import * as m${index} from ${JSON.stringify(path.startsWith("src/") ? path.replace("src/", "./") : `../${path}`)};\n`);
  files["src/index.js"] = `import { registerRoot } from "remotion";\n${imports.join("")}const all = [${paths.map((_, index) => `m${index}`).join(", ")}];\nout.push(...all.map(({ fail }) => { try { fail(); } catch (error) { return error.stack; } }));\nregisterRoot(() => all.map(({ make }) => make({ id: "p" })));\n`;
  const result = succeeded(await build(project(t, files)));
  const [script, mapText] = [text(result.files["bundle.js"]), text(result.files["bundle.js.map"])];
  assert.match(script, /\bbloodVideoModes\b/);
  const map = new SourceMap(JSON.parse(mapText) as SourceMapPayload);

  const stacks = JSON.parse(await engines.V8(BEFORE, script, "JSON.stringify(out)")) as string[];
  const thrown = stacks.map((stack) => {
    const [, line, column] = /bundle\.js:(\d+):(\d+)/.exec(stack) ?? [];
    const { originalSource, originalLine, originalColumn } = map.findEntry(Number(line) - 1, Number(column) - 1) as SourceMapping;
    return [sourcePath(originalSource), originalLine + 1, originalColumn + 1];
  });
  assert.deepEqual(thrown, paths.map((path) => [path, 4, 9]));

  const { sources, sourcesContent } = map.payload;
  const contents = new Map(sources.map((source, index) => [sourcePath(source ?? ""), sourcesContent[index]]));
  for (const path of [...paths, "src/index.js"]) assert.equal(contents.get(path), files[path], path);

  for (const [name, run] of Object.entries(engines)) {
    const drawn = JSON.parse(await run(BEFORE, script, "JSON.stringify(renderFrame(0))")) as { source: unknown }[];
    assert.deepEqual(drawn.map(({ source }) => source), paths.map((fileName) => ({ fileName, lineNumber: 2, columnNumber: fileName.startsWith("src/") ? 28 : 23 })), name);
  }

  // esbuild does not look into regular expressions, so the bundler finds this error in the script.
  for (const name of names) {
    for (const [path, broken] of [[`src/${name}`, "export {};\nout.f = /(/;\n"], [`node_modules/loose/${name}`, "exports.a = 1;\nout.f = /(/;\n"]] as const) {
      const refused = await build(project(t, { ...files, [path]: broken, "src/index.js": `import ${JSON.stringify(path.startsWith("src/") ? path.replace("src/", "./") : `../${path}`)};\nimport "loose/a b.js";\n` }));
      assert.deepEqual(refused.diagnostics.map(({ code, source }) => ({ code, ...source })), [{ code: "BV1017", file: path, line: 2, column: 9 }]);
    }
  }
  const inUrl = await build(project(t, { "package.json": "{}", "src/index.js": 'import "data:text/javascript,out.f = /(/";\n' }));
  assert.deepEqual(inUrl.diagnostics.map(({ code, source }) => [code, source]), [["BV1017", null]]);
});

test("a file may contain the text that the bundler replaces", async (t) => {
  const root = project(t, {
    "package.json": "{}",
    "src/index.js": 'const { registerRoot } = require("remotion");\nconst p = {};\nout.push("blood-video:positions");\nregisterRoot(() => <b {...p} key="k" />);\n',
  });
  const script = text(succeeded(await build(root)).files["bundle.js"]);
  assert.equal(await engines.V8(BEFORE, script, "JSON.stringify([out, renderFrame(0)[0].source.lineNumber])"), '[["blood-video:positions"],4]');
});

test("joined maps give what each map gives alone", async () => {
  const code = (seed: number) => Array.from({ length: 40 }, (_, index) => `${"  ".repeat((seed * index) % 5)}call${index % 7}({ a${index}: ${index} }, function name${seed}() { return ${"x".repeat((index * seed) % 60) || 1}; });${index % 9 === 0 ? "\n" : ""}`).join("\n");
  const parts = await Promise.all(
    [1, 2, 3].map(async (seed) => {
      const options = { stdin: { contents: code(seed), sourcefile: `${seed}.js` }, outfile: "out.js", write: false, sourcemap: "external", minifyIdentifiers: seed === 2, format: "iife" } as const;
      const { outputFiles } = await esbuild.build(options);
      const [map, script] = outputFiles.map(({ text }) => text) as [string, string];
      return { script, map: JSON.parse(map) as SourceMapPayload, isKept: seed !== 3 };
    }),
  );
  const joined = new SourceMap(joinMaps(parts, new Set([code(3)])));
  assert.deepEqual(joined.payload.sources, ["1.js", "2.js"]);
  let start = 0;
  for (const { script, map, isKept } of parts) {
    const alone = new SourceMap(map);
    for (const [line, text] of script.split("\n").slice(0, -1).entries()) {
      for (let column = 0; column <= text.length; column++) {
        const [a, b] = [alone.findEntry(line, column) as SourceMapping, joined.findEntry(start + line, column) as SourceMapping];
        if ("originalSource" in a && a.generatedLine === line && isKept) assert.deepEqual({ ...b, generatedLine: b.generatedLine - start }, { ...a });
        else assert.ok(!("originalSource" in b) || b.generatedLine < start + line);
      }
    }
    start += script.split("\n").length - 1;
  }
});

test("the folder and the order in which files were made do not matter", async (t) => {
  const files = {
    "package.json": "{}",
    "src/index.js": 'import "z";\nimport "a";\nimport "./m.css";\nout.push(1);\n',
    "src/m.css": ".m { top: 0 }\n",
    ...pkg("a", { "index.js": 'exports.a = require("z");\nrequire("./b.mjs");\nrequire("./n.css");\n', "b.mjs": "export const b = 1;\n", "n.css": ".n { top: 0 }\n" }),
    ...pkg("z", { "index.js": 'exports.z = (name) => require("./parts/" + name + ".js");\n', "parts/b.js": "exports.b = 1;\n", "parts/a.js": "export const a = 1;\n" }),
  };
  const folder = join(project(t, {}), "deeper/a b");
  mkdirSync(folder, { recursive: true });
  const [one, two] = [project(t, files), project(t, Object.fromEntries(Object.entries(files).toReversed()))];
  const [first, ...others] = [succeeded(await build(one)), succeeded(await build(two)), succeeded(await build(one))];
  for (const other of others) {
    for (const [name, contents] of Object.entries(first!.files)) assert.ok(Buffer.from(contents).equals(other.files[name as keyof typeof other.files]), name);
    assert.deepEqual(other.inputs, first!.inputs);
  }
  assert.ok(!text(first!.files["bundle.js"]).includes(dirname(one)));
});

test("a project without loose files has one bundle in a strict function", async (t) => {
  const result = succeeded(await build(project(t, { "package.json": "{}", "src/index.js": "out.push(1);\nexport {};\n" })));
  const script = text(result.files["bundle.js"]);
  assert.doesNotMatch(script, /bloodVideoModes/);
  assert.match(script, /^.*\(\(\) => \{ "use strict"; let bloodVideoKeyedJsx, bloodVideoWindow;\n\(\(\) => \{\n/);
});

test("a CommonJS project and a package can have JSX, with and without a key after a spread", async (t) => {
  const files = {
    "package.json": "{}",
    "src/index.js": 'const { registerRoot, AbsoluteFill } = require("remotion");\nconst { Badge } = require("badge");\nconst p = { id: "p" };\nregisterRoot(() => (\n  <AbsoluteFill>\n    <div {...p} key="k" />\n    <Badge />\n  </AbsoluteFill>\n));\n',
    ...pkg("badge", { "index.js": 'const q = { id: "q" };\nexports.Badge = () => <b>\n  <i {...q} key="k">text</i>\n</b>;\n' }),
  };
  const script = text(succeeded(await build(project(t, files))).files["bundle.js"]);
  const at = (fileName: string, lineNumber: number, columnNumber: number) => ({ fileName, lineNumber, columnNumber });
  for (const [name, run] of Object.entries(engines)) {
    const [fill] = JSON.parse(await run("", script, "JSON.stringify(renderFrame(0))")) as { children: unknown[] }[];
    assert.deepEqual(fill?.children, [
      { type: "div", props: { id: "p" }, source: at("src/index.js", 6, 5), children: [] },
      { type: "b", props: {}, source: at("node_modules/badge/index.js", 2, 23), children: [{ type: "i", props: { id: "q" }, source: at("node_modules/badge/index.js", 3, 3), children: ["text"] }] },
    ], name);
  }
});

test("a file that the first build did not have is noticed", () => {
  const file = { bytes: 1, imports: [] };
  const sides = new Sides({ "a.js": file }, new Set(["a.js"]), (_, path) => path, (path) => ({ path, namespace: "file", folder: "" }));
  assert.deepEqual(sides.unknown({ "a.js": file, "b.js": file, "blood-video-modes:a.js.cjs": file }), ["b.js"]);
});
