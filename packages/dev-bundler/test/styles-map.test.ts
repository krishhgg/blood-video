// styles.css.map leads from a rule to the file that the user has written, and tells nothing else.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, symlinkSync } from "node:fs";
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

test("a map that esbuild follows brings no path and no text into the bundle", async (t) => {
  const mapped = `.dep { top: 0 }\n${inline(SECRET)}\n`;
  const borrowed = `.dep { top: 0 }\n${inline({ ...SECRET, sources: ["../../src/own.css"] })}\n`;
  for (const [name, files] of Object.entries({
    // One package turns the file off for browsers, so its text cannot be replaced, and esbuild follows its map.
    "turned off": turnedOff(mapped),
    // Its name alone would lead to the wrong file.
    "turned off, with the name of a file of the bundle": turnedOff(borrowed),
    "data: URL": { "src/index.js": 'import "./a.css";\n', "src/a.css": `@import "data:text/css,${encodeURIComponent(mapped)}";\n` },
  })) {
    const result = await build(project(t, { "package.json": "{}", ...files }));
    const { sources } = mapOf(result);
    assert.deepEqual(sources, name === "data: URL" ? [null] : ["src/own.css", null], name);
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
