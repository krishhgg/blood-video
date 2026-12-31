// Which build of a package is used, and what an import of react-dom gives.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "../src/bundle.ts";
import { pageProblems } from "../src/react-dom.ts";
import { engines, project } from "./run-bundle.ts";

type Files = Record<string, string>;
const apiPackage = join(import.meta.dirname, "api-double");
const pkg = (name: string, files: Files, manifest: object = {}): Files => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({ name, module: "index.js", ...manifest }),
  ...Object.fromEntries(Object.entries(files).map(([path, code]) => [`node_modules/${name}/${path}`, code])),
});
function build(t: TestContext, files: Files) {
  const root = project(t, { "package.json": "{}", ...files });
  return bundle({ entry: join(root, "src/index.js"), root, apiPackage });
}
/** What the project puts into `out`. `expected` are the features of the warnings. */
async function outOf(t: TestContext, files: Files, expected: string[] = []): Promise<unknown[]> {
  const result = await build(t, files);
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.diagnostics.map(({ severity, feature }) => `${severity} ${feature}`), expected.map((feature) => `warning ${feature}`));
  assert.ok(!result.inputs.some(({ path }) => path.includes("npm/react-dom")), "the npm package is never bundled");
  const script = Buffer.from(result.files["bundle.js"]).toString();
  const [v8, quickjs] = await Promise.all([engines.V8, engines.QuickJS].map((run) => run("globalThis.out = [];", script, "JSON.stringify(out)")));
  assert.equal(quickjs, v8);
  return JSON.parse(v8 ?? "") as unknown[];
}
async function errorsOf(t: TestContext, files: Files): Promise<string[]> {
  const { ok, diagnostics } = await build(t, files);
  assert.equal(ok, false, "the bundle must fail");
  const errors = diagnostics.filter(({ severity }) => severity === "error");
  for (const { fix } of errors) assert.notEqual(fix, "");
  return errors.map(({ code, severity, feature, source }) => `${severity} ${code} ${feature} ${source ? `${source.file}:${source.line}:${source.column}` : "-"}`).sort();
}

test("the build for browsers is used and never the one for workers, in the order of the package", async (t) => {
  const builds = (...names: string[]) => ({
    files: Object.fromEntries(names.map((name) => [`${name}.js`, `export default ${JSON.stringify(name)};\n`])),
    exports: Object.fromEntries(names.map((name) => [name, `./${name}.js`])),
  });
  const packages = {
    "worker-first": builds("worker", "browser", "default"),
    "browser-first": builds("browser", "worker", "default"),
    "no-worker": builds("node", "browser", "default"),
    "module-only": builds("node", "module", "default"),
    "worker-only": builds("worker", "default"),
    neither: builds("node", "deno", "default"),
  };
  const names = Object.keys(packages);
  const wanted = ["browser", "browser", "browser", "module", "default", "default"];
  const code = names.map((name, index) => `import p${index} from "${name}"; out.push(p${index});\n`).join("");
  const files = Object.entries(packages).map(([name, { files, exports }]) => pkg(name, files, { exports }));
  assert.deepEqual(await outOf(t, Object.assign({ "src/index.js": code }, ...files) as Files), wanted);
});

test("a package that makes styles gives its rule in every frame, as its build for browsers does", async (t) => {
  // The build for servers writes a rule down once, for the one page that it makes. The one for browsers knows what is in the page.
  const server = 'const given = new Set();\nexport const rule = (name) => given.has(name) ? "" : (given.add(name), `.${name}{color:red}`);\n';
  const browser = 'export const rule = (name) => `.${name}{color:red}`;\n';
  const files = {
    "src/index.js": 'import { rule } from "styles"; for (const frame of [0, 1, 2]) out.push(rule("a"));\n',
    ...pkg("styles", { "server.js": server, "browser.js": browser }, { exports: { worker: "./server.js", node: "./server.js", browser: "./browser.js", default: "./server.js" } }),
  };
  assert.deepEqual(await outOf(t, files), [".a{color:red}", ".a{color:red}", ".a{color:red}"]);
});

test("decode-named-character-reference gets its default build, from a package, the project and require()", async (t) => {
  const name = "decode-named-character-reference";
  const builds = { "index.dom.js": 'const element = document.createElement("i");\nexport const decode = () => element;\n', "index.js": 'export const decode = (name) => name === "amp" && "&";\n' };
  const targets = { worker: "./index.js", browser: "./index.dom.js", default: "./index.js" };
  const use = `import { decode } from "${name}"; out.push(decode("amp"));\n`;
  // Its versions list the builds in these two ways.
  for (const exports of [targets, { ".": targets }]) {
    const files = {
      ...pkg(name, builds, { type: "module", exports }),
      ...pkg("markdown", { "index.js": use }),
      ...pkg("older", { "index.js": `out.push(require("${name}").decode("amp"));\n` }, { main: "index.js", module: undefined }),
      "src/index.js": `import "markdown"; import "older"; ${use}`,
    };
    assert.deepEqual(await outOf(t, files), ["&", "&", "&"]);
  }
  // Each package keeps the copy that it installed.
  const own = pkg(name, { ...builds, "index.js": 'export const decode = () => "own";\n' }, { type: "module", exports: targets });
  const nested = Object.fromEntries(Object.entries(own).map(([path, code]) => [`node_modules/markdown/${path}`, code]));
  assert.deepEqual(await outOf(t, { "src/index.js": `import "markdown"; ${use}`, ...pkg(name, builds, { type: "module", exports: targets }), ...pkg("markdown", { "index.js": use }), ...nested }), ["own", "&"]);
  assert.deepEqual(await errorsOf(t, { "src/index.js": use }), [`error BV1004 ${name} src/index.js:1:24`]);
});

test("flushSync and unstable_batchedUpdates can be imported, in each of these ways", async (t) => {
  const use = "out.push(flushSync(() => 1), unstable_batchedUpdates((n) => n + 1, 1));\n";
  assert.deepEqual(
    await outOf(t, {
      "src/index.js": `import { flushSync, unstable_batchedUpdates } from "react-dom"; import "named"; import "object"; import "again"; import "required"; import "both"; import "development";\n${use}`,
      ...pkg("named", { "index.js": 'import { flushSync as f } from "react-dom";\nout.push(f(() => "named"));\n' }),
      ...pkg("object", { "index.js": 'import * as ReactDOM from "react-dom";\nout.push(ReactDOM.flushSync(() => "object"), ReactDOM["flushSync"](() => "text"));\n' }),
      ...pkg("again", { "index.js": 'import * as some from "./some.js";\nout.push(some.flushSync(() => "again"), Object.keys(some));\n', "some.js": 'export { flushSync } from "react-dom";\n' }),
      // require() of an ES module makes esbuild wrap it, and what it imports.
      ...pkg("required", { "index.js": 'out.push(require("inner").run());\n' }, { main: "index.js", module: undefined }),
      ...pkg("inner", { "index.js": 'import * as ReactDOM from "react-dom";\nexport const run = () => ReactDOM.flushSync(() => "inner");\n' }),
      // import and exports in one file.
      ...pkg("both", { "index.js": 'import { flushSync } from "react-dom";\nexports.a = flushSync(() => "both");\nout.push(exports.a);\n' }),
      ...pkg("development", { "index.js": 'import * as ReactDOM from "react-dom";\nif (process.env.NODE_ENV !== "production") console.log(ReactDOM);\nout.push(ReactDOM.flushSync(() => "production"));\n' }),
      // None has a warning. esbuild keeps react-dom as a whole for "inner" and "both", but they use nothing that needs a page.
    }),
    ["named", "object", "text", "again", ["flushSync"], "inner", "both", "production", 1, 2],
  );
});

test("what needs a page can be imported in every way, and is an error only when it is called", async (t) => {
  const has = "out.push(typeof createPortal);\n";
  const [whole, portal] = ["react-dom", "react-dom: createPortal"];
  // The last ones are the features of the warning.
  const cases: [string, unknown[], ...string[]][] = [
    [`import { createPortal } from "react-dom"; ${has}`, ["function"], portal],
    ['import * as ReactDOM from "react-dom";\nout.push(typeof ReactDOM.createPortal);', ["function"], portal],
    ['import ReactDOM from "react-dom"; out.push(ReactDOM.flushSync(() => 1), typeof ReactDOM.createPortal);', [1, "function"], whole],
    [`import * as ReactDOM from "react-dom";\nconst { createPortal } = ReactDOM; ${has}`, ["function"], whole],
    ['import * as ReactDOM from "react-dom";\nout.push(typeof ReactDOM["create" + "Portal".slice(out.length)], "render" in { ...ReactDOM });', ["function", false], whole],
    ['export * from "react-dom"; out.push(1);', [1]],
    [`const { createPortal, flushSync } = require("react-dom"); out.push(flushSync(() => 1)); ${has}`, [1, "function"], whole],
    // How compilers write a default import and an import of everything in CommonJS.
    ['const dom = require("react-dom"); const { default: a } = dom && dom.__esModule ? dom : { default: dom }; out.push(a.flushSync(() => 1));', [1], whole],
    ['import { createRoot } from "react-dom/client"; import * as client from "react-dom/client"; import whole from "react-dom/client"; out.push(typeof createRoot, client.createRoot === createRoot, whole.createRoot === createRoot);', ["function", true, true], "react-dom/client"],
    ['import("react-dom").then(({ default: all, createPortal }) => out.push(all.flushSync(() => 1), typeof createPortal));', [1, "function"], whole],
    ['import { createRoot } from "react-dom/client"; try { createRoot(); } catch (error) { out.push(error.message); }', ["createRoot was called"], "react-dom/client: createRoot"],
    ['import { createPortal, flushSync } from "react-dom"; export const unused = () => createPortal(); out.push(flushSync(() => 1));', [1]],
    ['import ReactDOM from "react-dom"; export const unused = () => ReactDOM.createPortal(); out.push(1);', [1]],
  ];
  await Promise.all(
    cases.flatMap(([code, out, ...features]) => [
      outOf(t, { "src/index.js": 'import "dep";\n', ...pkg("dep", { "index.js": code }) }, features).then((found) => assert.deepEqual(found, out, code)),
      outOf(t, { "src/index.js": code }).then((found) => assert.deepEqual(found, out, code)),
      outOf(t, { "src/index.js": `import ${JSON.stringify(`data:text/javascript,${encodeURIComponent(code)}`)};\n` }, features).then((found) => assert.deepEqual(found, out, code)),
    ]),
  );
});

test("a package whose portal is in the bundle has a warning, because it may leave it out in silence", async (t) => {
  const files: Files = {
    ...pkg("parts", {
      "index.js": 'export { Button } from "./button.js";\nexport { Dialog, Menu } from "./dialog.js";\n',
      "button.js": 'import * as ReactDOM from "react-dom";\nexport const Button = () => ReactDOM.flushSync(() => 1);\n',
      "dialog.js": '\n  import { createPortal } from "react-dom";\nexport const Dialog = () => typeof window === "undefined" ? null : createPortal();\nexport const Menu = () => createPortal();\n',
    }, { sideEffects: false }),
    ...pkg("@some/tip", { "index.js": 'const dom = require("react-dom");\nexports.Tip = () => dom.createPortal();\n' }, { main: "index.js", module: undefined }),
  };
  const warnings = async (code: string) => {
    const { ok, diagnostics } = await build(t, { ...files, "src/index.js": code });
    assert.ok(ok);
    return diagnostics.map(({ severity, code, feature, source, message }) => `${severity} ${code} ${feature} ${source?.file}:${source?.line}:${source?.column} ${/"(.*?)"/.exec(message)?.[1]}`);
  };
  const parts = "warning BV1006 react-dom: createPortal node_modules/parts/dialog.js:2:12 parts";
  assert.deepEqual(await warnings('import { Button } from "parts"; out.push(Button());\n'), []);
  assert.deepEqual(await warnings('import { Dialog } from "parts"; out.push(Dialog());\n'), [parts]);
  assert.deepEqual(await warnings('import * as all from "parts"; import { Tip } from "@some/tip"; out.push(all, Tip);\n'), ["warning BV1006 react-dom node_modules/@some/tip/index.js:1:21 @some/tip", parts]);
  // Each copy of a package that is still needed.
  const [outer, inner] = ["node_modules/parts", "node_modules/outer/node_modules/parts"];
  for (const [path, text] of Object.entries(files)) if (path.startsWith(`${outer}/`)) files[path.replace(outer, inner)] = text;
  Object.assign(files, pkg("outer", { "index.js": 'export { Dialog } from "parts";\n' }));
  assert.deepEqual(await warnings('import { Dialog } from "parts"; import * as outer from "outer"; out.push(Dialog, outer);\n'), [parts.replace(outer, inner), parts]);
  // A call of the project's own is an error where it happens.
  assert.deepEqual(await warnings('import { createPortal } from "react-dom"; out.push(() => createPortal());\n'), []);
});

test("two files that pass on everything of react-dom pass on the same", async (t) => {
  const all = 'export * from "react-dom";\nexport { default as whole } from "react-dom";\n';
  const use = (from: string) => `import { createPortal, whole } from "${from}";\nout.push(typeof createPortal, whole.createPortal === createPortal);\n`;
  const both = 'export * from "./a.js";\nexport * from "./b.js";\n';
  assert.deepEqual(await outOf(t, { "src/a.js": all, "src/b.js": all, "src/both.js": both, "src/index.js": use("./both.js") }), ["function", true]);
  const inOne = { ...pkg("dep", { "a.js": all, "b.js": all, "index.js": both }), "src/index.js": use("dep") };
  assert.deepEqual(await outOf(t, inOne, ["react-dom"]), ["function", true]);
  // Of two packages, nobody can tell which one it is.
  const inTwo = { ...pkg("a", { "index.js": all }), ...pkg("@b/b", { "index.js": all }), ...pkg("both", { "index.js": 'export * from "a";\nexport * from "@b/b";\n' }), "src/index.js": use("both") };
  assert.deepEqual(await outOf(t, inTwo, ["react-dom"]), ["function", true]);
  const messages = async (files: Files) => (await build(t, files)).diagnostics.map(({ message }) => message.split(" takes ")[0]);
  assert.deepEqual([await messages(inOne), await messages(inTwo)], [['the package "dep"'], ['one of these: the package "@b/b" and the package "a". It']]);
});

test("a portal in a file that is also loaded later is still the one of its package", async (t) => {
  const menu = 'import { createPortal } from "react-dom";\nexport const Menu = () => typeof createPortal;\n';
  const files = {
    ...pkg("a", { "index.js": 'export { Menu } from "./between.js";\nexport const load = () => import("./menu.js");\n', "between.js": 'export { Menu } from "./menu.js";\n', "menu.js": menu }, { sideEffects: false }),
    ...pkg("b", { "index.js": 'export { flushSync } from "react-dom";\n' }),
    "src/index.js": 'import { Menu, load } from "a";\nimport { flushSync } from "b";\nout.push(Menu(), typeof load, flushSync(() => 1));\n',
  };
  assert.deepEqual(await outOf(t, files, ["react-dom: createPortal"]), ["function", "function", 1]);
  const [warning] = (await build(t, files)).diagnostics;
  assert.deepEqual([warning?.message.split(" has ")[0], warning?.source?.file], ['the package "a"', "node_modules/a/menu.js"]);
});

test("a file that is also loaded later, or that require() loads, has a warning for exactly what it uses", async (t) => {
  const cases: [string, ...string[]][] = [
    ['import { flushSync } from "react-dom";\nexport const go = () => flushSync(() => 1);\n'],
    ['import { createPortal } from "react-dom";\nexport const go = () => createPortal(null, null);\n', "react-dom: createPortal"],
    ['import { createPortal } from "react-dom";\nexports.go = () => createPortal(null, null);\n', "react-dom: createPortal"],
    ['import * as all from "react-dom";\nexport const go = () => all.createPortal(null, null);\n', "react-dom: createPortal"],
    ['export * from "react-dom";\nexport const go = () => 1;\n', "react-dom: createPortal"],
    ['import all from "react-dom";\nexport const go = () => all.flushSync(() => 1);\n', "react-dom"],
    ['import * as all from "react-dom";\nexport const go = (name) => all[name];\n', "react-dom"],
    ['export const go = () => import("react-dom");\n', "react-dom"],
    ['export const go = () => require("react-dom");\n', "react-dom"],
  ];
  for (const [code, ...wanted] of cases) {
    const files = (index: string) => ({ ...pkg("a", { "index.js": index, "go.js": code }, { sideEffects: false }), "src/index.js": 'import { go, load } from "a";\nout.push(typeof go, typeof load);\n' });
    for (const index of ['export { go } from "./go.js";\nexport const load = () => import("./go.js");\n', 'export { go } from "./go.js";\nexport const load = () => require("./go.js");\n'])
      assert.deepEqual(await outOf(t, files(index), wanted), ["function", "function"], code + index);
  }
});

test("the project is bundled once more for react-dom only if a package may need a warning", async (t) => {
  const root = project(t, pkg("a", { "index.js": 'import dom from "react-dom";\n' }));
  // How often the project is bundled if these files import react-dom and esbuild has kept all of it, and who gets the warning.
  const count = async (...files: string[]) => {
    const imports = [{ path: "blood-video:react-dom", kind: "import-statement" as const }];
    const inputs = Object.fromEntries(files.map((file) => [file, { bytes: 1, imports }]));
    const sizes = new Map(["default", "createPortal"].map((part) => [`blood-video:react-dom/part/${part}/used`, 1]));
    let bundled = 1;
    const found = await pageProblems(root, "blood-video", { inputs, sizes }, async () => {
      bundled += 1;
      return { inputs, sizes };
    });
    return [bundled, found.map(({ message }) => message.split(" takes")[0])];
  };
  assert.deepEqual(await count("src/index.js"), [1, []]);
  assert.deepEqual(await count("src/index.js", "src/more.js"), [1, []]);
  assert.deepEqual(await count("node_modules/a/index.js"), [2, ['the package "a"']]);
  assert.deepEqual(await count("src/index.js", "node_modules/a/index.js"), [2, ['the package "a"']]);
});

test("a name that this version of React does not have is an error, also in a dependency, and so is another entry point", async (t) => {
  const cases: [string, string, string][] = [
    ['import { findDOMNode } from "react-dom"; findDOMNode();', "react-dom: findDOMNode", "1:10"],
    ['import * as ReactDOM from "react-dom";\nexport const unused = () => ReactDOM.render();', "react-dom: render", "2:38"],
    ['export { hydrate } from "react-dom";', "react-dom: hydrate", "1:10"],
    ['import { render } from "react-dom/client"; render();', "react-dom/client: render", "1:10"],
    ['import { renderToString } from "react-dom/server"; renderToString();', "react-dom/server", "1:32"],
  ];
  await Promise.all(
    cases.flatMap(([code, feature, at]) => [
      errorsOf(t, { "src/index.js": 'import "dep";\n', ...pkg("dep", { "index.js": code }) }).then((found) => assert.deepEqual(found, [`error BV1006 ${feature} node_modules/dep/index.js:${at}`], code)),
      errorsOf(t, { "src/index.js": code }).then((found) => assert.deepEqual(found, [`error BV1006 ${feature} src/index.js:${at}`], code)),
    ]),
  );
});

test("an own file with a name like react-dom is no react-dom", async (t) => {
  const files = {
    "tsconfig.json": '{ "compilerOptions": { "paths": { "react-dom:0": ["./src/own.js"] } } }',
    "src/own.js": "export const a = 1;\n",
    "src/index.js": 'import { flushSync } from "react-dom"; import * as own from "react-dom:0"; out.push(flushSync(() => Object.keys(own)));\n',
  };
  assert.deepEqual(await outOf(t, files), [["a"]]);
});

test("the npm package is refused, however it is reached", async (t) => {
  const real = (name: string) => ({ [`node_modules/${name}/package.json`]: '{ "name": "react-dom", "main": "index.js" }', [`node_modules/${name}/index.js`]: 'require("./cjs/a.js");\n', [`node_modules/${name}/cjs/a.js`]: 'out.push("DECOY");\n', [`node_modules/${name}/cjs/package.json`]: '{ "type": "commonjs" }' });
  const code = (from: string) => `import * as dom from "${from}";\nout.push(dom);\n`;
  const cases: [string, Files, string][] = [
    ["#dom", { ...real("react-dom"), "package.json": '{ "imports": { "#dom": "react-dom" } }' }, "src/index.js:1:22"],
    ["@dom", { ...real("react-dom"), "tsconfig.json": '{ "compilerOptions": { "paths": { "@dom": ["./node_modules/react-dom/index.js"] } } }' }, "src/index.js:1:22"],
    ["other-name", real("other-name"), "src/index.js:1:22"],
    ["../node_modules/react-dom/cjs/a.js", real("react-dom"), "src/index.js:1:22"],
  ];
  for (const [from, files, at] of cases) {
    assert.deepEqual(await errorsOf(t, { ...files, "src/index.js": code(from) }), [`error BV1006 ${from} ${at}`], from);
  }
});

test("a project may be called react-dom itself", async (t) => {
  assert.deepEqual(await outOf(t, { "package.json": '{ "name": "react-dom" }', "src/index.js": 'import { a } from "./a.js"; out.push(a);\n', "src/a.js": "export const a = 1;\n" }), [1]);
});

test("a byte order mark does not shift the position of a message", async (t) => {
  assert.deepEqual(await errorsOf(t, { "src/index.js": '\uFEFFimport "missing-1";\nimport "missing-2";\n' }), ["error BV1004 missing-1 src/index.js:1:8", "error BV1004 missing-2 src/index.js:2:8"]);
  assert.deepEqual(await errorsOf(t, { "src/index.js": '\uFEFFimport { render } from "react-dom";\nrender();\n' }), ["error BV1006 react-dom: render src/index.js:1:10"]);
  assert.deepEqual(await errorsOf(t, { "src/index.js": '\uFEFFlet a = 1, \u{1F600} = 2;\n' }), ["error BV1017 \u{1F600} src/index.js:1:12"]);
  assert.deepEqual(await errorsOf(t, { "src/index.js": '\uFEFF/** @jsxRuntime classic */ import React from "react"; out.push(<b />);\n' }), ["error BV1012 @jsxRuntime classic src/index.js:1:5"]);
  const { diagnostics } = await build(t, { "src/index.js": "\uFEFFout.push(typeof out === 'nothing');\n" });
  assert.deepEqual(diagnostics.map(({ code, source }) => [code, source?.line, source?.column]), [["BV1019", 1, 25]]);
});

test("a name that some other package lacks is no warning in a dependency", async (t) => {
  const files = { ...pkg("other", { "index.js": "export const a = 1;\n" }), "src/index.js": 'import "dep";\n' };
  assert.deepEqual(await outOf(t, { ...files, ...pkg("dep", { "index.js": 'import * as other from "other";\nout.push(other.b === undefined);\n' }) }), [true]);
  // Our own API is different: the dependency would miss something that the npm package has.
  const { ok, diagnostics } = await build(t, { ...files, ...pkg("dep", { "index.js": 'import * as remotion from "remotion";\nout.push(remotion.nothing);\n' }) });
  assert.deepEqual([ok, diagnostics.map(({ code, severity, feature }) => [code, severity, feature])], [true, [["BV1002", "warning", "nothing"]]]);
});
