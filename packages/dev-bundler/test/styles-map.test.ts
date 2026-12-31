// styles.css.map leads from a rule to the file that the user has written, and tells nothing else.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { SourceMap, type SourceMapPayload } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { type BundleResult, bundle } from "../src/bundle.ts";
import { sourcePath } from "../src/source-map.ts";
import { project } from "./run-bundle.ts";

const apiPackage = join(import.meta.dirname, "api-double");
const build = (root: string) => bundle({ entry: join(root, "src/index.js"), root, apiPackage });
const text = (contents: Uint8Array) => Buffer.from(contents).toString();

function succeeded(result: BundleResult): Extract<BundleResult, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  return result;
}
const mapOf = (result: BundleResult) => JSON.parse(text(succeeded(result).files["styles.css.map"])) as SourceMapPayload;
const inline = (map: object) => `/*# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString("base64")} */`;
/** Each rule of these sheets has a class name of its own. */
const CLASS = /\.([a-z]+) ?\{/g;

/** The place of each class in the files, counted from 0, against the one that the map gives for its place in the sheet. */
async function checkPlaces(root: string, files: string[]): Promise<SourceMapPayload> {
  const result = await build(root);
  const map = mapOf(result);
  const reader = new SourceMap(map);
  const sheet = text(succeeded(result).files["styles.css"]).split("\n");
  let count = 0;
  for (const file of files) {
    const lines = readFileSync(join(root, file), "utf8").replace(/^\uFEFF/, "").split("\n");
    for (const [line, code] of lines.entries()) {
      for (const { index, 1: name = "" } of code.matchAll(CLASS)) {
        const inSheet = new RegExp(`\\.(?:\\w+_)?${name} \\{`);
        const at = sheet.findIndex((row) => inSheet.test(row));
        assert.notEqual(at, -1, name);
        const found = reader.findEntry(at, sheet[at]?.search(inSheet) ?? 0);
        assert.ok("originalSource" in found, name);
        assert.deepEqual([sourcePath(found.originalSource), found.originalLine, found.originalColumn], [file, line, index], name);
        count++;
      }
    }
  }
  assert.ok(count >= files.length);
  return map;
}

const SECRET = { version: 3, sources: ["/home/someone/private/theme.css"], sourcesContent: ["PRIVATE TEXT"], names: [], mappings: "AAAA;AACA;AACA;AACA" };
const FILES = {
  "package.json": "{}",
  "src/index.js": 'import "./é #%/main.css";\nimport s from "./title.module.css";\nimport "dep/dep.css";\nimport "../build/compiled.css";\nimport "./marked.css";\nglobalThis.s = s;\n',
  "src/é #%/main.css": '@import "data:text/css,.data%7Btop:0%7D";\n@import "../inner.css";\n@import "linked/linked.css";\n\n  .main { top: 0 }\n.second{top:0}  .third { top: 0 }\n',
  "src/inner.css": "/* é𝄞 */ .inner { top: 0 }\n",
  "src/title.module.css": "\n.title { top: 0 }\n\n .sub { top: 0 }\n",
  "src/marked.css": "\uFEFF.marked { top: 0 }\n.after { top: 0 }\n",
  "node_modules/dep/package.json": '{ "name": "dep" }',
  "node_modules/dep/dep.css": `\n\n.dep { top: 0 }\n${inline(SECRET)}\n`,
  "packages/linked/package.json": '{ "name": "linked" }',
  "packages/linked/linked.css": ".linked { top: 0 }\n",
  "build/compiled.css": `/*! compiled */\n@layer utilities {\n  .flex { display: flex }\n  .grid { display: grid }\n}\n${inline({ version: 3, sources: ["../src/input.css"], sourcesContent: ["@tailwind"], names: [], mappings: "AAAA;AACA;AACA" })}`,
};
const SHEETS = Object.keys(FILES).filter((path) => path.endsWith(".css"));

for (const [name, extra] of [
  ["strict files only", {}],
  ["loose files too", { "src/index.js": `${FILES["src/index.js"]}import "loose";\n`, "node_modules/loose/index.js": 'require("dep/dep.css");\nmodule.exports = (function () { return this; })();\n' }],
] as const) {
  test(`each rule has its place in the user's file: ${name}`, async (t) => {
    const root = project(t, { ...FILES, ...extra });
    mkdirSync(dirname(join(root, "node_modules/linked")), { recursive: true });
    symlinkSync("../packages/linked", join(root, "node_modules/linked"), "junction");
    const map = await checkPlaces(root, SHEETS);
    assert.deepEqual(Object.keys(map), ["version", "sources", "names", "mappings"]);
    assert.deepEqual(map.sources.filter((source) => source !== null).map(sourcePath).sort(), [...SHEETS].sort());
  });
}

test("pkg/contract tests its reader with the files that the bundler writes", async (t) => {
  const root = project(t, FILES);
  symlinkSync("../packages/linked", join(root, "node_modules/linked"), "junction");
  const { files } = succeeded(await build(root));
  const golden = join(import.meta.dirname, "../../../pkg/contract/golden");
  for (const name of ["styles.css", "styles.css.map"] as const) {
    if (process.env["UPDATE_GOLDEN"]) writeFileSync(join(golden, name), files[name]);
    assert.equal(text(files[name]), readFileSync(join(golden, name), "utf8"), name);
  }
});

test("the source map of a style sheet brings no path and no text into the bundle", async (t) => {
  for (const file of ["plain.css", "a.module.css"]) {
    const root = project(t, { "package.json": "{}", "src/index.js": `import "./${file}";\n`, [`src/${file}`]: `.a { top: 0 }\n${inline(SECRET)}\n` });
    const { files } = succeeded(await build(root));
    for (const [name, contents] of Object.entries(files)) assert.doesNotMatch(text(contents), /someone|private|PRIVATE/, `${file}: ${name}`);
  }
});

const turnedOff = (css: string) => ({
  "src/index.js": 'import "off";\nimport "./own.css";\nimport "dep/dep.css";\n',
  "src/own.css": ".own { top: 0 }\n",
  "node_modules/off/package.json": '{ "name": "off", "main": "index.js", "browser": { "dep/dep.css": false } }',
  "node_modules/off/index.js": 'require("dep/dep.css");\n',
  "node_modules/dep/package.json": '{ "name": "dep" }',
  "node_modules/dep/dep.css": css,
});

test("a map in a file that one package turns off, or in a data: URL, brings no path and no text into the bundle", async (t) => {
  const mapped = `.dep { top: 0 }\n${inline(SECRET)}\n`;
  const borrowed = `.dep { top: 0 }\n${inline({ ...SECRET, sources: ["../../src/own.css"] })}\n`;
  for (const [name, files] of Object.entries({
    // One package turns the file off for browsers, so esbuild asks for its text twice, once for nothing.
    "turned off": turnedOff(mapped),
    // Its name alone would lead to the wrong file.
    "turned off, with the name of a file of the bundle": turnedOff(borrowed),
    "data: URL": { "src/index.js": 'import "./a.css";\n', "src/a.css": `@import "data:text/css,${encodeURIComponent(mapped)}";\n` },
  })) {
    const result = await build(project(t, { "package.json": "{}", ...files }));
    const { sources } = mapOf(result);
    assert.deepEqual(sources, name === "data: URL" ? [null] : ["src/own.css", "node_modules/dep/dep.css"], name);
    for (const [file, contents] of Object.entries(succeeded(result).files)) assert.doesNotMatch(text(contents), /someone|private|PRIVATE/, `${name}: ${file}`);
  }
});

test("a data: URL has no name in the map, and a project without styles has an empty map", async (t) => {
  const data = `data:text/css,${encodeURIComponent(".data { top: 0 }")}`;
  const map = mapOf(await build(project(t, { "package.json": "{}", "src/index.js": 'import "./a.css";\n', "src/a.css": `@import "${data}";\n.a { top: 0 }\n` })));
  assert.deepEqual(map.sources, [null, "src/a.css"]);
  const none = succeeded(await build(project(t, { "package.json": "{}", "src/index.js": "globalThis.a = 1;\n" })));
  assert.equal(text(none.files["styles.css"]), "");
  assert.equal(text(none.files["styles.css.map"]), '{"version":3,"sources":[],"names":[],"mappings":""}');
});

/** The source of the rule for this class. */
function sourceOf(result: BundleResult, name: string): string | null {
  const sheet = text(succeeded(result).files["styles.css"]).split("\n");
  const line = sheet.findIndex((row) => row.startsWith(`.${name} {`));
  assert.notEqual(line, -1, name);
  const found = new SourceMap(mapOf(result)).findEntry(line, 0);
  return ("originalSource" in found && found.originalSource) || null;
}

test("a package that is linked from outside has its name in the project, or none", async (t) => {
  const outside = project(t, {
    "PRIVATE/node_modules/dep/package.json": '{ "name": "dep" }',
    "PRIVATE/node_modules/dep/é #.css": ".dep { top: 0 }\n",
    "PRIVATE/node_modules/.store/node_modules/inner/package.json": '{ "name": "inner" }',
    "PRIVATE/node_modules/.store/node_modules/inner/inner.css": ".inner { top: 0 }\n",
    // Only reached through dep, so the project has no name for it, but another package with the same one.
    "PRIVATE/node_modules/other/package.json": '{ "name": "other" }',
    "PRIVATE/node_modules/other/other.css": ".other { top: 0 }\n",
    "PRIVATE/node_modules/dep/index.css": '@import "other/other.css";\n',
    "project/package.json": "{}",
    "project/node_modules/other/package.json": '{ "name": "other" }',
    "project/node_modules/other/other.css": ".wrong { top: 0 }\n",
    "project/src/index.js": 'import "dep/é #.css";\nimport "dep/index.css";\nimport "inner/inner.css";\nimport "./own.css";\n',
    "project/src/own.css": ".own { top: 0 }\n",
  });
  const root = join(outside, "project");
  symlinkSync("../../PRIVATE/node_modules/dep", join(root, "node_modules/dep"), "junction");
  symlinkSync("../../PRIVATE/node_modules/.store/node_modules/inner", join(root, "node_modules/inner"), "junction");
  const result = await build(root);
  assert.doesNotMatch(text(succeeded(result).files["styles.css.map"]), /PRIVATE|\.\./);
  const places = ["dep", "inner", "other", "own"].map((name) => sourceOf(result, name)).map((source) => source && sourcePath(source));
  assert.deepEqual(places, ["node_modules/dep/é #.css", "node_modules/inner/inner.css", null, "src/own.css"]);
});

test("a foreign map that names a file of the bundle with its real text is not believed", async (t) => {
  const own = ".own { top: 1px }\n";
  const foreign = (source: string) => `.dep { top: 2px }\n${inline({ version: 3, sources: [source], sourcesContent: [own], names: ["/private/PRIVATE_NAME"], mappings: "AAAAA" })}\n`;
  const url = (code: string) => `@import "data:text/css${code}";\n`;
  const dep = { "node_modules/dep/package.json": '{ "name": "dep" }', "node_modules/dep/dep.css": foreign("../../own.css") };
  const off = (code: string) => ({ "node_modules/off/package.json": '{ "name": "off", "main": "index.js", "browser": { "dep/dep.css": false } }', "node_modules/off/index.js": code });
  const strict = '"use strict";\nrequire("dep/dep.css");\n';
  for (const [name, wanted, files] of [
    ["turned off by another package", "node_modules/dep/dep.css", { ...dep, ...off(strict), "src/index.js": 'import "off";\nimport "../own.css";\nimport "dep/dep.css";\n' }],
    ["the same in loose mode", "node_modules/dep/dep.css", { ...dep, ...off('require("dep/dep.css");\n'), "src/index.js": 'import "off";\nimport "../own.css";\nimport "dep/dep.css";\n' }],
    ["the same through @import", "node_modules/dep/dep.css", { ...dep, ...off(strict), "src/index.js": 'import "off";\nimport "../own.css";\nimport "./a.css";\n', "src/a.css": '@import "dep/dep.css";\n' }],
    ["data: URL", null, { "src/index.js": 'import "../own.css";\nimport "./a.css";\n', "src/a.css": url(`,${encodeURIComponent(foreign("own.css"))}`) }],
    ["data: URL with a byte that is not UTF-8", null, { "src/index.js": 'import "../own.css";\nimport "./a.css";\n', "src/a.css": url(`,/*é%FF*/${encodeURIComponent(foreign("own.css"))}`) }],
    ["data: URL in base64", null, { "src/index.js": 'import "../own.css";\nimport "./a.css";\n', "src/a.css": url(`;base64,${Buffer.from(foreign("own.css")).toString("base64")}`) }],
  ] as const) {
    const result = await build(project(t, { "package.json": "{}", "own.css": own, ...files }));
    assert.deepEqual([sourceOf(result, "own"), sourceOf(result, "dep")], ["own.css", wanted], name);
    assert.doesNotMatch(text(succeeded(result).files["styles.css.map"]), /PRIVATE/, name);
  }
});
