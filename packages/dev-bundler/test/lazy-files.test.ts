// Packages without side effects that load some of their files with import(). See ../src/lazy-files.ts.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { type BundleResult, bundle } from "../src/bundle.ts";
import { isNodeImport, withNodeImports } from "../src/node-imports.ts";
import { engines, project } from "./run-bundle.ts";

type Files = Record<string, string>;
const pkg = (name: string, files: Files, manifest: object = { sideEffects: false }): Files => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({ name, type: "module", main: "index.js", ...manifest }),
  ...Object.fromEntries(Object.entries(files).map(([path, code]) => [`node_modules/${name}/${path}`, code])),
});

/** Bundles a project whose entry sets `out`, and compares that in both engines. */
async function check(t: TestContext, files: Files, wanted: unknown): Promise<Extract<BundleResult, { ok: true }>> {
  const root = project(t, { "package.json": '{ "type": "module" }', ...files });
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage: join(import.meta.dirname, "api-double") });
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  const script = Buffer.from(result.files["bundle.js"]).toString();
  for (const [name, run] of Object.entries(engines)) assert.deepEqual(JSON.parse(await run("", script, "JSON.stringify(out)")), wanted, name);
  return result;
}

const parts = (lib: string): Files => ({
  ...pkg("values", { "index.js": 'export { make } from "./make.js";\nexport { size } from "./size.js";\n', "make.js": 'import { Value } from "./value.js";\nexport function make() { return new Value(); }\n', "value.js": "export class Value { is = 1 }\n", "size.js": "export let size = 7;\n" }),
  ...pkg("lib", { "index.js": `${lib}\nexport { lazy } from "./lazy.js";\nexport { unused } from "./unused.js";\n`, "inner.js": 'export * from "values";\n', "lazy.js": 'export const lazy = () => import("./feature.js");\n', "feature.js": 'import { make, size } from "values";\nexport const feature = [make, size];\n', "unused.js": 'export const unused = "NOT_USED";\n' }),
});

for (const [name, lib] of [["export *", 'export * from "values";'], ["export * twice", 'export * from "./inner.js";'], ["names", 'export { make, size } from "values";']] as const) {
  test(`a value is there if its file is also loaded later: ${name}`, async (t) => {
    const outer = pkg("outer", { "index.js": 'export * from "lib";\n' });
    const result = await check(t, { ...parts(lib), ...outer, "src/index.js": 'import { make, size } from "outer";\nglobalThis.out = [make().is, size];\n' }, [1, 7]);
    assert.doesNotMatch(Buffer.from(result.files["bundle.js"]).toString(), /NOT_USED/);
  });
}

test("the same in our own packages: the whole writing API and react-dom are also loaded later", async (t) => {
  const code = `import { useCurrentFrame } from "remotion";
import { flushSync } from "react-dom";
export const later = [() => import("remotion"), () => import("./more.js")];
globalThis.out = [typeof useCurrentFrame, typeof flushSync];
`;
  await check(t, { "src/index.js": code, "src/more.js": 'export { flushSync } from "react-dom";\nexport * from "remotion";\n' }, ["function", "function"]);
});

test("the same next to a file in loose mode, and with a CommonJS file that a kept file needs", async (t) => {
  const files = {
    ...parts('export * from "values";\nexport { loose, old } from "./more.js";'),
    // In an ES module package, the default import is all of module.exports.
    "node_modules/lib/more.js": 'import old from "old";\nimport { size } from "values";\nimport loose from "loose";\nexport { loose, old };\nexport const more = size;\n',
    ...pkg("old", { "off.js": "require('fs');\n", "index.js": "require('./off.js');\nexports.__esModule = true;\nexports.default = 3;\nexports.isLoose = (function () { return this !== undefined; })();\n" }, { type: "commonjs", browser: { "./off.js": false } }),
    ...pkg("loose", { "index.js": "module.exports = (function () { return this !== undefined; })();\n" }, { type: "commonjs" }),
    "src/index.js": `import { make, size, loose, old } from "lib";
import { createElement } from "react";
import { registerRoot } from "remotion";
const props = { id: "a" };
registerRoot(() => <p><b {...props} key="k"><i /></b>{createElement("i", { key: "own" })}</p>);
globalThis.out = [make().is, size, loose, old];
`,
  };
  const result = await check(t, files, [1, 7, true, { __esModule: true, default: 3, isLoose: true }]);
  // Here esbuild marks nothing as pure. JSX with a key after a spread has its position all the same.
  const [drawn] = JSON.parse(await engines.QuickJS("", Buffer.from(result.files["bundle.js"]).toString(), "JSON.stringify(renderFrame(0))")) as { children: { source: unknown }[] }[];
  assert.deepEqual(drawn?.children.map(({ source }) => source ?? null), [{ fileName: "src/index.js", lineNumber: 5, columnNumber: 23 }, null]);
});

test("a file in loose mode that comes back only with the files that lead to later ones is still in loose mode", async (t) => {
  const mode = "(function () { return this !== undefined; })()";
  await check(t, {
    // The first build drops side/index.js. It leads to a later file only through the module that node-imports.ts puts between.
    ...pkg("side", { "index.js": 'import "only";\nimport * as all from "loose";\nexport const later = [all, () => import("loose")];\n' }),
    ...pkg("only", { "index.js": `globalThis.only = ${mode};\n` }, { type: "commonjs" }),
    ...pkg("loose", { "index.js": `module.exports = ${mode};\n` }, { type: "commonjs" }),
    "src/index.js": 'import "side";\nimport loose from "loose";\nglobalThis.out = [loose, globalThis.only];\n',
  }, [true, true]);
});

test("an import from an address that only a later build has is found too", async (t) => {
  const address = "https://host.example/a.js";
  const found = async (files: Files) => {
    const root = project(t, { "package.json": '{ "type": "module" }', ...files });
    const { ok, diagnostics } = await bundle({ entry: join(root, "src/index.js"), root, apiPackage: join(import.meta.dirname, "api-double") });
    return [ok, ...diagnostics.map(({ code, feature, source }) => [code, feature, source?.file, source?.line, source?.column])];
  };
  // The first build drops lib/index.js. The second one keeps it, because it leads to a file that is loaded later.
  const lib = pkg("lib", { "index.js": `import "${address}";\nexport { value } from "./value.js";\n`, "value.js": "export const value = 1;\n" });
  const start = { "src/index.js": 'import { value } from "lib";\nglobalThis.out = () => import("./later.js");\n', "src/later.js": 'export { value } from "../node_modules/lib/value.js";\n' };
  assert.deepEqual(await found({ ...lib, ...start }), [false, ["BV1004", address, "node_modules/lib/index.js", 1, 8]]);
  // The first build drops side/index.js, and the second one keeps it. The files in loose mode then get a bundle of their own.
  const loose = "module.exports = (function () { return this !== undefined; })();\n";
  const apart = {
    ...pkg("side", { "index.js": `import "${address}";\nimport * as all from "loose";\nexport const later = [all, () => import("loose")];\n` }),
    ...pkg("loose", { "index.js": loose }, { type: "commonjs" }),
    "src/index.js": 'import "side";\nimport loose from "loose";\nglobalThis.out = loose;\n',
  };
  assert.deepEqual(await found(apart), [false, ["BV1019", "side", "src/index.js", 1, 8], ["BV1004", address, "node_modules/side/index.js", 1, 8]]);
});

test("a warning about what the script has also comes for a file that only a later build has", async (t) => {
  const found = async (files: Files) => {
    const root = project(t, { "package.json": '{ "type": "module" }', ...files });
    const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage: join(import.meta.dirname, "api-double") });
    assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
    assert.match(Buffer.from(result.files["bundle.js"]).toString(), /KEPT/);
    return result.diagnostics.map(({ code, feature, source }) => [code, feature, source?.file]);
  };
  const whole = 'import dom from "react-dom";\nglobalThis.KEPT = dom;\n';
  const portal = 'import { createPortal } from "react-dom";\nglobalThis.KEPT = createPortal;\n';
  const later = (code: string) => ({
    ...pkg("lib", { "index.js": `${code}export { value } from "./value.js";\n`, "value.js": "export const value = 1;\n" }),
    "src/index.js": 'import { value } from "lib";\nglobalThis.out = () => import("./later.js");\n',
    "src/later.js": 'export { value } from "../node_modules/lib/value.js";\n',
  });
  // The first build drops side/index.js, and the second one keeps it. A third is for the files in loose mode.
  const apart = (code: string) => ({
    ...pkg("side", { "index.js": `${code}import * as all from "loose";\nexport const later = [all, () => import("loose")];\n` }),
    ...pkg("loose", { "index.js": "module.exports = (function () { return this !== undefined; })();\n" }, { type: "commonjs" }),
    "src/index.js": 'import "side";\nimport loose from "loose";\nglobalThis.out = loose;\n',
  });
  // The same without loose mode. Here the third build is the one without the source maps in files.
  const mapped = (code: string) => {
    const files = apart(code);
    return { ...files, "node_modules/loose/index.js": '"use strict";\nmodule.exports = 1;\n//# sourceMappingURL=index.js.map\n' };
  };
  const ignored = ["BV1019", "side", "src/index.js"];
  for (const [code, feature] of [[whole, "react-dom"], [portal, "react-dom: createPortal"]] as const) {
    assert.deepEqual(await found(later(code)), [["BV1006", feature, "node_modules/lib/index.js"]]);
    assert.deepEqual(await found(apart(code)), [ignored, ["BV1006", feature, "node_modules/side/index.js"]]);
    assert.deepEqual(await found(mapped(code)), [ignored, ["BV1006", feature, "node_modules/side/index.js"]]);
    // Another user of react-dom does not get the warning.
    const other = pkg("other", { "index.js": 'import { flushSync } from "react-dom";\nexport const other = flushSync;\n' });
    for (const files of [later(code), apart(code), mapped(code)])
      assert.deepEqual((await found({ ...files, ...other, "src/index.js": `import { other } from "other";\nglobalThis.other = other;\n${files["src/index.js"]}` })).filter(([one]) => one === "BV1006").map(([, , file]) => file), [`node_modules/${"node_modules/lib/index.js" in files ? "lib" : "side"}/index.js`]);
  }
  const old = { ...apart('import { isElement } from "react-is";\nglobalThis.KEPT = isElement;\n'), ...pkg("react-is", { "index.js": "exports.isElement = () => false;\n" }, { type: "commonjs", version: "18.3.1" }) };
  assert.deepEqual(await found(old), [ignored, ["BV1022", "react-is 18.3.1", undefined]]);
});

// The file never says __esModule as one word, so nobody can find that in its text.
const old: Files = pkg("old", { "index.js": 'exports["__es" + "Module"] = true;\nexports.default = 3;\nexports.named = 4;\n' }, { type: "commonjs" });

test("a CommonJS file gives a kept file of an ES module package all of module.exports", async (t) => {
  const lib = 'import old, { named } from "old";\nimport * as all from "old";\nimport { x } from "./x.js";\nexport { old, named, all, x };\nexport const load = () => require("./x.js");\nexport const later = () => import("old");\n';
  const files = { ...old, ...pkg("lib", { "index.js": lib, "x.js": "export let x = 7;\n" }), "src/index.js": 'import { x, old, named, all, later } from "lib";\nglobalThis.out = [x, old, named, all.default === old];\nlater().then((later) => out.push(later.default === old, later.named));\n' };
  const result = await check(t, files, [7, { __esModule: true, default: 3, named: 4 }, 4, true, true, 4]);
  assert.doesNotMatch(Buffer.from(result.files["bundle.js.map"]).toString(), /node-imports/);
});

test("two files of the package get the same object for a CommonJS file", async (t) => {
  const lib = pkg("lib", { "index.js": 'import * as a from "old";\nimport { b } from "./b.js";\nimport { x } from "./x.js";\nexport { a, b, x };\nexport const load = () => require("./x.js");\n', "b.js": 'import * as b from "old";\nexport { b };\n', "x.js": "export let x = 7;\n" });
  await check(t, { ...old, ...lib, "src/index.js": 'import { a, b, x } from "lib";\nglobalThis.out = [a === b, a.default === b.default, x];\n' }, [true, true, 7]);
});

test("a CommonJS file may lead back to the file that imports it", async (t) => {
  const files = {
    ...pkg("round", { "index.js": 'exports.early = 1;\nexports.fromB = require("lib/b.js").seen;\nexports.late = 2;\n' }, { type: "commonjs" }),
    ...pkg("lib", { "index.js": 'import round from "round";\nimport { x } from "./x.js";\nexport { round, x };\nexport const load = () => require("./x.js");\n', "b.js": 'import round from "round";\nexport const seen = round.early;\n', "x.js": "export let x = 7;\n" }),
    "src/index.js": 'import { round, x } from "lib";\nglobalThis.out = [round, x];\n',
  };
  // Node refuses this circle with an error. esbuild gives what is there, and so do we.
  await check(t, files, [{ early: 1, fromB: 1, late: 2 }, 7]);
});

test("the search for circles reads the imports of each file a fixed number of times, also in long chains", (t) => {
  const folder = join(project(t, { "package.json": '{ "type": "module" }' }), "src");
  // A chain of CommonJS files, each also imported by a file of its own.
  const read = (count: number, back: boolean) => {
    let reads = 0;
    const file = (format: "cjs" | "esm", ...paths: string[]) => ({
      bytes: 1,
      format,
      get imports() {
        reads += 1;
        return paths.map((path) => ({ path, kind: format === "cjs" ? ("require-call" as const) : ("import-statement" as const) }));
      },
    });
    const inputs = Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        [`c${i}.cjs`, file("cjs", ...(i + 1 < count ? [`c${i + 1}.cjs`] : back ? ["m0.js"] : []))],
        [`m${i}.js`, file("esm", `c${i}.cjs`)],
      ]).flat(),
    );
    const own = Object.keys(withNodeImports(inputs, (path) => ({ namespace: "file", path: join(folder, path), folder }))).filter((input) => isNodeImport(input) && input.includes(" imports "));
    return { reads, own: own.length };
  };
  const [once, twice] = [read(200, false), read(400, false)];
  assert.equal(twice.reads, 2 * once.reads);
  assert.ok(once.reads <= 5 * 400, `${once.reads} reads`);
  assert.deepEqual([once.own, twice.own], [0, 0]);
  // The last one leads back to the first importer: only that one is in the circle.
  assert.equal(read(20_000, true).own, 1);
});

test("the same if a loose file loads the file of the ES module package", async (t) => {
  const files = {
    ...old,
    ...pkg("module", { "index.js": 'import old, { named } from "old";\nexport const found = [old, named];\n' }, {}),
    ...pkg("loose", { "index.js": 'exports.isLoose = (function () { return this !== undefined; })();\nexports.found = require("module").found;\n' }, { type: "commonjs" }),
    "src/index.js": 'import { isLoose, found } from "loose";\nglobalThis.out = [isLoose, ...found];\n',
  };
  await check(t, files, [true, { __esModule: true, default: 3, named: 4 }, 4]);
});

/** Always the same numbers for the same start, from 0 to 1. */
function numbers(state: number): () => number {
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 0x85ebca6b) + 0x9e3779b9) | 0;
    return ((state ^ (state >>> 13)) >>> 0) / 2 ** 32;
  };
}

/** A package whose files import and pass on names of each other, and of the CommonJS package "old". File 0 imports none of the others. */
function randomPackage(name: string, next: () => number): { files: Files; uses: string[] } {
  const count = 4 + Math.floor(next() * 7);
  const names: string[][] = [];
  const files: Files = {};
  const anyOf = (list: readonly string[]) => list[Math.floor(next() * list.length)] ?? "";
  for (let i = 0; i < count; i++) {
    const [lines, own]: [string[], Set<string>] = [[], new Set()];
    const some = (chance: number) => [...names.keys()].filter((file) => next() < chance && names[file]?.length);
    if (i === 0 || next() < 0.5) {
      const used = some(0.3).map((file, at) => {
        lines.push(`import { ${anyOf(names[file] ?? [])} as used${at} } from "./${file}.js";`);
        return `used${at}`;
      });
      if (next() < 0.2) {
        lines.push('import old from "old";');
        used.push("JSON.stringify(old)");
      }
      lines.push(`export ${anyOf(["const", "let", "var"])} v${i} = [${[`"v${i}"`, ...used].join(", ")}].join("+");`);
      own.add(`v${i}`);
    }
    if (next() < 0.2) {
      lines.push(`export { default as old${i} } from "old";`);
      own.add(`old${i}`);
    }
    for (const file of some(0.4)) {
      const all = names[file] ?? [];
      const one = anyOf(all);
      if (next() < 0.5) {
        lines.push(`export * from "./${file}.js";`);
        for (const passed of all) own.add(passed);
      } else if (!own.has(one)) {
        lines.push(`export { ${one} } from "./${file}.js";`);
        own.add(one);
      }
    }
    if (next() < 0.3) lines.push(`export const load${i} = () => import("./${Math.floor(next() * count)}.js");`);
    files[`${i}.js`] = `${lines.join("\n")}\n`;
    names.push([...own]);
  }
  const all = pkg(name, files);
  const uses = names.flatMap((all, i) => (all.length > 0 && (i === count - 1 || next() < 0.2) ? [[anyOf(all), `${name}/${i}.js`]] : []));
  // Some are loaded by a file in loose mode.
  const lines = uses.map(([used, from], i) => {
    if (next() < 0.8) return `import { ${used} as NAME } from "${from}";`;
    Object.assign(all, pkg(`${name}-${i}`, { "index.js": `exports.found = require("${from}").${used};\n` }, { type: "commonjs" }));
    return `import { found as NAME } from "${name}-${i}";`;
  });
  return { files: all, uses: lines };
}

test("150 packages with files in any order give what Node gives without a bundler", async (t) => {
  const made = Array.from({ length: 150 }, (_, i) => randomPackage(`p${i}`, numbers(i + 1)));
  const uses = made.flatMap((one) => one.uses).map((line, i) => line.replace("NAME", `n${i}`));
  const files = Object.assign({ ...old }, ...made.map((one) => one.files)) as Files;
  const all = `[${uses.map((_, i) => `n${i}`).join(", ")}]`;
  const plain = project(t, { ...files, "index.mjs": `${uses.join("\n")}\nexport default ${all};\n` });
  const { default: wanted } = (await import(pathToFileURL(join(plain, "index.mjs")).href)) as { default: unknown[] };
  assert.ok(wanted.length > 150 && wanted.every((value) => value !== undefined));
  await check(t, { ...files, "src/index.js": `${uses.join("\n")}\nglobalThis.out = ${all};\n` }, wanted);
});
