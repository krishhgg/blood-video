// loadFont() from @remotion/fonts. observed-fonts.json holds what version 4.0.550 asked of a page that only wrote it down.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bundle } from "@blood-video/dev-bundler";
import type { FontRequest } from "../src/environment.ts";
import { bareRealm, fixture, load, quickJsRealm } from "./bundle-host.ts";
import { frame, type Host, type ReplayedNode, Replayer } from "./engine-host.ts";

interface Observed {
  missingFile: string;
  slow400ThenFast700: string[];
  cases: { options: Record<string, unknown> | null; end: "resolves" | "rejects"; added: [family: string, settings: Record<string, unknown>][] }[];
}
const observed: Observed = JSON.parse(readFileSync(new URL("observed-fonts.json", import.meta.url), "utf8"));

/** Bundles the code, then uses it in V8 and in QuickJS. */
async function inBoth(t: TestContext, code: string, use: (host: Host, engine: string, assets: string[]) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "blood-video-fonts-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "public"));
  for (const name of ["Regular", "Bold"]) copyFileSync(join(fixture("fonts"), "poppins", `Poppins-${name}.ttf`), join(root, "public", `${name}.ttf`));
  writeFileSync(join(root, "package.json"), "{}");
  writeFileSync(
    join(root, "index.ts"),
    `// @ts-nocheck
    import { createElement, useEffect, useState } from "react";
    import { Composition, continueRender, delayRender, registerRoot, staticFile, useCurrentFrame } from "remotion";
    import { loadFont } from "@remotion/fonts";
    let Shows = () => null;
    ${code}
    registerRoot(() => createElement(Composition, { id: "Shows", component: Shows, width: 6, height: 4, fps: 30, durationInFrames: 9 }));`,
  );
  const result = await bundle({ entry: join(root, "index.ts") });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const text = new TextDecoder().decode(result.files["bundle.js"]);
  const assets = result.assets.map(({ url }) => url);
  await use(await load(bareRealm(), text), "V8", assets);
  const realm = await quickJsRealm();
  try {
    await use(await load(realm, text), "QuickJS", assets);
  } finally {
    realm.dispose();
  }
}
const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
const shown = (bytes: Uint8Array) => textOf(new Replayer().apply(bytes).tree());
const requests = (fonts: FontRequest[]) => fonts.map(({ id: _, ...font }) => font);

test("asks for the same fonts as document.fonts.add()", async (t) => {
  const code = (load: string) => `
    const add = (weight, name) => ${load};
    add("700", "Bold.ttf"); add("400", "Regular.ttf");
    Shows = () => createElement("p", { style: { fontFamily: "Own" } }, "text");`;
  const seen: Record<string, unknown[]> = {};
  const keep = (kind: string) => async (host: Host, engine: string, assets: string[]) => {
    host.loadFont = () => null;
    const { bytes, fonts, diagnostics } = await frame(host, "Shows", 3);
    assert.deepEqual(diagnostics, [], engine);
    for (const { url } of fonts) assert.ok(assets.includes(url), `${url} is not a file of the bundle`);
    (seen[engine] ??= []).push([kind, [...bytes], requests(fonts)]);
  };
  await inBoth(t, code(`loadFont({ family: "Own", url: staticFile(name), weight })`), keep("loadFont"));
  await inBoth(t, code(`document.fonts.add(new FontFace("Own", "url(" + staticFile(name) + ")", { weight }))`), keep("FontFace"));
  for (const [engine, [one, other]] of Object.entries(seen) as [string, [unknown[], unknown[]]][]) {
    assert.deepEqual(one.slice(1), other.slice(1), engine);
    assert.deepEqual((one[2] as FontRequest[]).map(({ weight }) => weight), ["700", "400"], engine);
  }
  assert.equal(Object.keys(seen).length, 2);
});

/** They change the letters or their place, and nothing here can do that yet. A font without a name is of no use to anybody. */
const REFUSED = ["variant", "featureSettings", "ascentOverride", "descentOverride", "lineGapOverride"];

test("takes and refuses what version 4.0.550 does, apart from what is listed", async (t) => {
  const refusedHere = ({ options }: Observed["cases"][number]) => !!options && (REFUSED.some((name) => name in options) || !("family" in options));
  assert.equal(observed.cases.filter((one) => one.end === "resolves" && refusedHere(one)).length, 6);
  for (const one of observed.cases) {
    const works = one.end === "resolves" && !refusedHere(one);
    await inBoth(t, `
      let end = "waits";
      loadFont(${JSON.stringify(one.options) === "null" ? "" : JSON.stringify(one.options)}).then((value) => (end = value === undefined ? "resolves" : "resolves with something"), () => (end = "rejects"));
      Shows = () => createElement("p", null, end);`, async (host, engine) => {
      host.loadFont = () => null;
      const { bytes, fonts, diagnostics } = await frame(host, "Shows", 0);
      const what = `${engine}: ${JSON.stringify(one.options)}`;
      if (!works) {
        assert.deepEqual(fonts, [], what);
        assert.deepEqual([...new Set(diagnostics.map(({ code }) => code))], ["BV4001"], what);
        return;
      }
      assert.deepEqual(diagnostics, [], what);
      assert.equal(shown(bytes), "resolves", what);
      const { display: _, ...settings } = one.added[0]![1];
      const asked = Object.fromEntries(Object.entries(settings).map(([name, value]) => [name, String(value)]));
      assert.deepEqual(requests(fonts), [{ family: "A", url: one.options!["url"], weight: "normal", style: "normal", stretch: "normal", unicodeRange: "U+0-10FFFF", ...asked }], what);
    });
  }
});

test("the order of the calls counts, and not which file is there first", async (t) => {
  // Remotion adds a font when its file has arrived. That depends on the network, so the same project could give two pictures.
  assert.deepEqual(observed.slow400ThenFast700, ["700", "400"]);
  await inBoth(t, `
    loadFont({ family: "Own", url: staticFile("Regular.ttf"), weight: "400" });
    loadFont({ family: "Own", url: staticFile("Bold.ttf"), weight: "700" });
    Shows = () => createElement("p", null, "text");`, async (host, engine) => {
    host.loadFont = () => null;
    assert.deepEqual((await frame(host, "Shows", 0)).fonts.map(({ weight }) => weight), ["400", "700"], engine);
  });
});

test("a component can load a font, and each frame has it in any order", async (t) => {
  await inBoth(t, `
    Shows = () => {
      const [state, setState] = useState("loading");
      const [handle] = useState(() => delayRender("font"));
      useEffect(() => {
        loadFont({ family: "Own", url: staticFile("Regular.ttf") }).then(() => { setState("ready"); continueRender(handle); });
      }, []);
      return createElement("p", null, useCurrentFrame() + state);
    };`, async (host, engine) => {
    host.loadFont = () => null;
    const replayer = new Replayer();
    for (const at of [2, 0, 1]) {
      const { bytes, fonts, diagnostics } = await frame(host, "Shows", at);
      assert.deepEqual([textOf(replayer.apply(bytes).tree()), fonts.length, diagnostics], [`${at}ready`, 1, []], engine);
    }
  });
});

test("a font that does not load is an error, also if the project looks away", async (t) => {
  assert.equal(observed.missingFile, "rejects");
  for (const after of ["", ".catch(() => {})"]) {
    await inBoth(t, `
      loadFont({ family: "Own", url: staticFile("Regular.ttf") })${after};
      Shows = () => createElement("p", null, "text");`, async (host, engine) => {
      host.loadFont = () => "the file is damaged";
      const { diagnostics } = await frame(host, "Shows", 0);
      assert.deepEqual(diagnostics.map(({ code, severity }) => [code, severity]), [["BV4002", "error"]], engine + after);
    });
  }
});

test("a mistake is reported, also if the project catches it, and says what to write", async (t) => {
  await inBoth(t, `
    loadFont({ family: "Own", url: "/font" }).catch(() => {});
    Shows = () => createElement("p", null, "text");`, async (host, engine) => {
    const { diagnostics } = await frame(host, "Shows", 0);
    assert.deepEqual(diagnostics.map(({ code, severity, feature }) => [code, severity, feature]), [["BV4001", "error", 'loadFont({ url: "/font" })']], engine);
    assert.match(diagnostics[0]!.message, /format/, engine);
  });
});

test("FontFace refuses settings that change letters, and takes the values that change nothing", async (t) => {
  const all = ["variant", "featureSettings", "variationSettings", "ascentOverride", "descentOverride", "lineGapOverride", "sizeAdjust"];
  for (const name of all) {
    const same = name === "sizeAdjust" ? "100%" : "normal";
    await inBoth(t, `
      document.fonts.add(new FontFace("Own", "url(/a.ttf)", { ${name}: "${same}" }));
      document.fonts.add(new FontFace("Own", "url(/b.ttf)", { ${name}: undefined, display: "swap" }));
      let caught = "";
      try { new FontFace("Own", "url(/c.ttf)", { ${name}: "90%" }); } catch { caught = "caught"; }
      Shows = () => createElement("p", null, caught);`, async (host, engine) => {
      host.loadFont = () => null;
      const { fonts, diagnostics } = await frame(host, "Shows", 0);
      assert.deepEqual([fonts.length, diagnostics.map(({ code, feature }) => [code, feature])], [2, [["BV4001", `${name} of the font Own`]]], engine);
    });
  }
});

test("a FontFace of the project's own does not get in the way", async (t) => {
  await inBoth(t, `
    globalThis.FontFace = class { constructor() { throw new Error("not this one"); } };
    loadFont({ family: "Own", url: staticFile("Regular.ttf") });
    Shows = () => createElement("p", null, "text");`, async (host, engine) => {
    host.loadFont = () => null;
    const { fonts, diagnostics } = await frame(host, "Shows", 0);
    assert.deepEqual([fonts.length, diagnostics], [1, []], engine);
  });
});
