// Which build of a package is used, and the little of react-dom that there is.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "../src/bundle.ts";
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
/** What the project puts into `out`. */
async function outOf(t: TestContext, files: Files): Promise<unknown[]> {
  const result = await build(t, files);
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  assert.deepEqual(result.diagnostics, []);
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

test("the build for workers is used, in the order of the package", async (t) => {
  const builds = (...names: string[]) => ({
    files: Object.fromEntries(names.map((name) => [`${name}.js`, `export default ${JSON.stringify(name)};\n`])),
    exports: Object.fromEntries(names.map((name) => [name, `./${name}.js`])),
  });
  const packages = {
    "worker-first": builds("worker", "browser", "default"),
    "browser-first": builds("browser", "worker", "default"),
    "no-worker": builds("node", "browser", "default"),
    "module-only": builds("node", "module", "default"),
    neither: builds("node", "deno", "default"),
  };
  const names = Object.keys(packages);
  const wanted = ["worker", "browser", "browser", "module", "default"];
  const code = names.map((name, index) => `import p${index} from "${name}"; out.push(p${index});\n`).join("");
  const files = Object.entries(packages).map(([name, { files, exports }]) => pkg(name, files, { exports }));
  assert.deepEqual(await outOf(t, Object.assign({ "src/index.js": code }, ...files) as Files), wanted);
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
    }),
    ["named", "object", "text", "again", ["flushSync"], "inner", "both", "production", 1, 2],
  );
});

test("everything else of react-dom is an error, also in a dependency", async (t) => {
  const rest = "\nexport const rest = 1;\n";
  const cases: [string, string, string][] = [
    ['import { createPortal } from "react-dom"; createPortal();', "react-dom: createPortal", "1:10"],
    ['import * as ReactDOM from "react-dom";\nReactDOM.createPortal();', "react-dom: createPortal", "2:10"],
    ['import * as ReactDOM from "react-dom";\nexport const has = !!ReactDOM.createPortal;', "react-dom: createPortal", "2:31"],
    ['import * as ReactDOM from "react-dom";\nexport const unused = () => ReactDOM.createPortal();', "react-dom: createPortal", "2:38"],
    ['import ReactDOM from "react-dom"; ReactDOM.createPortal();', "react-dom: default", "1:8"],
    ['export { createPortal } from "react-dom";', "react-dom: createPortal", "1:10"],
    ['import * as ReactDOM from "react-dom";\nconst { createPortal } = ReactDOM; createPortal();', "react-dom", "1:27"],
    ['import * as ReactDOM from "react-dom";\nout.push(ReactDOM["create" + "Portal".slice(out.length)]);', "react-dom", "1:27"],
    ['export * from "react-dom";', "react-dom", "1:15"],
    ['import { flushSync } from "react-dom"; flushSync(() => 1);\nimport * as ReactDOM from "react-dom"; ReactDOM.flushSync(() => 1);\n  export * from "react-dom";', "react-dom", "3:17"],
    ['import { flushSync } from "react-dom"; flushSync(() => 1);\nimport * as ReactDOM from "react-dom"; out.push(ReactDOM);', "react-dom", "2:27"],
    // Only the first import that is used as a whole is named.
    ['import * as A from "react-dom"; A.flushSync(() => 1);\nimport * as B from "react-dom"; out.push(B);', "react-dom", "2:20"],
    ['import * as A from "react-dom"; A.flushSync(() => 1);\nout.push(`\nimport * as B from "react-dom";\n`);\nimport * as C from "react-dom"; out.push(C);', "react-dom", "5:20"],
    ['import * as A from "react-dom"; out.push(A);\nexport * from "react-dom";', "react-dom", "1:20"],
    // Two "export *" of one name give no name at all, and a file can have any name itself.
    ['export * from "react-dom";\nexport * from "react-dom";', "react-dom", "1:15"],
    ['export * from "react-dom";\nexport * from "react-dom";\nexport * from "react-dom";', "react-dom", "1:15"],
    ['export const bloodVideoEverything = 2, bloodVideoEverything0 = 3;\nexport * from "react-dom";', "react-dom", "2:15"],
    ['import {\n  flushSync,\n  unstable_batchedUpdates,\n} from "react-dom"; flushSync(unstable_batchedUpdates);\n/*! c */ import * as B from "react-dom"; out.push(B);', "react-dom", "5:29"],
    ['export * as ReactDOM from "react-dom";', "react-dom", "1:27"],
    ['import * as ReactDOM from "react-dom";\nexports.a = ReactDOM;', "react-dom", "1:27"],
    ['\uFEFFimport * as ReactDOM from "react-dom"; out.push(ReactDOM);', "react-dom", "1:27"],
    ['/* "react-dom" */ import * as ReactDOM from "react-dom";\nout.push({ ...ReactDOM });', "react-dom", "1:45"],
    ['require("react-dom").flushSync();', "react-dom", "1:9"],
    ['import("react-dom").then(({ flushSync }) => flushSync());', "react-dom", "1:8"],
    ['import { createRoot } from "react-dom/client"; createRoot();', "react-dom/client", "1:28"],
  ];
  await Promise.all(
    cases.flatMap(([code, feature, at]) => [
      errorsOf(t, { "src/index.js": 'import "dep";\n', ...pkg("dep", { "index.js": code + rest }) }).then((found) => assert.deepEqual(found, [`error BV1006 ${feature} node_modules/dep/index.js:${at}`], code)),
      errorsOf(t, { "src/index.js": code + rest }).then((found) => assert.deepEqual(found, [`error BV1006 ${feature} src/index.js:${at}`], code)),
    ]),
  );
});

test("the error for the whole object names the file that uses it so, although others import react-dom too", async (t) => {
  const found = await errorsOf(t, {
    "src/index.js": 'import { flushSync } from "react-dom"; import "./object"; import * as names from "./names"; flushSync(() => names);\n',
    "src/object.tsx": '// Not "react".\nimport * as ReactDOM from "react-dom";\nclass A { constructor(@dec readonly a: 1) {} }\nout.push(ReactDOM, A, <p />);\n',
    "tsconfig.json": '{ "compilerOptions": { "experimentalDecorators": true } }',
    "src/names.js": 'export { flushSync as f } from "react-dom";\n',
  });
  assert.deepEqual(found, ["error BV1006 react-dom src/object.tsx:2:27"]);
});

test("an own file with a name like react-dom is no react-dom", async (t) => {
  const files = {
    "tsconfig.json": '{ "compilerOptions": { "paths": { "react-dom:0": ["./src/own.js"], "bloodVideoEverything0": ["./src/own.js"] } } }',
    "src/own.js": "export const a = 1;\n",
    "src/index.js": 'import { flushSync } from "react-dom"; import * as own from "react-dom:0"; import * as other from "bloodVideoEverything0"; out.push(flushSync(() => Object.keys(own)), Object.keys(other));\n',
  };
  assert.deepEqual(await outOf(t, files), [["a"], ["a"]]);
});

test("a file between cannot hide a name of react-dom", async (t) => {
  const uses = [
    'import * as all from "./all.js";\nout.push(all.createPortal);',
    'import * as all from "./all.js";\nconst { createPortal } = all; out.push(createPortal);',
    'out.push(require("./all.js").createPortal);',
    'import("./all.js").then((all) => out.push(all.createPortal));',
  ];
  const through = 'export * from "./more.js";\n';
  const more = 'export * from "react-dom";\n';
  await Promise.all(
    uses.flatMap((use) =>
      ["src", "node_modules/dep"].map(async (folder) => {
        const files = { [`${folder}/index.js`]: use, [`${folder}/all.js`]: through, [`${folder}/more.js`]: more };
        const found = await errorsOf(t, folder === "src" ? files : { ...pkg("dep", {}), ...files, "src/index.js": 'import "dep";\n' });
        assert.ok(found.includes(`error BV1006 react-dom ${folder}/more.js:1:15`), `${use}\n${found.join("\n")}`);
      }),
    ),
  );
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
  assert.deepEqual(await errorsOf(t, { "src/index.js": '\uFEFFimport { createPortal } from "react-dom";\ncreatePortal();\n' }), ["error BV1006 react-dom: createPortal src/index.js:1:10"]);
  assert.deepEqual(await errorsOf(t, { "src/index.js": '\uFEFFlet a = 1, \u{1F600} = 2;\n' }), ["error BV1017 \u{1F600} src/index.js:1:12"]);
  assert.deepEqual(await errorsOf(t, { "src/index.js": '\uFEFF/** @jsxRuntime classic */ import React from "react"; out.push(<b />);\n' }), ["error BV1012 @jsxRuntime classic src/index.js:1:5"]);
  const { diagnostics } = await build(t, { "src/index.js": "\uFEFFout.push(typeof out === 'nothing');\n" });
  assert.deepEqual(diagnostics.map(({ code, source }) => [code, source?.line, source?.column]), [["BV1019", 1, 25]]);
});

test("code in a data: URL cannot import react-dom, because no file could be checked", async (t) => {
  const url = "data:text/javascript,import { flushSync } from 'react-dom'; flushSync(() => 1);";
  assert.deepEqual(await errorsOf(t, { "src/index.js": `import ${JSON.stringify(url)};\n` }), ["error BV1006 react-dom -"]);
});

test("a name that some other package lacks is no warning in a dependency", async (t) => {
  const files = { ...pkg("other", { "index.js": "export const a = 1;\n" }), "src/index.js": 'import "dep";\n' };
  assert.deepEqual(await outOf(t, { ...files, ...pkg("dep", { "index.js": 'import * as other from "other";\nout.push(other.b === undefined);\n' }) }), [true]);
  // Our own API is different: the dependency would miss something that the npm package has.
  const { ok, diagnostics } = await build(t, { ...files, ...pkg("dep", { "index.js": 'import * as remotion from "remotion";\nout.push(remotion.nothing);\n' }) });
  assert.deepEqual([ok, diagnostics.map(({ code, severity, feature }) => [code, severity, feature])], [true, [["BV1002", "warning", "nothing"]]]);
});
