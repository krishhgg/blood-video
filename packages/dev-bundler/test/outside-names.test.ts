// A package can be linked from any place of a machine. The bundle must not tell where that is.
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync } from "node:fs";
import { SourceMap, type SourceMapPayload } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { type BundleOptions, bundle } from "../src/bundle.ts";
import { sourcePath } from "../src/source-map.ts";
import { engines, project } from "./run-bundle.ts";

const apiPackage = join(import.meta.dirname, "api-double");
const manifest = (name: string, more = {}) => JSON.stringify({ name, main: "index.js", ...more });

async function build(root: string, options: Partial<BundleOptions> = {}) {
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage, ...options });
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  const files = Object.fromEntries(Object.entries(result.files).map(([name, contents]) => [name, Buffer.from(contents).toString()]));
  const map = JSON.parse(files["bundle.js.map"] ?? "") as SourceMapPayload;
  const script = files["bundle.js"] ?? "";
  /** The file and the line that the map has for the line with this text. */
  const placeOf = (code: string) => {
    const lines = script.split("\n");
    const line = lines.findIndex((one) => one.includes(code));
    assert.notEqual(line, -1, code);
    const entry = new SourceMap(map).findEntry(line, lines[line]?.indexOf(code) ?? 0);
    return "originalSource" in entry && entry.originalSource ? [sourcePath(entry.originalSource), entry.originalLine + 1] : null;
  };
  return { files, script, map, placeOf, everything: Object.values(files).join("\n") };
}

test("no file of the bundle names the folder of a linked package", async (t) => {
  // Quotes, letters that esbuild escapes, and the ends of comments.
  const folder = "PRIVATE é \"'x";
  const top = project(t, {
    [`${folder}/ui/package.json`]: manifest("ui", { type: "module", browser: { "./off.cjs": false } }),
    [`${folder}/ui/index.js`]: `import other from "other"; import "inner"; import off from "./off.cjs"; import plain from "./plain.cjs"; import data from "./é #.json"; import image from "./i.png"; import "./a.css"; import names from "./m.module.css"; import { A } from "./a.jsx";
const load = (name) => require(\`./many/\${name}.cjs\`).name;
out.push(other, Object.keys(off).length, plain.sloppy, data.d, image.slice(-5), typeof names.m, load("a"), load("b"));
globalThis.element = A({ x: 1 });
import("./lazy.js").then(({ default: lazy }) => out.push(lazy));
`,
    [`${folder}/ui/plain.cjs`]: 'exports.sloppy = (function () { return this !== undefined; })(); exports.off = require("./off.cjs"); exports.jsx = require("./a.jsx");\n',
    [`${folder}/ui/off.cjs`]: "throw new Error('turned off');\n",
    [`${folder}/ui/a.jsx`]: "export const A = (props) => (\n  <div>\n    <b {...props} key=\"k\" />\n  </div>\n);\n",
    [`${folder}/ui/a.css`]: '@import "./b.css";\n.a { background: url(./i.png) }\n',
    [`${folder}/ui/b.css`]: ".b { top: 0 }\n",
    [`${folder}/ui/m.module.css`]: ".m { top: 0 }\n",
    [`${folder}/ui/é #.json`]: '{ "d": 7 }',
    [`${folder}/ui/i.png`]: "png",
    [`${folder}/ui/lazy.js`]: 'export default "lazy";\n',
    [`${folder}/ui/many/a.cjs`]: 'exports.name = "many a";\n',
    [`${folder}/ui/many/b.cjs`]: 'exports.name = "many b";\n',
    [`${folder}/ui/node_modules/inner/package.json`]: manifest("inner"),
    [`${folder}/ui/node_modules/inner/index.js`]: 'out.push("inner");\nexport {};\n',
    // Beside the linked package. The project has no path to it.
    [`${folder}/node_modules/other/package.json`]: manifest("other"),
    [`${folder}/node_modules/other/index.js`]: 'module.exports = "other";\n',
    "project/package.json": "{}",
    // The project's own text stays, also if it looks like one of the comments.
    "project/src/index.js": 'globalThis.text = `\n// ../elsewhere/a.js\n`;\nimport "ui";\n',
  });
  const root = join(top, "project");
  mkdirSync(join(root, "node_modules"));
  symlinkSync(join(top, folder, "ui"), join(root, "node_modules/ui"), "junction");
  const { files, script, map, placeOf, everything } = await build(root);
  assert.doesNotMatch(everything, /PRIVATE/);
  assert.equal(await engines.QuickJS("globalThis.out = [];", script, "out.join() + text"), "inner,other,0,true,7,i.png,string,many a,many b,lazy\n// ../elsewhere/a.js\n");
  assert.deepEqual(placeOf('out.push("inner")'), ["node_modules/ui/node_modules/inner/index.js", 1]);
  assert.deepEqual(placeOf('exports.name = "many b"'), ["node_modules/ui/many/b.cjs", 1]);
  assert.deepEqual(placeOf("globalThis.element ="), ["node_modules/ui/index.js", 4]);
  // JSX and keyed JSX name the same file as the map.
  assert.match(script, /fileName: "node_modules\/ui\/a\.jsx",\n/);
  assert.match(script, /positions = \[\["node_modules\/ui\/a\.jsx",3,5\]\]/);
  assert.equal(placeOf('module.exports = "other"'), null);
  assert.ok(map.sources.every((source, index) => source !== null || map.sourcesContent[index] === null));
  assert.match(script, /\/\/ \(outside 1\)\/node_modules\/other\/index\.js\n/);
  assert.deepEqual([...(files["styles.css"] ?? "").matchAll(/\/\* (.*) \*\//g)].map(([, name]) => name).sort(), ["a.css", "b.css", "m.module.css"].map((name) => `node_modules/ui/${name}`));
});

test("two files outside with the same name in their packages stay two files", async (t) => {
  // Both run in loose mode, where the script finds a file by its name.
  const other = (value: string) => `exports.value = (function () { return this ? ${value} : 0; })();\n`;
  const files = Object.fromEntries(
    ["one", "two"].flatMap((name, index) => [
      [`PRIVATE/${name}/${name}/package.json`, manifest(name)],
      [`PRIVATE/${name}/${name}/index.js`, 'exports.value = require("other").value;\n'],
      [`PRIVATE/${name}/node_modules/other/package.json`, manifest("other")],
      [`PRIVATE/${name}/node_modules/other/index.js`, other(String(index + 1))],
    ]),
  );
  const top = project(t, { ...files, "project/package.json": "{}", "project/src/index.js": 'import one from "one";\nimport two from "two";\nout.push(one.value, two.value);\n' });
  mkdirSync(join(top, "project/node_modules"));
  for (const name of ["one", "two"]) symlinkSync(join(top, "PRIVATE", name, name), join(top, "project/node_modules", name), "junction");
  const { script, everything } = await build(join(top, "project"));
  assert.doesNotMatch(everything, /PRIVATE/);
  assert.equal(await engines.V8("globalThis.out = [];", script, "out.join()"), "1,2");
  for (const number of [1, 2]) assert.ok(script.includes(`loose["(outside ${number})/node_modules/other/index.js"] =`), String(number));
});

test("packages of a workspace and folders that the user allows keep a path that leads to them", async (t) => {
  const top = project(t, {
    "node_modules/hoisted/package.json": manifest("hoisted"),
    "node_modules/hoisted/index.js": "globalThis.hoisted = 1;\n",
    "packages/ui/package.json": manifest("@own/ui"),
    "packages/ui/index.js": "globalThis.ui = 1;\n",
    "shared/a.js": "globalThis.shared = 1;\n",
    "apps/video/package.json": "{}",
    "apps/video/src/index.js": 'import "hoisted";\nimport "@own/ui";\nimport "../../../shared/a.js";\nglobalThis.own = 1;\n',
  });
  mkdirSync(join(top, "node_modules/@own"));
  symlinkSync(join(top, "packages/ui"), join(top, "node_modules/@own/ui"), "junction");
  const { placeOf } = await build(join(top, "apps/video"), { alsoRead: ["../../shared"] });
  assert.deepEqual(["hoisted", "ui", "shared", "own"].map((name) => placeOf(`globalThis.${name} = 1`)), [
    ["../../node_modules/hoisted/index.js", 1],
    ["../../node_modules/@own/ui/index.js", 1],
    ["../../shared/a.js", 1],
    ["src/index.js", 4],
  ]);
});

test("the modules that the bundler makes up do not tell where the API package is", async (t) => {
  const api = join(import.meta.dirname, "../../api");
  const code = 'import { createPortal } from "react-dom";\nimport { createRoot } from "react-dom/client";\nimport { loadFont } from "@remotion/google-fonts/TitanOne";\nglobalThis.out = [createPortal, createRoot, loadFont];\n';
  const { map, everything } = await build(project(t, { "src/index.js": code }), { apiPackage: api });
  const made = map.sourcesContent.filter((text) => /^import \{ (createPortal as part|createRoot as part|googleFont) \} from "\.\/src\//.test(text ?? ""));
  assert.equal(made.length, 3);
  assert.ok(!everything.includes(JSON.stringify(api).slice(1, -1)));
});
