import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire, SourceMap, type SourceMapPayload } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { createContext, runInContext } from "node:vm";
import releaseSync from "@jitl/quickjs-wasmfile-release-sync";
import { newQuickJSWASMModuleFromVariant, type QuickJSSyncVariant } from "quickjs-emscripten-core";
import { CODES } from "../src/diagnostics.ts";
import { readConfig } from "../src/bundler-settings.ts";
import type { HostNode } from "./api-double/src/renderer.ts";
import { type BundleOptions, type BundleResult, bundle, type Diagnostic, formatDiagnostic, writeBundle } from "../src/bundle.ts";
import { engines } from "./run-bundle.ts";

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
  assert.ok(text(result.files["bundle.js"]).endsWith("\n//# sourceMappingURL=bundle.js.map\n"));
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
  for (const name of ["bundle.json", "bundle.js", "bundle.js.map", "styles.css", "styles.css.map"] as const) {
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
  const manifest = JSON.parse(json) as { version: number; script: Listed; source_map: Listed; stylesheets: { file: Listed; source_map: Listed }[]; assets: { url: string; file: Listed }[] };
  assert.equal(json, JSON.stringify(manifest), "canonical: no space, no final newline");
  assert.deepEqual(Object.keys(manifest), ["version", "script", "source_map", "stylesheets", "assets"]);
  assert.equal(manifest.version, 0);
  assert.deepEqual(manifest.stylesheets.map((sheet) => [Object.keys(sheet), sheet.file.path, sheet.source_map.path]), [[["file", "source_map"], "styles.css", "styles.css.map"]]);
  for (const file of [manifest.script, manifest.source_map, ...manifest.stylesheets.flatMap((sheet) => [sheet.file, sheet.source_map]), ...manifest.assets.map((asset) => asset.file)]) {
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
    ["alias with other upper and lower case", { ...importing("Lib"), [`${modules}/Lib/package.json`]: '{"name":"Remotion"}', [`${modules}/Lib/index.js`]: DECOY }, []],
    ["folder with other upper and lower case", { ...importing("../node_modules/@Remotion/X/index.js"), [`${modules}/@Remotion/X/package.json`]: '{"name":"x"}', [`${modules}/@Remotion/X/index.js`]: DECOY }, []],
    [
      "a dependency's own remotion, linked to a package with another name",
      { [`${modules}/esm-dep/index.js`]: 'export * from "./node_modules/remotion/index.js"; export const Badge = 1;', [`${modules}/fork/package.json`]: '{"name":"fork"}', [`${modules}/fork/index.js`]: DECOY, [`${modules}/esm-dep/node_modules/x`]: "" },
      [[`${modules}/esm-dep/node_modules/remotion`, "../../fork"]],
      { code: "BV1003", file: "node_modules/esm-dep/index.js", line: 1, column: 15 },
    ],
    [
      "linked folder below the importer",
      { ...importing("./sub/node_modules/remotion/index.js"), "project/vendor/fork/index.js": DECOY, "project/src/sub/node_modules/x/a": "" },
      [["project/src/sub/node_modules/remotion", "../../../vendor/fork"]],
    ],
    [
      "link in public/ to a linked folder elsewhere",
      { "project/vendor/fork/index.js": DECOY, "project/sub/node_modules/@remotion/x/a": "" },
      [["project/sub/node_modules/@remotion/r", "../../../vendor/fork"], ["project/public/r.js", "../sub/node_modules/@remotion/r/index.js"]],
      { code: "BV1003", file: "public/r.js", line: 1, column: 1 },
    ],
    [
      "package linked to a link that is remotion",
      { ...importing("lib"), "project/vendor/fork/index.js": DECOY, "project/sub/node_modules/x/a": "" },
      [["project/sub/node_modules/remotion", "../../vendor/fork"], [`${modules}/lib`, "../sub/node_modules/remotion"]],
    ],
    ["link in public/", {}, [["project/public/r.js", "../node_modules/remotion/index.js"]], { code: "BV1003", file: "public/r.js", line: 1, column: 1 }],
    ["linked folder in public/", {}, [["project/public/r", "../node_modules/@remotion/shapes"]], { code: "BV1003", file: "public/r/index.js", line: 1, column: 1 }],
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
      const all = result.diagnostics.map(place);
      // A linked folder in public/ brings in each of its files.
      assert.deepEqual(name === "linked folder in public/" ? all.slice(0, 1) : all, [expected ?? inUserCode]);
      assert.ok(all.every(({ code }) => code === "BV1003"));
    });
  }
});

test("files outside the project root are errors", async (t) => {
  const title = (path: string) => ({ "project/src/Title.tsx": `import x from "${path}";\nexport const Title = () => <i>{x}</i>;\n` });
  const inTitle = { code: "BV1020", file: "src/Title.tsx", line: 1, column: 15 };
  const inPublic = { code: "BV1020", file: "public/x", line: 1, column: 1 };
  const shared = { "shared/a.ts": 'import b from "./b";\nexport default b;\n', "shared/b.ts": 'export default "b";\n', "shared/a.png": "x" };
  const cases: [name: string, files: (temp: string) => Files, links: [at: string, to: string][], expected: ReturnType<typeof place>][] = [
    ["relative path", () => title("../../shared/a"), [], inTitle],
    ["path to a folder called remotion that is not installed", () => ({ ...title("../../shared/a"), "shared/package.json": '{"name":"remotion"}' }), [], inTitle],
    ["absolute path", (temp) => title(`${temp}/shared/a`), [], inTitle],
    ["asset", () => title("../../shared/a.png"), [], inTitle],
    ["file next to an installed package", () => ({ ...title("../../node_modules/loose.js"), "node_modules/loose.js": "export default 1;" }), [], inTitle],
    ["path to an installed package", () => ({ ...title("../../node_modules/lib/index.js"), ...npmPackage("lib", { "index.js": "export default 1;" }) }), [], inTitle],
    ["tsconfig alias", () => ({ ...title("shared/a"), "project/tsconfig.json": '{"compilerOptions":{"paths":{"@/*":["./src/*"],"shared/*":["../shared/*"]}}}' }), [], inTitle],
    ["linked source folder", () => title("./linked/a"), [["project/src/linked", "../../shared"]], inTitle],
    ["url() in CSS", () => ({ "project/src/styles/reset.css": "a { background: url(../../../shared/a.png) }" }), [], { code: "BV1020", file: "src/styles/reset.css", line: 1, column: 17 }],
    ["require() with a pattern", () => ({ "project/src/Title.tsx": "export const Title = ({ text }: { text: string }) => require(`../../only/${text}.js`);\n", "only/a.js": "" }), [], { code: "BV1020", file: "../only/a.js", line: 1, column: 1 }],
    ["linked file in public/", () => ({}), [["project/public/x", "../../shared/a.png"]], inPublic],
    ["linked folder in public/", () => ({}), [["project/public/x", "../../shared"]], inPublic],
    ["link that leads nowhere", () => ({}), [["project/public/x", "gone"]], { ...inPublic, code: "BV1004" }],
  ];
  for (const [name, files, links, expected] of cases) {
    await t.test(name, async (t) => {
      const temp = tempFolder(t);
      const root = installSample(join(temp, "project"));
      write(temp, { ...shared, ...files(temp) });
      for (const [at, to] of links) symlinkSync(to, join(temp, at));
      const result = await run(root);
      assert.deepEqual([result.ok, result.diagnostics.map(place)], [false, [expected]]);
      if (expected.code === "BV1020") assert.match(result.diagnostics[0]?.fix ?? "", /--also-read "\.\.[^"]*"/);
    });
  }
  await t.test("the fix works: a larger root", async (t) => {
    const temp = tempFolder(t);
    const root = installSample(join(temp, "project"));
    write(temp, { ...shared, ...title("../../shared/a") });
    succeeded(await run(root, { root: temp, tsconfig: join(root, "tsconfig.json") }));
  });
  await t.test("public/ itself is a link", async (t) => {
    for (const [to, code] of [["../shared", "BV1020"], ["gone", "BV1004"]] as const) {
      const temp = tempFolder(t);
      const root = installSample(join(temp, "project"), {});
      write(temp, shared);
      rmSync(join(root, "public"), { recursive: true });
      symlinkSync(to, join(root, "public"));
      assert.deepEqual((await run(root)).diagnostics.map(place), [{ code, file: "public", line: 1, column: 1 }]);
    }
  });
});

test("another folder can be allowed, and all settings stay those of the project", async (t) => {
  const temp = tempFolder(t);
  const root = installSample(join(temp, "apps/video"), {
    "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
    "src/words.ts": 'export const words = "from the alias";',
    "src/index.ts": 'import data from "../../../examples/a/data.json";\nimport { words } from "@/words";\nimport "./styles/reset.css";\nglobalThis.found = [data, words];\n',
    "src/styles/reset.css": "a { background: url(../../../../examples/b/a.png) }",
    "public/own.txt": "own",
  });
  // Settings of the folder around it must not count.
  write(temp, {
    "examples/a/data.json": '"from outside"',
    "examples/b/a.png": "a",
    "examples/c/linked.txt": "linked",
    "tsconfig.json": '{ "compilerOptions": { "paths": { "@/*": ["./gone/*"] } } }',
    "package.json": "{}",
    "public/wrong.txt": "wrong",
  });
  symlinkSync("../../../examples/c", join(root, "public/c"));

  const refused = await run(root);
  const folders = refused.diagnostics.map(({ code, fix }) => [code, /--also-read "(.*)"/.exec(fix)?.[1] ?? fix]);
  assert.deepEqual(folders.sort(), [["BV1020", "../../examples/a"], ["BV1020", "../../examples/b"], ["BV1020", "../../examples/c"]]);

  const plain = succeeded(await run(root, { alsoRead: folders.map(([, folder]) => folder ?? "") }));
  assert.deepEqual(plain.diagnostics, []);
  assert.equal(await engines.QuickJS("", text(plain.files["bundle.js"]), "found.join()"), "from outside,from the alias");
  const urls = plain.assets.map(({ url }) => url);
  assert.ok(urls.includes("/public/own.txt") && urls.includes("/public/c/linked.txt") && urls.some((url) => /^\/imported\/.*a\.png$/.test(url)), urls.join());
  assert.ok(!urls.some((url) => url.includes("wrong")), "public/ of the folder around it");
  // One folder above all three gives the same bytes.
  const once = succeeded(await run(root, { alsoRead: ["../../examples"] }));
  assert.deepEqual(once.files, plain.files);
});

test("an allowed folder does not allow the npm packages that are refused elsewhere, or a folder beside it", async (t) => {
  const temp = tempFolder(t);
  const root = installSample(join(temp, "project"));
  write(temp, { "shared/node_modules/remotion/index.js": DECOY, "shared/node_modules/react-dom/package.json": '{ "name": "react-dom" }', "shared/node_modules/react-dom/index.js": DECOY, "shared-too/a.js": "" });
  for (const [path, code] of [["shared/node_modules/remotion/index.js", "BV1003"], ["shared/node_modules/react-dom/index.js", "BV1006"], ["shared-too/a.js", "BV1020"]] as const) {
    write(root, { "src/index.ts": `import "../../${path}";\n` });
    assert.deepEqual((await run(root, { alsoRead: ["../shared"] })).diagnostics.map((d) => d.code), [code], path);
  }
  for (const [folder, message] of [["../gone", "this folder to read from does not exist"], ["../shared-too/a.js", "this path to read from is not a folder"]] as const) {
    assert.deepEqual((await run(root, { alsoRead: [folder] })).diagnostics.map((d) => [d.code, d.feature, d.message]), [["BV1018", folder, message]]);
  }
});

test("no link and no .. leads out of an allowed folder", async (t) => {
  const temp = tempFolder(t);
  const root = installSample(join(temp, "project"));
  write(temp, {
    "shared/up.js": 'import "../beside/a.js";\n',
    "shared/through-link.js": 'import "./link.js";\n',
    "shared/through-folder.js": 'import "./folder/a.js";\n',
    "beside/a.js": "globalThis.found = 1;\n",
  });
  symlinkSync("../beside/a.js", join(temp, "shared/link.js"));
  symlinkSync("../beside", join(temp, "shared/folder"));
  for (const path of ["shared/up.js", "shared/through-link.js", "shared/through-folder.js", "shared/link.js", "shared/../beside/a.js"]) {
    write(root, { "src/index.ts": `import "../../${path}";\n` });
    const { ok, diagnostics } = await run(root, { alsoRead: ["../shared"] });
    assert.deepEqual([ok, diagnostics.map((d) => [d.code, /--also-read "(.*)"/.exec(d.fix)?.[1]])], [false, [["BV1020", "../beside"]]], path);
    succeeded(await run(root, { alsoRead: ["../shared", "../beside"] }));
  }
});

test("a folder allowed by its absolute path gives the same bundle, and the bundle names no path of this machine", async (t) => {
  const temp = tempFolder(t);
  const root = installSample(join(temp, "project"), { "src/index.ts": 'import { found } from "../../shared/a.ts";\nglobalThis.found = found;\n' });
  write(temp, { "shared/a.ts": "export const found: number = 1;\n" });
  const relativePath = succeeded(await run(root, { alsoRead: ["../shared"] }));
  const absolutePath = succeeded(await run(root, { alsoRead: [join(temp, "shared")] }));
  assert.deepEqual(absolutePath.files, relativePath.files);
  assert.deepEqual(succeeded(await run(root, { alsoRead: ["/"] })).files, relativePath.files);
  const { sources } = JSON.parse(text(absolutePath.files["bundle.js.map"])) as { sources: string[] };
  assert.ok(sources.includes("../shared/a.ts"), sources.join());
  for (const [name, contents] of Object.entries(absolutePath.files)) assert.ok(!text(contents).includes(temp), name);
});

test("installed packages may lie outside the project root", async (t) => {
  const temp = tempFolder(t);
  const root = installSample(join(temp, "apps/video"), {
    "src/Title.tsx": 'import { a } from "@team/a";\nimport { hoisted } from "hoisted/deep/x.js";\nimport c from "#c";\nexport const Title = (_: { text: string }) => <i>{a}{hoisted}{c}</i>;\n',
    "package.json": '{"name":"video","imports":{"#c":"swaps"}}',
  });
  write(temp, {
    "packages/a/package.json": '{"name":"@team/a","main":"src/index.ts"}',
    "packages/a/src/index.ts": 'import { b } from "b";\nexport const a = b;\n',
    "packages/b/package.json": '{"name":"b","main":"index.js"}',
    "packages/b/index.js": 'exports.b = require("./lib/b.js");\n',
    "packages/b/lib/b.js": 'module.exports = "b";\n',
    ...npmPackage("hoisted", { "deep/x.js": 'export { default as hoisted } from "for-node";\n' }, { type: "module", browser: { "for-node": "for-browsers" } }),
    ...npmPackage("swaps", { "index.js": 'export { default } from "./a.js";\n', "a.js": "throw 1;\n" }, { type: "module", browser: { "./a.js": "for-browsers/c.js" } }),
    ...npmPackage("for-browsers", { "index.js": 'export { default } from "./inner.js";\n', "inner.js": 'export default "h";\n', "c.js": 'export default "c";\n' }, { type: "module" }),
  });
  mkdirSync(join(temp, "node_modules/@team"), { recursive: true });
  symlinkSync("../../packages/a", join(temp, "node_modules/@team/a"));
  symlinkSync("../packages/b", join(temp, "node_modules/b"));
  const result = succeeded(await run(root));
  const [fill] = frameInVm(text(result.files["bundle.js"]), 0) as [HostNode];
  assert.deepEqual((fill.children[0] as HostNode).children, ["b", "h", "c"]);
});

test("an element with a key after a spread keeps its position", async (t) => {
  const title = `import { createElement } from "react";
const p = { id: "p", key: "from p" };
const Named = Object.assign(({ a, b }: { a?: string; b?: string }) => <b>{a}{b}</b>, { defaultProps: { b: "default" } });
export const Title = ({ text }: { text: string }) => (
  <div>
    é<p {...p} key="k" />
    <p {...p} key="one">{text}</p><p {...p} key="two">{text}<i /></p>
    {createElement("u", { ...p, key: "mine" })}
    <Named {...{ a: "a" }} key="n" />
    <Places on /><Places />
  </div>
);
const same = (text: string) => text;
const Places = ({ on }: { on?: boolean }) => {
  createElement("a");
  if (on) return <p {...p} key={same("three")} />;
  const last = on ? null : <p {...p} key="four" />;
  return on || last;
};
`;
  const result = succeeded(await run(installSample(tempFolder(t), { "src/Title.tsx": title })));
  const script = text(result.files["bundle.js"]);
  const [fill] = frameInVm(script, 0) as [HostNode];
  const all = (fill.children[0] as HostNode).children.filter((child): child is HostNode => typeof child !== "string");
  const at = (lineNumber: number, columnNumber: number) => ({ fileName: "src/Title.tsx", lineNumber, columnNumber });
  assert.deepEqual(all.map(({ source }) => source), [at(6, 6), at(7, 5), at(7, 35), null, at(3, 71), at(16, 18), at(17, 28)]);
  assert.deepEqual(all.map(({ props }) => props), [{ id: "p" }, { id: "p" }, { id: "p" }, { id: "p" }, {}, { id: "p" }, { id: "p" }]);
  assert.deepEqual(all[1]?.children, ["Hello from JSON"]);
  assert.equal(all[2]?.children.length, 2);
  assert.deepEqual(all[4]?.children, ["a", "default"]);

  // The replacement moves nothing, so errors still map back.
  const map = new SourceMap(JSON.parse(text(result.files["bundle.js.map"])) as SourceMapPayload);
  const lines = script.split("\n");
  const line = lines.findIndex((code) => code.includes('same("three")'));
  const origin = map.findEntry(line, lines[line]?.indexOf('same("three")') ?? 0);
  assert.ok("originalSource" in origin);
  assert.deepEqual([origin.originalSource, origin.originalLine + 1, origin.originalColumn + 1], ["src/Title.tsx", 16, 33]);
  assert.match(script, /^\s*\(0, \w+\.createElement\)\("a"\);$/m, "calls that the user wrote stay as they are");
});

test("an element with a key after a spread keeps its position wherever it is", async (t) => {
  const cases: [name: string, jsx: string, at: [line: number, column: number][]][] = [
    ["only child", '<div><p {...p} key="1" /></div>', [[4, 6]]],
    ["only child on its own line", '<div>\n  <p {...p} key="1" />\n</div>', [[5, 3]]],
    ["first child", '<div><p {...p} key="1" /><i /></div>', [[4, 6]]],
    ["first children on their own lines", '<div>\n  <p {...p} key="1" />\n  <p {...p} key="2" />\n</div>', [[5, 3], [6, 3]]],
    ["in a fragment", '<><p {...p} key="1" /></>', [[4, 3]]],
    ["first in a fragment", '<><p {...p} key="1" /><i /></>', [[4, 3]]],
    ["nested", '<div><p {...p} key="1"><p {...p} key="2"><p {...p} key="3" /></p></p></div>', [[4, 6], [4, 24], [4, 42]]],
    ["in a condition", 'yes ? <p {...p} key="1" /> : <i />', [[4, 7]]],
    ["after an element in a condition", 'no ? <i /> : <p {...p} key="1" />', [[4, 14]]],
    ["in map()", '<div>{[1, 2].map((n) => <p {...p} key={n} />)}</div>', [[4, 25], [4, 25]]],
  ];
  for (const [name, jsx, at] of cases) {
    await t.test(name, async (t) => {
      const title = `const p = { id: "p" };\nconst yes = p.id === "p", no = !yes;\nexport const Title = (_: { text: string }) => (\n${jsx}\n);\nvoid no;\n`;
      const result = succeeded(await run(installSample(tempFolder(t), { "src/Title.tsx": title })));
      const all = (node: HostNode | string): HostNode[] => (typeof node === "string" ? [] : [node, ...node.children.flatMap(all)]);
      const found = frameInVm(text(result.files["bundle.js"]), 0).flatMap(all).filter(({ props }) => props["id"] === "p");
      assert.deepEqual(found.map(({ source }) => source), at.map(([lineNumber, columnNumber]) => ({ fileName: "src/Title.tsx", lineNumber, columnNumber })));
    });
  }
});

test("calls of createElement that the user wrote stay as they are", async (t) => {
  const title = `import { createElement } from "react";
export const Title = ({ text }: { text: string }) => (
  <div>{/* @__PURE__ */ createElement("u", null, text)}{text ? /* @__PURE__ */ createElement("u") : <i />}<b>{createElement("u")}</b></div>
);
`;
  const script = text(succeeded(await run(installSample(tempFolder(t), { "src/Title.tsx": title }))).files["bundle.js"]);
  assert.equal(script.match(/\(0, \w+\.createElement\)\("u"/g)?.length, 3);
});

test("the project's tsconfig does not change our own files", async (t) => {
  const scripts: string[] = [];
  for (const compilerOptions of [{}, { target: "es2017" }, { useDefineForClassFields: false }]) {
    const root = installSample(tempFolder(t), { "tsconfig.json": JSON.stringify({ compilerOptions }), "src/index.ts": 'import { registerRoot } from "remotion";\nregisterRoot(() => window.add());\n' });
    const { files } = succeeded(await run(root));
    scripts.push(text(files["bundle.js"]));
    assert.ok((JSON.parse(text(files["bundle.js.map"])) as SourceMapPayload).sources.includes("blood-video:api/src/window.ts"));
  }
  assert.match(scripts[0]!, /Size = class \{\n\s*value = 0;/);
  assert.deepEqual(scripts.map((script) => script === scripts[0]), [true, true, true]);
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

// macOS and Windows find a file under any spelling. Linux does not, so the test needs such a disk.
const anySpelling = existsSync(import.meta.filename.toUpperCase());
test("a path with another spelling leads to the same file", { skip: !anySpelling && "this disk tells upper from lower case" }, async (t) => {
  const root = installSample(tempFolder(t), {
    "vendor/fork/index.js": DECOY,
    "src/Title.tsx": 'import * as r from "../VENDOR/Fork/index.js";\nexport const Title = () => String(r);\n',
  });
  rmSync(join(root, "node_modules/remotion"), { recursive: true });
  symlinkSync("../vendor/fork", join(root, "node_modules/remotion"));
  assert.deepEqual((await run(root)).diagnostics.map(place), [{ code: "BV1003", file: "src/Title.tsx", line: 1, column: 20 }]);

  write(root, { "src/Title.tsx": 'import a from "../PUBLIC/Mark.svg";\nexport const Title = () => <img src={a} />;\n' });
  const { assets } = succeeded(await run(join(dirname(root), basename(root).toUpperCase())));
  assert.deepEqual(assets.map(({ url }) => url).filter((url) => /mark/i.test(url)), ["/public/mark.svg"]);
});

test("projects and workspaces may be called remotion", async (t) => {
  const named = '{"name":"remotion"}';
  await t.test("a project below a larger root", async (t) => {
    const temp = tempFolder(t);
    const root = installSample(join(temp, "app"), { "package.json": named });
    // npm links each workspace, the project too.
    write(temp, { "package.json": "{}", "node_modules/x/a": "" });
    symlinkSync("../app", join(temp, "node_modules/remotion"));
    succeeded(await run(root, { root: temp, tsconfig: join(root, "tsconfig.json") }));
  });
  await t.test("a project that lies in such a folder itself", async (t) => {
    // esbuild does not apply tsconfig paths in node_modules.
    const files = { "src/Root.tsx": readFileSync(join(sample, "src/Root.tsx"), "utf8").replace("@/Title", "./Title") };
    succeeded(await run(installSample(join(tempFolder(t), "node_modules/remotion/app"), files)));
  });
  await t.test("a folder in the project", async (t) => {
    const files = { "src/Title.tsx": 'import { a } from "../kit/a";\nexport const Title = () => <i>{a}</i>;\n', "kit/package.json": named, "kit/a.ts": 'export const a = "a";\n' };
    succeeded(await run(installSample(tempFolder(t), files)));
  });
  await t.test("the folder around a workspace package", async (t) => {
    const temp = tempFolder(t);
    const root = installSample(join(temp, "app"), { "src/Title.tsx": 'import { a } from "@team/ui";\nexport const Title = () => <i>{a}</i>;\n', "node_modules/@team/x": "" });
    write(temp, { "mono/package.json": named, "mono/ui/package.json": '{"name":"@team/ui","main":"index.js"}', "mono/ui/index.js": 'exports.a = "a";\n' });
    symlinkSync("../../../mono/ui", join(root, "node_modules/@team/ui"));
    succeeded(await run(root));
  });
});

test("a file in the place of a folder of packages is no problem", async (t) => {
  const root = installSample(tempFolder(t), { "src/node_modules": "" });
  rmSync(join(root, "node_modules/@remotion"), { recursive: true });
  write(root, { "node_modules/@remotion": "" });
  succeeded(await run(root));
});

test("a package that npm installed inside remotion's folder is not remotion", async (t) => {
  const inner = npmPackage("remotion/node_modules/inner", { "index.js": "exports.double = (n) => n * 2;\n" }, { name: "inner" });
  const root = installSample(tempFolder(t), inner);
  rmSync(join(root, "node_modules/commonjs-dep"), { recursive: true });
  symlinkSync("remotion/node_modules/inner", join(root, "node_modules/commonjs-dep"));
  succeeded(await run(root));
});

test("the entry runs also if package.json says that the project has no side effects", async (t) => {
  for (const sideEffects of [false, ["*.css"]]) {
    for (const [entry, start] of [["index.ts", 'import { Title } from "./Title";\nglobalThis.started = [typeof Title];\n'], ["index.js", 'globalThis.started = [typeof require("./Title").Title];\n']] as const) {
      const root = installSample(tempFolder(t), { "package.json": JSON.stringify({ sideEffects }), "tsconfig.json": "{}", [`src/${entry}`]: start });
      const result = succeeded(await run(root, { entry: join(root, "src", entry) }));
      assert.deepEqual(result.diagnostics, []);
      assert.ok((result.inputs.find(({ path }) => path === `src/${entry}`)?.sizeInOutput ?? 0) > 0, `${entry} is missing with ${JSON.stringify(sideEffects)}`);
      assert.match(text(result.files["bundle.js"]), /started/);
    }
  }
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

test("a package may look for import.meta.env, which is undefined, and for nothing else of import.meta", async (t) => {
  const looks = 'export const mode = (import.meta.env ? import.meta.env.MODE : void 0) !== "production";\nexport const all = { ...import.meta?.env };\n';
  const using = (code: string) => ({ ...npmPackage("meta", { "index.js": code }, { type: "module" }), "src/index.ts": 'import * as meta from "meta";\nglobalThis.found = [meta.mode, meta.all];\n' });
  const result = succeeded(await run(installSample(tempFolder(t), using(looks))));
  assert.deepEqual(result.diagnostics.map((d) => [d.severity, d.feature, place(d)]), [["warning", "import.meta.env", { code: "BV1010", file: "node_modules/meta/index.js", line: 1, column: 22 }]]);
  assert.match(result.diagnostics[0]?.message ?? "", /the package "meta" reads this in 3 places, and here it is undefined/);
  assert.equal(await engines.QuickJS("", text(result.files["bundle.js"]), "JSON.stringify(found)"), "[true,{}]");

  const [error, ...others] = await errorsFor(t, using(`${looks}export const here = new URL("a.wasm", import.meta.url);\n`));
  assert.deepEqual([others.length, error && place(error)], [0, { code: "BV1010", file: "node_modules/meta/index.js", line: 3, column: 39 }]);
  assert.match(error?.fix ?? "", /version of this package/);
  // The name may go on in the next line, and have comments in it.
  const spread = '\uFEFF/* é */ export const mode = import.meta\n  .env;\r\nexport const all = [import/*x*/.meta/* .url\n */ ?. // y\r  env,\u2028"é", import.meta/*x*/.env];\n';
  const found = succeeded(await run(installSample(tempFolder(t), using(spread))));
  assert.deepEqual(found.diagnostics.map((d) => [d.severity, d.feature, d.source?.line, d.source?.column]), [["warning", "import.meta.env", 1, 29]]);
  assert.match(found.diagnostics[0]?.message ?? "", /in 3 places/);
  for (const other of ["import.meta\n  .url", "import.meta/* .env */.url", "import.meta/*\n*/.env2", "import.meta // .env\n"]) {
    const errors = await errorsFor(t, using(`export const other = ${other};\n`));
    assert.deepEqual(errors.map((d) => d.feature), ["import.meta"], other);
  }
  // Another property is not import.meta.env.
  for (const other of ["env$foo", "envs", "env\\u0061", "enve\u0301", "environment"]) {
    const found = await errorsFor(t, using(`export const other = import.meta.${other};\n`));
    assert.deepEqual(found.map((d) => d.feature), ["import.meta"], other);
  }
  // A linked package of a workspace is not below node_modules.
  const linked = installSample(tempFolder(t), { "packages/@me/linked/package.json": '{ "name": "@me/linked", "type": "module", "main": "index.js" }', "packages/@me/linked/index.js": looks, "src/index.ts": 'import * as meta from "@me/linked";\nglobalThis.found = meta;\n' });
  mkdirSync(join(linked, "node_modules/@me"), { recursive: true });
  symlinkSync("../../packages/@me/linked", join(linked, "node_modules/@me/linked"));
  assert.deepEqual((await run(linked)).diagnostics.map((d) => [d.severity, place(d).file]), Array.from({ length: 3 }, () => ["error", "packages/@me/linked/index.js"]));
  const scoped = succeeded(await run(installSample(tempFolder(t), { ...npmPackage("@me/meta", { "index.js": "globalThis.MARK = import.meta.env?.MODE;\n" }, { type: "module" }), "src/index.ts": 'import "@me/meta";\n' })));
  assert.deepEqual(scoped.diagnostics.map(({ message }) => /"(.*)"/.exec(message)?.[1]), ["@me/meta"]);
  // One for each package, at the first place by the name of the file.
  const reads = "globalThis.MARK = import.meta.env;\n";
  const two = { ...npmPackage("zeta", { "index.js": `import "./b.js";\nimport "./a.js";\n${reads}`, "b.js": reads, "a.js": `\n${reads}` }, { type: "module" }), ...npmPackage("alpha", { "index.js": reads }, { type: "module" }) };
  const each = succeeded(await run(installSample(tempFolder(t), { ...two, "src/index.ts": 'import "zeta";\nimport "alpha";\n' })));
  assert.deepEqual(each.diagnostics.map(({ message, source }) => [message.split(",")[0], source?.file, source?.line]), [
    ['the package "alpha" reads this', "node_modules/alpha/index.js", 1],
    ['the package "zeta" reads this in 3 places', "node_modules/zeta/a.js", 2],
  ]);
  // Two versions of one package are two packages.
  const same = (folder: string, count: number) => npmPackage(folder, { "index.js": reads.repeat(count) }, { name: "same", type: "module" });
  const twice = { ...same("same", 3), ...same("outer/node_modules/same", 2), ...npmPackage("outer", { "index.js": 'import "same";\n' }, { type: "module" }), "src/index.ts": 'import "same";\nimport "outer";\n' };
  const versions = succeeded(await run(installSample(tempFolder(t), twice)));
  assert.deepEqual(versions.diagnostics.map(({ message, source }) => [message.split(",")[0], source?.file, source?.line]), [
    ['the package "same" in node_modules/outer/node_modules/same reads this in 2 places', "node_modules/outer/node_modules/same/index.js", 1],
    ['the package "same" in node_modules/same reads this in 3 places', "node_modules/same/index.js", 1],
  ]);
  // Also if something else is wrong.
  const both = await errorsFor(t, { ...using(looks), "src/index.ts": 'import "./gone";\nimport "meta";\nglobalThis.found = import.meta.env;\n' });
  assert.deepEqual(both.map((d) => [d.code, d.source?.line]), [["BV1004", 1], ["BV1010", 3]]);
});

test("unsupported code is an error with file, line and column", async (t) => {
  const cases: [name: string, changes: Files, expected: ReturnType<typeof place>][] = [
    ["Node built-in", { "src/Title.tsx": '\nimport fs from "node:fs";\nexport const Title = () => fs;' }, { code: "BV1005", file: "src/Title.tsx", line: 2, column: 16 }],
    ["missing file", { "src/Title.tsx": 'import x from "./gone";\nexport const Title = () => x;' }, { code: "BV1004", file: "src/Title.tsx", line: 1, column: 15 }],
    ["missing package", { "src/Title.tsx": 'import x from "gone/x";\nexport const Title = () => x;' }, { code: "BV1004", file: "src/Title.tsx", line: 1, column: 15 }],
    ["file type", { "src/Title.tsx": 'import "./a.scss";\nexport const Title = () => null;', "src/a.scss": "" }, { code: "BV1007", file: "src/Title.tsx", line: 1, column: 8 }],
    ["import suffix", { "src/Title.tsx": 'import x from "./Root.tsx?raw";\nexport const Title = () => x;' }, { code: "BV1008", file: "src/Title.tsx", line: 1, column: 15 }],
    ["react-dom", { "src/Title.tsx": 'import x from "react-dom/server";\nexport const Title = () => x;' }, { code: "BV1006", file: "src/Title.tsx", line: 1, column: 15 }],
    ["computed import", { "src/Title.tsx": "export const Title = ({ text }: { text: string }) => import(text);" }, { code: "BV1009", file: "src/Title.tsx", line: 1, column: 54 }],
    ["import.meta", { "src/Title.tsx": "export const Title = () => import.meta.url;" }, { code: "BV1010", file: "src/Title.tsx", line: 1, column: 28 }],
    ["top-level await", { "src/Title.tsx": "export const Title = await 1;" }, { code: "BV1011", file: "src/Title.tsx", line: 1, column: 22 }],
    ["syntax", { "src/Title.tsx": "export const Title = ;" }, { code: "BV1017", file: "src/Title.tsx", line: 1, column: 22 }],
    ["classic JSX comment", { "src/Title.tsx": '/* a */\n/** @jsxRuntime classic */\nimport React from "react";\nexport const Title = () => <b />;' }, { code: "BV1012", file: "src/Title.tsx", line: 2, column: 5 }],
    ["JSX import source", { "src/Title.tsx": "/** @jsxImportSource @emotion/react */\nexport const Title = () => <b />;" }, { code: "BV1012", file: "src/Title.tsx", line: 2, column: 28 }],
    ["Tailwind", { "src/styles/reset.css": "/* @tailwind\n*/\n  @tailwind base;" }, { code: "BV1013", file: "src/styles/reset.css", line: 3, column: 3 }],
    ["Tailwind 4", { "src/styles/reset.css": '@import "tailwindcss";' }, { code: "BV1013", file: "src/styles/reset.css", line: 1, column: 9 }],
    [
      "Tailwind 4, installed",
      { "src/styles/reset.css": '@import "tailwindcss/theme.css" layer(theme);', ...npmPackage("tailwindcss", { "theme.css": "@theme { --a: 1px }" }, { exports: { "./theme.css": "./theme.css" } }) },
      { code: "BV1013", file: "src/styles/reset.css", line: 1, column: 9 },
    ],
    ["absolute CSS url", { "src/styles/reset.css": "a { background: url(/mark.svg) }" }, { code: "BV1014", file: "src/styles/reset.css", line: 1, column: 17 }],
    ["missing CSS url", { "src/styles/reset.css": "a { background: url(gone.png) }" }, { code: "BV1004", file: "src/styles/reset.css", line: 1, column: 17 }],
    ["export we do not have", { "src/Title.tsx": 'import { Audio } from "remotion";\nexport const Title = () => <Audio />;' }, { code: "BV1002", file: "src/Title.tsx", line: 1, column: 10 }],
    ["namespace export we do not have", { "src/Title.tsx": 'import * as R from "remotion";\nexport const Title = () => <R.Audio />;' }, { code: "BV1002", file: "src/Title.tsx", line: 2, column: 31 }],
    ["CSS syntax", { "src/styles/reset.css": "a { color red }" }, { code: "BV1017", file: "src/styles/reset.css", line: 1, column: 10 }],
    ["CSS that ends too early", { "src/styles/reset.css": "a { color: red;" }, { code: "BV1017", file: "src/styles/reset.css", line: 1, column: 16 }],
    ["React 18", { "package.json": '{\n  "dependencies": { "react": "18.3.1" }\n}', "node_modules/react/package.json": '{"name":"react","version":"18.3.1"}' }, { code: "BV1015", file: "package.json", line: 2, column: 21 }],
  ];
  for (const [name, changes, expected] of cases) {
    await t.test(name, async (t) => assert.deepEqual((await errorsFor(t, changes)).map(place), [expected]));
  }
});

test("a package that was not found: the advice fits the reason", async (t) => {
  const title = (specifier: string) => ({ "src/Title.tsx": `import x from "${specifier}";\nexport const Title = () => x;` });
  const own = (manifest: object) => ({ "packages/ui/package.json": JSON.stringify({ name: "@repo/ui", ...manifest }), "packages/ui/src/index.ts": "export default 1;" });
  const kit = (folder: string) => ({ [`${folder}/kit/package.json`]: '{ "name": "@repo/kit" }' });
  const NOT_FOUND = "this import was not found";
  const UNKNOWN = "Check how the name is written. If it is an alias, add it to compilerOptions.paths in tsconfig.json.";
  const LINK = "List @repo/kit in the package.json of the package that imports it, as a package of the workspace, and install the workspace again.";
  const both = { node: "./server.js", import: "./client.js" };
  const some = "this package is installed, but not all files that its package.json names for this import exist";
  const cases: [name: string, specifier: string, changes: Files, message: string, fix: string][] = [
    ["not known",  "@a/b/c", {}, NOT_FOUND, UNKNOWN],
    ["alias", "@/words", {}, NOT_FOUND, UNKNOWN],
    ["name of the package itself", "#internal", { "package.json": '{ "imports": { "#other": "./src/x.ts" } }' }, NOT_FOUND, 'A name with # is one of the package itself. Check "imports" in package.json and that the file exists.'],
    ["listed", "lib/x", { "package.json": '{ "dependencies": { "lib": "1" } }' }, "this package is in package.json, but it is not installed", "Install the dependencies of this project."],
    ["listed under its name on npm only", "lib", { "package.json": '{ "dependencies": { "other": "npm:lib@1" } }' }, NOT_FOUND, UNKNOWN],
    ["in the workspace, and not linked", "@repo/kit", { "package.json": '{ "workspaces": ["packages/*"], "dependencies": { "@repo/kit": "*" } }', ...kit("packages") }, "this package of the workspace is not linked. It is in packages/kit", LINK],
    ["in a workspace with a list in it", "@repo/kit", { "package.json": '{ "workspaces": { "packages": ["./libs/**"] } }', ...kit("libs/a/b") }, "this package of the workspace is not linked. It is in libs/a/b/kit", LINK],
    ["in the workspace of pnpm", "@repo/kit/x", { "pnpm-workspace.yaml": "# ours\npackages:\n  # libraries\n  - 'libs/k*' # all\n  - \"!libs/old\"\ncatalog:\n  - x\n", ...kit("libs") }, "this package of the workspace is not linked. It is in libs/kit", LINK],
    ["in a folder that is not of the workspace", "@repo/kit", { "package.json": '{ "workspaces": ["apps/*"] }', ...kit("packages") }, NOT_FOUND, UNKNOWN],
    ["not built", "@repo/ui", own({ exports: { ".": { types: "./dist/gone.d.ts", import: "./dist/index.js" } } }), "this package is installed, but its file ./dist/index.js does not exist", "Build @repo/ui first, or correct the path in packages/ui/package.json."],
    ["not built, with main", "@repo/ui", own({ main: "dist/index.js" }), "this package is installed, but its file dist/index.js does not exist", "Build @repo/ui first, or correct the path in packages/ui/package.json."],
    ["two files, both gone", "broken", npmPackage("broken", {}, { exports: both }), some, "Install broken again. If the file is still missing, use another version."],
    ["two files, one gone", "broken", npmPackage("broken", { "server.js": "" }, { exports: both }), some, "Install broken again. If the file is still missing, use another version."],
    ["file of a package", "@repo/ui/gone", own({}), "this package is installed, but its file ./gone does not exist", "Build @repo/ui first, or correct the path in packages/ui/package.json."],
    ["file of a package with a sign in its name", "broken/some@thing", npmPackage("broken", { "index.js": "" }, { main: "index.js" }), "this package is installed, but its file ./some@thing does not exist", "Install broken again. If the file is still missing, use another version."],
    ["not offered", "@repo/ui/inner", own({ exports: { ".": "./src/index.ts" } }), "this package is installed, but it does not offer this import", 'See "exports" and "main" in packages/ui/package.json for what it offers.'],
    ["broken npm package", "broken", npmPackage("broken", {}, { main: "./gone.js" }), "this package is installed, but its file ./gone.js does not exist", "Install broken again. If the file is still missing, use another version."],
  ];
  for (const [name, specifier, changes, message, fix] of cases) {
    await t.test(name, async (t) => {
      const root = installSample(tempFolder(t), { ...title(specifier), ...changes });
      mkdirSync(join(root, "node_modules/@repo"));
      if (Object.hasOwn(changes, "packages/ui/package.json")) symlinkSync("../../packages/ui", join(root, "node_modules/@repo/ui"));
      const { diagnostics } = await run(root);
      assert.deepEqual(diagnostics.map((d) => [d.code, d.feature, d.message, d.fix]), [["BV1004", specifier, message, fix]]);
    });
  }
  await t.test("a package that another one asks for", async (t) => {
    const plain = ["1", "^1.2.3", "~1.2", ">=1 <3 || 4.x", ">= 1.0.0 - 2", "*", "=1.2.3-beta.1", "workspace:*", "workspace:^", "workspace:^1.2.3", "npm:@me/ui@^1.2.0", "npm:ui@1"];
    const other = ["file:../ui", "", "latest", { a: "SECRET" }, "git@host:me/ui.git", " https://host/SECRET/a.tgz", "git+ssh://git@host:SECRET/a.git", "https://me:SECRET@host/a.tgz", "me/ui#SECRET", "npm:ui@https://host/SECRET", "1.0.0-SECRET", "workspace:SECRET", "1\nSECRET"];
    for (const [value, isPlain] of [...plain.map((one) => [one, true] as const), ...other.map((one) => [one, false] as const)]) {
      const [name, key] = isPlain ? ["peer", "peerDependencies"] : ["private-ui", "dependencies"];
      const root = installSample(tempFolder(t), { ...title("lib"), ...npmPackage("lib", { "index.js": `export { default } from "${name}";\n` }, { [key]: { [name]: value } }) });
      // The name alone may be that of a stranger's package, so there is no advice to install it.
      const fix = `lib asks for it. Look at how it does: "${key}" in node_modules/lib/package.json has "${name}"${isPlain ? `: "${value}"` : ". It is not a plain version, and is not shown here because it could hold a password"}.`;
      assert.deepEqual((await run(root)).diagnostics.map((d) => [d.message, d.fix]), [["this package is in node_modules/lib/package.json, but it is not installed", fix]]);
    }
  });
  await t.test("a file that is not a plain path is not shown", async (t) => {
    for (const [field, value, own] of [["main", "https://me:SECRET@host/a.js", false], ["module", "SECRET?a", true], ["exports", "./a.js#SECRET", false]] as const) {
      const manifest = { [field]: value };
      const root = installSample(tempFolder(t), { ...title("ui"), ...(own ? { "packages/ui/package.json": JSON.stringify({ name: "ui", ...manifest }) } : npmPackage("ui", {}, manifest)) });
      if (own) symlinkSync("../packages/ui", join(root, "node_modules/ui"));
      const file = own ? "packages/ui/package.json" : "node_modules/ui/package.json";
      assert.deepEqual((await run(root)).diagnostics.map((d) => d.message), [`this package is installed, but the file that "${field}" in ${file} names does not exist`]);
    }
  });
  await t.test("what a package outside the root asks for", async (t) => {
    const folder = tempFolder(t);
    const root = installSample(join(folder, "app"), title("lib"));
    write(folder, npmPackage("lib", { "index.js": 'export { default } from "peer";\n' }, { peerDependencies: { peer: "1" } }));
    const [found] = (await run(root)).diagnostics;
    assert.equal(found?.fix, 'lib asks for it. Look at how it does: "peerDependencies" in ../node_modules/lib/package.json has "peer": "1".');
  });
  await t.test("a pnpm-workspace.yaml that cannot be read", async (t) => {
    const root = installSample(tempFolder(t), title("gone"));
    mkdirSync(join(root, "pnpm-workspace.yaml"));
    assert.deepEqual((await run(root)).diagnostics.map((d) => [d.message, d.fix]), [[NOT_FOUND, UNKNOWN]]);
  });
});

test("no message shows a value that could be a secret from a package.json or a file of settings", async (t) => {
  const address = "https://me:SECRET@host/SECRET/a.tgz?t=SECRET#SECRET";
  const quoted = JSON.stringify(address);
  const values = [quoted, `[${quoted}]`, `{ ".": ${quoted}, "./x": ${quoted}, "#x": ${quoted}, "import": ${quoted}, "dep": ${quoted}, "*": [${quoted}], ${quoted}: ${quoted} }`];
  const broken = [`{ "a": "b" ${quoted} }`, `{ "a": { ${quoted}: 1, ${quoted}: 2 } }`, `{ "a": ${address} }`, `{ "a": ${quoted}`, `{ 'a': '${address}' }`, `{ "a": "${address}`, `{ "a": ${quoted} } ${quoted}`, `{ /* ${address} */ "a": 1, }`];
  const cases: [specifier: string, files: Files][] = [["@repo/kit", { "package.json": `{ "workspaces": [${quoted}, "packages/*"] }`, "packages/kit/package.json": `{ "name": "@repo/kit", "version": ${quoted} }` }]];
  const lib = (manifest: string): Files => ({ "node_modules/lib/package.json": manifest, "node_modules/lib/index.js": 'import "dep";\nexport default Math.random();\n' });
  for (const field of ["name", "version", "main", "module", "browser", "exports", "imports", "type", "sideEffects", "types", "dependencies", "peerDependencies", "workspaces"]) {
    for (const value of values) for (const specifier of ["lib", "lib/x", "#x"]) cases.push([specifier, specifier === "#x" ? { "package.json": `{ "${field}": ${value} }` } : lib(`{ "name": "lib", "${field}": ${value} }`)]);
  }
  for (const field of ["target", "jsx", "jsxFactory", "jsxFragmentFactory", "jsxImportSource", "baseUrl", "paths", "module"]) for (const value of values) cases.push(["./x", { "tsconfig.json": `{ "compilerOptions": { "${field}": ${value} } }` }]);
  // JSX needs an import that is not in the code. With a key after a spread, it is another one.
  for (const source of [address, "me:SECRET@host/a", "remotion/SECRET", "@remotion/SECRET", "react/SECRET", "react-dom/SECRET", "SECRET", "./SECRET", "/SECRET", "node:SECRET", "#SECRET"]) {
    for (const jsx of ["<div />", '<div {...{}} key="a" />', "<></>"]) cases.push(["./y", { "tsconfig.json": JSON.stringify({ compilerOptions: { jsxImportSource: source } }), "src/y.tsx": `export default ${jsx};\n` }]);
  }
  for (const value of values) cases.push(["./x", { "tsconfig.json": `{ "extends": ${value} }` }]);
  for (const text of broken) {
    cases.push(["lib", lib(text)], ["./data.json", { "src/data.json": text }], ["./x", { "tsconfig.json": '{ "extends": "./base" }', "base.json": text }]);
    for (const file of ["settings.js", "settings.css", "settings"]) cases.push(["./x", { "tsconfig.json": `{ "extends": "./${file}" }`, [file]: text }]);
    for (const file of ["package.json", "tsconfig.json", "node_modules/react/package.json", ".npmrc", "package-lock.json"]) cases.push(["./x", { [file]: text }]);
  }
  for (const file of ["settings.js", "settings.ts"]) cases.push(["./x", { "tsconfig.json": `{ "extends": "./${file}" }`, [file]: `{ "compilerOptions": { "target": ${quoted}, "jsxFactory": ${quoted} } }` }]);
  for (const version of [address, `19.${address}`, `19 ${address}`]) cases.push(["./x", { "node_modules/react/package.json": JSON.stringify({ name: "react", version }) }]);

  // A message about an old react-is has its version, and the name of the package that uses it.
  cases.push(["lib", { "node_modules/lib/package.json": JSON.stringify({ name: address, type: "module" }), "node_modules/lib/index.js": 'import { is } from "react-is";\nexport default is;\n', "node_modules/react-is/package.json": JSON.stringify({ name: "react-is", version: `16.${address}` }), "node_modules/react-is/index.js": "exports.is = Math.random();\n" }]);

  const codes = new Set<string>();
  const check = async ([specifier, files]: (typeof cases)[number]) => {
    const root = tempFolder(t);
    write(root, { "package.json": "{}", "src/index.ts": `import x from "${specifier}";\nconsole.log(x);\n`, "src/x.ts": "export default 1;\n", ...files });
    const result = await run(root);
    for (const { code } of result.diagnostics) codes.add(code);
    // The project may have such data in its video. Then the script has it too.
    const written = result.ok && !Object.hasOwn(files, "src/data.json") ? Object.values(result.files).map(text) : [];
    const shown = [JSON.stringify({ ...result, files: null }), ...result.diagnostics.map(formatDiagnostic), ...written].join("\n");
    assert.ok(!shown.includes("SECRET"), `${JSON.stringify(files)}\n${result.diagnostics.map(formatDiagnostic).join("\n")}`);
  };
  const next = cases.values();
  await Promise.all(Array.from({ length: 4 }, async () => { for (const one of next) await check(one); }));
  assert.deepEqual([...codes].sort(), ["BV1004", "BV1012", "BV1015", "BV1017", "BV1019", "BV1022"]);
});

test("a message about a setting names it, once, and JSX for another runtime is told by its place", async (t) => {
  const said = async (files: Files) => (await run(installSample(tempFolder(t), files))).diagnostics.map(formatDiagnostic);
  const settings = '{\n  "compilerOptions": {\n    "target": "es-new",\n    "paths": { "@/*": ["./src/*"] }\n  }\n}\n';
  const message = (file: string, feature: string) => `${file}:3:15: warning[BV1019]: ${feature}: this setting cannot be used as it is written\n  fix: Look at this position in the file.`;
  assert.deepEqual(await said({ "tsconfig.json": settings }), [message("tsconfig.json", "target")]);
  assert.deepEqual(await said({ "tsconfig.json": '{ "extends": "./settings.js" }', "settings.js": settings }), [message("settings.js", "target")]);
  // The same words in code are about code.
  const [code] = await said({ "src/Title.tsx": 'export const Title = () => null;\nconsole.log({ "target": 1, "target": 2 });\n' });
  assert.match(code ?? "", /BV1019\]: target: Duplicate key "target" in object literal/);
  const title = (text: string) => ({ "src/Title.tsx": `${text}\nexport const Title = () => <b />;\n` });
  const feature = async (files: Files) => (await run(installSample(tempFolder(t), files))).diagnostics.filter(({ source }) => source?.file === "src/Title.tsx").map((one) => [one.code, one.feature]);
  assert.deepEqual(await feature({ ...title(""), "tsconfig.json": '{ "compilerOptions": { "jsxImportSource": "preact", "paths": { "@/*": ["./src/*"] } } }' }), [["BV1012", "the JSX runtime"]]);
  assert.deepEqual(await feature(title("/** @jsxImportSource preact */")), [["BV1012", "the JSX runtime"]]);
  assert.deepEqual(await feature(title('import "preact/jsx-dev-runtime";')), [["BV1012", "preact/jsx-dev-runtime"]]);
});

test("an override for another bundler is an error until the user accepts that it is not applied", async (t) => {
  const settings = {
    "remotion.config.ts": 'import { Config } from "@remotion/cli/config";\nConfig.overrideWebpackConfig((c) => c);\n',
    // Remotion does not read these either. Only an override makes use of them.
    "postcss.config.mjs": "throw new Error();\n",
    ".postcssrc.json": "{}",
  };
  const errors = await errorsFor(t, settings);
  assert.deepEqual(errors.map(place), [{ code: "BV1016", file: "remotion.config.ts", line: 2, column: 8 }]);
  assert.match(errors[0]?.fix ?? "", /compilerOptions\.paths in tsconfig\.json.*Tailwind or PostCSS.*--ignore-bundler-settings .* output may then differ/);
  const accepted = succeeded(await run(installSample(tempFolder(t), settings), { ignoreBundlerSettings: true }));
  assert.deepEqual(accepted.diagnostics, []);
});

test("an override is also found in what the config imports, and a package with settings for PostCSS is a warning", async (t) => {
  const config = (text: string) => ({ "remotion.config.ts": `import { Config } from "@remotion/cli/config";\nimport path from "node:path";\n${text}\nConfig.setOverwriteOutput(true);\n` });
  const override = 'import { Config } from "@remotion/cli/config";\nConfig.overrideWebpackConfig((c) => c);\n';
  const postcss = { "postcss.config.js": "throw new Error();\n" };
  const found = async (files: Files) => (await run(installSample(tempFolder(t), files))).diagnostics.map((one) => [one.severity, one.code, one.feature, one.source?.file, one.source?.line]);
  const at = (file: string) => [["error", "BV1016", "overrideWebpackConfig", file, 2]];
  const one = { ...config('import "./tools/override";'), "tools/override.ts": override };
  assert.deepEqual(await found(one), at("tools/override.ts"));
  assert.deepEqual(await found({ ...one, ...postcss, "package.json": '{ "sideEffects": false }' }), at("tools/override.ts"));
  assert.deepEqual(await found({ ...config('require("./tools/a.cjs");'), "tools/a.cjs": 'require("../b.js");\nrequire("./picture.png");\n', "tools/picture.png": "x", "b.js": override }), at("b.js"));
  // A file without an ending, or with one that nobody knows, is JavaScript for Node.
  for (const name of ["setup", "setup.hook"]) {
    const files = { "remotion.config.js": `require("./${name}");\n`, [name]: 'require("./apply.js");\n', "apply.js": override };
    assert.deepEqual(await found(files), at("apply.js"), name);
    assert.deepEqual(await found({ ...files, ...postcss }), at("apply.js"), name);
    assert.deepEqual(await found({ ...config(`import "./${name}";`), [name]: override }), at(name), name);
  }
  // For require(), that is so for every ending but .json, also if an import reads the same file.
  for (const name of ["setup.csv", "setup.yaml", "setup.CSS", "setup.JSON", "setup.svg"]) {
    const files = { [name]: 'require("./apply.js");\n', "apply.js": override };
    assert.deepEqual(await found({ "remotion.config.js": `require("./${name}");\n`, ...files }), at("apply.js"), name);
    assert.deepEqual(await found({ ...config(`import "./${name}";\nrequire("./${name}");`), ...files }), at("apply.js"), name);
  }
  // Neither the ending of an import nor an error in another file hides it.
  for (const ending of ["?x", "#x", "?x#y"]) assert.deepEqual(await found({ ...config(`import "./override.ts${ending}";`), "override.ts": override }), at("override.ts"), ending);
  assert.deepEqual(await found({ ...config('import "./notes.txt";\nimport "./b";'), "notes.txt": "not code", "b.ts": override }), at("b.ts"));
  // A circle ends, with and without an override.
  const circle = { ...config('import "./a";'), ...postcss, "a.ts": 'import "./b";\n' };
  assert.deepEqual(await found({ ...circle, "b.ts": 'import "./a";\n' }), []);
  assert.deepEqual(await found({ ...circle, "b.ts": `import "./a"; ${override}` }), at("b.ts"));

  const warning = [["warning", "BV1016", "postcss.config.js", "postcss.config.js", 1]];
  for (const text of ['import "some-tool";', "import(process.env.TOOL);", 'import "./gone";', 'import "../outside";', "let let;", 'import "./a";', 'import "./notes.txt";', 'import "data:text/javascript,1";', 'import { createRequire } from "node:module";\ncreateRequire(__filename)("./b.js");', 'require("module");', 'import "node:vm";', 'import "child_process";', 'import "node:worker_threads";', 'require("./a.css");', 'import "./a.JSON";']) {
    const files = { ...config(text), "a.ts": "require(process.env.TOOL);\n", "notes.txt": "not code", "b.js": override, "a.css": "a {}", "a.JSON": '{ "a": 1 }' };
    assert.deepEqual(await found(files), [], text);
    assert.deepEqual(await found({ ...files, ...postcss }), warning, text);
  }
  succeeded(await run(installSample(tempFolder(t), { ...config('import "some-tool";'), ...postcss }), { ignoreBundlerSettings: true }));
  // A file that cannot be read is not known either. The user root can read every file.
  const locked = installSample(tempFolder(t), { ...config('import "./a";'), "a.ts": override, ...postcss });
  chmodSync(join(locked, "a.ts"), 0);
  if (process.getuid?.() !== 0) assert.deepEqual((await run(locked)).diagnostics.map(({ severity, code }) => [severity, code]), [["warning", "BV1016"]]);
  // For the website only: nothing to say.
  const noCode = { "a.json": '{ "b": 1 }', "a.css": "a {", "a.svg": "<svg/>", "a.woff2": "x", "a.yaml": "a: 1" };
  assert.deepEqual(await found({ ...config(`import a, { b } from "./a.json";\n${Object.keys(noCode).map((name) => `import "./${name}";`).join("\n")}`), ...noCode, ...postcss }), []);
  assert.deepEqual(await found({ ...config("path.sep;"), ...postcss }), []);
  assert.deepEqual(await found({ ...config(["path", "url", "os", "fs", "util"].map((name) => `import "${name}"; require("node:${name}");`).join("\n") + '\nrequire("./a.json");'), "a.json": "{}", ...postcss }), []);
  assert.deepEqual(await found(postcss), []);
});

test("the public folder that the config sets is used", async (t) => {
  const line = (text: string, file = "remotion.config.ts") => ({ [file]: `import { Config } from "@remotion/cli/config";\n${text}\n` });
  const both = { "public/a.txt": "public", "static/a.txt": "static", "static/b/c.txt": "deep" };
  const bundled = async (files: Files, options = {}) => run(installSample(tempFolder(t), { ...both, ...files }), options);
  const publicOf = (result: BundleResult) => succeeded(result).assets.filter(({ origin }) => origin === "public").map(({ path, url }) => [path, url]);
  const inStatic = [["static/a.txt", "/public/a.txt"], ["static/b/c.txt", "/public/b/c.txt"]];
  for (const text of ['Config.setPublicDir("static");', "/**\n * A note.\n */\nConfig.setCodec('h264'); // x\n// The folder\nConfig.setPublicDir('./static/');", "Config.setPublicDir(`static`);", 'Config["setPublicDir"]("src/../static");']) {
    const result = await bundled(line(text));
    assert.deepEqual([result.diagnostics, publicOf(result)], [[], inStatic], text);
  }
  // The path starts at the project's folder, also in a file that the config imports.
  const deep = await bundled({ "remotion.config.ts": 'import "./tools/a";', ...line('Config.setPublicDir("static");', "tools/a.ts") });
  assert.deepEqual([deep.diagnostics, publicOf(deep)], [[], inStatic]);
  assert.ok(publicOf(await bundled(line('Config.setPublicDir("");'))).some(([path]) => path === "public/a.txt"));
  // An absolute path.
  const root = installSample(tempFolder(t), both);
  write(root, line(`Config.setPublicDir(${JSON.stringify(join(root, "static"))});`));
  assert.deepEqual(publicOf(await run(root)), inStatic);
  // An import of a file in it has the same URL as staticFile() gives, and a file in public/ is like any other.
  const imports = { "static/m.svg": "<svg/>", "public/n.svg": "<svg />", "src/index.ts": 'import m from "../static/m.svg";\nimport n from "../public/n.svg";\nconsole.log(m, n);\n' };
  const urls = succeeded(await bundled({ ...line('Config.setPublicDir("static");'), ...imports })).assets.map(({ path, url }) => [path, url.replace(/[0-9a-f]{16}/, "HASH")]);
  assert.deepEqual(urls, [["public/n.svg", "/imported/HASH/n.svg"], ...inStatic, ["static/m.svg", "/public/m.svg"]]);

  const found = (result: BundleResult) => result.diagnostics.map((one) => [one.severity, one.code, one.feature, one.source?.file, one.source?.line]);
  const at = ["remotion.config.ts", 2];
  assert.deepEqual(found(await bundled(line('Config.setPublicDir("gone");'))), [["warning", "BV1016", "setPublicDir", ...at]]);
  assert.deepEqual(found(await bundled(line('Config.setPublicDir("static/a.txt");'))), [["error", "BV1004", "setPublicDir", ...at]]);
  for (const path of [".", "./", "..", "/", "src/.."]) assert.deepEqual(found(await bundled(line(`Config.setPublicDir("${path}");`))), [["error", "BV1016", "setPublicDir", ...at]], path);
  // Outside of the project, the folder has to be allowed, as any other.
  const place = tempFolder(t);
  const inner = installSample(join(place, "project"), line('Config.setPublicDir("../shared");'));
  write(place, { "shared/s.txt": "s" });
  assert.deepEqual(found(await run(inner)), [["error", "BV1020", "../shared", ...at]]);
  assert.deepEqual(publicOf(await run(inner, { alsoRead: ["../shared"] })), [["../shared/s.txt", "/public/s.txt"]]);
  const out = join(place, "shared/out");
  assert.deepEqual((await run(inner, { alsoRead: ["../shared"], outFolder: out })).diagnostics.map((one) => one.code), ["BV1018"]);
});

test("a call that may not run does not set the public folder", async (t) => {
  const config = 'import { Config } from "@remotion/cli/config";\nconst x = process.env.X;\n';
  const call = 'Config.setPublicDir("static")';
  const read = async (files: Files) => {
    const root = tempFolder(t);
    write(root, files);
    const { publicFolder, publicFolders } = await readConfig(root);
    return [publicFolder?.path ?? null, publicFolders.map(({ severity }) => severity)];
  };
  for (const text of [
    `if (x) ${call};`, `if (x) {\n${call};\n}`, `x &&\n// a\n${call};`, `x && /*! a\n b */\n${call};`, `x ? /* a\n*/ ${call} : 0;`, `x ??\n/** @type {a} */\n(${call});`,
    `const f = () =>\n// a\n${call};\nconsole.log(f);`, `export function f() {\n${call};\n}`, `try {\n${call};\n} catch {}`, `for (; x;) ${call};`, `switch (x) {\ncase "a":\n${call};\n}`,
    `console.log(\`\n\${x && ${call}}\`);`, `${call}; Config.setPublicDir("public");`, `${call};\n${call};`,
  ]) assert.deepEqual((await read({ "remotion.config.ts": config + text }))[0], null, text);
  for (const text of [`if (x) ${call};`, `${call}; Config.setPublicDir("public");`]) assert.deepEqual(await read({ "remotion.config.ts": config + text }), [null, ["error"]], text);
  assert.deepEqual(await read({ "remotion.config.ts": `${config}${call};\nconst c = Config; console.log(c);` }), [null, ["warning", "error"]]);
  // Two configs: it is not known which one counts.
  assert.deepEqual(await read({ "remotion.config.ts": config + call, "remotion.config.js": config }), [null, ["error"]]);
  assert.deepEqual(await read({ "remotion.config.ts": config + call }), ["static", []]);
});

test("another public folder in the config is never passed over in silence", async (t) => {
  const line = (text: string) => ({ "remotion.config.ts": `import { Config } from "@remotion/cli/config";\n${text}\n` });
  const both = { "public/a.txt": "public", "static/a.txt": "static" };
  const sometimes = "if (process.env.CI)";
  const found = async (files: Files, options = {}) => (await run(installSample(tempFolder(t), { ...both, ...files }), options)).diagnostics.map((one) => [one.severity, one.code, one.feature, one.source?.file, one.source?.line, one.source?.column]);
  const at = (severity: string, file = "remotion.config.ts", row = 2, column = 1) => [[severity, "BV1016", "setPublicDir", file, row, column]];
  for (const path of ['"static"', "'./static/'", "`static`,", '"../public"', '"/public"']) {
    assert.deepEqual(await found(line(`${sometimes} Config.setPublicDir(${path});`)), at("error", undefined, 2, 21), path);
    assert.deepEqual(await found(line(`${sometimes} Config.setPublicDir(${path});`), { ignoreBundlerSettings: true }), at("warning", undefined, 2, 21), path);
  }
  for (const path of ["process.env.DIR", "`${dir}`", '"static" + dir', 'process.env.DIR ?? "static"', ""]) assert.deepEqual(await found(line(`Config.setPublicDir(${path});`)), at("warning"), path);
  assert.deepEqual(await found({ "remotion.config.ts": 'import "./tools/a";', "tools/a.ts": '\uFEFFimport { Config } from "@remotion/cli/config"; // setPublicDir\nif (process.env.CI) Config.setPublicDir("static");' }), at("error", "tools/a.ts", 2, 21));
  // The usual folder, comments and types are no other folder.
  for (const text of ['Config.setPublicDir("public");', "Config.setPublicDir('./public/');", '// Config.setPublicDir("static");', '/*! Config.setPublicDir("static"); */', "type A = { setPublicDir: string };"]) {
    assert.deepEqual(await found(line(text)), [], text);
  }
  // What the advice says works.
  const root = installSample(tempFolder(t), { "static/linked.txt": "static" });
  renameSync(join(root, "public"), join(root, "static/old"));
  symlinkSync("static", join(root, "public"));
  assert.ok(succeeded(await run(root)).assets.some(({ url }) => url === "/public/linked.txt"));
});

test("the public folder in the config is found however Config is used, and only there", async (t) => {
  const config = '"@remotion/cli/config"';
  const direct = `import { Config } from ${config};\n`;
  const tools = { "tools/again.ts": `export * from ${config};\n`, "tools/default.ts": `${direct}export default Config;\n`, "tools/set.ts": `${direct}Config.setPublicDir("static");\nexport const a = 1;\n` };
  const found = async (text: string) => {
    const root = tempFolder(t);
    write(root, { ...tools, "remotion.config.ts": text });
    const { publicFolders: refused, publicFolder, isPublicFolderSure } = await readConfig(root);
    // A folder that is not certain always comes with its message here.
    assert.equal(isPublicFolderSure, refused.length === 0, text);
    // A folder that is used is there in place of its message.
    const publicFolders = publicFolder === null ? refused : [{ severity: "used", message: `"${publicFolder.path}" is not used`, source: publicFolder.at }];
    return publicFolders.sort((a, b) => (a.source?.line ?? 0) - (b.source?.line ?? 0) || (a.source?.column ?? 0) - (b.source?.column ?? 0)).map(({ severity, message, source }) => [severity, /^("[^"]*"|the folder that is set here) is not used/.exec(message)?.[1] ?? "?", `${source?.file === "remotion.config.ts" ? "" : `${source?.file}:`}${source?.line}:${source?.column}`]);
  };
  const is = async (text: string, ...expected: string[][]) => assert.deepEqual(await found(text), expected, text);
  const folder = (place: string, name = '"static"') => ["error", name, place];
  const used = (place: string) => ["used", '"static"', place];
  const maybe = (place: string) => ["warning", "?", place];
  // Only a call counts, not a text, a comment or a type.
  for (const text of [
    `console.log('Config.setPublicDir("static")');`,
    '// Config.setPublicDir("static")',
    'type A = { setPublicDir: string }; Config.setCodec("h264" as unknown as A);',
    'Config.setCodec("h264"); Config.overrideWebpackConfig((c) => c);',
    'Config.setPublicDir("public");',
    'Config.setPublicDir("\\x70ublic");',
  ]) await is(direct + text);
  // Every way to write the name and the folder.
  for (const text of [
    'Config.setPublicDir("static");',
    'Config.setPublicDir(/*folder*/"static");',
    'Config . /* a */ setPublicDir (\n  // the folder\n  "static", /* b */\n);',
    'Config["setPublicDir"]("static");',
    'Config["set"+"PublicDir"]("static");',
    'Config.setPublicDir("sta" + "tic");',
    "Config.setPublicDir(`static`);",
    'Config?.setPublicDir("static");',
    'Config?.setPublicDir?.("static");',
    'Config!.setPublicDir!("static" as string);',
    'Config.setPublicDir("static", "b");',
  ]) await is(direct + text, used("2:1"));
  await is(`${direct}(Config as any).setPublicDir("static");`, used("2:2"));
  await is(`${direct}if (process.env.CI) Config.setPublicDir("a"); else Config.setPublicDir("b");`, folder("2:21", '"a"'), folder("2:52", '"b"'));
  // Only a plain path is shown.
  for (const path of ["https://example.invalid/SECRET", "/home/SECRET", "a b", "a\\nb"]) await is(`${direct}if (process.env.CI) Config.setPublicDir("${path}");`, folder("2:21", "the folder that is set here"));
  await is(`${direct}if (process.env.CI) Config.setPublicDir('./a "b"');`, folder("2:21", "the folder that is set here"));
  // Here it cannot be told.
  for (const [text, column] of [
    ["Config.setPublicDir(process.env.DIR);", 1],
    ['const d = "static"; Config.setPublicDir(d);', 21],
    ['const n = process.env.X; Config[n]("static");', 26],
    ['const s = "setPublicDir"; Config[s]("static");', 27],
    ['const { setPublicDir } = Config; setPublicDir("static");', 26],
    ['const c = Config; c.setPublicDir("static");', 11],
    ['const f = Config.setPublicDir; f("static");', 11],
    ['Config.setPublicDir.call(null, "static");', 1],
    ['const set = (c: any) => c.setPublicDir("static"); set(Config);', 55],
  ] as const) await is(direct + text, maybe(`2:${column}`));
  // Other ways to import it.
  await is(`import { Config as C } from ${config};\nC.setPublicDir("static");`, used("2:1"));
  await is(`import * as all from ${config};\nall.Config.setPublicDir("static");`, used("2:5"));
  await is('import * as cli from "@remotion/cli";\ncli.Config.setPublicDir("static");', used("2:5"));
  await is('import * as cli from "@remotion/cli";\ncli[process.env.X].setPublicDir("static");', maybe("1:1"));
  await is(`const { Config } = require(${config});\nConfig.setPublicDir("static");`, maybe("1:28"));
  await is(`const { Config } = await import(${config});\nConfig.setPublicDir("static");`, maybe("1:33"));
  await is(`export { Config } from ${config};`);
  await is('import { Config } from "./tools/again";\nConfig.setPublicDir("static");', used("2:1"));
  await is('import { Config } from "./tools/again";\nConfig.setCodec("h264");');
  await is('import Config from "./tools/default";\nConfig.setPublicDir("static");', maybe("tools/default.ts:2:16"));
  // Two names from two modules, and other names.
  const two = 'import { Config } from "@remotion/cli/config";\nimport { Config as C } from "@remotion/cli";\n';
  await is(`${two}Config.setCodec("h264"); C.setCodec("h264");`);
  await is(`${two}Config.setCodec("h264"); C.setPublicDir("static");`, used("3:26"));
  await is(`import { Config, other, "a b" as more } from ${config};\nother.setPublicDir(more); Config.setCodec("h264");`);
  await is('import { Config, other } from "./tools/again";\nother(); Config.setPublicDir("static");', used("2:10"));
  await is(`import { Config, "a\\"b" as more, 'c\\'d' as most, "\\u{65}\\n" as last, \\u0065f } from ${config};\nexport { "a\\"b" as "x y" } from ${config};\nconsole.log(more, most, last, ef); Config.setPublicDir("static");`, used("3:36"));
  await is(`import { Config, "a\\\nb" as more } from ${config};\nconsole.log(more); Config["set"+"PublicDir"]("static");`, used("3:20"));
  // A default export could be the whole module.
  await is('import cli, { Config } from "@remotion/cli";\nconsole.log(cli); Config["set"+"PublicDir"]("static");', maybe("2:13"), folder("2:19"));
  await is('import cli from "@remotion/cli";\ncli.Config["set"+"PublicDir"]("static");', maybe("2:1"));
  await is('import cli from "@remotion/cli";\nconsole.log(cli);', maybe("2:13"));
  await is('import * as cli from "@remotion/cli";\ncli.default.Config["set"+"PublicDir"]("static");', maybe("2:5"));
  await is('import cli, { Config } from "@remotion/cli";\nConfig.setCodec("h264");');
  // A source map in the config says nothing about its own places.
  for (const source of ["bad%XX", "foreign.js", "remotion.config.ts"]) {
    const map = JSON.stringify({ version: 3, sources: [source], names: [], mappings: "AAAA" });
    const comment = `\n//# sourceMappingURL=data:application/json,${encodeURIComponent(map)}\n`;
    await is(`${direct}Config.setPublicDir("static"); Config.setPublicDir(process.env.DIR);${comment}`, folder("2:1"), maybe("2:32"));
  }
  // One message for a file that is loaded in two ways, and one if the config has an error.
  await is('import { a } from "./tools/set";\nconsole.log(a, require("./tools/set"));', folder("tools/set.ts:2:1"));
  await is(`${direct}Config.setPublicDir("static"`, maybe("2:8"));
});

test("a computed import in a dependency is a warning, because it may never run", async (t) => {
  const dependency = npmPackage("commonjs-dep", { "index.js": "exports.double = (n) => n * 2;\nexports.load = (n) => require(n);\n" });
  const result = succeeded(await run(installSample(tempFolder(t), dependency)));
  assert.deepEqual(result.diagnostics.map((d) => [d.severity, place(d)]), [
    ["warning", { code: "BV1009", file: "node_modules/commonjs-dep/index.js", line: 2, column: 23 }],
  ]);
});

test("the advice for Tailwind names the command of each version", async (t) => {
  // The last two are not CSS, but Tailwind or a plugin of PostCSS takes them.
  for (const css of ['@import "tailwindcss";', "@tailwind utilities;", ".a { @apply p-4; }", ".a { @apply p-4 }", "@tailwind base;\n.a { &__b { top: 0 } &__c { top: 0 } }"]) {
    const [error, ...others] = await errorsFor(t, { "src/styles/reset.css": css });
    assert.deepEqual([error?.code, others.length], ["BV1013", 0], css);
    assert.match(error?.fix ?? "", /Tailwind 4.* npx @tailwindcss\/cli -i .* -o .*Tailwind 3: npx tailwindcss -i .* --postcss if .*same folder/, css);
  }
});

test("the reset of Tailwind 4 is plain CSS and can be imported alone", async (t) => {
  const tailwind = npmPackage("tailwindcss", { "preflight.css": "* { margin: 0 }" }, { exports: { "./preflight": { style: "./preflight.css" }, "./preflight.css": "./preflight.css" } });
  const result = succeeded(await run(installSample(tempFolder(t), { "src/styles/reset.css": '@import "tailwindcss/preflight.css";', ...tailwind })));
  assert.match(text(result.files["styles.css"]), /margin: 0/);
});

test("an import from an address is an error only if it is still in the script", async (t) => {
  const address = "https://host.example/a.js";
  const lib = npmPackage("lib", { "index.js": 'export { remote } from "./remote.js";\nexport { used } from "./used.js";\n', "remote.js": `import { a } from "${address}";\nexport const remote = a;\n`, "used.js": "export const used = () => null;\n" }, { type: "module", sideEffects: false });
  const title = (text: string) => ({ "src/Title.tsx": `${text}\n` });
  const found = async (files: Files) => (await run(installSample(tempFolder(t), files))).diagnostics.map((one) => [one.severity, one.code, one.feature, one.source?.file, one.source?.line, one.source?.column]);
  const result = succeeded(await run(installSample(tempFolder(t), { ...lib, ...title('export { used as Title } from "lib";') })));
  assert.deepEqual([result.diagnostics, text(result.files["bundle.js"]).includes(address)], [[], false]);
  assert.deepEqual(await found({ ...lib, ...title('export { remote as Title } from "lib";') }), [["error", "BV1004", address, "node_modules/lib/remote.js", 1, 19]]);
  // Once for a file, whatever the form is.
  for (const form of [`import "${address}";`, `import * as a from "${address}"; console.log(a);`, `export * from "${address}";`, `import "${address}"; import "${address}";`]) {
    assert.deepEqual(await found(title(`${form}\nexport const Title = () => null;`)), [["error", "BV1004", address, "src/Title.tsx", 1, form.indexOf('"') + 1]], form);
  }
  // esbuild reads some kinds of data: URLs, and leaves the others in the script.
  assert.deepEqual(await found(title('import a from "data:application/json,1";\nexport const Title = () => a;')), []);
  assert.deepEqual(await found(title('import a from "data:text/plain;base64,w6k=";\nexport const Title = () => a;')), [["error", "BV1004", "data:text/plain", "src/Title.tsx", 1, 15]]);
  // These may never run.
  for (const form of [`import("${address}")`, `require("${address}")`]) assert.deepEqual(await found(title(`export const Title = () => null;\nexport const load = () => ${form};\nconsole.log(load);`)), [], form);
  // JSX with a key after a spread needs another import, which is not in the code.
  const jsx = 'export const Title = () => <b {...{}} key="a" />;';
  const comment = `/** @jsxImportSource ${address} */`;
  assert.deepEqual(await found(title(`${comment}\n${jsx}`)), [["error", "BV1012", "the JSX runtime", "src/Title.tsx", 2, 28]]);
  const tsconfig = JSON.stringify({ compilerOptions: { jsxImportSource: address, paths: { "@/*": ["./src/*"] } } });
  assert.deepEqual([...new Set((await found({ ...title(jsx), "tsconfig.json": tsconfig })).map(([, code, feature]) => `${code} ${feature}`))], ["BV1012 the JSX runtime"]);
  // The same address in the code has its place there, before and after the JSX.
  const own = [["error", "BV1004", address, "src/Title.tsx", 2, 19]];
  assert.deepEqual(await found(title(`${comment}\nimport { a } from "${address}"; console.log(a); ${jsx}`)), own);
  assert.deepEqual(await found(title(`${comment} ${jsx} console.log(a);\nimport { a } from "${address}";`)), own);
});

test("an import from an address is found however it is written, and in data: URLs", async (t) => {
  const address = "https://host.example/a.js";
  const code = (text: string) => `data:text/javascript,${encodeURIComponent(text)}`;
  const inner = code(`import "${address}";`);
  const deep = code(`import "${inner}";`);
  const found = async (text: string) => {
    const root = tempFolder(t);
    write(root, { "package.json": "{}", "src/index.ts": text });
    return (await run(root)).diagnostics.map((one) => [one.severity, one.code, one.feature, one.source?.file, one.source?.line, one.source?.column]);
  };
  const at = (line: number, column: number) => ["error", "BV1004", address, "src/index.ts", line, column];
  assert.deepEqual(await found('import "https://host.example/\\x61.js";'), [at(1, 8)]);
  assert.deepEqual(await found(`import "${inner}";`), [at(1, 8)]);
  assert.deepEqual(await found(`\n/* é */ import "${deep}";`), [at(2, 16)]);
  assert.deepEqual(await found(`import "${inner}";\nimport "${deep}";`), [at(1, 8), at(2, 8)]);
  assert.deepEqual(await found(`import "//host.example/a.js";`), [["error", "BV1004", "//host.example/a.js", "src/index.ts", 1, 8]]);
  assert.deepEqual(await found(`import "${code("console.log(1);")}";`), []);
});

test("a remote stylesheet stays in styles.css for the renderer to accept or refuse", async (t) => {
  const url = "https://fonts.googleapis.com/css2?family=Bangers";
  const result = succeeded(await run(installSample(tempFolder(t), { "src/styles/reset.css": `@import url("${url}");\n` })));
  assert.ok(text(result.files["styles.css"]).includes(url));
});

test("the advice for a CSS url from the root names a path only if the file is there", async (t) => {
  const reset = { "src/styles/reset.css": "a { background: url(/a/mark.svg?x) }" };
  for (const [file, advice] of [
    ["public/a/mark.svg", ', such as "../../public/a/mark.svg".'],
    ["src/mark.svg", "."],
    ["public/a/mark.svg/inner", "."],
  ] as const) {
    const [error] = await errorsFor(t, { ...reset, [file]: "<svg/>" });
    assert.equal(error?.fix, `Use a path relative to this stylesheet${advice}`, file);
  }
  for (const [url, advice] of [
    ["/src", "."],
    ["/", "."],
    ["/src/../src/a.svg#symbol", ', such as "./a.svg#symbol".'],
    ["/src/../src/.a.svg", ', such as "./.a.svg".'],
  ] as const) {
    const [error] = await errorsFor(t, { "src/Title.tsx": 'import "./x.css";\nexport const Title = () => null;\n', "src/x.css": `a { background: url(${url}) }`, "src/a.svg": "<svg/>", "src/.a.svg": "<svg/>", "public/icons/a.svg": "<svg/>", icons: "x" });
    assert.equal(error?.fix, `Use a path relative to this stylesheet${advice}`, url);
  }
});

test("a CSS url from the root is the file of the project, if it can be no other", async (t) => {
  const css = (url: string) => ({ "src/styles/reset.css": `a { background: url(${url}) }` });
  const styles = async (files: Files) => text(succeeded(await run(installSample(tempFolder(t), files))).files["styles.css"]);
  const file = { "src/art/a.svg": "<svg/>" };
  const relative = await styles({ ...file, ...css("../art/a.svg?x#y") });
  assert.match(relative, /url\(\S*a\.svg\?x#y\)/);
  assert.equal(await styles({ ...file, ...css("/src/art/a.svg?x#y") }), relative);
  // The path ends at ? or #, also if a file has a name that goes on.
  for (const ending of ["#b.svg", "?b.svg"]) {
    const both = { "src/art/a.svg": "<svg/>", [`src/art/a.svg${ending}`]: "<svg><g/></svg>" };
    assert.equal(await styles({ ...both, ...css(`"/src/art/a.svg${ending}"`) }), relative.replace("?x#y", ending));
  }
  // A folder in public/ is no other file.
  const icons = { "icons.svg": "<svg/>", "public/icons.svg/a.svg": "<svg/>" };
  assert.equal(await styles({ ...icons, ...css("/icons.svg") }), await styles({ ...icons, ...css("../../icons.svg") }));
  // With its folder, a file in public/ has a path from the project's folder too.
  assert.equal(await styles(css("/public/mark.svg")), await styles(css("../../public/mark.svg")));

  // This one is found too, but no file without an ending is supported.
  assert.deepEqual((await errorsFor(t, { icons: "x", "public/icons/a.svg": "<svg/>", ...css("/icons") })).map(({ code }) => code), ["BV1007"]);

  const refused = async (files: Files, links: [to: string, from: string][] = []) => {
    const root = installSample(join(tempFolder(t), "project"), files);
    write(dirname(root), { "outside/a.svg": "<svg/>" });
    for (const [to, from] of links) symlinkSync(to, join(root, from));
    const { ok, diagnostics } = await run(root);
    assert.equal(ok, false);
    return diagnostics.map(({ code }) => code);
  };
  assert.deepEqual(await refused({ ...file, "public/src/art/a.svg": "<svg/>", ...css("/src/art/a.svg") }), ["BV1014"]);
  assert.deepEqual(await refused(css("/src/art/a.svg")), ["BV1014"]);
  assert.deepEqual(await refused(css("/src")), ["BV1014"]);
  assert.deepEqual(await refused(css("/../outside/a.svg")), ["BV1014"]);
  assert.deepEqual(await refused({ ...file, ...css("/src/../src/art/a.svg") }), ["BV1014"]);
  assert.deepEqual(await refused(css("/src/a.svg"), [["../../outside/a.svg", "src/a.svg"]]), ["BV1014"]);
  assert.deepEqual(await refused(css("/src/out/a.svg"), [["../../outside", "src/out"]]), ["BV1014"]);
  assert.deepEqual(await refused({ ...file, "src/styles/reset.css": '@import "data:text/css,b{background:url(/src/art/a.svg)}";' }), ["BV1014"]);
  assert.deepEqual(await refused({ "src/a b.svg": "<svg/>", "src/a%20b.svg": "<svg/>", ...css("/src/a%20b.svg") }), ["BV1014"]);
  // Another public folder could have the same path.
  const config = 'import { Config } from "@remotion/cli/config";\nConfig.setPublicDir("static");\n';
  for (const files of [{ "remotion.config.ts": config }, { "remotion.config.ts": 'import "./tools/a";', "tools/a.ts": config }]) {
    assert.deepEqual(await refused({ ...file, ...files, "static/src/art/a.svg": "<svg/>", ...css("/src/art/a.svg") }), ["BV1014"]);
    assert.equal(await styles({ ...file, ...files, ...css("/src/art/a.svg?x#y") }), relative);
  }
  for (const files of [{ "remotion.config.ts": 'import "some-tool";' }, { "remotion.config.js": 'const { createRequire } = require("node:module");\ncreateRequire(__filename)("./apply.js");\n', "apply.js": config }]) {
    assert.deepEqual(await refused({ ...file, ...files, "static/src/art/a.svg": "<svg/>", ...css("/src/art/a.svg") }), ["BV1014"]);
  }
  assert.equal(await styles({ ...file, "remotion.config.ts": 'import { Config } from "@remotion/cli/config";\nConfig.setOverwriteOutput(true);\n', ...css("/src/art/a.svg?x#y") }), relative);
  // A link that stays in the project is fine, also if the project itself is reached through one.
  const root = installSample(join(tempFolder(t), "project"), { ...file, ...css("/src/link/a.svg") });
  symlinkSync("art", join(root, "src/link"));
  symlinkSync("project", join(dirname(root), "linked"));
  succeeded(await run(root));
  succeeded(await run(join(dirname(root), "linked")));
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
  rmSync(join(root, "public/media"));
  succeeded(await run(root, { outFolder: join(temp, "linked-project/public-out") }));
});

test("an output folder is replaced only if it is missing, empty or exactly a bundle", async (t) => {
  const temp = tempFolder(t);
  const first = succeeded(await run(installSample(join(temp, "first"), { "public/old.txt": "old" })));
  const root = installSample(join(temp, "project"));
  const second = succeeded(await run(root));
  /** Every path below `folder`, with the contents of files. Links are not followed. */
  const snapshot = (folder: string) =>
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((path) => [path, lstatSync(path).isFile() ? readFileSync(path, "utf8") : ""]);

  const accepted = join(temp, "accepted/new/out");
  writeBundle(first, accepted);
  mkdirSync(join(temp, "accepted/empty"));
  for (const out of [accepted, join(temp, "accepted/empty")]) {
    succeeded(await run(root, { outFolder: out }));
    writeBundle(second, out);
    const names = readdirSync(out, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => relative(out, join(entry.parentPath, entry.name)));
    assert.deepEqual(names.sort(), [...Object.keys(second.files), ...second.copies.keys()].sort(), "nothing of the old bundle is left");
  }
  assert.deepEqual(readdirSync(join(temp, "accepted")).sort(), ["empty", "new"]);
  assert.deepEqual(readdirSync(join(temp, "accepted/new")), ["out"], "no temporary folder is left");

  const asset = [...first.copies.keys()][0] ?? "";
  const listed = (out: string) => join(out, asset);
  const cases: [name: string, change: (out: string) => void][] = [
    ["an extra file", (out) => writeFileSync(join(out, "notes.txt"), "mine")],
    ["an extra file in assets/", (out) => writeFileSync(join(out, "assets/mine.png"), "mine")],
    ["an extra empty folder", (out) => mkdirSync(join(out, "mine"))],
    ["a missing file", (out) => rmSync(join(out, "bundle.js"))],
    ["no bundle.json", (out) => rmSync(join(out, "bundle.json"))],
    ["a bundle.json that is not JSON", (out) => writeFileSync(join(out, "bundle.json"), "x")],
    ["a bundle.json that lists a file elsewhere", (out) => writeFileSync(join(out, "bundle.json"), readFileSync(join(out, "bundle.json"), "utf8").replace(asset, "../victim"))],
    ["a folder with an asset's name", (out) => (rmSync(listed(out)), mkdirSync(listed(out)))],
    ["an asset that is a link", (out) => (rmSync(listed(out)), symlinkSync(join(temp, "victim"), listed(out)))],
    ["a script that is a link", (out) => (rmSync(join(out, "bundle.js")), symlinkSync(join(temp, "victim"), join(out, "bundle.js")))],
    ["an extra link", (out) => symlinkSync(join(temp, "victim"), join(out, "assets/link"))],
    ["assets/ is a link", (out) => (renameSync(join(out, "assets"), `${out}-assets`), symlinkSync(`${out}-assets`, join(out, "assets")))],
    ["the folder is a link", (out) => (renameSync(out, `${out}-real`), symlinkSync(`${out}-real`, out))],
    ["the folder is a link to an empty folder", (out) => (rmSync(out, { recursive: true }), mkdirSync(`${out}-empty`), symlinkSync(`${out}-empty`, out))],
    ["a link that leads nowhere", (out) => (rmSync(out, { recursive: true }), symlinkSync("gone", out))],
    ["a file", (out) => (rmSync(out, { recursive: true }), writeFileSync(out, "mine"))],
    ["the golden files of the contract", (out) => (rmSync(out, { recursive: true }), cpSync(join(repository, "pkg/contract/golden"), out, { recursive: true }))],
  ];
  for (const [name, change] of cases) {
    await t.test(name, async () => {
      const place = join(temp, name.replaceAll(/\W/g, "-"));
      const out = join(place, "out");
      write(temp, { victim: "mine" });
      writeBundle(first, out);
      change(out);
      const before = snapshot(place);
      for (const path of [out, `${out}/`]) {
        const { diagnostics } = await run(root, { outFolder: path });
        assert.deepEqual(diagnostics.map((d) => d.code), ["BV1018"]);
        assert.throws(() => writeBundle(second, path), /something other than a bundle/);
      }
      assert.deepEqual(snapshot(place), before);
      assert.equal(readFileSync(join(temp, "victim"), "utf8"), "mine");
    });
  }
});

test("an output path below a file is an error", async (t) => {
  const temp = tempFolder(t);
  const root = installSample(join(temp, "project"));
  write(temp, { "file.txt": "mine" });
  for (const outFolder of [join(temp, "file.txt/out"), join(temp, "file.txt/new/out")]) {
    const { diagnostics } = await run(root, { outFolder });
    assert.deepEqual(diagnostics.map((d) => [d.code, d.feature]), [["BV1018", outFolder]]);
    assert.match(diagnostics[0]?.fix ?? "", /Choose a new or empty folder/);
  }
  assert.equal(readFileSync(join(temp, "file.txt"), "utf8"), "mine");
});

test("what happens to the output folder during the write is not lost", async (t) => {
  const temp = tempFolder(t);
  const result = succeeded(await run(installSample(join(temp, "project"))));
  const place = join(temp, "place");
  const out = join(place, "out");
  writeBundle(result, out);
  const before = readFileSync(join(out, "bundle.json"), "utf8");
  /** Runs `action` after the first check and before the swap: while the assets are copied. */
  const writeWhile = (action: () => void) => {
    const copies = new Map(result.copies);
    const entries = function* () {
      yield* result.copies;
      action();
    };
    copies[Symbol.iterator] = entries as () => MapIterator<[string, string]>;
    writeBundle({ files: { ...result.files, "bundle.json": Buffer.from("new") }, copies }, out);
  };

  // The new folder disappears, so the second rename fails.
  const removeNew = () => readdirSync(place).filter((name) => name.startsWith("out.new-")).forEach((name) => rmSync(join(place, name), { recursive: true }));
  assert.throws(() => writeWhile(removeNew), /ENOENT.*rename/);
  assert.deepEqual(readdirSync(place), ["out"]);
  assert.equal(readFileSync(join(out, "bundle.json"), "utf8"), before);

  assert.throws(() => writeWhile(() => writeFileSync(join(out, "late.txt"), "mine")), /something other than a bundle/);
  assert.deepEqual(readdirSync(place), ["out"]);
  assert.equal(readFileSync(join(out, "late.txt"), "utf8"), "mine");
  assert.equal(readFileSync(join(out, "bundle.json"), "utf8"), before);
});

test("a bundle that cannot be written leaves the old one", async (t) => {
  const temp = tempFolder(t);
  const result = succeeded(await run(installSample(join(temp, "project"))));
  const out = join(temp, "place/out");
  writeBundle(result, out);
  const before = readFileSync(join(out, "bundle.json"), "utf8");
  assert.throws(() => writeBundle({ ...result, files: { ...result.files, "bundle.json": Buffer.from("new") }, copies: new Map([["assets/x", join(temp, "gone")]]) }, out), /ENOENT/);
  assert.equal(readFileSync(join(out, "bundle.json"), "utf8"), before);
  assert.deepEqual(readdirSync(join(temp, "place")), ["out"]);
});

test("source.file follows the contract, and is null when there is no file", async (t) => {
  const inUrl = await errorsFor(t, { "src/Title.tsx": 'import "data:text/javascript,import(x\\\\y";\nexport const Title = () => null;\n' });
  assert.deepEqual(inUrl.map(({ code, source }) => [code, source]), [["BV1017", null]]);
  for (const name of ["a\\b.ts", "a\\b.png"]) {
    const errors = await errorsFor(t, { "src/Title.tsx": `import x from ${JSON.stringify(`./${name}`)};\nexport const Title = () => x;\n`, [`src/${name}`]: "export default 1;\n" });
    assert.deepEqual(errors.map(place), [{ code: "BV1004", file: "src/Title.tsx", line: 1, column: 15 }]);
  }
  const root = installSample(tempFolder(t));
  symlinkSync("gone", join(root, "public/a\\b"));
  assert.deepEqual((await run(root)).diagnostics.map(place), [{ code: "BV1004", file: "public/a%5Cb", line: 1, column: 1 }]);
});

test("the major version of React decides, also of an odd version, which is not shown", async (t) => {
  const withReact = (version: unknown) => run(installSample(tempFolder(t), { "node_modules/react/package.json": JSON.stringify({ name: "react", version }) }));
  for (const [version, shown] of [["19.2.0-canary-abcdef12-20251201", "19"], ["19.2.0+build.1", "19"], ["19.2.0-secret", "19"], ["19.2.0 || 18.0.0", "19"], ["19.9.0", "19.9.0"], ["19.0.0-rc.1", "19.0.0-rc.1"]]) {
    const result = succeeded(await withReact(version));
    assert.deepEqual([result.diagnostics, result.react.project], [[], shown], version);
  }
  for (const [version, feature] of [["18.3.0-canary-abcdef12-20251201", "react 18"], ["18.3.1", "react 18.3.1"], ["190.1.0+a", "react 190"], ["x19.1.0", "react of an unknown version"], [19, "react of an unknown version"]] as const) {
    const { ok, diagnostics } = await withReact(version);
    assert.deepEqual([ok, diagnostics.map((one) => [one.code, one.feature])], [false, [["BV1015", feature]]], String(version));
  }
});

test("what the API package brings along may read import.meta.env too", async (t) => {
  const api = tempFolder(t);
  cpSync(apiPackage, api, { recursive: true });
  const reads = "export const mode = import.meta.env?.MODE;\n";
  const same = (folder: string) => npmPackage(folder, { "index.js": reads }, { name: "inner", type: "module" });
  write(api, { ...npmPackage("outer", { "index.js": 'export { mode } from "inner";\n' }, { type: "module" }), ...same("outer/node_modules/inner") });
  for (const name of readdirSync(join(repository, "node_modules"))) if (!existsSync(join(api, "node_modules", name))) symlinkSync(join(repository, "node_modules", name), join(api, "node_modules", name));
  write(api, { "src/setup.ts": `${readFileSync(join(api, "src/setup.ts"), "utf8")}\nimport { mode } from "outer";\nObject.assign(globalThis, { outerMode: mode });\n` });
  const found = async (files: Files) => succeeded(await run(installSample(tempFolder(t), files), { apiPackage: api })).diagnostics.map((one) => [one.severity, one.code, one.message.split(",")[0], one.source?.file]);
  const own = "blood-video:npm/outer/node_modules/inner";
  assert.deepEqual(await found({}), [["warning", "BV1010", 'the package "inner" reads this', `${own}/index.js`]]);
  // A project can reach the same file through a link. It counts once, with the name that shows no path of this machine.
  const linked = async (file: string, text: string) => {
    const root = installSample(tempFolder(t), { "src/index.ts": 'import { mode } from "inner";\nconsole.log(mode);\n' });
    write(api, { [file]: text });
    symlinkSync(join(api, dirname(file)), join(root, "node_modules/inner"), "dir");
    return (await run(root, { apiPackage: api })).diagnostics.map((one) => [one.severity, one.code, /^[^,]*reads this[^,]*/.exec(one.message)?.[0], one.source?.file, one.source?.line, one.source?.column]);
  };
  const inOuter = "node_modules/outer/node_modules/inner/index.js";
  const reader = 'the package "inner" reads this';
  assert.deepEqual(await linked(inOuter, `${reads}console.log(import.meta.env);\n`), [["warning", "BV1010", `${reader} in 2 places`, `${own}/index.js`, 1, 21]]);
  // Also if the name goes on in the next line.
  assert.deepEqual(await linked(inOuter, "export const mode = import.meta\n  .env?.MODE;\n"), [["warning", "BV1010", reader, `${own}/index.js`, 1, 21]]);
  // Nobody counts a byte order mark, and our own files are read without it.
  assert.deepEqual(await linked(inOuter, "\uFEFFexport const mode = import.meta.env;\n"), [["warning", "BV1010", reader, `${own}/index.js`, 1, 21]]);
  const marked = "\uFEFFexport const mode = import.meta\n.env;\n";
  assert.deepEqual(await linked(inOuter, marked), [["warning", "BV1010", reader, `${own}/index.js`, 1, 21]]);
  // The same without a link, in our own package and in one of the project.
  assert.deepEqual(await found({}), [["warning", "BV1010", reader, `${own}/index.js`]]);
  write(api, { [inOuter]: reads });
  const project = { ...npmPackage("marked", { "index.js": marked }, { type: "module" }), "src/index.ts": 'import { mode } from "marked";\nconsole.log(mode);\n' };
  const { diagnostics } = succeeded(await run(installSample(tempFolder(t), project)));
  assert.deepEqual(diagnostics.map((one) => [one.severity, one.code, one.source]), [["warning", "BV1010", { file: "node_modules/marked/index.js", line: 1, column: 21 }]]);
  // The project may have the same package. No path of this machine is shown.
  const twins = await found({ ...same("inner"), "src/index.ts": 'import { mode } from "inner";\nconsole.log(mode);\n' });
  assert.deepEqual(twins.map((one) => one.slice(2)).sort(), [
    [`the package "inner" in ${own} reads this`, `${own}/index.js`],
    ['the package "inner" in node_modules/inner reads this', "node_modules/inner/index.js"],
  ]);
  // The API package may import it itself.
  rmSync(join(api, "node_modules/outer"), { recursive: true });
  write(api, same("inner"));
  write(api, { "src/setup.ts": readFileSync(join(api, "src/setup.ts"), "utf8").replace('from "outer"', 'from "inner"') });
  assert.deepEqual(await linked("node_modules/inner/index.js", `${reads}console.log(import.meta.env);\n`), [["warning", "BV1010", `${reader} in 2 places`, "blood-video:npm/inner/index.js", 1, 21]]);
});

test("a root without a package.json works, and still reports React 18", async (t) => {
  const temp = tempFolder(t);
  const root = installSample(join(temp, "project"));
  rmSync(join(root, "package.json"));
  succeeded(await run(root, { root }));
  write(root, { "node_modules/react/package.json": '{"name":"react","version":"18.3.1"}' });
  assert.deepEqual((await run(root, { root })).diagnostics.map(({ code, source }) => [code, source]), [["BV1015", null]]);
});

test("a react-is older than React 19 is a warning if it is in the bundle", async (t) => {
  const reactIs = (folder: string, version: string) => npmPackage(folder, { "index.js": 'module.exports = require("./cjs/react-is.js");\n', "cjs/react-is.js": "exports.isElement = (one) => one.is === 1;\n" }, { name: "react-is", version });
  const chart = (name: string, code = 'import { isElement } from "react-is";\nexport const cells = (all) => all.filter(isElement);\n') => npmPackage(name, { "index.js": code }, { type: "module" });
  const use = (...names: string[]): Files => ({ "src/index.ts": names.map((name, i) => `import { cells as c${i} } from "${name}";\nconsole.log(c${i}([]));\n`).join("") });
  const found = async (files: Files) => succeeded(await run(installSample(tempFolder(t), files))).diagnostics;

  const [warning, ...others] = await found({ ...use("@me/chart", "pie"), ...chart("@me/chart"), ...chart("pie"), ...reactIs("react-is", "18.3.1"), ...reactIs("pie/node_modules/react-is", "16.13.1") });
  assert.deepEqual([others.length, warning?.code, warning?.severity, warning?.feature], [0, "BV1022", "warning", "react-is 16.13.1, 18.3.1"]);
  assert.match(warning?.message ?? "", /^imported in the bundle by files of @me\/chart, pie\. .* no element of React 19 for an element/);
  assert.match(warning?.fix ?? "", /override react-is with version 19/);
  // Under another name, and used by the project itself.
  const own = await found({ ...reactIs("old-is", "17.0.2"), "src/index.ts": 'import { isElement } from "old-is";\nconsole.log(isElement({}));\n' });
  assert.deepEqual(own.map(({ feature, message }) => [feature, message.split(".")[0]]), [["react-is 17.0.2", "imported in the bundle by files of this project"]]);

  assert.deepEqual(await found({ ...use("pie"), ...chart("pie"), ...reactIs("react-is", "19.3.1") }), []);
  // This package was compared with old and new, in one version. Anyone else who uses the same copy is named.
  const hoist = (version: string) => npmPackage("hoist-non-react-statics", { "index.js": 'exports.cells = require("react-is").isElement;\n' }, { version });
  const messages = async (files: Files) => (await found(files)).map(({ feature, message }) => `${feature} ${message.split(".")[0]}`);
  const names = use("hoist-non-react-statics", "pie");
  const alone = use("hoist-non-react-statics");
  assert.deepEqual(await messages({ ...alone, ...hoist("3.3.2"), ...reactIs("react-is", "16.13.1") }), []);
  assert.deepEqual(await messages({ ...alone, ...hoist("3.3.1"), ...reactIs("react-is", "16.13.1") }), ["react-is 16.13.1 imported in the bundle by files of hoist-non-react-statics"]);
  assert.deepEqual(await messages({ ...alone, ...hoist("3.3.2"), ...reactIs("react-is", "16.6.3") }), ["react-is 16.6.3 imported in the bundle by files of hoist-non-react-statics"]);
  assert.deepEqual(await messages({ ...names, ...hoist("3.3.2"), ...chart("pie"), ...reactIs("react-is", "16.13.1") }), ["react-is 16.13.1 imported in the bundle by files of pie"]);
  // A version that was not compared, because there is none.
  assert.deepEqual(await messages({ ...alone, ...hoist("3.3.2"), ...reactIs("react-is", "18.3.1") }), []);
  assert.deepEqual(await messages({ ...alone, ...hoist("3.3.2"), ...reactIs("react-is", "18.3.2") }), ["react-is 18.3.2 imported in the bundle by files of hoist-non-react-statics"]);
  // The function that asks react-is is dropped, but its file stays. So the message only speaks of the import.
  const half = npmPackage("half", { "index.js": 'import { isElement } from "react-is";\nexport const unused = (all) => all.filter(isElement);\nexport const cells = (all) => all;\n' }, { type: "module", sideEffects: false });
  assert.deepEqual(await messages({ ...use("half"), ...half, ...reactIs("react-is", "18.3.1") }), ["react-is 18.3.1 imported in the bundle by files of half"]);
  // Another copy, and one that nothing but the tested package uses.
  assert.deepEqual(await messages({ ...names, ...hoist("3.3.2"), ...chart("pie"), ...reactIs("react-is", "16.13.1"), ...reactIs("pie/node_modules/react-is", "17.0.2") }), ["react-is 17.0.2 imported in the bundle by files of pie"]);
  // Installed, but used by nothing, or only by code for development.
  assert.deepEqual(await found(reactIs("react-is", "16.13.1")), []);
  const development = 'if (process.env.NODE_ENV !== "production") require("react-is").isElement({});\nexports.cells = (all) => all;\n';
  assert.deepEqual(await found({ ...use("types"), ...npmPackage("types", { "index.js": development }), ...reactIs("react-is", "16.13.1") }), []);
});

test("wrong entries and roots are errors", async (t) => {
  const root = installSample(tempFolder(t));
  for (const options of [{ root: join(root, "public") }, { root: join(root, "gone") }, { entry: join(root, "src") }, { entry: join(root, "gone.ts") }]) {
    assert.deepEqual((await run(root, options)).diagnostics.map((d) => d.code), ["BV1018"], JSON.stringify(options));
  }
});

test("a link in public/ to a folder above it is followed once", async (t) => {
  const root = installSample(tempFolder(t));
  symlinkSync("..", join(root, "public/nested/loop"));
  const { assets } = succeeded(await run(root));
  assert.deepEqual(assets.filter(({ origin }) => origin === "public").map(({ path }) => path), ["public/mark.svg", "public/nested/a b.txt"]);
});

test("an API package without a needed field is refused", async (t) => {
  const root = installSample(tempFolder(t));
  const complete = { setup: "./setup.js", jsxRuntime: "./jsx.js", reactDom: "./react-dom.js", reactDomClient: "./react-dom-client.js", needsPage: {}, window: { file: "./window.js", names: [] }, provides: { remotion: "./index.js" } };
  for (const change of [{ setup: undefined }, { jsxRuntime: undefined }, { reactDom: undefined }, { reactDomClient: undefined }, { needsPage: undefined }, { window: undefined }, { provides: {} }]) {
    const api = markerApi(tempFolder(t), []);
    write(api, { "package.json": JSON.stringify({ bloodVideo: { ...complete, ...change } }) });
    await assert.rejects(run(root, { apiPackage: api }), /"bloodVideo" needs/);
  }
});

const repository = resolve(import.meta.dirname, "../../..");

/**
 * An API package whose exports are only markers: `Audio` is the text "Audio". Nothing renders.
 * It is enough to bundle the projects in fixtures/, which need more of the API than the test double has.
 */
function markerApi(folder: string, names: string[]): string {
  write(folder, {
    "package.json": JSON.stringify({ bloodVideo: { setup: "./setup.js", jsxRuntime: "./jsx.js", reactDom: "./react-dom.js", reactDomClient: "./react-dom.js", needsPage: {}, window: { file: "./window.js", names: [] }, provides: { remotion: "./index.js" } } }),
    "setup.js": "export {};\n",
    "jsx.js": 'export const Fragment = "Fragment";\nexport const jsxDEV = (type, props, key, isStatic, source) => ({ type, props, source });\n',
    "react-dom.js": "export const flushSync = (run) => run();\nexport const unstable_batchedUpdates = (run, value) => run(value);\nexport default { flushSync, unstable_batchedUpdates };\n",
    "window.js": "export const pageWindow = {};\n",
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
