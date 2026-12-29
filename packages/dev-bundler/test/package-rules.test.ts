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
  for (const { fix } of diagnostics) assert.notEqual(fix, "");
  return diagnostics.map(({ code, severity, feature, source }) => `${severity} ${code} ${feature} ${source ? `${source.file}:${source.line}:${source.column}` : "-"}`).sort();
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
      "src/index.js": `import { flushSync, unstable_batchedUpdates } from "react-dom"; import "named"; import "object"; import "again"; import "required";\n${use}`,
      ...pkg("named", { "index.js": 'import { flushSync as f } from "react-dom";\nout.push(f(() => "named"));\n' }),
      ...pkg("object", { "index.js": 'import * as ReactDOM from "react-dom";\nout.push(ReactDOM.flushSync(() => "object"), ReactDOM["flushSync"](() => "text"));\n' }),
      ...pkg("again", { "index.js": 'import { flushSync } from "./all.js";\nout.push(flushSync(() => "again"));\n', "all.js": 'export * from "react-dom";\n' }),
      // require() of an ES module makes esbuild wrap it, and what it imports.
      ...pkg("required", { "index.js": 'out.push(require("inner").run());\n' }, { main: "index.js", module: undefined }),
      ...pkg("inner", { "index.js": 'import * as ReactDOM from "react-dom";\nexport const run = () => ReactDOM.flushSync(() => "inner");\n' }),
    }),
    ["named", "object", "text", "again", "inner", 1, 2],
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
    "src/names.js": 'export * from "react-dom";\n',
  });
  assert.deepEqual(found, ["error BV1006 react-dom src/object.tsx:2:27"]);
});

test("a name that some other package lacks is no warning in a dependency", async (t) => {
  const files = { ...pkg("other", { "index.js": "export const a = 1;\n" }), "src/index.js": 'import "dep";\n' };
  assert.deepEqual(await outOf(t, { ...files, ...pkg("dep", { "index.js": 'import * as other from "other";\nout.push(other.b === undefined);\n' }) }), [true]);
  // Our own API is different: the dependency would miss something that the npm package has.
  const { ok, diagnostics } = await build(t, { ...files, ...pkg("dep", { "index.js": 'import * as remotion from "remotion";\nout.push(remotion.nothing);\n' }) });
  assert.deepEqual([ok, diagnostics.map(({ code, severity, feature }) => [code, severity, feature])], [true, [["BV1002", "warning", "nothing"]]]);
});
