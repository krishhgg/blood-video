// A script hears when each style sheet would get its place in the page. In `out`, a `*` is such a mark.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "../src/bundle.ts";
import { CSS_MARK } from "../src/css-marks.ts";
import { engines, project } from "./run-bundle.ts";

type Files = Record<string, string>;
const apiPackage = join(import.meta.dirname, "api-double");
const LISTEN = 'globalThis.out = []; globalThis.bloodVideoCssImported = (...all) => { out.push(all.length === 0 ? "*" : "* with a value"); };';
const code = (name: string) => `out.push(${JSON.stringify(name)});\n`;

/** What the project and the marks put into `out`, the same in both engines, and the names of the rules in their order. */
async function run(t: TestContext, files: Files, before = LISTEN): Promise<[string, string]> {
  const root = project(t, { "package.json": "{}", ...files });
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage });
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  const [script, map, styles] = ["bundle.js", "bundle.js.map", "styles.css"].map((name) => Buffer.from(result.files[name as "bundle.js"]).toString()) as [string, string, string];
  assert.ok(!map.includes(JSON.stringify(CSS_MARK).slice(1, 40)) && !map.includes("blood-video-css-marks"), "the source map has nothing of the marks");
  const [first, second] = [await engines.V8(before, script, "out.join(' ')"), await engines.QuickJS(before, script, "out.join(' ')")];
  assert.equal(second, first);
  return [first, [...styles.matchAll(/^\s*\.(\w+) \{/gm)].map(([, name]) => name).join(" ")];
}

const SHEETS = { "src/a.css": ".a { top: 1px }", "src/b.css": '@import "./c.css";\n.b { top: 2px }', "src/c.css": ".c { top: 3px }", "src/one.js": code("one"), "src/two.js": code("two") };

test("each style sheet has a mark, at its place among the modules", async (t) => {
  const index = `import "./one.js"; import "./b.css"; import "./two.js"; import "./a.css"; import "./b.css"; ${code("index")}`;
  assert.deepEqual(await run(t, { ...SHEETS, "src/index.js": index }), ["one * two * index", "c b a"]);
});

test("a style sheet that is asked for later has its mark then, and once", async (t) => {
  const index = `import "./one.js"; const late = () => require("./a.css"); ${code("index")} late(); late(); ${code("then")} import("./b.css").then(() => { ${code("end")} });`;
  assert.deepEqual(await run(t, { ...SHEETS, "src/index.js": index }), ["one index * then * end", "a c b"]);
});

test("only files that have rules have a mark, also if the rules come by @import", async (t) => {
  const files = { "src/none.css": "/* nothing */", "src/only.css": '@import "./c.css";', "src/hidden.css": '@import "./none.css";' };
  const index = `import "./one.js"; import "./none.css"; import "./hidden.css"; import "./two.js"; import "./only.css"; require("./none.css"); ${code("index")}`;
  assert.deepEqual(await run(t, { ...SHEETS, ...files, "src/index.js": index }), ["one two * index", "c"]);
});

test("a CSS module gives the same names to each kind of import", async (t) => {
  const index = `import a, { box } from "./x.module.css"; import * as all from "./x.module.css"; const b = require("./x.module.css"); out.push([a.box === box, all.box === box, b.box === box, /box/.test(box), a["not-a-name"].length > 0].join());`;
  assert.deepEqual(await run(t, { "src/x.module.css": ".box { top: 0 } .not-a-name { top: 1px }", "src/index.js": index }), ["* true,true,true,true,true", "x_box"]);
});

test("a package that is bundled apart has its marks in the same order", async (t) => {
  // This one is no strict code. So there are two bundles, and each part knows of the other one's files.
  const loose = { "node_modules/loose/package.json": '{ "name": "loose", "main": "index.js" }', "node_modules/loose/index.js": `${code("loose")} require("./l.css"); exports.isLoose = (function () { return this !== undefined; })(); exports.late = () => require("./late.css"); exports.a = () => require("../../src/a.css");`, "node_modules/loose/l.css": ".l { top: 4px }", "node_modules/loose/late.css": ".late { top: 5px }" };
  const index = `import "./one.js"; import { isLoose, late, a } from "loose"; import "./two.js"; import "./a.css"; out.push(isLoose); late(); ${code("then")} a();`;
  assert.deepEqual(await run(t, { ...SHEETS, ...loose, "src/index.js": index }), ["one loose * two * true * then", "l late a"]);
});

test("a package that has no side effects has a mark where its names are used", async (t) => {
  const pure = { "node_modules/pure/package.json": '{ "name": "pure", "main": "index.js", "type": "module", "sideEffects": false }', "node_modules/pure/index.js": 'import names from "./p.module.css"; export const name = names.p;', "node_modules/pure/p.module.css": ".p { top: 0 }" };
  const index = `const late = () => import("pure"); import "./a.css"; late().then(({ name }) => { out.push(typeof name); });`;
  const [out, rules] = await run(t, { ...SHEETS, ...pure, "src/index.js": index });
  assert.deepEqual([out, rules.split(" ").sort()], ["* * string", ["a", "p_p"]]);
});

test("nothing happens if nobody listens, and a project without rules gets no code for it", async (t) => {
  assert.deepEqual(await run(t, { ...SHEETS, "src/index.js": `import "./a.css"; ${code("index")}` }, "globalThis.out = [];"), ["index", "a"]);
  const root = project(t, { "package.json": "{}", "src/none.css": "", "src/index.js": 'import "./none.css";' });
  const result = await bundle({ entry: join(root, "src/index.js"), root, apiPackage });
  assert.ok(result.ok && !Buffer.from(result.files["bundle.js"]!).toString().includes("bloodVideoCssImported"));
});

test("a style sheet in a data address has a mark, and one that a computed path finds has none", async (t) => {
  const index = `import "./one.js"; import "data:text/css,.d%20%7B%20top%3A%200%20%7D"; const name = "a"; const load = () => require("./themes/" + name + ".css"); load(); ${code("index")}`;
  assert.deepEqual(await run(t, { "src/one.js": code("one"), "src/themes/a.css": ".a { top: 0 }", "src/index.js": index }), ["one * index", "d a"]);
});

test("a style sheet that comes by an import and by @import is in the styles once, at the later place", async (t) => {
  const index = `import "./b.css"; import "./one.js"; import "./c.css"; ${code("index")}`;
  assert.deepEqual(await run(t, { ...SHEETS, "src/index.js": index }), ["* one * index", "b c"]);
});

test("an import for its effect alone that esbuild drops has no mark", async (t) => {
  // The package says that its files have no effects. So only the import that uses the names runs. The rules stay where esbuild puts them.
  const pure = { "node_modules/pure/package.json": '{ "name": "pure", "sideEffects": false }', "node_modules/pure/p.module.css": ".p { top: 0 }" };
  const files = { "src/bare.js": 'import "pure/p.module.css";', "src/names.js": 'import names from "pure/p.module.css"; out.push(typeof names.p);' };
  const index = `import "./bare.js"; import "./one.js"; import "./a.css"; import "./names.js";`;
  assert.deepEqual(await run(t, { ...SHEETS, ...pure, ...files, "src/index.js": index }), ["one * * string", "p_p a"]);
});

test("a style sheet that one package turns off and the project uses has a mark only in the project", async (t) => {
  const map = `/*# sourceMappingURL=data:application/json;base64,${Buffer.from('{"version":3,"sources":["x"],"names":[],"mappings":""}').toString("base64")} */`;
  const off = { "node_modules/off/package.json": '{ "name": "off", "main": "index.js", "browser": { "dep/m.css": false } }', "node_modules/off/index.js": `"use strict"; ${code("off")} require("dep/m.css");` };
  for (const end of ["", map]) {
    const dep = { "node_modules/dep/package.json": '{ "name": "dep" }', "node_modules/dep/m.css": `.m { top: 0 }\n${end}` };
    const index = `import "off"; import "./one.js"; import "./a.css"; import "dep/m.css"; ${code("index")}`;
    assert.deepEqual(await run(t, { ...SHEETS, ...off, ...dep, "src/index.js": index }), ["off one * * index", "a m"]);
  }
});
