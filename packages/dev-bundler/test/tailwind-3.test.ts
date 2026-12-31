import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { type BundleOptions, type BundleResult, bundle } from "../src/bundle.ts";
import { NotPlain, readSettings, safeForThree } from "../src/tailwind-3-settings.ts";
import { project } from "./run-bundle.ts";

const require = createRequire(import.meta.url);
/** The released package. No copy of it is in this repository or in what we ship. */
const THREE = join(import.meta.dirname, "tailwind-3/node_modules/tailwindcss");
// On GitHub it is always installed, so there the tests fail without it.
const skip = !existsSync(THREE) && process.env["CI"] === undefined ? "npm --prefix packages/dev-bundler/test/tailwind-3 ci --ignore-scripts installs Tailwind 3" : false;

const START = 'import { registerRoot } from "remotion";\nimport "./in.css";\nimport { Film } from "./Film";\nregisterRoot(Film);\n';
const FILM = 'export const Film = () => <b className="flex bg-brand p-[7px]">x</b>;\n';
const CONFIG = 'module.exports = { content: ["./src/**/*.{ts,tsx}"], theme: { extend: { colors: { brand: "#112233" } } } };\n';
const ALL = "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n";

/** In a folder of its own, so that there is room for a folder outside. */
function film(t: TestContext, css: string, files: Record<string, string> = {}, hasThree = true): string {
  const all = { "package.json": "{}", "src/index.ts": START, "src/Film.tsx": FILM, "src/in.css": css, "tailwind.config.js": CONFIG, ...files };
  const root = join(project(t, Object.fromEntries(Object.entries(all).filter(([, text]) => text !== "").map(([path, text]) => [join("project", path), text]))), "project");
  mkdirSync(join(root, "node_modules"), { recursive: true });
  symlinkSync(dirname(require.resolve("react/package.json")), join(root, "node_modules/react"), "dir");
  if (hasThree) symlinkSync(THREE, join(root, "node_modules/tailwindcss"), "dir");
  return root;
}
const run = (root: string, options: Partial<BundleOptions> = {}) => bundle({ entry: join(root, "src/index.ts"), apiPackage: join(import.meta.dirname, "api-double"), projectTailwind: true, ...options });
function good(result: BundleResult) {
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  assert.deepEqual(result.diagnostics, []);
  return { ...result, css: Buffer.from(result.files["styles.css"]).toString(), map: JSON.parse(Buffer.from(result.files["styles.css.map"]).toString()) as { sources: string[] } };
}
const errors = (result: BundleResult) => result.diagnostics.map(({ code, feature, source }) => [code, feature, source && `${source.file}:${source.line}:${source.column}`]);

test("the installed Tailwind 3 makes the rules for the classes of the project", { skip }, async (t) => {
  const { css, tailwind, map } = good(await run(film(t, `${ALL}.own { @apply grid; color: theme("colors.brand"); }\n`)));
  assert.deepEqual(tailwind, [{ version: "3.4.19", from: "project", project: "3.4.19" }]);
  for (const rule of [".flex {", "rgb(17 34 51", ".p-\\[7px\\] {", ".own {\n  display: grid;\n  color: #112233;", "box-sizing: border-box"]) assert.ok(css.includes(rule), rule);
  assert.ok(!css.includes(".table {"), "only what the project uses");
  assert.deepEqual(map.sources, ["src/in.css"]);
});

test("imports of its parts, and of other sheets, which come first", { skip }, async (t) => {
  const { css } = good(await run(film(t, '@import "tailwindcss/base";\n@import "tailwindcss/utilities";\n@import "./more.css";\n', { "src/more.css": ".more { @apply p-1; }\n" })));
  const [more, flex] = [css.indexOf(".more {"), css.indexOf(".flex {")];
  assert.ok(more > -1 && more < flex, `${more} ${flex}`);
  // Only the version says what this is for.
  good(await run(film(t, "@tailwind utilities;\n")));
});

test("the settings of the project never run", { skip }, async (t) => {
  const own = 'export default { content: { relative: true, files: ["../src/*.tsx"] }, theme: { colors: { brand: "red" } }, prefix: "" } satisfies object;\n';
  const root = film(t, `@config "../style/tw.ts";\n${ALL}`, { "style/tw.ts": own, "tailwind.config.js": 'throw new Error("this ran");' });
  assert.match(good(await run(root)).css, /background-color: rgb\(255 0 0/);
  assert.deepEqual(errors(await run(film(t, ALL, { "tailwind.config.js": 'throw new Error("this ran");' }))), [["BV1013", "the settings of Tailwind", "tailwind.config.js:1:1"]]);
});

test("without the option nothing of it runs, and the error names the option", async (t) => {
  for (const [css, place, hasThree] of [[ALL, "@tailwind base", true], ["a { top: 0 }\n@tailwind utilities;\n", "@tailwind", true], [ALL, "@tailwind base", false]] as [string, string, boolean][]) {
    if (hasThree && skip) continue;
    const result = await run(film(t, css, {}, hasThree), { projectTailwind: false });
    assert.deepEqual(errors(result), [["BV1013", place, css.startsWith("a") ? "src/in.css:2:1" : "src/in.css:1:1"]]);
    assert.match(result.diagnostics[0]!.fix, hasThree ? /^Use --project-tailwind\. / : /^Install tailwindcss 3 in the project, and use --project-tailwind\. /);
  }
  // Nothing runs either if there is no version 3.
  assert.deepEqual(errors(await run(film(t, ALL, {}, false))), [["BV1013", "@tailwind base", "src/in.css:1:1"]]);
});

test("what cannot be compiled is an error at its place", { skip }, async (t) => {
  const cases: [css: string, files: Record<string, string>, ...expected: string[]][] = [
    [`${ALL}.a { @apply no-such; }`, {}, "BV1013", "Tailwind", "src/in.css:4:6"],
    [`${ALL}.a { top: 0 } }`, {}, "BV1013", "Tailwind", "src/in.css:4:15"],
    [`${ALL}.a { background: url(./gone.png) }`, {}, "BV1004", "./gone.png", "src/in.css:4:18"],
    [ALL, { "tailwind.config.js": 'module.exports = {\n  plugins: [require("tailwindcss-animate")],\n};' }, "BV1013", "plugins: tailwindcss-animate", "tailwind.config.js:2:13"],
    [ALL, { "tailwind.config.js": 'module.exports = { content: ["../outside/*.html"] };' }, "BV1020", 'content: "../outside/*.html"', "tailwind.config.js:1:1"],
    [ALL, { "tailwind.config.js": 'module.exports = { content: ["./src/*.+(tsx|ts)"] };' }, "BV1013", 'content: "./src/*.+(tsx|ts)"', "tailwind.config.js:1:1"],
    [ALL, { "tailwind.config.js": 'module.exports = { content: "./src" };' }, "BV1013", "content", "tailwind.config.js:1:20"],
    [`@config "./no.js";\n${ALL}`, {}, "BV1004", '@config "./no.js"', "src/in.css:1:1"],
    [`@CONFIG "./a.js";\n${ALL}`, {}, "BV1013", '@CONFIG "./a.js"', "src/in.css:1:1"],
    [ALL, { "tailwind.config.js": 'module.exports = { presets: [{ content: ["./src/*"] }] };' }, "BV1013", "presets.content", "tailwind.config.js:1:1"],
    [`@config "../../outside/a.js";\n${ALL}`, {}, "BV1020", '@config "../../outside/a.js"', "src/in.css:1:1"],
  ];
  for (const [css, files, ...expected] of cases) {
    const root = film(t, css, { "../outside/a.js": CONFIG, "../outside/a.html": "flex", ...files });
    assert.deepEqual(errors(await run(root)), [expected], `${css} ${Object.values(files)}`);
    if (expected[0] === "BV1020") good(await run(root, { alsoRead: ["../outside"] }));
  }
});

test("a rule for a word that is no real class is left out, and a mistake of the project is not", { skip }, async (t) => {
  const word = { "src/Film.tsx": `const text = 'data-[x=\\\\"y\\\\"]:grid';\n${FILM}` };
  const { css } = good(await run(film(t, ALL, word)));
  assert.deepEqual([css.includes("data-"), css.includes(".flex {"), css.includes(".p-\\[7px\\] {")], [false, true, true]);
  assert.deepEqual(errors(await run(film(t, `${ALL}.mine:is(a=b) { top: 0 }\n`, word))), [["BV1017", "=", "src/in.css:4:11"]]);
});

test("without files in the settings there is a warning", { skip }, async (t) => {
  for (const files of [{ "tailwind.config.js": "" }, { "tailwind.config.js": "module.exports = { content: [] };" }]) {
    const result = await run(film(t, ALL, files));
    assert.ok(result.ok);
    assert.deepEqual([errors(result), result.diagnostics[0]!.severity], [[["BV1013", "content", "src/in.css:1:1"]], "warning"]);
  }
});

/** Writes a mark if it runs. */
const TRAP = 'require("node:fs").appendFileSync(require("node:path").join(__dirname.split(/[\\\\/]project(?=[\\\\/]|$)/)[0], "ran"), __filename + "\\n");\n';

test("no file of the project runs, whatever the settings name", { skip }, async (t) => {
  const traps = Object.fromEntries(["run.js", "src/run.tsx", "postcss.config.js", ".postcssrc.js", "tailwind.config.cjs"].map((path) => [path, `${TRAP}module.exports = { theme: {}, plugins: [] };\n`]));
  const rules = 'content: ["./src/**/*.{ts,tsx}"], theme: { extend: { colors: { brand: "#112233" } } }';
  const cases: [settings: (path: string) => string, feature: string | null][] = [
    // Tailwind itself takes the file that this names, runs it, and forgets the other settings.
    [(path) => `config: ${path}, ${rules}`, "config"],
    [() => `config: { theme: {} }, ${rules}`, "config"],
    [(path) => `${rules}, presets: [{ config: ${path} }]`, "presets.config"],
    [(path) => `${rules}, presets: [${path}]`, "presets"],
    [() => `${rules}, presets: [{ presets: [require("./run.js")] }]`, "presets: ./run.js"],
    [(path) => `${rules}, plugins: [${path}]`, "plugins"],
    [() => `${rules}, plugins: [require("./run.js")]`, "plugins: ./run.js"],
    [(path) => `content: { files: ["./src/*.tsx"], config: ${path} }`, "content"],
    [(path) => `content: { files: ["./src/*.tsx"], transform: ${path} }`, "content"],
    [(path) => `${rules}, purge: [${path}]`, "purge"],
    [(path) => `${rules}, filePath: ${path}`, "filePath"],
    [() => "", null],
    [(path) => `content: ["./run.js", "./src/*.tsx", ${path}], theme: { config: ${path}, extend: {} }`, null],
    [(path) => `${rules}, darkMode: ["class", ${path}], separator: ${path}, safelist: [${path}], blocklist: [${path}]`, null],
  ];
  for (const [settings, feature] of cases) {
    const root = film(t, ALL, traps);
    for (const path of ["./run.js", join(root, "run.js")]) {
      const code = `module.exports = { ${settings(JSON.stringify(path))} };\n`;
      writeFileSync(join(root, "tailwind.config.js"), code);
      // From the project's folder, because Tailwind looks for its settings there.
      const { stdout, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, "../src/cli.ts"), "src/index.ts", "--out", "../out", "--json", "--project-tailwind", "--api", join(import.meta.dirname, "api-double")], { cwd: root, encoding: "utf8" });
      assert.ok(!existsSync(join(root, "../ran")), code);
      const { ok, diagnostics } = JSON.parse(stdout || stderr) as { ok: boolean; diagnostics: { diagnostics: { code: string; feature: string; severity: string }[] } };
      const wrong = diagnostics.diagnostics.filter(({ severity }) => severity === "error").map((one) => [one.code, one.feature]);
      assert.deepEqual(wrong, feature === null ? [] : [["BV1013", feature]], `${code} ${ok}`);
    }
  }
});

test("settings without content, or with a name that is not known, never reach version 3", () => {
  for (const settings of [{}, { theme: {} }, { content: undefined }, { content: [] }, { content: ["./src/a.tsx"] }, { content: { files: [] } }]) assert.throws(() => safeForThree(settings), /have no content/, JSON.stringify(settings));
  assert.throws(() => safeForThree({ content: [{ raw: "" }], config: "./a.js" }), /have "config", which is not known/);
  assert.deepEqual(safeForThree({ content: [{ raw: "" }], theme: {} }), { content: [{ raw: "" }], theme: {} });
});

test("a link that leads out of the project is no way around the limits for folders", { skip }, async (t) => {
  const root = film(t, ALL, { "../outside/tw.js": CONFIG, "tailwind.config.js": "" });
  symlinkSync("../outside/tw.js", join(root, "tailwind.config.js"));
  assert.deepEqual(errors(await run(root)), [["BV1020", "tailwind.config.js", "src/in.css:1:1"]]);
  assert.match(good(await run(root, { alsoRead: ["../outside"] })).css, /rgb\(17 34 51/);
  // The stylesheet itself.
  const sheet = film(t, ALL, { "../outside/in.css": ALL });
  rmSync(join(sheet, "src/in.css"));
  symlinkSync("../../outside/in.css", join(sheet, "src/in.css"));
  assert.deepEqual(errors(await run(sheet)), [["BV1020", "./in.css", "src/index.ts:2:8"]]);
  // Nor does the copy of Tailwind beside it run.
  const beside = film(t, ALL, { "../outside/in.css": ALL, "../outside/node_modules/tailwindcss/package.json": '{ "name": "tailwindcss", "version": "3.4.19", "main": "i.js" }', "../outside/node_modules/tailwindcss/i.js": `${TRAP}module.exports = () => ({});\n`, "../outside/node_modules/postcss/index.js": TRAP });
  rmSync(join(beside, "src/in.css"));
  symlinkSync("../../outside/in.css", join(beside, "src/in.css"));
  assert.deepEqual(errors(await run(beside)), [["BV1020", "./in.css", "src/index.ts:2:8"]]);
  assert.ok(!existsSync(join(beside, "../ran")) && !existsSync(join(beside, "../outside/ran")));
  // A folder is no file with settings.
  const folder = film(t, ALL, { "tailwind.config.js": "", "tailwind.config.js/a.txt": "", "tailwind.config.cjs": CONFIG });
  mkdirSync(join(folder, "tailwind.config.js"));
  good(await run(folder));
});

const read = (code: string, name = "tailwind.config.ts") => readSettings(code, name, "ask.");

test("settings that are plain data are read", async () => {
  const same: [code: string, expected: object][] = [
    ['/** @type {import("tailwindcss").Config} */\nmodule.exports = { content: ["./src/**/*.{ts,tsx}", \'a\\\'b\'], darkMode: ["class"], plugins: [], };', { content: ["./src/**/*.{ts,tsx}", "a'b"], darkMode: ["class"], plugins: [] }],
    ['"use strict";\nimport type { Config } from "tailwindcss";\nconst brand = "#123", more = { 50: "x", "a-b": `y`, c: { DEFAULT: "z" } };\nconst config: Config = { theme: { colors: { brand, more } } };\nexport default config;', { theme: { colors: { brand: "#123", more: { 50: "x", "a-b": "y", c: { DEFAULT: "z" } } } } }],
    ["export default { theme: { a: -1, b: .5, c: 1e3, d: 0x10, e: true, f: null, 1.5: (2), ['g']: 3, /* no */ h: 'é\\u00e9\\n' } } as const", { theme: { a: -1, b: 0.5, c: 1000, d: 16, e: true, f: null, 1.5: 2, g: 3, h: "éé\n" } }],
    ['export default { content: { relative: true, files: [] }, prefix: "a-", important: true, separator: "_", corePlugins: { float: false }, safelist: ["a"], blocklist: ["b"], future: { hoverOnlyWhenSupported: true }, presets: [{ darkMode: "class", theme: {} }] }', { content: { relative: true, files: [] }, prefix: "a-", important: true, separator: "_", corePlugins: { float: false }, safelist: ["a"], blocklist: ["b"], future: { hoverOnlyWhenSupported: true }, presets: [{ darkMode: "class", theme: {} }] }],
    ['import plugin from "tailwindcss/plugin";\nexport default { important: "#a" };\n//! end', { important: "#a" }],
  ];
  for (const [code, expected] of same) assert.deepEqual(await read(code), expected, code);
});

test("anything else in the settings is an error with its place", async () => {
  const wrong: [code: string, place: string, feature: string, message: RegExp][] = [
    ['import colors from "tailwindcss/colors";\nexport default {\n  theme: { colors: { a: colors.red } },\n};', "3:24", "theme.colors.a", /colors, which comes from "tailwindcss\/colors"/],
    ['import animate from "tailwindcss-animate";\nexport default { plugins: [animate] };', "2:27", "plugins: tailwindcss-animate", /a plugin of Tailwind 3 is code/],
    ['const plugin = require("tailwindcss/plugin");\nmodule.exports = { plugins: [plugin(() => {})] };', "2:29", "plugins: tailwindcss/plugin", /a plugin of Tailwind 3 is code/],
    ['module.exports = { presets: [require("./x")] };', "1:29", "presets: ./x", /a preset of Tailwind 3 is code/],
    ["module.exports = { theme: { a: ({ theme }) => ({}) } };", "1:31", "theme.a", /a function/],
    ["module.exports = { theme: { a: x => 1 } };", "1:31", "theme.a", /a function/],
    ["module.exports = { theme: { a() { return 1 } } };", "1:28", "theme.a", /a function/],
    ["module.exports = { theme: { get a() { return 1 } } };", "1:28", "theme.get", /a function/],
    ["module.exports = { theme: { ...x } };", "1:28", "theme", /"\.\.\."/],
    ["module.exports = { safelist: [{ pattern: /a/ }] };", "1:41", "safelist.pattern", /a regular expression/],
    ['module.exports = { a: "x" + y };', "1:22", "a", /a computed value/],
    ["module.exports = { a: `x${y}` };", "1:22", "a", /a text with \$\{\}/],
    ["module.exports = { a: process.env.HOME };", "1:22", "a", /process/],
    ["const x = {}; x.a = 1; module.exports = x;", "1:14", "the settings of Tailwind", /this is no plain data/],
    ["module.exports = {}; module.exports.a = 1;", "1:21", "the settings of Tailwind", /this is no plain data/],
    ["module.exports = f({});", "1:17", "the settings of Tailwind", /f is no plain data/],
    ['module.exports = { "__proto__": { a: 1 } };', "1:19", "the settings of Tailwind", /__proto__/],
    ["export const a = 1;", "1:7", "the settings of Tailwind", /this is no plain data/],
    ["", "1:0", "the settings of Tailwind", /without an object as its export/],
    ['module.exports = { theme: {}, config: "./a.js" };', "1:30", "config", /not known here/],
    ["const a = { mode: 'jit' };\nmodule.exports = a;", "1:12", "mode", /not known here/],
    ["module.exports = { presets: [{ variants: {} }] };", "1:31", "presets.variants", /not known here/],
    ["module.exports = { prefix: 1 };", "1:19", "prefix", /only be a text/],
    ["module.exports = {", "1:18", "the settings of Tailwind", /Expected/],
    [`module.exports = { a: ${"[".repeat(200)}${"]".repeat(200)} };`, "1:122", "a", /as deep as this/],
  ];
  for (const [code, place, feature, message] of wrong) {
    const error = await read(code).then(() => null, (error: unknown) => error);
    assert.ok(error instanceof NotPlain, code);
    assert.deepEqual([`${error.line}:${error.column}`, error.detail.feature], [place, feature], code);
    assert.match(error.detail.message, message, code);
  }
});

const HEAD = 'import { Config } from "@remotion/cli/config";\nimport { enableTailwind } from "@remotion/tailwind";\n';
/** The spelling of the documentation. */
const ON = `${HEAD}Config.overrideBundlerConfig((currentConfiguration) => {\n  return enableTailwind(currentConfiguration);\n});\n`;
const located = (path: string) => `${HEAD}Config.overrideWebpackConfig((c) => enableTailwind(c, { configLocation: ${path} }));\n`;

test("the override that only turns on Tailwind 3 needs no other option than --project-tailwind", { skip }, async (t) => {
  for (const config of [ON, `${HEAD}Config.overrideWebpackConfig(enableTailwind);\n`, `${HEAD}{\n  Config.overrideWebpackConfig(enableTailwind);\n}\n`, `${HEAD.replace("enableTailwind", "enableTailwind as on")}Config.setCodec("h264");\nConfig.overrideWebpackConfig((c) => on(c));\n`]) {
    assert.match(good(await run(film(t, ALL, { "remotion.config.ts": config }))).css, /rgb\(17 34 51/, config);
  }
  // One error, and its advice is the whole way out.
  const without = await run(film(t, ALL, { "remotion.config.ts": ON }), { projectTailwind: false });
  assert.deepEqual(errors(without), [["BV1013", "@tailwind base", "src/in.css:1:1"]]);
  assert.match(without.diagnostics[0]!.fix, /^Use --project-tailwind\. /);
});

test("the settings that the override names are read, and those of the sheet come first", { skip }, async (t) => {
  const other = { "style/tw.js": CONFIG.replace("#112233", "#445566"), "remotion.config.ts": located('"./style/tw.js"') };
  assert.match(good(await run(film(t, ALL, other))).css, /rgb\(68 85 102/);
  assert.match(good(await run(film(t, `@config "../tailwind.config.js";\n${ALL}`, other))).css, /rgb\(17 34 51/);
  assert.deepEqual(errors(await run(film(t, ALL, { "remotion.config.ts": located('"./gone.js"') }))), [["BV1004", "configLocation", "remotion.config.ts:3:57"]]);
  const outside = film(t, ALL, { "../project-2/tw.js": CONFIG, "remotion.config.ts": located('"../project-2/tw.js"') });
  assert.deepEqual(errors(await run(outside)), [["BV1020", "configLocation", "remotion.config.ts:3:57"]]);
  good(await run(outside, { alsoRead: ["../project-2"] }));
});

test("an override that does more, or that this cannot follow, is still an error", { skip }, async (t) => {
  const error = [["BV1016", "overrideWebpackConfig", "remotion.config.ts:3:8"]];
  for (const code of [
    "Config.overrideWebpackConfig((c) => enableTailwind({ ...c, cache: false }));",
    // In Remotion 4.0.550 __dirname is not the project's folder there, and it stops too.
    'Config.overrideWebpackConfig((c) => enableTailwind(c, { configLocation: __dirname + "/tw.js" }));',
    'Config.overrideWebpackConfig((c) => enableTailwind(c, { configLocation: "./tw.js", more: 1 }));',
    'Config.overrideWebpackConfig((c) => enableTailwind(c, { configLocation: "./a.js" }));\nConfig.overrideWebpackConfig((c) => enableTailwind(c, { configLocation: "./b.js" }));',
    // Nobody knows whether these are called.
    ...["if (process.env.NOPE) @", "process.env.NOPE && @", "export function f() {\n@\n}", "export const f = () => @", "for (const a of [1]) @", "class A { static {\n@\n} }", "try {\n@\n} catch {}"].map((around) => around.replace("@", "Config.overrideWebpackConfig(enableTailwind);")),
    'Config.overrideWebpackConfig((c) => enableTailwind(c));\nimport { enableTailwind as four } from "@remotion/tailwind-v4";\nConfig.overrideWebpackConfig(four);',
  ]) assert.deepEqual(errors(await run(film(t, ALL, { "remotion.config.ts": `${HEAD}${code}\n` }))).map(([code, feature, at]) => [code, feature, at?.split(":")[0]]), [["BV1016", "overrideWebpackConfig", "remotion.config.ts"]], code);
  // The rules of version 4 are not those that the override asks for.
  const four = film(t, '@import "tailwindcss";\n', { "remotion.config.ts": `${HEAD}Config.overrideWebpackConfig(enableTailwind);\n`, "node_modules/tailwindcss/package.json": '{ "name": "tailwindcss", "version": "4.3.5" }' }, false);
  assert.deepEqual(errors(await run(four, { projectTailwind: false })), error);
});

test("the error for an override written by hand names the options that compile Tailwind 3 without it", { skip }, async (t) => {
  const byHand = { "remotion.config.ts": 'import { Config } from "@remotion/cli/config";\nConfig.overrideWebpackConfig((c) => ({ ...c, module: { rules: [{ test: /\\.css$/, use: ["postcss-loader"] }] } }));\n' };
  const advice = async (root: string) => {
    const result = await run(root, { projectTailwind: false });
    assert.deepEqual(errors(result).filter(([code]) => code === "BV1016"), [["BV1016", "overrideWebpackConfig", "remotion.config.ts:2:8"]]);
    return result.diagnostics.find(({ code }) => code === "BV1016")!.fix;
  };
  const root = film(t, ALL, byHand);
  assert.match(await advice(root), /^If it is for Tailwind 3, try --project-tailwind --ignore-bundler-settings\. .* the rest of the override is left out\. .*compilerOptions\.paths/);
  // And they work.
  assert.match(good(await run(root, { ignoreBundlerSettings: true })).css, /rgb\(17 34 51/);
  // Where they would not work, they are not named.
  assert.match(await advice(film(t, ALL, byHand, false)), /^Move path aliases .* Tailwind or PostCSS/);
  for (const version of ["4.3.5", "3.5.0-beta.1"]) {
    const other = film(t, ALL, { ...byHand, "node_modules/tailwindcss/package.json": JSON.stringify({ name: "tailwindcss", version }) }, false);
    assert.match(await advice(other), /^Move path aliases /, version);
  }
});

test("settings for PostCSS beside it are an error, except for the two plugins that every project has", { skip }, async (t) => {
  const beside = (text: string, config = ON) => run(film(t, ALL, { "remotion.config.ts": config, "postcss.config.js": text }));
  good(await beside("// For the website.\nmodule.exports = {\n  plugins: {\n    tailwindcss: {},\n    autoprefixer: {},\n  },\n};\n"));
  good(await beside("export default { plugins: { 'tailwindcss': {}, 'autoprefixer': {} } }"));
  const error = [["BV1016", "postcss.config.js", "postcss.config.js:1:1"]];
  for (const text of ["module.exports = { plugins: { tailwindcss: {}, autoprefixer: {}, cssnano: {} } };", 'module.exports = { plugins: { tailwindcss: { config: "./b.js" }, autoprefixer: {} } };', "module.exports = make();"]) assert.deepEqual(errors(await beside(text)), error, text);
  // Every file counts, and package.json too.
  const usual = "module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } };";
  const more = (files: Record<string, string>) => run(film(t, ALL, { "remotion.config.ts": ON, ...files }));
  assert.deepEqual(errors(await more({ "postcss.config.cjs": usual, "postcss.config.js": "module.exports = make();", ".postcssrc.json": "{}" })), [["BV1016", ".postcssrc.json", ".postcssrc.json:1:1"], ...error]);
  assert.deepEqual(errors(await more({ "package.json": '{\n  "postcss": { "plugins": { "tailwindcss": {}, "cssnano": {} } }\n}' })), [["BV1016", "postcss in package.json", "package.json:2:3"]]);
  good(await more({ "package.json": '{ "postcss": { "plugins": { "tailwindcss": {}, "autoprefixer": {} } } }' }));
  const linked = film(t, ALL, { "remotion.config.ts": ON, "../outside/postcss.js": usual });
  symlinkSync("../outside/postcss.js", join(linked, "postcss.config.js"));
  assert.deepEqual(errors(await run(linked)), error);
  good(await run(film(t, ALL, { "remotion.config.ts": ON, "postcss.config.js": "module.exports = make();" }), { ignoreBundlerSettings: true }));
});

test("settings for PostCSS count from the folder of each stylesheet upwards, as Remotion looks for them", { skip }, async (t) => {
  // Recorded with `remotion bundle` 4.0.550 and a plugin in each place that leaves a mark.
  const usual = "module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } };";
  const at = (name: string) => [["BV1016", name, `${name}:1:1`]];
  const inside = (files: Record<string, string>) => film(t, "", { "remotion.config.ts": ON, "src/index.ts": START.replace("./in.css", "./look/all.css"), "src/look/all.css": ALL, ...files });
  assert.deepEqual(errors(await run(inside({ "src/look/postcss.config.js": "module.exports = make();" }))), at("src/look/postcss.config.js"));
  // The first folder that has any decides.
  good(await run(inside({ "src/look/postcss.config.js": usual, "postcss.config.js": "module.exports = make();" })));
  assert.deepEqual(errors(await run(inside({ "src/look/package.json": "{}", ".config/postcssrc.json": "{}" }))), at(".config/postcssrc.json"));
  // One that no stylesheet of the film finds does nothing.
  good(await run(inside({ "site/postcss.config.js": "module.exports = make();" })));
  // Above the project it is named, and not read.
  const above = inside({ "../postcss.config.mjs": usual });
  assert.deepEqual(errors(await run(above)), at("../postcss.config.mjs"));
  good(await run(above, { alsoRead: [".."] }));
  const closed = inside({ "../package.json/in.txt": "-" }); // A folder of that name cannot be read as a file, for any user.
  assert.deepEqual(errors(await run(closed)).map(([code, feature]) => [code, feature]), [["BV1016", "postcss in ../package.json"]]);
  assert.deepEqual(errors(await run(inside({ "postcss.config.js/in.txt": "-" }))), at("postcss.config.js"));
  // A film that does not bundle says both.
  assert.deepEqual(errors(await run(inside({ "src/Film.tsx": 'import "./none";\n' + FILM, "postcss.config.js": "module.exports = make();" }))).map(([code]) => code).sort(), ["BV1004", "BV1016"]);
});
