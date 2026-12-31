// A source map inside a package can name any path and hold any text. None of it may get into the bundle folder.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { SourceMap, type SourceMapPayload } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { bundle } from "../src/bundle.ts";
import { mapComments } from "../src/inline-maps.ts";
import { writeBundle } from "../src/output.ts";
import { engines, project } from "./run-bundle.ts";

type Files = Record<string, string>;
const apiPackage = join(import.meta.dirname, "api-double");
const SECRETS = /someone|private|PRIVATE/i;

const mapOf = (sources: string[], more = {}) => JSON.stringify({ version: 3, sources, sourcesContent: sources.map(() => "PRIVATE TEXT"), names: ["privateName"], mappings: "AAAAA;AACA;AACA;AACA", ...more });
const inline = (map: string) => `\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(map).toString("base64")}\n`;
const ABSOLUTE = mapOf(["/home/someone/private/a.ts"]);

/** The text, and what is percent-encoded in it, also more than once. */
function decoded(text: string): string {
  const next = text.replace(/(%[0-9a-f]{2})+/gi, (found) => Buffer.from(found.replaceAll("%", ""), "hex").toString());
  return next === text ? text : `${text}\n${decoded(next)}`;
}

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
  return { diagnostics: result.diagnostics, everything: everythingIn(outFolder), script: Buffer.from(result.files["bundle.js"]).toString(), map: JSON.parse(Buffer.from(result.files["bundle.js.map"]).toString()) as SourceMapPayload };
}

const LOOSE = "exports.a = (function () { return this ? 1 : 0; })();\nexports.b = 2;";
const STRICT = '"use strict";\nexports.a = 1;\nexports.b = 2;';
const MODULE = "export const a = 1;\nexport const b = 2;";
const dep = (code: string): Files => ({ "node_modules/dep/package.json": '{ "name": "dep", "main": "index.js" }', "node_modules/dep/index.js": code });
const USE = 'import { a, b } from "dep";\nout.push(a, b);\n';
/** One package turns dep off for browsers, and the project uses it. esbuild asks for its text only once, for both. */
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
      assert.ok(map.sources.includes("node_modules/dep/index.js"), `${name}, ${way}`);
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

test("a source map in a data: URL brings nothing in, however it is encoded, and the script still runs", async (t) => {
  const inner = mapOf(["PRIVATE.ts"], { mappings: "AAAA" });
  const code = (rest: string) => `${MODULE}\n${rest}`;
  const js = (text: string) => `data:text/javascript,${encodeURIComponent(text)}`;
  const base64 = (text: string) => `data:text/javascript;base64,${Buffer.from(text).toString("base64")}`;
  const urls = {
    "with #": js(code(`//# sourceMappingURL=data:application/json,${encodeURIComponent(inner)}`)),
    "with @": js(code(`//@ sourceMappingURL=data:application/json,${encodeURIComponent(inner)}`)),
    "with a character set": js(code(`//# sourceMappingURL=data:application/json;charset=utf-8,${encodeURIComponent(inner)}`)),
    "as base64": js(code(inline(inner))),
    "base64 in base64": base64(code(inline(inner))),
    "in a data: URL inside": js(`export * from ${JSON.stringify(base64(code(inline(inner))))};`),
  };
  for (const [name, url] of Object.entries(urls)) {
    const written = JSON.stringify(url);
    const ways: Record<string, Files> = {
      direct: { "src/index.js": `import { a, b } from ${written};\nout.push(a, b);\n` },
      "through another file": { "src/index.js": 'import { a, b } from "./dep.js";\nout.push(a, b);\n', "src/dep.js": `export * from ${written};\nout.push();\n` },
      "with escapes": { "src/index.js": `import { a, b } from ${written.replace("data:", "\\x64ata:")};\nout.push(a, b);\n` },
      "in a package": { ...dep(`export * from ${written};\nout.push();\n`), "src/index.js": USE },
    };
    for (const [way, files] of Object.entries(ways)) {
      const { everything, script } = await build(t, files);
      // Text in base64 inside other base64 needs a second look.
      const again = [...decoded(everything).matchAll(/[\w+/]{16,}={0,2}/g)].map(([found]) => decoded(Buffer.from(found, "base64").toString())).join("\n");
      assert.doesNotMatch(`${decoded(everything)}\n${again}`, SECRETS, `${name}, ${way}`);
      assert.equal(await engines.V8("globalThis.out = [];", script, "JSON.stringify(out)"), "[1,2]", `${name}, ${way}`);
    }
  }
});

test("a file with too many data: URLs in each other, or with too many source maps, loses its text", async (t) => {
  const base64 = (text: string) => `data:text/javascript;base64,${Buffer.from(text).toString("base64")}`;
  let deep = `globalThis.y = 2;${inline(ABSOLUTE)}`;
  for (let i = 0; i < 10; i++) deep = `import "${base64(deep)}";`;
  const files = {
    "in comments": `import "data:text/javascript,globalThis.x=1;//${"data:,".repeat(5000)}a";\nout.push(2);\n`,
    "in imports": `${deep}\nout.push(y);\n`,
    "many source maps": `out.push(2);\n${`//# sourceMappingURL=data:application/json,${encodeURIComponent(ABSOLUTE)}\n`.repeat(3000)}`,
    "many imports": `${Array.from({ length: 101 }, (_, i) => `import "${base64(`var a${i};${inline(ABSOLUTE)}`)}";\n`).join("")}out.push(2);\n`,
  };
  // 60 of each: neither is over the limit alone.
  const both = files["many imports"].split("\n").slice(0, 60).join("\n");
  const reasons: Record<string, [code: string, why: RegExp]> = {
    "in comments": [files["in comments"], /more than 7 others inside/],
    "in imports": [files["in imports"], /more than 7 others inside/],
    "many source maps": [files["many source maps"], /more than 100 source maps/],
    "many imports": [files["many imports"], /more than 100 source maps/],
    "many of both": [`${both}\nout.push(2);\n${`//# sourceMappingURL=data:application/json,${encodeURIComponent(ABSOLUTE)}\n`.repeat(60)}`, /more than 100 source maps/],
    escapes: [`import "\\x64ata:text/javascript,1;${encodeURIComponent(inline(ABSOLUTE))}";\nout.push(2);\n`, /written with escapes/],
  };
  for (const [name, [code, why]] of Object.entries(reasons)) {
    const { diagnostics, everything, script, map } = await build(t, { "src/index.js": code });
    assert.doesNotMatch(everything, SECRETS, name);
    assert.equal(map.sourcesContent[map.sources.indexOf("src/index.js")], null, name);
    assert.equal(await engines.V8("globalThis.out = [];", script, "JSON.stringify(out)"), "[2]", name);
    assert.deepEqual(diagnostics.map(({ code, severity, source }) => [code, severity, source?.file]), [["BV1023", "warning", "src/index.js"]], name);
    assert.match(diagnostics[0]?.message ?? "", why, name);
  }
});

test("a file keeps its text with up to 100 source maps of its own", async (t) => {
  const comment = `//# sourceMappingURL=data:application/json,${encodeURIComponent(ABSOLUTE)}\n`;
  const url = (i: number) => `import "data:text/javascript;base64,${Buffer.from(`var a${i};${inline(ABSOLUTE)}`).toString("base64")}";\n`;
  for (const [imports, comments] of [[0, 99], [0, 100], [0, 101], [40, 60], [40, 61], [100, 0]] as const) {
    const name = `${imports} imports, ${comments} comments`;
    const code = `${Array.from({ length: imports }, (_, i) => url(i)).join("")}out.push(2);\n${comment.repeat(comments)}`;
    const { diagnostics, everything, map } = await build(t, { "src/index.js": code });
    const text = map.sourcesContent[map.sources.indexOf("src/index.js")];
    assert.doesNotMatch(everything, SECRETS, name);
    assert.deepEqual(diagnostics.map(({ code }) => code), imports + comments > 100 ? ["BV1023"] : [], name);
    assert.equal(text?.includes("out.push(2);") ?? false, imports + comments <= 100, name);
  }
});

test("the search for source maps in comments reads the text once and stops at the limit", () => {
  const start = "//# sourceMappingURL=data:";
  const some = `${start}a,b\n${start}\n${start}${start}x,y ${start},`;
  assert.deepEqual(mapComments(some, 10).map((at) => some.slice(at)), [some.slice(some.indexOf("b\n")), `y ${start},`, ""]);
  assert.equal(mapComments(`${start},\n`.repeat(50), 7).length, 7);
  // 8 times the text takes 8 times as long, and 64 times if each start reads the rest of the line.
  const time = (count: number) => {
    const text = start.repeat(count);
    return Math.min(...Array.from({ length: 5 }, () => {
      const before = process.hrtime.bigint();
      assert.deepEqual(mapComments(text, 10), []);
      return Number(process.hrtime.bigint() - before);
    }));
  };
  assert.ok(time(24_000) < 24 * time(3000));
});

test("only a comment loses its source map, and the same words in a string or in JSX stay", async (t) => {
  const url = "data:application/json,";
  const kept = [
    `const text = "//# sourceMappingURL=${url}abc"; const more = '/*@ sourceMappingURL=${url}abc */';`,
    `const regex = /# sourceMappingURL=data:text,a/; const long = \``,
    `//# sourceMappingURL=${url}abc`,
    `\`;`,
    `export const Title = () => <p>//# sourceMappingURL=${url}abc</p>;`,
  ].join("\n");
  const secret = encodeURIComponent(ABSOLUTE);
  const code = `${kept}\nconst both = "//# sourceMappingURL=${url}abc"; //# sourceMappingURL=${url}${secret}*/${secret}\n/*@ sourceMappingURL=${url}${secret} */ out.push(text, more, both);\n//# sourceMappingURL=${url}${secret}\n`;
  const { everything, map } = await build(t, { "src/index.js": code });
  assert.doesNotMatch(everything, SECRETS);
  const cut = `${kept}\nconst both = "//# sourceMappingURL=${url}abc"; //# sourceMappingURL=${url}\n/*@ sourceMappingURL=${url}*/ out.push(text, more, both);\n//# sourceMappingURL=${url}\n`;
  assert.equal(map.sourcesContent[map.sources.indexOf("src/index.js")]?.replace(/\n\/\/# sourceMappingURL=data:application\/json,(\{\})?$/, ""), cut);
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
  const json = "data:application/json;base64,IsOpIg==";
  const files = {
    ...TURNED_OFF,
    ...dep(`\uFEFF${MODULE}\n`),
    "src/index.js": `import "off";\n${USE}import { a as long } from "${long}";\nimport t from "${json}";\nimport image from "./a.png";\nout.push(long, t, image);\n`,
    "src/a.png": "image",
  };
  const { map } = await build(t, files);
  assert.ok(!map.sources.includes(null as never), map.sources.join("\n"));
  assert.equal(map.sourcesContent[map.sources.indexOf("src/index.js")], files["src/index.js"]);
  for (const name of ["node_modules/dep/index.js", "src/a.png", `dataurl:${long}`, `dataurl:${json}`]) assert.ok(map.sources.includes(name), name);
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
  assert.deepEqual(result.diagnostics.map(({ code, source }) => [code, source]), [["BV1017", { file: "node_modules/dep/index.js", line: 1, column: 28 }]]);
});

test("a foreign map that names a file of the bundle with its real text is not believed", async (t) => {
  const own = "globalThis.own = 1;\n";
  const foreign = (source: string) => inline(mapOf([source], { sourcesContent: [own], mappings: "AAAAA" }));
  // As in Node, "type": "module" makes the default import the whole of module.exports. That must not get lost.
  const files = {
    "own.js": own,
    "node_modules/dep/package.json": '{ "name": "dep", "main": "index.js", "type": "module" }',
    "node_modules/dep/index.js": `import whole from "babel";\nout.push(typeof whole.default);\nexport const dep = 2;${foreign("../../own.js")}`,
    "node_modules/babel/package.json": '{ "name": "babel", "main": "index.js" }',
    "node_modules/babel/index.js": '"use strict";\nexports.__esModule = true;\nexports.default = 1;\n',
  };
  const off = (code: string) => ({ "node_modules/off/package.json": TURNED_OFF["node_modules/off/package.json"], "node_modules/off/index.js": code });
  const start = 'import off from "off";\nimport "../own.js";\nimport { dep } from "dep";\nout.push(Object.keys(off.dep).length, dep);\n';
  const url = (code: string) => ({ "src/index.js": `import "../own.js";\nimport { dep } from "data:text/javascript${code}";\nout.push("number", 0, dep);\n` });
  const inUrl = `export const dep = 2;${foreign("own.js")}`;
  for (const [name, wanted, more] of [
    ["turned off by another package", "node_modules/dep/index.js", { ...off('"use strict";\nexports.dep = require("dep");\n'), "src/index.js": start }],
    ["the same in loose mode", "node_modules/dep/index.js", { ...off('exports.dep = require("dep");\n'), "src/index.js": start }],
    ["data: URL", null, url(`,${encodeURIComponent(inUrl)}`)],
    ["data: URL in base64", null, url(`;base64,${Buffer.from(inUrl).toString("base64")}`)],
  ] as const) {
    const { everything, script, map } = await build(t, { ...files, ...more });
    assert.equal(await engines.V8("globalThis.out = [];", script, "out.join()"), "number,0,2", name);
    assert.doesNotMatch(everything, SECRETS, name);
    const lines = script.split("\n");
    const line = lines.findIndex((one) => / dep = 2;/.test(one));
    const entry = new SourceMap(map).findEntry(line, lines[line]?.search(/dep = 2/) ?? 0);
    assert.equal(("originalSource" in entry && entry.originalSource) || null, wanted, name);
  }
});
