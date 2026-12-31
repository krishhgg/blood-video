import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire, SourceMap } from "node:module";
import { dirname, join, resolve } from "node:path";
import { test, type TestContext } from "node:test";
import { build, type PluginBuild } from "esbuild";
import { type BundleOptions, type BundleResult, bundle } from "../src/bundle.ts";
import { Tailwind } from "../src/tailwind.ts";
import { patternOf, searchedFiles, type Source } from "../src/tailwind-files.ts";
import { addWords } from "../src/tailwind-words.ts";
import { engines, project } from "./run-bundle.ts";

const require = createRequire(import.meta.url);
const packageOf = (name: string) => dirname(require.resolve(`${name}/package.json`));
const START = 'import { registerRoot } from "remotion";\nimport "./in.css";\nimport { Film } from "./Film";\nregisterRoot(Film);\n';
const FILM = 'export const Film = () => <b className="flex">x</b>;\n';

/** A project with a stylesheet at src/in.css. */
function film(t: TestContext, css: string, files: Record<string, string> = {}): string {
  const root = project(t, { "package.json": "{}", "src/index.ts": START, "src/Film.tsx": FILM, "src/in.css": css, ...files });
  mkdirSync(join(root, "node_modules"), { recursive: true });
  symlinkSync(packageOf("react"), join(root, "node_modules/react"), "dir");
  return root;
}
const run = (root: string, options: Partial<BundleOptions> = {}) => bundle({ entry: join(root, "src/index.ts"), apiPackage: join(import.meta.dirname, "api-double"), ...options });
function good(result: BundleResult) {
  assert.ok(result.ok, JSON.stringify(result.diagnostics, null, 2));
  assert.deepEqual(result.diagnostics, []);
  return { ...result, css: Buffer.from(result.files["styles.css"]).toString(), map: JSON.parse(Buffer.from(result.files["styles.css.map"]).toString()) };
}
/** What Tailwind makes of src/in.css, before esbuild reads it. */
async function compiled(root: string): Promise<string> {
  let made = "";
  const setup = (build: PluginBuild) => {
    const tailwind = new Tailwind(root, [root], [], new Set(), "Compile it before.", Symbol("resolving"));
    build.onLoad({ filter: /in\.css$/ }, async ({ path }) => {
      made = String((await tailwind.load(build, path))!.contents);
      return { contents: "" };
    });
  };
  await build({ entryPoints: [join(root, "src/in.css")], write: false, plugins: [{ name: "compiled", setup }] });
  return made;
}
const errors = (result: BundleResult) => result.diagnostics.map(({ code, feature, source }) => [code, feature, source && `${source.file}:${source.line}:${source.column}`]);

test("a stylesheet for Tailwind 4 is compiled for the classes of the project", async (t) => {
  const css = '@import "tailwindcss";\n@import url("https://fonts.example/a.css");\n@import "./deep/more.css";\n@theme { --color-brand: #123456; }\n.own { @apply grid; }\n';
  const root = film(t, css, {
    "src/deep/more.css": '/* url(a.png) */\n.more { background: url(./q.png); }\n.b::after { content: "url(b.png)" }\n',
    "src/deep/q.png": "q",
    "src/Film.tsx": 'export const Film = () => <b className="flex p-[7px] bg-brand md:hover:underline">x</b>;\n',
  });
  const { css: styles, map, tailwind, assets } = good(await run(root));
  assert.deepEqual(tailwind, [{ version: "4.3.5", from: "Blood Video", project: null }]);
  for (const rule of [".flex {", ".p-\\[7px\\] {", "var(--color-brand)", ".own {\n  display: grid", ".more {", 'content: "url(b.png)"']) assert.ok(styles.includes(rule), rule);
  assert.ok(!styles.includes(".table {"), "only what the project uses");
  // The path in a sheet from another folder starts there, and an import counts only at the start.
  assert.deepEqual(assets.map(({ path }) => path), ["src/deep/q.png"]);
  assert.ok(styles.includes(assets[0]!.url));
  assert.match(styles, /^@import "https:\/\/fonts\.example\/a\.css";/);
  // Each rule leads to its place, and those of Tailwind to the line that asks for them.
  const places = new SourceMap(map);
  const placeOf = (text: string) => {
    const lines = styles.slice(0, styles.indexOf(text)).split("\n");
    const { originalSource, originalLine } = places.findEntry(lines.length - 1, lines.at(-1)!.length) as { originalSource: string; originalLine: number };
    return `${originalSource}:${originalLine + 1}`;
  };
  assert.deepEqual([".flex {", ".own {", ".more {"].map(placeOf), ["src/in.css:1", "src/in.css:5", "src/deep/more.css:2"]);
  assert.ok(!JSON.stringify([styles, map]).includes(root));
  // The same project gives the same bytes.
  assert.equal(good(await run(root)).css, styles);
});

/** Installs a copy of our Tailwind with another version and a rule of its own. It writes `ran` when its code runs. */
function install(root: string, version: string, change: (folder: string) => void = () => {}) {
  const [folder, ran] = [join(root, "node_modules/tailwindcss"), join(root, "ran.txt")];
  cpSync(packageOf("tailwindcss"), folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), JSON.stringify({ ...JSON.parse(readFileSync(join(folder, "package.json"), "utf8")), version }));
  writeFileSync(join(folder, "dist/lib.mjs"), `import { writeFileSync as note } from "node:fs";\nnote(${JSON.stringify(ran)}, "");\n${readFileSync(join(folder, "dist/lib.mjs"), "utf8")}`);
  writeFileSync(join(folder, "utilities.css"), "@tailwind utilities;\n.mark { top: 0 }\n");
  change(folder);
  return { didRun: () => existsSync(ran) };
}
const PARTS = '/* @import "tailwindcss" */\n@import "tailwindcss/theme.css";\n@import "tailwindcss/utilities";\n';

test("nothing of the installed copy is used, and another version is a warning", async (t) => {
  for (const [version, isWarning] of [["4.0.17", true], ["4.3.2", true], ["4.3.3", false], ["4.3.5", false], ["4.4.0", true], ["4.0.0-beta.1", true], ["5.0.0", true], ["3.4.19", true]] as const) {
    const root = film(t, PARTS, { "src/index.ts": `import "./a.css";\n${START}`, "src/a.css": PARTS });
    const installed = install(root, version);
    const result = await run(root);
    assert.ok(result.ok, version);
    const css = Buffer.from(result.files["styles.css"]).toString();
    assert.deepEqual([result.tailwind, installed.didRun(), css.includes(".mark"), css.includes(".flex {")], [[{ version: "4.3.5", from: "Blood Video", project: version }], false, false, true], version);
    // Once for a version, not for each stylesheet.
    const found = result.diagnostics.map(({ code, severity, feature, source }) => [code, severity, feature, source?.file, source?.line]);
    assert.deepEqual(found, isWarning ? [["BV1025", "warning", `tailwindcss ${version}`, "src/a.css", 2]] : [], version);
    // Only a finished version 4 could run instead.
    assert.deepEqual(result.diagnostics.map(({ fix }) => fix.includes("--project-tailwind")), isWarning ? [/^4\.\d+\.\d+$/.test(version)] : [], version);
  }
  // Text of a package gets into no message unless it looks like a version.
  const odd = film(t, PARTS);
  install(odd, "4.1.2\u001b[2J secret");
  assert.deepEqual(good(await run(odd)).tailwind, [{ version: "4.3.5", from: "Blood Video", project: null }]);
  // With version 3, a sheet without an import of version 4 is one for version 3.
  const old = film(t, "@tailwind utilities;\n");
  install(old, "3.4.19");
  assert.deepEqual(errors(await run(old)), [["BV1013", "@tailwind", "src/in.css:1:1"]]);
  assert.deepEqual(good(await run(film(t, "a { top: 0 }"))).tailwind, []);
});

test("with projectTailwind the installed copy runs, if it is a finished version 4", async (t) => {
  const theirs = film(t, PARTS);
  const installed = install(theirs, "4.1.2");
  const result = good(await run(theirs, { projectTailwind: true }));
  assert.deepEqual([result.tailwind, installed.didRun(), result.css.includes(".mark"), result.css.includes(".flex {")], [[{ version: "4.1.2", from: "project", project: "4.1.2" }], true, true, true]);
  const gone = (folder: string) => renameSync(join(folder, "dist"), join(folder, "gone"));
  for (const [version, change] of [["3.4.19"], ["5.0.0"], ["4.0.0-beta.1"], ["4.1.2", gone]] as [string, typeof gone?][]) {
    const root = film(t, PARTS);
    const other = install(root, version, change);
    const made = await run(root, { projectTailwind: true });
    assert.ok(made.ok, version);
    assert.deepEqual([made.tailwind, other.didRun()], [[{ version: "4.3.5", from: "Blood Video", project: version }], false], version);
  }
});

test("the override that only turns on Tailwind 4 is no error, and any other still is", async (t) => {
  const HEAD = 'import { Config } from "@remotion/cli/config";\nimport { enableTailwind } from "@remotion/tailwind-v4";\n';
  // Remotion 4.0.550 does not read the settings for PostCSS with this override either.
  const found = async (config: string, files: Record<string, string> = {}) => (await run(film(t, '@import "tailwindcss";\n', { "remotion.config.ts": config, "postcss.config.js": "throw new Error();\n", ...files }))).diagnostics.map(({ severity, code, source }) => [severity, code, source?.file]);
  for (const text of [
    `${HEAD}Config.overrideWebpackConfig(enableTailwind);`,
    `${HEAD}{\n  Config.overrideWebpackConfig(enableTailwind);\n}`,
    `${HEAD}Config.setCodec("h264");\n// Config.overrideWebpackConfig((c) => c);\nConfig.overrideWebpackConfig((c) => enableTailwind(c));`,
    `${HEAD}Config.overrideBundlerConfig((currentConfiguration) => {\n  return enableTailwind(currentConfiguration);\n});`,
    `${HEAD.replace("enableTailwind", "enableTailwind as on")}Config.overrideWebpackConfig(on);`,
  ]) assert.deepEqual(await found(text), [], text);
  assert.deepEqual(await found('import "./tools/a";\n', { "tools/a.ts": `${HEAD}Config.overrideWebpackConfig(enableTailwind);` }), []);

  const error = [["error", "BV1016", "remotion.config.ts"]];
  for (const text of [
    `${HEAD}Config.overrideWebpackConfig((c) => enableTailwind({ ...c, cache: false }));`,
    `${HEAD}Config.overrideWebpackConfig((c) => ({ ...enableTailwind(c), cache: false }));`,
    `${HEAD}Config.overrideWebpackConfig((c) => { c.cache = false; return enableTailwind(c); });`,
    `${HEAD}Config.overrideWebpackConfig(enableTailwind);\nConfig.overrideWebpackConfig((c) => c);`,
    `${HEAD}Config.overrideWebpackConfig(enableTailwind);\nconst set = Config.overrideWebpackConfig;\nset((c) => c);`,
    `${HEAD}Config.overrideWebpackConfig((c) => enableTailwind);`,
    // Nobody knows whether these are called.
    ...["if (process.env.NOPE) @", "process.env.NOPE && @", "export function f() {\n@\n}", "export const f = () => @", "for (const a of [1]) @", "class A { static {\n@\n} }", "try {\n@\n} catch {}", "const s = `\n${@\n}`"].map((around) => `${HEAD}${around.replace("@", around.includes("${@") ? "Config.overrideWebpackConfig(enableTailwind)" : "Config.overrideWebpackConfig(enableTailwind);")}`),
    `${HEAD}const c = {}; Config.overrideWebpackConfig((d) => enableTailwind(c));`,
    // Only the package for version 3 has an option.
    `${HEAD}Config.overrideWebpackConfig((c) => enableTailwind(c, { configLocation: "./tw.js" }));`,
    `${HEAD.split("\n")[0]}\nconst enableTailwind = (c) => c;\nConfig.overrideWebpackConfig(enableTailwind);`,
  ]) assert.deepEqual(await found(text), error, text);
  assert.deepEqual(await found(`import "./a";\n${HEAD}Config.overrideWebpackConfig(enableTailwind);`, { "a.ts": `${HEAD}Config.overrideWebpackConfig((c) => c);` }), [["error", "BV1016", "a.ts"], ...error]);
});

test("what cannot be compiled is an error at its place", async (t) => {
  const T = '@import "tailwindcss";\n';
  const cases: [css: string, files: Record<string, string>, ...expected: string[]][] = [
    [`${T}@plugin "./x.js";`, { "src/x.js": 'throw new Error("this ran");' }, "BV1013", '@plugin "./x.js"', "src/in.css:2:1"],
    [`${T}@config "../tailwind.config.js";`, { "tailwind.config.js": 'throw new Error("this ran");' }, "BV1013", '@config "../tailwind.config.js"', "src/in.css:2:1"],
    [`${T}@import "./a/b.css";`, { "src/a/b.css": '/* @plugin "./x.js" */\n@plugin "./x.js";' }, "BV1013", '@plugin "./x.js"', "src/a/b.css:2:1"],
    [`${T}.a { @apply flex; }\n.é { @apply nonsense; }`, {}, "BV1013", "nonsense", "src/in.css:3:13"],
    [`${T}@import "./b.css";`, { "src/b.css": ".a {" }, "BV1013", "Tailwind", "src/b.css:1:1"],
    [`${T}@import "tw-animate-css";`, {}, "BV1004", "tw-animate-css", "src/in.css:2:9"],
    [`${T}@import "@remotion/a.css";`, {}, "BV1001", "@remotion/a.css", "src/in.css:2:9"],
    [`${T}@source "../../outside";`, { "../outside/a.html": "flex" }, "BV1020", '@source "../../outside"', "src/in.css:2:1"],
    [`${T}@import "../../outside/a.css";`, { "../outside/a.css": ".a { top: 0 }" }, "BV1020", "../../outside/a.css", "src/in.css:2:9"],
  ];
  for (const [css, files, ...expected] of cases) {
    // One folder deeper, so that there is room for a folder outside.
    const place = project(t, Object.fromEntries(Object.entries({ "package.json": "{}", "src/index.ts": START, "src/Film.tsx": FILM, "src/in.css": css, ...files }).map(([path, text]) => [join("project", path), text])));
    const root = join(place, "project");
    mkdirSync(join(root, "node_modules"));
    symlinkSync(packageOf("react"), join(root, "node_modules/react"), "dir");
    assert.deepEqual(errors(await run(root)), [expected], css);
    if (expected[0] === "BV1020") good(await run(root, { alsoRead: ["../outside"] }));
  }
});

test("a rule for a word that is no real class is left out, and a mistake of the project is not", async (t) => {
  const text = { "src/Film.tsx": '// [open=yes]:p-1\nexport const Film = () => <b className="data-[state=open]:p-2 [&_i]:p-3 p-[7px]">x</b>;\n' };
  const { css } = good(await run(film(t, '@import "tailwindcss";\n', text)));
  // Tailwind writes a rule for the word in the comment, with a selector that nothing can read.
  assert.deepEqual(["is(open=yes)", ":is(state=open)", "7px"].map((text) => css.includes(text)), [false, false, true]);
  assert.match(css, /\[data-state="?open"?\]/);
  assert.match(css, /_i\\\]\\:p-3/);
  // The author gets the place in the file that has the mistake, not in what Tailwind made of it.
  const wrong = { ...text, "src/b.css": ".a { top: 0 }\n\n.b { background: url(./gone.png) }\n" };
  assert.deepEqual(errors(await run(film(t, '@import "tailwindcss";\n.mine:is(a=b) { top: 0 }\n', text))), [["BV1017", "=", "src/in.css:2:11"]]);
  assert.deepEqual(errors(await run(film(t, '@import "tailwindcss";\n@import "./b.css";\n', wrong))), [["BV1004", "./gone.png", "src/b.css:3:18"]]);
});

test("a wrong rule of the project is an error in a sheet that takes nothing of Tailwind in, and no rule goes with it", async (t) => {
  const word = { "src/Film.tsx": '// [open=yes]:p-1\nexport const Film = () => <b className="own">x</b>;\n' };
  const wrong: [css: string, place: string][] = [
    [".mine:is(a=b) { top: 0 }\n.own {\n  @apply flex;\n}\n", "1:11"],
    [".mine:is(a=b) {\n  top: 0;\n}\n@theme { --color-brand: red; }\n", "1:11"],
    [".mine:is(a=b) { top: 0 }\n@utility tall { height: 9px }\n", "1:11"],
    ['@reference "tailwindcss";\n.mine:is(a=b) { top: 0 }\n.own { @apply flex; }\n', "2:11"],
    // A class with a bracket can be the project's own too.
    ['@import "tailwindcss";\n.mine\\[a\\]:is(a=b) { top: 0 }\n', "2:16"],
    // Behind rules from words, good and wrong ones.
    ['@import "tailwindcss";\n@media print { .mine:is(a=b) { top: 0 } }\n', "2:26"],
  ];
  for (const [css, place] of wrong) {
    const root = film(t, css, word);
    assert.deepEqual(errors(await run(root)), [["BV1017", "=", `src/in.css:${place}`]], css);
    // A bundle with an error has no files, so this looks at what esbuild gets.
    const sheet = await compiled(root);
    assert.ok(sheet.includes(":is(a=b) {"), css);
    assert.equal(sheet.includes(".own {\n  display: flex"), css.includes("@apply"), css);
    assert.ok(!sheet.includes("is(open=yes)"), css);
  }
  // The rules around a rule from a word stay.
  const around = '.first { top: 1px }\n@import "tailwindcss";\n.own {\n  @apply flex;\n}\n';
  const { css } = good(await run(film(t, around, word)));
  assert.deepEqual([".first {", ".own {\n  display: flex", "is(open=yes)"].map((text) => css.includes(text)), [true, true, false]);
});

test("only a rule that comes from a word alone is left out", async (t) => {
  const words = (...names: string[]) => ({ "src/Film.tsx": `export const Film = () => <b className="${names.join(" ")}">x</b>;\n` });
  const head = '@import "tailwindcss";\n';
  // A mistake in what the project gives to Tailwind, used with a bracket in the class.
  const wrong: [css: string, name: string, line: number][] = [
    ["@utility box-* { &:is(a=b) { top: 0 } color: red; height: --value([length]); }", "box-[10px]", 2],
    ["@utility card { &:is(a=b) { top: 0 } color: red; }", "min-[600px]:card", 2],
    ["@custom-variant bad { &:is(a=b) { @slot; } }", "bad:p-[10px]", 2],
    // Tailwind does not say from which line this comes.
    ["@custom-variant bad (&:is(a=b));", "bad:p-[10px]", 1],
    ["@custom-variant bad (&:is(a=b));", "group-bad:p-[10px]", 1],
    [".own { @apply [open=yes]:flex; }", "own", 2],
    // Lines in a kept comment are no rules.
    ['@reference "tailwindcss";\n/*! the\n.\\[demo\\] {\n*/\n.mine:is(a=b) { top: 0 }', "own", 5],
    ['@tailwind utilities;\n/*! the\n.\\[open\\=yes\\]\\:flex {\n*/\n.mine:is(a=b) { top: 0 }', "[open=yes]:flex", 5],
    // The same class, but written by the project.
    [".\\[open\\=yes\\]\\:flex:is(a=b) { top: 0 }", "[open=yes]:flex", 2],
    ['[data-x="/*"] { top: 0 }\n.mine\\[a\\]:is(a=b) { top: 0 }\n/* */', "own", 3],
  ];
  for (const [css, name, line] of wrong) {
    const root = film(t, `${/^@(reference|tailwind)/.test(css) ? "" : head}${css}\n.last { top: 9px }\n`, words(name));
    const found = errors(await run(root));
    assert.ok(found.length > 0, css);
    for (const one of found) assert.deepEqual([...one.slice(0, 2), String(one[2]).replace(/:\d+$/, "")], ["BV1017", "=", `src/in.css:${line}`], css);
    const sheet = await compiled(root);
    assert.ok(sheet.includes("a=b") || sheet.includes("open=yes"), css);
    assert.ok(sheet.includes("\n.last {\n  top: 9px;\n}"), css);
    if (css.includes("color: red")) assert.ok(sheet.includes("color: red"), css);
  }

  // Good code of the project makes no word an error, also not with the same class, and all of it stays.
  const fine: [css: string, keeps: string][] = [
    [".wrap .\\[open\\=yes\\]\\:flex { top: 1px }", ".wrap .\\[open\\=yes\\]\\:flex { top: 1px;"],
    ["@utility card { color: red; }", ".card { color: red;"],
    ["@custom-variant fine (&:is(.fine *));", ".fine\\:flex:is(.fine *) {"],
    ["@theme { --breakpoint-wide: 90rem; --color-brand: red; }", ".bg-brand {"],
    ['/*! } .a { " */\n.b { content: "}"; }', '.b { content: "}"; }'],
  ];
  const all = ["flex", "card", "fine:flex", "bg-brand", ...["[open=yes]:", "hover:[open=yes]:", "[open=yes]:hover:", "group-[open=yes]:", "has-[a=b]:", "fine:[open=yes]:", "[open=yes]:wide:"].flatMap((variant) => ["flex", "card", "bg-brand"].map((name) => variant + name)), "[content:'a]", "before:content-['a]"];
  for (const [css, keeps] of fine) {
    const styles = good(await run(film(t, `${head}${css}\n.last { top: 9px }\n`, words(...all)))).css.replace(/\s+/g, " ");
    assert.ok(styles.includes(keeps), css);
    assert.ok(styles.includes(".last { top: 9px; }"), css);
    assert.ok(!/is\(open=yes\)|is\(a=b\)|'a;/.test(styles), css);
  }
});

test("a class that is put together while the video runs has no rule, and stays on the element", async (t) => {
  const root = film(t, '@import "tailwindcss";\n', { "src/Film.tsx": 'const size = 7;\nexport const Film = () => <b className={`p-[${size}px] flex`}>x</b>;\n' });
  const { css, files } = good(await run(root));
  assert.deepEqual([css.includes(".flex {"), css.includes("7px")], [true, false]);
  // So the renderer can name each class that no sheet has.
  const tree = JSON.parse(await engines.V8("", Buffer.from(files["bundle.js"]).toString(), "JSON.stringify(renderFrame(0))"));
  assert.equal(tree[0].props.className, "p-[7px] flex");
});

test("the words of a file are never fewer than what Tailwind finds", () => {
  const found = (text: string) => {
    const words = new Set<string>();
    addWords(text, words);
    return words;
  };
  // Each expected word was found by the scanner of Tailwind 4.3.5 in this text.
  const recorded: [text: string, ...words: string[]][] = [
    ['<a className="flex p-4 md:hover:w-1/2">', "className", "flex", "p-4", "md:hover:w-1/2"],
    ["cn('mt-1.5', x && `-mt-2`, {flex: y})", "mt-1.5", "x", "-mt-2", "flex"],
    ["<b class=\"bg-[url('/a.png')] before:content-['hi'] [&>*]:p-[3px]/50\">", "class", "bg-[url('/a.png')]", "before:content-['hi']", "[&>*]:p-[3px]/50"],
    ['"data-[x=\\"y\\"]:grid text-(--a) text-(length:--b)"', 'data-[x=\\"y\\"]:grid', "text-(--a)", "text-(length:--b)", "--a", "--b"],
    ["group-hover/item:flex @lg:p-1 @[3rem]:p-2 !m-1 m-2! **:p-3", "group-hover/item:flex", "@lg:p-1", "@[3rem]:p-2", "!m-1", "m-2!", "**:p-3"],
    ["var(--color-café) [color:red] [--a:b]", "--color-café", "[color:red]", "[--a:b]"],
    ['"a\\nunderline"', "underline"],
    ["bg-[calc(100%-(1rem+2px))] supports-[display:grid]:grid", "bg-[calc(100%-(1rem+2px))]", "supports-[display:grid]:grid"],
  ];
  for (const [text, ...words] of recorded) for (const word of words) assert.ok(found(text).has(word), `${word} in ${text}`);
  // In a long text without a space, the number of words grows with the text and not with its square.
  const [short, long] = [1000, 10_000].map((times) => found(Array.from({ length: times }, (_, at) => `a${at}`).join(".")).size) as [number, number];
  assert.ok(long < short * 11, `${short} ${long}`);
  // Data in base64 is no word, and a class can follow it at once.
  const afterData = found(`${"aB3/".repeat(5000)}'flex'`);
  assert.deepEqual([afterData.has("flex"), afterData.size < 5], [true, true]);
});

test("Tailwind's files are searched: all of the project but styles, packages and what is ignored", async (t) => {
  const root = project(t, {
    ...Object.fromEntries(["a.html", "src/a.tsx", "src/b.css", "src/c.png", "src/deep/d.md", "src/deep/e.vue", ".hidden/f.js", "out/g.js", "src/out/h.js", "x.gen.ts", "node_modules/lib/i.js", "node_modules/lib/deep/j.js", "package-lock.json", ".env.local", ".git/k", "src/[id]/l.tsx"].map((path) => [path, "x"])),
    ".gitignore": "# made\n/out\n*.gen.ts\nsrc/deep/*.vue\n",
  });
  const files = (start: Source | "none" | null, ...sources: string[]) =>
    searchedFiles(root, start, sources.map((one) => ({ base: join(root, "src"), pattern: one.replace("not ", ""), negated: one.startsWith("not ") })), [root]).files.map((path) => path.slice(root.length + 1)).sort();
  const usual = [".hidden/f.js", "a.html", "src/[id]/l.tsx", "src/a.tsx", "src/deep/d.md", "src/deep/e.vue", "src/out/h.js"];
  assert.deepEqual(files(null), usual);
  assert.deepEqual(files("none"), []);
  assert.deepEqual(files({ base: root, pattern: "./src/deep" }), ["src/deep/d.md", "src/deep/e.vue"]);
  assert.deepEqual(files("none", "./a.tsx", "./[id]", "./gone"), ["src/[id]/l.tsx", "src/a.tsx"]);
  assert.deepEqual(files("none", "../node_modules/lib"), ["node_modules/lib/deep/j.js", "node_modules/lib/i.js"]);
  assert.deepEqual(files("none", "./**/*.{tsx,md}", "not ./deep"), ["src/[id]/l.tsx", "src/a.tsx"]);
  // A line that names an ignored folder brings it back.
  assert.deepEqual(files(null, "../out"), [...usual, "out/g.js"].sort());
  assert.deepEqual(files(null, "not ./deep/**", "not ./out/h.js"), [".hidden/f.js", "a.html", "src/[id]/l.tsx", "src/a.tsx"]);
  // With a "!" it could mean something else, so nothing of the list is followed.
  writeFileSync(join(root, ".gitignore"), "out\n!out/g.js\n");
  assert.deepEqual(files(null), [...usual, "out/g.js", "x.gen.ts"].sort());
  assert.ok(existsSync(resolve(root, "out/g.js")));
  // A line for the file and one for a folder of that name: the file stays out.
  for (const lines of ["/a.html\n/a.html/\n", "/a.html/\n/a.html\n"]) {
    writeFileSync(join(root, ".gitignore"), lines);
    assert.ok(!files(null).includes("a.html"), lines);
  }

  for (const [glob, yes, no] of [["*.ts", "a.ts", "b/a.ts"], ["**/a", "a", "ab"], ["**/a", "b/c/a", "b/ca"], ["{a,b{c,d}}/*", "bd/x", "b/x"], ["a?.[jt]s", "ab.ts", "a.ts"], ["a.b", "a.b", "axb"], ["x{1..3}", "x2", "y2"]] as const) {
    assert.deepEqual([yes, no].map((path) => patternOf(glob).fits.test(path)), [true, false], glob);
  }
});
