// loadFont() from @remotion/google-fonts with files of the project. The fonts are Poppins from fixtures/fonts, which stands in for a download.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle, type BundleOptions } from "@blood-video/dev-bundler";
import type { FontRequest } from "../src/environment.ts";
import { bareRealm, fixture, load, quickJsRealm } from "./bundle-host.ts";
import { frame, type Host, type ReplayedNode, Replayer } from "./engine-host.ts";

const LATIN = "U+0000-00FF, U+20AC";

interface Locked {
  family?: string;
  /** The folder in fixtures/fonts that the files are copied from, and where they and the licence go in the project. */
  from?: "poppins" | "ptserif";
  folder?: string;
  license?: string;
  subset?: string;
  weights?: [weight: number, style: string, from: string, range?: string, subset?: string][];
  available?: unknown;
}
const EXT = "U+0100-02BA";
const BOTH: Locked["weights"] = [[400, "normal", "Poppins-Regular.ttf"], [700, "normal", "Poppins-Bold.ttf"]];

function project(t: TestContext, code: string, families: Locked[] = [{}]): string {
  const root = mkdtempSync(join(tmpdir(), "blood-video-google-fonts-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const add = (from: string, path: string, fonts: string = "poppins") => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    copyFileSync(join(fixture("fonts"), fonts, from), join(root, path));
    const contents = readFileSync(join(root, path));
    return { path, bytes: contents.length, sha256: createHash("sha256").update(contents).digest("hex") };
  };
  const listed = families.map(({ family = "Titan One", from: fonts, folder, license, subset = "latin", weights = BOTH, available }, index) => ({
    family,
    ...(available === undefined ? {} : { available }),
    license: add("OFL.txt", license ?? `fonts/${index}/OFL.txt`, fonts),
    files: weights!.map(([weight, style, from, range = LATIN, own = subset], at) => ({ style, weight, subset: own, unicode_range: range, ...add(from, `${folder ?? `fonts/${index}`}/${weight}-${style}${range === LATIN ? "" : at}.ttf`, fonts), source: null })),
  }));
  if (families.length > 0) writeFileSync(join(root, "blood-video.fonts.json"), JSON.stringify({ version: 0, families: listed }));
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(
    join(root, "index.ts"),
    `// @ts-nocheck
    import { createElement, useEffect, useState } from "react";
    import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";
    import * as titan from "@remotion/google-fonts/TitanOne";
    import { loadFont } from "@remotion/google-fonts/TitanOne";
    const LATIN = { subsets: ["latin"] };
    let Shows = () => null;
    ${code}
    registerRoot(() => createElement(Composition, { id: "Shows", component: Shows, width: 6, height: 4, fps: 30, durationInFrames: 9 }));`,
  );
  return root;
}

const bundled = async (root: string, options: Partial<BundleOptions> = {}) => {
  const result = await bundle({ entry: join(root, "index.ts"), ...options });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result;
};
type Told = (host: Host, engine: string) => Promise<void>;
async function inBoth(script: Uint8Array, use: Told): Promise<void> {
  const text = new TextDecoder().decode(script);
  await use(await load(bareRealm(), text), "V8");
  const realm = await quickJsRealm();
  try {
    await use(await load(realm, text), "QuickJS");
  } finally {
    realm.dispose();
  }
}
const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
const said = (diagnostics: { code: string; feature: string }[]) => diagnostics.map(({ code, feature }) => `${code} ${feature}`);
const SHOW = (value: string) => `Shows = () => createElement("p", null, JSON.stringify(${value}));`;

test("gives the fonts of the project to the render, and their files to the bundle", async (t) => {
  const root = project(t, `
    const font = loadFont("normal", { weights: ["700", "400"], ...LATIN, ignoreTooManyRequestsWarning: true });
    let done = "no";
    font.waitUntilDone().then((value) => (done = String(value)));
    Shows = () => createElement("p", null, JSON.stringify([font.fontFamily, titan.fontFamily, font.fonts, font.unicodeRanges, done]));`);
  const { files, assets, copies } = await bundled(root);
  const [regular, bold] = [400, 700].map((weight) => assets.find(({ path }) => path === `fonts/0/${weight}-normal.ttf`)!);
  assert.deepEqual(assets.map(({ path }) => path), ["fonts/0/400-normal.ttf", "fonts/0/700-normal.ttf", "fonts/0/OFL.txt"]);
  for (const { url, sha256 } of [regular!, bold!]) {
    assert.match(url, /^\/imported\/[0-9a-f]{16}\/\d+-normal\.ttf$/);
    assert.deepEqual(createHash("sha256").update(readFileSync(copies.get(`assets/${sha256}.ttf`)!)).digest("hex"), sha256);
  }
  await inBoth(files["bundle.js"], async (host, engine) => {
    const asked: string[] = [];
    host.loadFont = (url) => (asked.push(url), null);
    const { bytes, fonts, diagnostics } = await frame(host, "Shows", 3);
    assert.deepEqual(diagnostics, [], engine);
    assert.deepEqual(asked, [bold!.url, regular!.url], engine);
    const plain = fonts.map(({ id: _, ...font }: FontRequest) => font);
    const same = { family: "Titan One", style: "normal", stretch: "normal", unicodeRange: LATIN };
    assert.deepEqual(plain, [{ ...same, url: bold!.url, weight: "700" }, { ...same, url: regular!.url, weight: "400" }], engine);
    assert.deepEqual(
      JSON.parse(textOf(new Replayer().apply(bytes).tree())),
      ["Titan One", "Titan One", { normal: { 400: { latin: regular!.url }, 700: { latin: bold!.url } } }, { latin: LATIN }, "undefined"],
      engine,
    );
  });
});

test("uses each font once, however often it is loaded", async (t) => {
  const root = project(t, `
    loadFont("normal", { weights: ["400", "400"], ...LATIN });
    loadFont("normal", { weights: ["700", "400"], subsets: ["latin", "latin"] });
    ${SHOW("1")}`);
  await inBoth((await bundled(root)).files["bundle.js"], async (host, engine) => {
    for (const at of [0, 1]) {
      const { fonts, diagnostics } = await frame(host, "Shows", at);
      assert.deepEqual([fonts.map(({ weight }) => weight), diagnostics], [["400", "700"], []], engine);
    }
  });
});

test("a component can load a font, and each frame has it", async (t) => {
  const root = project(t, `
    Shows = () => {
      const [state, setState] = useState("loading");
      const [handle] = useState(() => delayRender("font"));
      useEffect(() => {
        const { fontFamily, waitUntilDone } = loadFont("normal", { weights: ["400"], ...LATIN });
        waitUntilDone().then(() => { setState(fontFamily); continueRender(handle); });
      }, []);
      return createElement("p", null, useCurrentFrame() + state);
    };`);
  await inBoth((await bundled(root)).files["bundle.js"], async (host, engine) => {
    const replayer = new Replayer();
    for (const at of [2, 0, 1]) {
      const { bytes, fonts, diagnostics } = await frame(host, "Shows", at);
      assert.deepEqual([textOf(replayer.apply(bytes).tree()), fonts.map(({ weight }) => weight), diagnostics], [`${at}Titan One`, ["400"], []], engine);
    }
  });
});

test("names every font that is missing, and where it belongs", async (t) => {
  const code = `
    let caught = "";
    try { loadFont("normal", { weights: ["400", "500", "700"], ...LATIN }); } catch (error) { caught = String(error); }
    loadFont("italic", { weights: ["400"], ...LATIN });
    ${SHOW("caught")}`;
  const missing = (font: string) => `BV4010 @remotion/google-fonts/TitanOne: ${font}, latin`;
  for (const [families, fonts] of [
    [[{}], ["normal 500", "italic 400"]],
    [[{ subset: "latin-ext" }], ["normal 400", "normal 500", "normal 700", "italic 400"]],
    [[{ family: "Titan" }], ["normal 400", "normal 500", "normal 700", "italic 400"]],
    [[], ["normal 400", "normal 500", "normal 700", "italic 400"]],
  ] as [Locked[], string[]][]) {
    const { files, assets } = await bundled(project(t, code, families));
    assert.equal(assets.length, families.length > 0 && families[0]!.family === undefined ? 3 : 0, "the fonts of the imported family are in the bundle, with their licence");
    await inBoth(files["bundle.js"], async (host, engine) => {
      const { bytes, diagnostics } = await frame(host, "Shows", 0);
      assert.deepEqual(said(diagnostics), fonts.map(missing), engine);
      assert.ok(diagnostics.every(({ severity }) => severity === "error"));
      assert.equal(textOf(new Replayer().apply(bytes).tree()), '""');
      const italic = diagnostics.at(-1)!;
      assert.match(italic.message, /not in the project's blood-video\.fonts\.json.*never loads fonts from the network/);
      assert.match(italic.fix, /fonts\/titanone\/400-italic-latin\.woff2.*docs\/contracts\/font-lock\.md/);
    });
  }
});

/** Three faces: two weights, and one that is slanted. */
const ALL: Locked = {
  weights: [...BOTH!, [400, "italic", "Poppins-Bold.ttf"]],
  available: { styles: { normal: [700, 400], italic: [400] }, subsets: ["latin", "latin-ext"] },
};

// Recorded with version 4.0.550 for Titan One, Inter and IBM Plex Mono: what a call leaves out, it loads all of. An empty list loads nothing.
test("loads all styles and weights that a call does not name", async (t) => {
  const FEW = "BV4010 subsets of @remotion/google-fonts/TitanOne";
  for (const [call, wanted, reports] of [
    ["loadFont()", ["italic 400", "normal 400", "normal 700"], [FEW]],
    ["loadFont(undefined, {})", ["italic 400", "normal 400", "normal 700"], [FEW]],
    ["loadFont(undefined, LATIN)", ["italic 400", "normal 400", "normal 700"], []],
    ['loadFont("normal")', ["normal 400", "normal 700"], [FEW]],
    ['loadFont("normal", LATIN)', ["normal 400", "normal 700"], []],
    ['loadFont("italic", LATIN)', ["italic 400"], []],
    ['loadFont("normal", { weights: ["700"] })', ["normal 700"], [FEW]],
    ['loadFont(undefined, { weights: ["400"], ...LATIN })', ["italic 400", "normal 400"], []],
  ] as [string, string[], string[]][]) {
    await inBoth((await bundled(project(t, `${call};\n${SHOW("1")}`, [ALL]))).files["bundle.js"], async (host, engine) => {
      const { fonts, diagnostics } = await frame(host, "Shows", 0);
      assert.deepEqual(fonts.map(({ style, weight }) => `${style} ${weight}`), wanted, `${engine}: ${call}`);
      assert.deepEqual(diagnostics.map(({ severity, code, feature }) => `${severity} ${code} ${feature}`), reports.map((one) => `warning ${one}`), `${engine}: ${call}`);
    });
  }
});

test("a call for all of a family names what the project does not have", async (t) => {
  const more = { styles: { normal: [400, 550, 700], italic: [400] }, subsets: ["latin"] };
  const MODULE = "@remotion/google-fonts/TitanOne";
  for (const [call, family, reports] of [
    // A browser takes the nearest weight of all that exist, so also one that no style asks for has to be there.
    ["loadFont()", { available: more }, [`BV4010 ${MODULE}: italic 400, latin`, `BV4010 ${MODULE}: normal 550, latin`]],
    ['loadFont("normal", { weights: ["900"] })', { available: more }, [`BV3003 loadFont() of ${MODULE}`]],
    ['loadFont("italic")', { available: { styles: { normal: [400, 700] }, subsets: ["latin"] } }, [`BV3003 loadFont() of ${MODULE}`]],
    ['loadFont("normal", { weights: ["400"], subsets: ["greek"] })', { available: more }, [`BV3003 loadFont() of ${MODULE}`]],
    // A weight without any file is one error. It names the first subset if the family has no latin.
    ['loadFont("normal", { weights: ["550"] })', { available: { ...more, subsets: ["greek", "latin-ext"] }, subset: "greek" }, [`BV4010 ${MODULE}: normal 550, greek`]],
    ["loadFont()", null, [`BV3003 loadFont() of ${MODULE}`]],
    // Without "available" only the call says which subsets the text may need.
    ['loadFont("normal", { weights: ["400"] })', {}, [`BV4010 subsets of ${MODULE}`]],
  ] as [string, Locked | null, string[]][]) {
    await inBoth((await bundled(project(t, `try { ${call}; } catch {}\n${SHOW("1")}`, family === null ? [] : [family]))).files["bundle.js"], async (host, engine) => {
      const { diagnostics } = await frame(host, "Shows", 0);
      assert.deepEqual(said(diagnostics), reports, `${engine}: ${call}`);
      assert.deepEqual(diagnostics.filter(({ severity }) => severity === "warning").map(({ feature }) => feature), reports.some((one) => one.includes("subsets of")) ? [`subsets of ${MODULE}`] : [], engine);
    });
  }
});

// Recorded with version 4.0.550 for Inter and Poppins, from document.fonts: weight by weight as the call names them, and in each the subsets
// as the call names them. Without a list, they have the order of Google's style sheet. A slow file changes nothing.
test("loads the subsets in the order that counts where their ranges overlap", async (t) => {
  const MODULE = "@remotion/google-fonts/TitanOne";
  const [regular, bold] = ["Poppins-Regular.ttf", "Poppins-Bold.ttf"];
  const four: Locked = {
    weights: [[400, "normal", regular!, EXT, "latin-ext"], [400, "normal", regular!], [700, "normal", bold!, EXT, "latin-ext"], [700, "normal", bold!]],
    available: { styles: { normal: [400, 700] }, subsets: ["latin", "latin-ext"] },
  };
  const three: Locked = { ...four, weights: four.weights!.filter((_, at) => at !== 2) };
  for (const [call, family, wanted, reports] of [
    ['loadFont("normal", { weights: ["700", "400"], subsets: ["latin", "latin-ext"] })', four, ["700 latin", "700 ext", "400 latin", "400 ext"], []],
    ['loadFont("normal", { weights: ["400"], subsets: ["latin-ext", "latin"] })', four, ["400 ext", "400 latin"], []],
    ['loadFont("normal", { weights: ["400"], subsets: ["latin-ext"] })', four, ["400 ext"], []],
    ["loadFont()", four, ["400 ext", "400 latin", "700 ext", "700 latin"], []],
    // Named, a missing file is an error. Not named, it is a warning.
    ['loadFont("normal", { subsets: ["latin", "latin-ext"] })', three, ["400 latin", "400 ext", "700 latin"], [`error BV4010 ${MODULE}: normal 700, latin-ext`]],
    ["loadFont()", three, ["400 ext", "400 latin", "700 latin"], [`warning BV4010 subsets of ${MODULE}`]],
  ] as [string, Locked, string[], string[]][]) {
    await inBoth((await bundled(project(t, `${call};\n${SHOW("1")}`, [family]))).files["bundle.js"], async (host, engine) => {
      const { fonts, diagnostics } = await frame(host, "Shows", 0);
      assert.deepEqual(fonts.map(({ weight, unicodeRange }) => `${weight} ${unicodeRange === EXT ? "ext" : "latin"}`), wanted, `${engine}: ${call}`);
      assert.deepEqual(diagnostics.map(({ severity, code, feature }) => `${severity} ${code} ${feature}`), reports, `${engine}: ${call}`);
      if (reports[0]?.startsWith("warning")) assert.match(diagnostics[0]!.message, /latin-ext \(normal 700\)/, engine);
      if (reports[0]?.startsWith("error")) assert.match(diagnostics[0]!.fix, /700-latin-ext\.woff2/, engine);
    });
  }
});

test("takes one file for several weights", async (t) => {
  const root = project(t, `loadFont("normal", { weights: ["400", "700"], ...LATIN });\n${SHOW("1")}`);
  const lock = JSON.parse(readFileSync(join(root, "blood-video.fonts.json"), "utf8")) as { families: { files: object[] }[] };
  const [first] = lock.families[0]!.files;
  lock.families[0]!.files = [first!, { ...first, weight: 700 }];
  writeFileSync(join(root, "blood-video.fonts.json"), JSON.stringify(lock));
  const { files, assets } = await bundled(root);
  const url = assets.find(({ path }) => path === "fonts/0/400-normal.ttf")!.url;
  assert.equal(assets.length, 2, "the font is in the bundle once, with its licence");
  await inBoth(files["bundle.js"], async (host, engine) => {
    const { fonts, diagnostics } = await frame(host, "Shows", 0);
    assert.deepEqual([fonts.map((font) => [font.weight, font.url]), diagnostics], [[["400", url], ["700", url]], []], engine);
  });
});

test("says once for each style and weight that it has no file, however many subsets the family has", async (t) => {
  const MODULE = "@remotion/google-fonts/TitanOne";
  const weights = [100, 200, 300, 400, 500, 600, 700, 800, 900];
  const subsets = ["cyrillic", "cyrillic-ext", "greek", "greek-ext", "latin", "latin-ext", "vietnamese"];
  const family: Locked = { weights: [BOTH![0]!], available: { styles: { normal: weights, italic: weights }, subsets } };
  const all = ["italic", "normal"].flatMap((style) => weights.map((weight) => `${style} ${weight}`));
  const errors = all.filter((font) => font !== "normal 400").map((font) => `error ${MODULE}: ${font}, latin`);
  await inBoth((await bundled(project(t, `loadFont();\n${SHOW("1")}`, [family]))).files["bundle.js"], async (host, engine) => {
    const { diagnostics } = await frame(host, "Shows", 0);
    assert.equal(diagnostics.length, 18, engine);
    assert.deepEqual(diagnostics.map(({ severity, feature }) => `${severity} ${feature}`), [...errors, `warning subsets of ${MODULE}`], engine);
    // The other subsets of the one weight that has a file.
    assert.equal(diagnostics.at(-1)!.message.match(/\(normal 400\)/g)?.length, 6, engine);
  });
});

test("refuses what it cannot do yet, by name", async (t) => {
  const cases: [call: string, feature: string, text: RegExp][] = [
    ["loadFont()", "loadFont()", /does not say what that is/],
    ['loadFont("oblique", { weights: ["400"], ...LATIN })', "loadFont()", /no style "oblique"/],
    ['loadFont("normal")', "loadFont()", /does not say what that is/],
    ['loadFont("normal", { ...LATIN })', "loadFont()", /does not say what that is/],
    ['loadFont(undefined, { weights: ["400"], ...LATIN })', "loadFont()", /does not say what that is/],
    ['loadFont("normal", { weights: [], ...LATIN })', "loadFont()", /weights must be a list/],
    ['loadFont("normal", { weights: [400], ...LATIN })', "loadFont()", /weights must be a list/],
    ['loadFont("normal", { weights: ["400"], subsets: [] })', "loadFont()", /subsets must be a list/],
    ['loadFont("normal", { weights: ["400"], ...LATIN, document: {} })', "loadFont({ document })", /not supported/],
    ['loadFont("normal", { weights: ["400"], ...LATIN, variants: 1 })', "loadFont({ variants })", /not supported/],
    ["titan.getInfo()", "getInfo()", /not supported/],
    ['titan.loadVariableFont("normal", LATIN)', "loadVariableFont()", /variable fonts/],
  ];
  const code = `${cases.map(([call]) => `try { ${call}; } catch {}`).join("\n")}\n${SHOW("1")}`;
  await inBoth((await bundled(project(t, code))).files["bundle.js"], async (host, engine) => {
    const diagnostics = (await frame(host, "Shows", 0)).diagnostics.filter(({ severity }) => severity === "error");
    // The same report is there only once.
    const expected = [...new Set(cases.map(([, feature, text]) => `${feature} ${text}`))];
    assert.equal(diagnostics.length, expected.length, engine);
    for (const [, feature, text] of cases) {
      const found = diagnostics.filter((one) => one.feature === `${feature} of @remotion/google-fonts/TitanOne` && text.test(one.message));
      assert.deepEqual(found.map(({ code, severity }) => [code, severity]), [["BV3003", "error"]], `${engine}: ${feature} ${text}`);
    }
  });
});

test("refuses files that the returned value cannot describe, and loads none of them", async (t) => {
  const code = `
    let caught = "";
    try { loadFont("normal", { weights: ["400"], ...LATIN }); } catch (error) { caught = error.name; }
    ${SHOW("caught")}`;
  const [regular, bold] = BOTH!;
  for (const [weights, message] of [
    [[regular!, [400, "normal", "Poppins-Regular.ttf", "U+100"]], /several files for normal 400, latin/],
    [[regular!, bold!, [700, "normal", "Poppins-Bold.ttf", "U+100"]], /several files for normal 700, latin/],
    [[regular!, [700, "normal", "Poppins-Bold.ttf", "U+0-FF"]], /different ranges, "U\+0000-00FF, U\+20AC" and "U\+0-FF"/],
    [[regular!, [400, "italic", "Poppins-Bold.ttf", "U+0-FF"]], /different ranges/],
  ] as [NonNullable<Locked["weights"]>, RegExp][]) {
    await inBoth((await bundled(project(t, code, [{ weights }]))).files["bundle.js"], async (host, engine) => {
      const { bytes, fonts, diagnostics } = await frame(host, "Shows", 0);
      assert.deepEqual([textOf(new Replayer().apply(bytes).tree()), fonts, said(diagnostics)], ['"Refusal"', [], ["BV3003 loadFont() of @remotion/google-fonts/TitanOne"]], engine);
      assert.match(diagnostics[0]!.message, message);
    });
  }
});

test("does not guess the name of a family that is not in the project", async (t) => {
  const UNKNOWN = "BV4010 fontFamily of @remotion/google-fonts/TitanOne";
  const uses: [use: string, code: string, reported: string[]][] = [
    ["loadFont alone", 'Shows = () => createElement("p", null, typeof titan.loadFont);', []],
    ["a style", 'Shows = () => createElement("p", { style: { fontFamily: titan.fontFamily } }, "a");', [UNKNOWN]],
    ["a comparison", 'Shows = () => createElement("p", null, titan.fontFamily === "Titan One" ? "yes" : "no");', [UNKNOWN]],
    ["its type", 'Shows = () => createElement("p", null, typeof titan.fontFamily);', [UNKNOWN]],
    ["an import by name", 'import { fontFamily as named } from "@remotion/google-fonts/TitanOne";\nShows = () => createElement("p", null, named === "a" ? "yes" : "no");', [UNKNOWN]],
    ["the whole module", 'const pass = (all) => Object.keys(all).length;\nShows = () => createElement("p", null, pass(titan));', [UNKNOWN]],
    ["require", 'const all = require("@remotion/google-fonts/TitanOne");\nShows = () => createElement("p", null, typeof all.loadFont);', [UNKNOWN]],
    ["require in a component", 'Shows = () => createElement("p", null, require("@remotion/google-fonts/OtherName").fontFamily);', ["BV4010 fontFamily of @remotion/google-fonts/OtherName"]],
    ["require in a branch of a component", 'Shows = () => createElement("p", null, useCurrentFrame() < 9 && require("@remotion/google-fonts/OtherName").fontFamily === "Other Name" ? "yes" : "no");', ["BV4010 fontFamily of @remotion/google-fonts/OtherName"]],
    ["what loadFont() returns", 'const font = loadFont("normal", { weights: ["400"], ...LATIN });\nShows = () => createElement("p", null, font.fontFamily === "Titan One" ? "yes" : "no");', ["BV4010 @remotion/google-fonts/TitanOne: normal 400, latin"]],
  ];
  for (const [use, code, reported] of uses) {
    await inBoth((await bundled(project(t, code, []))).files["bundle.js"], async (host, engine) => {
      for (const at of [0, 1, 2]) assert.deepEqual(said((await frame(host, "Shows", at)).diagnostics), reported, `${engine}: ${use}, frame ${at}`);
    });
  }
});

test("every error stays for later frames, if only the first one runs the module that calls", async (t) => {
  const MODULE = "of @remotion/google-fonts/TitanOne";
  const [regular, bold] = BOTH!;
  const load = (style: string, options: string) => `loadFont(${style}, ${options})`;
  const kinds: [value: string, reported: string, families?: Locked[]][] = [
    [load('"normal"', '{ weights: ["400"], subsets: ["latin"] }'), "BV4010 @remotion/google-fonts/TitanOne: normal 400, latin", []],
    [load('"normal"', '{ weights: ["500"], subsets: ["latin"] }'), "BV4010 @remotion/google-fonts/TitanOne: normal 500, latin"],
    [load('"normal"', '{ weights: ["400"], subsets: ["latin", "greek"] }'), "BV4010 @remotion/google-fonts/TitanOne: normal 400, greek"],
    [load('"normal"', '{ weights: ["400"] }'), `BV4010 subsets ${MODULE}`],
    [load('"normal"', '{ weights: [], subsets: ["latin"] }'), `BV3003 loadFont() ${MODULE}`],
    [load("undefined", "{}"), `BV3003 loadFont() ${MODULE}`],
    [load('"oblique"', "{}"), `BV3003 loadFont() ${MODULE}`],
    [load('"normal"', '{ weights: ["400"], subsets: ["latin"], document: {} }'), `BV3003 loadFont({ document }) ${MODULE}`],
    [load('"normal"', '{ weights: ["400"], subsets: ["latin"] }'), `BV3003 loadFont() ${MODULE}`, [{ weights: [regular!, [400, "normal", "Poppins-Regular.ttf", "U+100"]] }]],
    [load('"normal"', '{ weights: ["400"], subsets: ["latin"] }'), `BV3003 loadFont() ${MODULE}`, [{ weights: [regular!, [700, "normal", "Poppins-Bold.ttf", "U+0-FF"]] }]],
    ["getInfo()", `BV3003 getInfo() ${MODULE}`],
    ["loadVariableFont()", `BV3003 loadVariableFont() ${MODULE}`],
    ["{ fontFamily }", `BV4010 fontFamily ${MODULE}`, []],
  ];
  for (const [value, reported, families = [{ weights: [regular!, bold!] }]] of kinds) {
    const root = project(t, `Shows = () => createElement("p", null, require("./font.ts").family === "Titan One" ? "yes" : "no");`, families);
    const name = /^\w+/.exec(value)?.[0] ?? "fontFamily";
    writeFileSync(join(root, "font.ts"), `// @ts-nocheck\nimport { ${name} } from "@remotion/google-fonts/TitanOne";\nexport let family = "serif";\ntry { family = (${value}).fontFamily; } catch {}\n`);
    await inBoth((await bundled(root)).files["bundle.js"], async (host, engine) => {
      for (const at of [0, 1, 2]) {
        // BV4003 is about a font that only frame 0 added. loading-fonts.test.ts has that.
        const errors = (await frame(host, "Shows", at)).diagnostics.filter(({ code }) => code !== "BV4003");
        assert.deepEqual(said(errors), [reported], `${engine}: ${value}, frame ${at}`);
      }
    });
  }
});

test("a project that replaces FontFace does not change loadFont()", async (t) => {
  const root = project(t, `globalThis.FontFace = class { load() { return Promise.resolve(this); } };\nloadFont("normal", { weights: ["400"], ...LATIN });\n${SHOW("1")}`);
  await inBoth((await bundled(root)).files["bundle.js"], async (host, engine) => {
    const { fonts } = await frame(host, "Shows", 0);
    assert.deepEqual(fonts.map(({ family }) => family), ["Titan One"], engine);
  });
});

test("works from a loose CommonJS file too", async (t) => {
  const root = project(t, `import { family } from "./loose.cjs";\n${SHOW("family")}`);
  writeFileSync(join(root, "loose.cjs"), 'exports.family = require("@remotion/google-fonts/TitanOne").loadFont("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily;\n');
  await inBoth((await bundled(root)).files["bundle.js"], async (host, engine) => {
    const { bytes, fonts, diagnostics } = await frame(host, "Shows", 0);
    assert.deepEqual([textOf(new Replayer().apply(bytes).tree()), fonts.length, diagnostics], ['"Titan One"', 1, []], engine);
  });
});

test("the bundler refuses a lock file that is wrong, and other imports of the package", async (t) => {
  const code = SHOW("1");
  const problems = async (root: string) => {
    const result = await bundle({ entry: join(root, "index.ts") });
    assert.equal(result.ok, false);
    return said(result.diagnostics);
  };
  const changed = project(t, code);
  writeFileSync(join(changed, "fonts/0/400-normal.ttf"), "");
  assert.deepEqual(await problems(changed), ["BV4010 fonts/0/400-normal.ttf"]);
  const broken = project(t, code);
  writeFileSync(join(broken, "blood-video.fonts.json"), "{}");
  assert.deepEqual(new Set((await problems(broken)).map((text) => text.slice(0, 6))), new Set(["BV4009"]));
  for (const name of ["@remotion/google-fonts", "@remotion/google-fonts/from-info", "@remotion/google-fonts/titanOne", "@remotion/google-fonts/TitanOne/more"]) {
    assert.deepEqual(await problems(project(t, `import ${JSON.stringify(name)};\n${code}`)), [`BV1001 ${name}`]);
  }
  assert.deepEqual(await problems(project(t, `import { other } from "@remotion/google-fonts/TitanOne";\n${SHOW("other")}`)), ["BV1002 other"]);
});

test("a family whose name starts with a small letter works from the lock file", async (t) => {
  const root = project(t, `import * as small from "@remotion/google-fonts/jsMathcmr10";\n${SHOW("small.fontFamily")}`, [{ family: "jsMath cmr10" }]);
  await inBoth((await bundled(root)).files["bundle.js"], async (host, engine) => {
    assert.equal(textOf(new Replayer().apply((await frame(host, "Shows", 0)).bytes).tree()), '"jsMath cmr10"', engine);
  });
});

test("the licence of a font goes into every bundle that has the font, and no other licence does", async (t) => {
  const SERIF: Locked = { family: "Quiet Serif", from: "ptserif", weights: [[400, "normal", "PT_Serif-Web-Regular.ttf"]] };
  const TITAN = SHOW("titan.fontFamily");
  const serif = 'import * as serif from "@remotion/google-fonts/QuietSerif";\n' + SHOW("[titan.fontFamily, serif.fontFamily]");
  const [poppins, ptserif] = ["poppins", "ptserif"].map((name) => readFileSync(fixture(`fonts/${name}/OFL.txt`), "utf8"));
  const check = async (what: string, code: string, families: Locked[], expected: (string | undefined)[]) => {
    const root = project(t, code, families);
    const { files, copies } = await bundled(root);
    const texts = [...copies].filter(([to]) => to.endsWith(".txt"));
    assert.deepEqual(texts.map(([, from]) => readFileSync(from, "utf8")).sort(), expected.sort(), what);
    // A bundle is replaced only if bundle.json lists every file in it.
    const { assets } = JSON.parse(new TextDecoder().decode(files["bundle.json"])) as { assets: { url: string; file: { path: string } }[] };
    assert.deepEqual(new Set(assets.map(({ file }) => file.path)), new Set(copies.keys()), what);
    return assets.map(({ url }) => url).filter((url) => url.endsWith(".txt"));
  };

  await check("a family that nobody imports", TITAN, [{}, SERIF], [poppins]);
  const names = await check("two licences with the same file name", serif, [{}, SERIF], [poppins, ptserif]);
  assert.equal(new Set(names).size, 2);
  assert.deepEqual(await check("everything in public/", TITAN, [{ folder: "public/titan", license: "public/titan/OFL.txt" }], [poppins]), ["/public/titan/OFL.txt"]);
  await check("only the licence in public/", TITAN, [{ license: "public/OFL.txt" }], [poppins]);
  await check("only the font in public/", TITAN, [{ folder: "public" }], [poppins]);
  await check("the same licence for two families", serif, [{}, { ...SERIF, from: "poppins", weights: [[400, "normal", "Poppins-Regular.ttf"]] }], [poppins]);

  // The project's other ways to a font of the lock file.
  const unused = project(t, "", [{}]);
  writeFileSync(join(unused, "index.ts"), 'import { registerRoot } from "remotion";\nregisterRoot(() => null);\n');
  assert.deepEqual((await bundled(unused)).assets, [], "a lock file alone brings nothing in");
  for (const [what, line] of [["an import", 'import "./fonts/0/400-normal.ttf";'], ["a url()", 'import "./fonts.css";']] as const) {
    writeFileSync(join(unused, "fonts.css"), '@font-face { font-family: "T"; src: url("./fonts/0/400-normal.ttf"); }');
    writeFileSync(join(unused, "index.ts"), `${line}\nimport { registerRoot } from "remotion";\nregisterRoot(() => null);\n`);
    assert.deepEqual((await bundled(unused)).assets.map(({ path }) => path), ["fonts/0/400-normal.ttf", "fonts/0/OFL.txt"], what);
  }
});
