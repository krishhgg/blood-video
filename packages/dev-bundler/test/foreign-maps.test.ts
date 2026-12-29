// A source map inside a package can name any path and hold any text. None of it may get into the bundle folder.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import type { SourceMapPayload } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { bundle } from "../src/bundle.ts";
import { writeBundle } from "../src/output.ts";
import { engines, project } from "./run-bundle.ts";

type Files = Record<string, string>;
const apiPackage = join(import.meta.dirname, "api-double");
const SECRETS = /someone|private|PRIVATE/i;

const mapOf = (sources: string[], more = {}) => JSON.stringify({ version: 3, sources, sourcesContent: sources.map(() => "PRIVATE TEXT"), names: ["privateName"], mappings: "AAAAA;AACA;AACA;AACA", ...more });
const inline = (map: string) => `\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(map).toString("base64")}\n`;
const ABSOLUTE = mapOf(["/home/someone/private/a.ts"]);

/** The bundle folder as one text, with what is base64 in it decoded as well. */
function everythingIn(folder: string): string {
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => statSync(join(folder, name)).isFile());
  const text = files.map((name) => `${name}\n${readFileSync(join(folder, name), "utf8")}`).join("\n");
  return `${text}\n${[...text.matchAll(/[\w+/]{16,}={0,2}/g)].map(([found]) => Buffer.from(found, "base64").toString()).join("\n")}`;
}

async function build(t: Parameters<typeof project>[0], files: Files) {
  const root = project(t, { "package.json": "{}", ...files });
  const outFolder = join(project(t, {}), "bundle");
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage, outFolder });
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  writeBundle(result, outFolder);
  return { everything: everythingIn(outFolder), script: Buffer.from(result.files["bundle.js"]).toString(), map: JSON.parse(Buffer.from(result.files["bundle.js.map"]).toString()) as SourceMapPayload };
}

const LOOSE = "exports.a = (function () { return this ? 1 : 0; })();\nexports.b = 2;";
const STRICT = '"use strict";\nexports.a = 1;\nexports.b = 2;';
const MODULE = "export const a = 1;\nexport const b = 2;";
const dep = (code: string): Files => ({ "node_modules/dep/package.json": '{ "name": "dep", "main": "index.js" }', "node_modules/dep/index.js": code });
const USE = 'import { a, b } from "dep";\nout.push(a, b);\n';
/** One package turns dep off for browsers, and the project uses it. Then its text cannot be replaced, and esbuild follows its map. */
const TURNED_OFF = {
  "node_modules/off/package.json": '{ "name": "off", "main": "index.js", "browser": { "dep": false } }',
  "node_modules/off/index.js": '"use strict";\nexports.dep = require("dep");\n',
  "src/index.js": `import "off";\n${USE}`,
};

const MAPS: Record<string, Files> = {
  "an absolute path": dep(LOOSE + inline(ABSOLUTE)),
  "an absolute path, strict": dep(STRICT + inline(ABSOLUTE)),
  "a path above the project": dep(MODULE + inline(mapOf(["../../../../../private/a.ts"]))),
  "a URL": dep(MODULE + inline(mapOf(["webpack://private/./a.ts"]))),
  "a source root": dep(MODULE + inline(mapOf(["a.ts"], { sourceRoot: "/home/someone/private/" }))),
  "no texts": dep(MODULE + inline(mapOf(["/home/someone/private/a.ts"], { sourcesContent: undefined }))),
  "a file of the bundle with another text": dep(MODULE + inline(mapOf(["../../src/index.js"]))),
  "a name that is not a URL": dep(MODULE + inline(mapOf(["private%zz.ts"]))),
  "JSON as it is": dep(`${MODULE}\n//# sourceMappingURL=data:application/json,${ABSOLUTE.replaceAll(" ", "%20")}\n`),
  "a file of its own": { ...dep(`${MODULE}\n//# sourceMappingURL=index.js.map\n`), "node_modules/dep/index.js.map": ABSOLUTE },
};

test("the source map of a package brings no path, text or name into the bundle", async (t) => {
  for (const [name, files] of Object.entries(MAPS)) {
    for (const [way, start] of Object.entries({ used: { "src/index.js": USE }, "used and turned off": TURNED_OFF })) {
      const { everything, script, map } = await build(t, { ...files, ...start });
      assert.doesNotMatch(everything, SECRETS, `${name}, ${way}`);
      assert.equal(map.sources.includes("node_modules/dep/index.js"), way === "used", `${name}, ${way}`);
      assert.equal(await engines.V8("globalThis.out = [];", script, "JSON.stringify(out)"), "[1,2]", `${name}, ${way}`);
    }
  }
});

test("the source map of the project's own file or of a data: URL brings nothing in either", async (t) => {
  for (const [from, files] of Object.entries({
    "./dep.js": { "src/dep.js": MODULE + inline(ABSOLUTE) },
    [`data:text/javascript,${encodeURIComponent(MODULE + inline(ABSOLUTE))}`]: {},
  })) {
    const { everything } = await build(t, { "src/index.js": USE.replace('"dep"', JSON.stringify(from)), ...files });
    assert.doesNotMatch(everything, SECRETS, from.slice(0, 20));
  }
});

test("the source map of a style sheet brings nothing into the script's map", async (t) => {
  const css = `.a { top: 0 }\n/*# sourceMappingURL=data:application/json;base64,${Buffer.from(ABSOLUTE).toString("base64")} */\n`;
  for (const [way, start] of Object.entries({
    used: { "src/index.js": 'import s from "dep/a.module.css";\nimport "dep/b.css";\nout.push(typeof s.a);\n' },
    "used and turned off": {
      "node_modules/off/package.json": '{ "name": "off", "main": "index.js", "browser": { "dep/a.module.css": false, "dep/b.css": false } }',
      "node_modules/off/index.js": '"use strict";\nrequire("dep/a.module.css");\nrequire("dep/b.css");\n',
      "src/index.js": 'import "off";\nimport s from "dep/a.module.css";\nimport "dep/b.css";\nout.push(typeof s.a);\n',
    },
  })) {
    const { everything } = await build(t, { ...dep(""), "node_modules/dep/a.module.css": css, "node_modules/dep/b.css": css, ...start });
    assert.doesNotMatch(everything, SECRETS, way);
  }
});

test("what is from the project keeps its name and text", async (t) => {
  const long = `data:text/javascript,${encodeURIComponent(`export const a = 1;${"/* é */\n".repeat(80)}`)}`;
  const files = {
    ...TURNED_OFF,
    ...dep(`\uFEFF${MODULE}\n`),
    "src/index.js": `import "off";\n${USE}import { a as long } from "${long}";\nimport t from "data:text/plain;base64,w6k=";\nimport image from "./a.png";\nout.push(long, t, image);\n`,
    "src/a.png": "image",
  };
  const { map } = await build(t, files);
  assert.ok(!map.sources.includes(null as never), map.sources.join("\n"));
  assert.equal(map.sourcesContent[map.sources.indexOf("src/index.js")], files["src/index.js"]);
  for (const name of ["node_modules/dep/index.js", "src/a.png", `dataurl:${long}`]) assert.ok(map.sources.includes(name), name);
});

test("bytes that are not UTF-8 do not make a file foreign", async (t) => {
  const root = project(t, { "package.json": "{}", ...TURNED_OFF, ...dep("") });
  writeFileSync(join(root, "node_modules/dep/index.js"), Buffer.concat([Buffer.from("/* "), Buffer.from([0xe2, 0x82, 0x20, 0xe9, 0xf0, 0x9f]), Buffer.from(` */ ${MODULE}`)]));
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage });
  assert.ok(result.ok);
  assert.ok((JSON.parse(Buffer.from(result.files["bundle.js.map"]).toString()) as SourceMapPayload).sources.includes("node_modules/dep/index.js"));
});

test("invalid code in a file with a foreign map is reported without the foreign name", async (t) => {
  // esbuild accepts this, and engines do not.
  const root = project(t, { "package.json": "{}", ...TURNED_OFF, ...dep(`exports.a = 1; exports.b = /(?<x>a)(?<x>b)/;${inline(ABSOLUTE)}`) });
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage });
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics.map(({ code, source }) => [code, source]), [["BV1017", null]]);
});
