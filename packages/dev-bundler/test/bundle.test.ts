import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire, SourceMap, type SourceMapPayload } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { createContext, runInContext } from "node:vm";
import releaseSync from "@jitl/quickjs-wasmfile-release-sync";
import { newQuickJSWASMModuleFromVariant, type QuickJSSyncVariant } from "quickjs-emscripten-core";
import { CODES } from "../src/diagnostics.ts";
import type { HostNode } from "./api-double/src/renderer.ts";
import { type BundleOptions, type BundleResult, bundle, type Diagnostic, formatDiagnostic, writeBundle } from "../src/bundle.ts";

const sample = join(import.meta.dirname, "fixtures/sample-project");
const apiPackage = join(import.meta.dirname, "api-double");
const reactFolder = dirname(createRequire(import.meta.url).resolve("react/package.json"));

// Written by this test, not copied from npm. If any of it is bundled, the marker shows up and the script throws.
const DECOY = 'throw new Error("DECOY_NPM_PACKAGE was bundled"); export {};\n';

type Files = Record<string, string>;

function write(root: string, files: Files) {
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), contents);
  }
}

const npmPackage = (name: string, files: Files, manifest: object = {}): Files => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({ name, version: "1.0.0", main: "index.js", ...manifest }),
  ...Object.fromEntries(Object.entries(files).map(([path, contents]) => [`node_modules/${name}/${path}`, contents])),
});

function tempFolder(t: TestContext): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "blood-video-test-")));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

/** Copies the sample project and installs its dependencies, including `remotion`. */
function installSample(folder: string, changes: Files = {}): string {
  cpSync(sample, folder, { recursive: true });
  cpSync(reactFolder, join(folder, "node_modules/react"), { recursive: true });
  write(folder, {
    ...npmPackage("remotion", { "index.js": DECOY }, { type: "module" }),
    ...npmPackage("@remotion/shapes", { "index.js": DECOY }, { type: "module" }),
    ...npmPackage("@remotion/lottie", { "index.js": DECOY }, { type: "module" }),
    ...npmPackage("commonjs-dep", { "index.js": "exports.double = (n) => n * 2;\n" }),
    ...npmPackage(
      "esm-dep",
      { "index.js": 'import { jsx } from "react/jsx-runtime";\nimport { useCurrentFrame } from "remotion";\nexport const Badge = ({ label }) => jsx("b", { children: `${label} ${useCurrentFrame()}` });\n' },
      { type: "module" },
    ),
    ...changes,
  });
  return folder;
}

const run = (root: string, options: Partial<BundleOptions> = {}) => bundle({ entry: join(root, "src/index.ts"), apiPackage, ...options });

function succeeded(result: BundleResult): Extract<BundleResult, { ok: true }> {
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  return result;
}

const text = (contents: Uint8Array) => Buffer.from(contents).toString("utf8");

/** Bundles the sample with some files changed and returns the errors. */
async function errorsFor(t: TestContext, changes: Files): Promise<Diagnostic[]> {
  const result = await run(installSample(tempFolder(t), changes));
  assert.equal(result.ok, false, "the bundle must fail");
  const errors = result.diagnostics.filter((d) => d.severity === "error");
  for (const error of errors) assert.ok(error.fix.length > 0);
  return errors;
}

const place = ({ code, source }: Diagnostic) => ({ code, ...source });

/** Runs one frame in a V8 context that has no DOM, Node, timers or console. */
function frameInVm(script: string, frame: number): (HostNode | string)[] {
  const context = createContext({});
  for (const name of ["window", "document", "process", "require", "setTimeout", "queueMicrotask", "performance"]) {
    assert.equal(runInContext(`typeof ${name}`, context), "undefined");
  }
  runInContext("delete globalThis.console", context);
  runInContext(script, context, { filename: "bundle.js" });
  return JSON.parse(runInContext(`JSON.stringify(renderFrame(${frame}))`, context) as string) as (HostNode | string)[];
}

test("imports of remotion are redirected, proved by esbuild's input list", async (t) => {
  const root = installSample(tempFolder(t));
  const result = succeeded(await run(root));

  const paths = result.inputs.map((input) => input.path);
  // The npm copies are installed, so only the redirect keeps them out.
  assert.match(readFileSync(join(root, "node_modules/remotion/index.js"), "utf8"), /DECOY/);
  assert.deepEqual(
    paths.filter((path) => path.startsWith("node_modules/")),
    ["node_modules/commonjs-dep/index.js", "node_modules/esm-dep/index.js"],
  );
  assert.ok(paths.includes("blood-video:api/src/index.tsx"));
  assert.ok(paths.includes("blood-video:api/src/shapes.tsx"));
  assert.ok(paths.includes("blood-video:npm/react/index.js"));
  assert.ok(paths.includes("blood-video:npm/react-reconciler/index.js"));
  assert.equal(paths.filter((path) => path.endsWith("react.production.js")).length, 1, "exactly one copy of React");
  assert.ok(!text(result.files["bundle.js"]).includes("DECOY"));
  assert.ok(!paths.some((path) => path.includes("development")), "only the production build of React");
});

test("process.env.NODE_ENV is production", async (t) => {
  const title = 'export const Title = (_: { text: string }) => <i>{process.env.NODE_ENV === "production" ? "yes" : "no"}</i>;\n';
  const result = succeeded(await run(installSample(tempFolder(t), { "src/Title.tsx": title })));
  const [fill] = frameInVm(text(result.files["bundle.js"]), 0) as [HostNode];
  assert.deepEqual((fill.children[0] as HostNode).children, ["yes"]);
});

test("a bundle can connect to the host, once, while it loads", async (t) => {
  const script = text(succeeded(await run(installSample(tempFolder(t)))).files["bundle.js"]);
  interface Project {
    compositions: unknown;
    waitingFor: unknown;
    evaluate(request: object): { ops: Uint8Array; diagnostics: unknown[] };
  }
  const connected: Project[] = [];
  const context = createContext({ bloodVideo: { connect: (project: Project) => connected.push(project) }, process: { env: { NODE_ENV: "production" } } });
  runInContext(script, context, { filename: "bundle.js" });
  assert.equal(connected.length, 1);
  const [project] = connected as [Project];
  assert.deepEqual([typeof project.compositions, typeof project.waitingFor], ["function", "function"]);
  const { ops } = project.evaluate({ composition: "Sample", frame: 5, props: {} });
  assert.deepEqual(JSON.parse(decodeURIComponent(String.fromCharCode(...ops))), frameInVm(script, 5));
  assert.deepEqual(JSON.parse(runInContext("JSON.stringify(process.env)", context) as string), { NODE_ENV: "production", REMOTION_TITLE: "from setup" });
});

test("the bundle renders in a vm context without DOM globals, with source positions", async (t) => {
  const result = succeeded(await run(installSample(tempFolder(t))));
  const [fill] = frameInVm(text(result.files["bundle.js"]), 5) as [HostNode];
  const [title, logo, file, circle, letter, badge] = fill.children as [HostNode, HostNode, HostNode, HostNode, string, HostNode];

  assert.deepEqual(title.source, { fileName: "src/Title.tsx", lineNumber: 3, columnNumber: 5 });
  assert.deepEqual((title.children[0] as HostNode).source, { fileName: "src/Title.tsx", lineNumber: 4, columnNumber: 7 });
  assert.deepEqual((title.children[0] as HostNode).children, ["Hello from JSON"]);
  assert.deepEqual(file.source, { fileName: "src/Root.tsx", lineNumber: 17, columnNumber: 49 });
  assert.deepEqual(circle.props, { r: 10 });
  assert.equal(circle.source?.fileName, "blood-video:api/src/shapes.tsx");
  assert.equal(letter, "é");
  assert.deepEqual(badge.children, ["from setup 5"]);

  // Both kinds of asset URL lead to an entry in the asset list.
  const byUrl = new Map(result.assets.map((asset) => [asset.url, asset.path]));
  assert.equal(byUrl.get(logo.props["src"] as string), "src/images/logo (1).svg");
  assert.equal(byUrl.get(file.props["src"] as string), "public/nested/a b.txt");
  assert.match(text(result.files["styles.css"]), new RegExp(`\\.${logo.props["className"] as string} \\{`));
});

test("the bundle renders the same frame in QuickJS", async (t) => {
  const result = succeeded(await run(installSample(tempFolder(t))));
  const script = text(result.files["bundle.js"]);
  const quickjs = await newQuickJSWASMModuleFromVariant(releaseSync as unknown as QuickJSSyncVariant);
  const context = quickjs.newContext();
  t.after(() => context.dispose());
  context.unwrapResult(context.evalCode(script, "bundle.js")).dispose();
  const handle = context.unwrapResult(context.evalCode("JSON.stringify(renderFrame(5))"));
  const tree = context.getString(handle);
  handle.dispose();
  assert.deepEqual(JSON.parse(tree), frameInVm(script, 5));

  // Positions in QuickJS stack traces must work with the source map too.
  const thrown = context.unwrapResult(context.evalCode("try { renderFrame(13) } catch (error) { error.stack }"));
  const [, line, column] = /bundle\.js:(\d+):(\d+)/.exec(context.getString(thrown)) ?? [];
  thrown.dispose();
  const map = new SourceMap(JSON.parse(text(result.files["bundle.js.map"])) as SourceMapPayload);
  const origin = map.findEntry(Number(line) - 1, Number(column) - 1);
  assert.ok("originalSource" in origin);
  assert.deepEqual([origin.originalSource, origin.originalLine + 1], ["src/Root.tsx", 13]);
});

test("a thrown error maps back to its line in the .tsx file", async (t) => {
  const result = succeeded(await run(installSample(tempFolder(t))));
  let stack = "";
  try {
    frameInVm(text(result.files["bundle.js"]), 13);
  } catch (error) {
    stack = (error as Error).stack ?? "";
  }
  assert.match(stack, /frame 13 is broken/);
  const [, line, column] = /\(?bundle\.js:(\d+):(\d+)/.exec(stack.slice(stack.indexOf("    at "))) ?? [];
  const map = new SourceMap(JSON.parse(text(result.files["bundle.js.map"])) as SourceMapPayload);
  const origin = map.findEntry(Number(line) - 1, Number(column) - 1);
  assert.ok("originalSource" in origin);
  const wanted = readFileSync(join(sample, "src/Root.tsx"), "utf8").split("\n").findIndex((code) => code.includes("throw new Error"));
  assert.deepEqual([origin.originalSource, origin.originalLine], ["src/Root.tsx", wanted]);
});

test("two folders with the same project give identical bytes and leak no path", async (t) => {
  const temp = tempFolder(t);
  // The API package moves too, because its location must not matter either.
  const elsewhere = join(temp, "a much/longer path/to/the api");
  cpSync(apiPackage, elsewhere, { recursive: true });
  for (const name of ["react", "react-reconciler", "scheduler"]) {
    cpSync(join(dirname(reactFolder), name), join(temp, "a much/longer path/node_modules", name), { recursive: true });
  }
  const first = succeeded(await run(installSample(join(temp, "one"))));
  const second = succeeded(await run(installSample(join(temp, "deeper/folder/two")), { apiPackage: elsewhere }));
  for (const name of ["bundle.json", "bundle.js", "bundle.js.map", "styles.css"] as const) {
    assert.ok(Buffer.from(first.files[name]).equals(second.files[name]), `${name} differs`);
    for (const secret of [temp, tmpdir(), resolve(import.meta.dirname, "../../..")]) {
      assert.ok(!text(first.files[name]).includes(`${secret}/`), `${name} contains ${secret}`);
    }
  }
  assert.deepEqual(first.inputs, second.inputs);
});

test("the asset list has imported assets and every file in public/", async (t) => {
  const result = succeeded(await run(installSample(tempFolder(t), { "public/unknown.xyz": "", "public/.hidden": "x" })));
  const { assets } = result;
  // Sizes and hashes from `wc -c` and `sha256sum`.
  const svg = { size: 108, sha256: "2d747ae70dff78daa51d98f210fba27452558d5a80a83bc0c8c2f3ce6f617611" };
  assert.deepEqual(assets, [
    { path: "public/.hidden", url: "/public/.hidden", origin: "public", size: 1, sha256: "2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881" },
    { path: "public/mark.svg", url: "/public/mark.svg", origin: "public", ...svg },
    { path: "public/nested/a b.txt", url: "/public/nested/a%20b.txt", origin: "public", size: 11, sha256: "c30a92f9ef889c07c781a7cf99f5b71415d4d1289e84473d1b9e6f01feffc62d" },
    { path: "public/unknown.xyz", url: "/public/unknown.xyz", origin: "public", size: 0, sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" },
    { path: "src/images/logo (1).svg", url: "/imported/2d747ae70dff78da/logo%20%281%29.svg", origin: "import", ...svg },
  ]);
});

test("bundle.json follows the contract and every listed file is in the folder", async (t) => {
  const temp = tempFolder(t);
  // Same name and content as an imported file, so both have one URL.
  const root = installSample(join(temp, "project"), {
    "src/copy/logo (1).svg": readFileSync(join(sample, "src/images/logo (1).svg"), "utf8"),
    "src/Title.tsx": 'import logo from "./copy/logo (1).svg";\nexport const Title = (_: { text: string }) => <img src={logo} />;\n',
    "public/odd:name\\\u0085.PNG": "odd",
  });
  const result = succeeded(await run(root));
  const out = join(temp, "out");
  writeBundle(result, out);
  // The project is gone: the folder must be enough.
  rmSync(root, { recursive: true });

  interface Listed {
    path: string;
    bytes: number;
    sha256: string;
  }
  const json = readFileSync(join(out, "bundle.json"), "utf8");
  const manifest = JSON.parse(json) as { version: number; script: Listed; source_map: Listed; stylesheets: Listed[]; assets: { url: string; file: Listed }[] };
  assert.equal(json, JSON.stringify(manifest), "canonical: no space, no final newline");
  assert.deepEqual(Object.keys(manifest), ["version", "script", "source_map", "stylesheets", "assets"]);
  assert.equal(manifest.version, 0);
  for (const file of [manifest.script, manifest.source_map, ...manifest.stylesheets, ...manifest.assets.map((asset) => asset.file)]) {
    assert.deepEqual(Object.keys(file), ["path", "bytes", "sha256"]);
    assert.doesNotMatch(file.path, /[:\\\u0000-\u001f\u007f-\u009f]|\.\.|^\//);
    const contents = readFileSync(join(out, file.path));
    assert.equal(contents.length, file.bytes);
    assert.equal(createHash("sha256").update(contents).digest("hex"), file.sha256);
  }
  assert.deepEqual(manifest.assets.map((asset) => asset.url), [
    "/imported/2d747ae70dff78da/logo%20%281%29.svg",
    "/public/mark.svg",
    "/public/nested/a%20b.txt",
    "/public/odd%3Aname%5C%C2%85.PNG",
  ]);
  assert.equal(manifest.assets[0]?.file.path, manifest.assets[1]?.file.path, "equal files are stored once");
});

test("styles.css keeps import order and points at bundled assets", async (t) => {
  const css = text(succeeded(await run(installSample(tempFolder(t)))).files["styles.css"]);
  const order = ["margin: 0", "url(/imported/2d747ae70dff78da/logo%20%281%29.svg)", "width: 8px"].map((part) => css.indexOf(part));
  assert.ok(order.every((index) => index >= 0), css);
  assert.deepEqual(order, order.toSorted((a, b) => a - b));
});

test("fonts, images and require() with a pattern work, also from a dependency", async (t) => {
  const root = installSample(tempFolder(t), {
    "src/Title.tsx": 'import "font-dep/font.css";\nconst image = (n: number) => require(`./frames/${n}.png`) as string;\nexport const Title = (_: { text: string }) => <img src={image(2)} />;\n',
    "src/frames/1.png": "one",
    "src/frames/2.png": "two",
    ...npmPackage("font-dep", { "font.css": '@font-face { font-family: F; src: url("./f.eot?#iefix"), url(f.woff2); }', "f.woff2": "font", "f.eot": "old" }),
  });
  const result = succeeded(await run(root));
  const paths = result.assets.filter((asset) => asset.origin === "import").map((asset) => asset.path);
  assert.deepEqual(paths, ["node_modules/font-dep/f.eot", "node_modules/font-dep/f.woff2", "src/frames/1.png", "src/frames/2.png", "src/images/logo (1).svg"]);
  const [fill] = frameInVm(text(result.files["bundle.js"]), 0) as [HostNode];
  assert.equal((fill.children[0] as HostNode).props["src"], result.assets.find((asset) => asset.path === "src/frames/2.png")?.url);
  assert.match(text(result.files["styles.css"]), /url\(\/imported\/[0-9a-f]{16}\/f\.eot\?#iefix\), url\(\/imported\/[0-9a-f]{16}\/f\.woff2\)/);
});

test("an @remotion package that we do not provide is an error, in user code and in dependencies", async (t) => {
  const errors = await errorsFor(t, {
    "src/Title.tsx": 'const é = 1; import { Lottie } from "@remotion/lottie";\nexport const Title = () => <Lottie a={é} />;\n',
    ...npmPackage("esm-dep", { "index.js": '\nexport { x as Badge } from "@remotion/not-installed";\n' }, { type: "module" }),
  });
  assert.deepEqual(errors.map(place), [
    { code: "BV1001", file: "node_modules/esm-dep/index.js", line: 2, column: 28 },
    { code: "BV1001", file: "src/Title.tsx", line: 1, column: 37 },
  ]);
  assert.equal(errors[1]?.feature, "@remotion/lottie");
  assert.match(errors[1]?.fix ?? "", /Supported imports: @remotion\/shapes, remotion\./);
});

test("the npm package cannot come in by any other way", async (t) => {
  const named = '{"name":"remotion","main":"dist/index.js"}';
  const moduleOnly = '{"type":"module"}';
  const importing = (path: string) => ({ "project/src/Title.tsx": `import * as r from "${path}";\nexport const Title = () => String(r);\n` });
  const inUserCode = { code: "BV1003", file: "src/Title.tsx", line: 1, column: 20 };
  const modules = "project/node_modules";
  const cases: [name: string, files: Files, links: [at: string, to: string][], expected?: ReturnType<typeof place>][] = [
    ["alias", { ...importing("lib"), [`${modules}/lib/package.json`]: named, [`${modules}/lib/dist/index.js`]: DECOY }, []],
    ["alias with a nested manifest", { ...importing("lib"), [`${modules}/lib/package.json`]: named, [`${modules}/lib/dist/index.js`]: DECOY, [`${modules}/lib/dist/package.json`]: moduleOnly }, []],
    ["nested manifest with another name", { ...importing("lib"), [`${modules}/lib/package.json`]: named, [`${modules}/lib/dist/index.js`]: DECOY, [`${modules}/lib/dist/package.json`]: '{"name":"x"}' }, []],
    ["file path", importing("../node_modules/remotion/index.js"), []],
    ["file path with a nested manifest", { ...importing("../node_modules/remotion/dist/a.js"), [`${modules}/remotion/dist/a.js`]: DECOY, [`${modules}/remotion/dist/package.json`]: moduleOnly }, []],
    ["file path when the manifest has another name", { ...importing("../node_modules/@remotion/x/index.js"), [`${modules}/@remotion/x/package.json`]: '{"name":"x"}', [`${modules}/@remotion/x/index.js`]: DECOY }, []],
    ["link into a package store", { ...importing("lib"), [`${modules}/.store/r/node_modules/remotion/package.json`]: "{}", [`${modules}/.store/r/node_modules/remotion/index.js`]: DECOY }, [[`${modules}/lib`, ".store/r/node_modules/remotion"]]],
    ["link to a folder outside, with a nested manifest", { ...importing("lib"), "checkout/package.json": named, "checkout/dist/index.js": DECOY, "checkout/dist/package.json": moduleOnly }, [[`${modules}/lib`, "../../checkout"]]],
    ["remotion linked to a folder with another name", { ...importing("../node_modules/@remotion/x/index.js"), "fork/package.json": '{"name":"fork"}', "fork/index.js": DECOY }, [[`${modules}/@remotion/x`, "../../../fork"]]],
    ["remotion linked to a package with another name", { ...importing("../node_modules/@remotion/x/index.js"), "store/node_modules/fork/package.json": '{"name":"fork"}', "store/node_modules/fork/index.js": DECOY }, [[`${modules}/@remotion/x`, "../../../store/node_modules/fork"]]],
    ["package whose file links into remotion", { ...importing("lib"), [`${modules}/lib/package.json`]: '{"name":"lib"}' }, [[`${modules}/lib/index.js`, "../remotion/index.js"]]],
    [
      "package that brings its own copy",
      { ...importing("lib"), [`${modules}/lib/index.js`]: 'export * from "./node_modules/remotion/index.js";', [`${modules}/lib/node_modules/remotion/index.js`]: DECOY },
      [],
      { code: "BV1003", file: "node_modules/lib/index.js", line: 1, column: 15 },
    ],
    [
      "require() with a pattern",
      { "project/src/Title.tsx": "export const Title = ({ text }: { text: string }) => require(`../node_modules/remotion/${text}.js`);\n" },
      [],
      { code: "BV1003", file: "node_modules/remotion/index.js", line: 1, column: 1 },
    ],
    [
      "url() in CSS",
      { "project/src/styles/reset.css": "a { background: url(../../node_modules/remotion/a.png) }", [`${modules}/remotion/a.png`]: "x" },
      [],
      { code: "BV1003", file: "src/styles/reset.css", line: 1, column: 17 },
    ],
  ];
  for (const [name, files, links, expected] of cases) {
    await t.test(name, async (t) => {
      const temp = tempFolder(t);
      const root = installSample(join(temp, "project"));
      write(temp, files);
      for (const [at, to] of links) symlinkSync(to, join(temp, at));
      const result = await run(root);
      assert.equal(result.ok, false, "the bundle must fail");
      assert.deepEqual(result.diagnostics.map(place), [expected ?? inUserCode]);
    });
  }
});

test("names that only look like the npm package are fine", async (t) => {
  const temp = tempFolder(t);
  // The project and the repository around it may be called remotion, and tsconfig paths do not beat the redirect.
  write(temp, { "package.json": '{"name":"remotion"}' });
  const paths = { remotion: ["./node_modules/remotion"], react: ["./node_modules/@types/react"], "@/*": ["./src/*"] };
  const root = installSample(join(temp, "project"), { "package.json": '{"name":"remotion"}', "tsconfig.json": JSON.stringify({ compilerOptions: { paths } }) });
  const result = succeeded(await run(root));
  assert.ok(result.inputs.every((input) => !input.path.includes("node_modules/remotion")));
});

test("a package that turns a file off for browsers can be bundled", async (t) => {
  const files = { "index.js": 'require("./server.js");\nexports.double = (n) => n * 2;\n', "server.js": 'require("node:fs");\n' };
  succeeded(await run(installSample(tempFolder(t), npmPackage("commonjs-dep", files, { browser: { "./server.js": false } }))));
});

test("the classic JSX comment in a dependency is an error only if it has JSX", async (t) => {
  const comment = '/** @jsxRuntime classic */\nimport React from "react";\n';
  const dependency = (code: string) => npmPackage("esm-dep", { "index.js": comment + code }, { type: "module" });
  const errors = await errorsFor(t, dependency("export const Badge = () => <b />;\n"));
  assert.deepEqual(errors.map(place), [{ code: "BV1012", file: "node_modules/esm-dep/index.js", line: 1, column: 5 }]);
  // Compiled packages keep the comment.
  succeeded(await run(installSample(tempFolder(t), dependency('export const Badge = () => React.createElement("b");\n'))));
});

test("unsupported code is an error with file, line and column", async (t) => {
  const cases: [name: string, changes: Files, expected: ReturnType<typeof place>][] = [
    ["Node built-in", { "src/Title.tsx": '\nimport fs from "node:fs";\nexport const Title = () => fs;' }, { code: "BV1005", file: "src/Title.tsx", line: 2, column: 16 }],
    ["missing file", { "src/Title.tsx": 'import x from "./gone";\nexport const Title = () => x;' }, { code: "BV1004", file: "src/Title.tsx", line: 1, column: 15 }],
    ["missing package", { "src/Title.tsx": 'import x from "gone/x";\nexport const Title = () => x;' }, { code: "BV1004", file: "src/Title.tsx", line: 1, column: 15 }],
    ["file type", { "src/Title.tsx": 'import "./a.scss";\nexport const Title = () => null;', "src/a.scss": "" }, { code: "BV1007", file: "src/Title.tsx", line: 1, column: 8 }],
    ["import suffix", { "src/Title.tsx": 'import x from "./Root.tsx?raw";\nexport const Title = () => x;' }, { code: "BV1008", file: "src/Title.tsx", line: 1, column: 15 }],
    ["react-dom", { "src/Title.tsx": 'import x from "react-dom/client";\nexport const Title = () => x;' }, { code: "BV1006", file: "src/Title.tsx", line: 1, column: 15 }],
    ["computed import", { "src/Title.tsx": "export const Title = ({ text }: { text: string }) => import(text);" }, { code: "BV1009", file: "src/Title.tsx", line: 1, column: 54 }],
    ["import.meta", { "src/Title.tsx": "export const Title = () => import.meta.url;" }, { code: "BV1010", file: "src/Title.tsx", line: 1, column: 28 }],
    ["top-level await", { "src/Title.tsx": "export const Title = await 1;" }, { code: "BV1011", file: "src/Title.tsx", line: 1, column: 22 }],
    ["syntax", { "src/Title.tsx": "export const Title = ;" }, { code: "BV1017", file: "src/Title.tsx", line: 1, column: 22 }],
    ["classic JSX comment", { "src/Title.tsx": '/* a */\n/** @jsxRuntime classic */\nimport React from "react";\nexport const Title = () => <b />;' }, { code: "BV1012", file: "src/Title.tsx", line: 2, column: 5 }],
    ["JSX import source", { "src/Title.tsx": "/** @jsxImportSource @emotion/react */\nexport const Title = () => <b />;" }, { code: "BV1012", file: "src/Title.tsx", line: 2, column: 28 }],
    ["Tailwind", { "src/styles/reset.css": "/* @tailwind\n*/\n  @tailwind base;" }, { code: "BV1013", file: "src/styles/reset.css", line: 3, column: 3 }],
    ["absolute CSS url", { "src/styles/reset.css": "a { background: url(/mark.svg) }" }, { code: "BV1014", file: "src/styles/reset.css", line: 1, column: 17 }],
    ["missing CSS url", { "src/styles/reset.css": "a { background: url(gone.png) }" }, { code: "BV1004", file: "src/styles/reset.css", line: 1, column: 17 }],
    ["export we do not have", { "src/Title.tsx": 'import { Audio } from "remotion";\nexport const Title = () => <Audio />;' }, { code: "BV1002", file: "src/Title.tsx", line: 1, column: 10 }],
    ["namespace export we do not have", { "src/Title.tsx": 'import * as R from "remotion";\nexport const Title = () => <R.Audio />;' }, { code: "BV1002", file: "src/Title.tsx", line: 2, column: 31 }],
    ["React 18", { "package.json": '{\n  "dependencies": { "react": "18.3.1" }\n}', "node_modules/react/package.json": '{"name":"react","version":"18.3.1"}' }, { code: "BV1015", file: "package.json", line: 2, column: 21 }],
  ];
  for (const [name, changes, expected] of cases) {
    await t.test(name, async (t) => assert.deepEqual((await errorsFor(t, changes)).map(place), [expected]));
  }
});

test("settings for other bundlers are errors until the user accepts that they are not applied", async (t) => {
  const settings = {
    "remotion.config.ts": 'import { Config } from "@remotion/cli/config";\nConfig.overrideWebpackConfig((c) => c);\n',
    "postcss.config.mjs": "export default {};\n",
  };
  const errors = await errorsFor(t, settings);
  assert.deepEqual(errors.map(place), [
    { code: "BV1016", file: "postcss.config.mjs", line: 1, column: 1 },
    { code: "BV1016", file: "remotion.config.ts", line: 2, column: 8 },
  ]);
  assert.match(errors[1]?.fix ?? "", /compilerOptions\.paths in tsconfig\.json/);
  for (const { fix } of errors) assert.match(fix, /--ignore-bundler-settings .* output may then differ/);
  const accepted = succeeded(await run(installSample(tempFolder(t), settings), { ignoreBundlerSettings: true }));
  assert.deepEqual(accepted.diagnostics, []);
});

test("a computed import in a dependency is a warning, because it may never run", async (t) => {
  const dependency = npmPackage("commonjs-dep", { "index.js": "exports.double = (n) => n * 2;\nexports.load = (n) => require(n);\n" });
  const result = succeeded(await run(installSample(tempFolder(t), dependency)));
  assert.deepEqual(result.diagnostics.map((d) => [d.severity, place(d)]), [
    ["warning", { code: "BV1009", file: "node_modules/commonjs-dep/index.js", line: 2, column: 23 }],
  ]);
});

test("a remote stylesheet stays in styles.css for the renderer to accept or refuse", async (t) => {
  const url = "https://fonts.googleapis.com/css2?family=Bangers";
  const result = succeeded(await run(installSample(tempFolder(t), { "src/styles/reset.css": `@import url("${url}");\n` })));
  assert.ok(text(result.files["styles.css"]).includes(url));
});

test("an output folder inside public/ is refused, also through a link", async (t) => {
  const temp = tempFolder(t);
  const root = installSample(join(temp, "project"));
  mkdirSync(join(temp, "media"));
  symlinkSync("project", join(temp, "linked-project"));
  symlinkSync("../../media", join(root, "public/media"));
  for (const outFolder of ["project/public", "project/public/new/out", "linked-project/public/out", "media/out"]) {
    const result = await run(root, { outFolder: join(temp, outFolder) });
    assert.deepEqual(result.diagnostics.map((d) => d.code), ["BV1018"], outFolder);
  }
  succeeded(await run(root, { outFolder: join(temp, "linked-project/public-out") }));
});

const repository = resolve(import.meta.dirname, "../../..");

/**
 * An API package whose exports are only markers: `Audio` is the text "Audio". Nothing renders.
 * It is enough to bundle the projects in fixtures/, which need more of the API than the test double has.
 */
function markerApi(folder: string, names: string[]): string {
  write(folder, {
    "package.json": JSON.stringify({ bloodVideo: { setup: "./setup.js", jsxRuntime: "./jsx.js", provides: { remotion: "./index.js" } } }),
    "setup.js": "export {};\n",
    "jsx.js": 'export const Fragment = "Fragment";\nexport const jsxDEV = (type, props, key, isStatic, source) => ({ type, props, source });\n',
    "index.js": `export const registerRoot = (Root) => { globalThis.Root = Root; };\nexport const staticFile = (name) => name;\n${names.map((name) => `export const ${name} = "${name}";\n`).join("")}`,
  });
  symlinkSync(join(repository, "node_modules"), join(folder, "node_modules"));
  return folder;
}

test("the title card bundles", async (t) => {
  const used = ["AbsoluteFill", "cancelRender", "Composition", "continueRender", "delayRender", "Easing", "Img", "interpolate", "Sequence", "spring", "useCurrentFrame", "useVideoConfig"];
  const root = join(repository, "fixtures/title-card");
  const result = succeeded(await run(root, { apiPackage: markerApi(tempFolder(t), used) }));
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(
    result.inputs.map((input) => input.path).filter((path) => !path.startsWith("blood-video:")),
    ["Credits.tsx", "Headline.tsx", "Opening.tsx", "Picture.tsx", "Root.tsx", "Summary.tsx", "TitleCard.tsx", "fonts.ts", "index.ts"].map((name) => `src/${name}`),
  );
  const fonts = ["OFL-PTSerif.txt", "OFL-Poppins.txt", "PT_Serif-Web-Bold.ttf", "PT_Serif-Web-Regular.ttf", "Poppins-Bold.ttf", "Poppins-Regular.ttf"];
  assert.deepEqual(result.assets.map((asset) => asset.path), [...fonts.map((name) => `public/fonts/${name}`), "public/river.png"]);
});

for (const name of ["audio-and-blur", "late-audio"]) {
  test(`the refusal project ${name} keeps the positions that must be reported`, async (t) => {
    const root = join(repository, "fixtures/refusals", name);
    const expected = JSON.parse(readFileSync(join(root, "expected.json"), "utf8")) as { unsupported: { feature: string; file: string; line: number; text: string }[] };
    const names = ["AbsoluteFill", "Composition", "Sequence"];
    const result = succeeded(await run(root, { apiPackage: markerApi(tempFolder(t), [...names, "Audio"]) }));

    interface Element {
      type: string;
      props: { children?: Element | Element[]; component?: () => Element; style?: { filter?: string } };
      source: { fileName: string; lineNumber: number; columnNumber: number };
    }
    const context = createContext({});
    runInContext(text(result.files["bundle.js"]), context);
    const all = (element: Element): Element[] => [element, ...[element.props.children ?? []].flat().flatMap(all)];
    const elements = all((context["Root"] as () => Element)().props.component?.() as Element);
    assert.ok(expected.unsupported.length > 0);
    for (const { feature, file, line, text: written } of expected.unsupported) {
      const element = elements.find(({ type, props }) => type === feature || `filter: ${props.style?.filter}` === feature);
      assert.ok(element, feature);
      assert.deepEqual([element.source.fileName, element.source.lineNumber], [file, line]);
      const code = readFileSync(join(root, file), "utf8").split("\n")[line - 1] ?? "";
      assert.ok(code.includes(written));
      assert.equal(element.source.columnNumber, code.indexOf("<") + 1);
    }

    // If the API leaves Audio out, the import is refused before anything runs.
    const refused = await run(root, { apiPackage: markerApi(tempFolder(t), names) });
    assert.deepEqual(refused.diagnostics.map((d) => [d.feature, place(d)]), [["Audio", { code: "BV1002", file: "src/Root.tsx", line: 1, column: 24 }]]);
  });
}

test("diagnostics print as in the contract's golden file", () => {
  const golden = (name: string) => readFileSync(join(repository, "pkg/contract/golden", name), "utf8");
  const { diagnostics } = JSON.parse(golden("diagnostics.json")) as { diagnostics: Diagnostic[] };
  assert.equal(`${diagnostics.map(formatDiagnostic).join("\n")}\n`, golden("diagnostics.txt"));
});

test("every code is listed in the contract", () => {
  const page = readFileSync(join(repository, "docs/contracts/diagnostics.md"), "utf8");
  for (const code of Object.values(CODES)) assert.match(page, new RegExp(`^\\| ${code} \\| .+ \\|$`, "m"));
});

test("the command line writes the files and reports errors as text and JSON", async (t) => {
  const temp = tempFolder(t);
  const root = installSample(join(temp, "project"));
  const out = join(temp, "bundle");
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [resolve(import.meta.dirname, "../src/cli.ts"), join(root, "src/index.ts"), "--api", apiPackage, ...args], { encoding: "utf8" });

  const good = cli("--out", out);
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /temporary development bundler \(esbuild 0\.28\.2\)\. A Blood bundler replaces it before release/);
  const expected = succeeded(await run(root));
  for (const [name, contents] of Object.entries(expected.files)) assert.ok(readFileSync(join(out, name)).equals(contents), name);
  writeBundle(expected, out);

  write(root, { "src/Title.tsx": 'import "@remotion/lottie";\nexport const Title = () => null;\n' });
  const asText = cli("--out", out);
  assert.equal(asText.status, 1);
  assert.match(asText.stderr, /^src\/Title\.tsx:1:8: error\[BV1001\]: @remotion\/lottie: this import is not supported\n {2}fix: /);

  const asJson = cli("--out", out, "--json");
  assert.equal(asJson.status, 1);
  const report = JSON.parse(asJson.stdout) as { ok: boolean; bundler: object; diagnostics: { version: number; diagnostics: Diagnostic[] }; files: string[] };
  assert.equal(report.ok, false);
  assert.deepEqual(report.files, []);
  assert.equal(report.diagnostics.version, 0);
  assert.deepEqual(Object.keys(report.diagnostics.diagnostics[0] ?? {}), ["code", "severity", "feature", "message", "source", "fix"]);
  assert.deepEqual(report.bundler, { name: "dev-bundler", temporary: true, engine: "esbuild 0.28.2" });
  assert.deepEqual(report.diagnostics.diagnostics.map(place), [{ code: "BV1001", file: "src/Title.tsx", line: 1, column: 8 }]);

  assert.equal(cli().status, 2);
});
