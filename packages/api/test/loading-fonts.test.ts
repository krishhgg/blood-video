// Fonts that a project asks for while it loads. Everything that waits for them is part of loading, so no frame may depend on it.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { facesFor } from "../src/font-match.ts";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { CASES } from "./fixtures/fonts-load/cases.mjs";
import { ask, frame, type Host, type ReplayedNode, Replayer } from "./engine-host.ts";

const PROJECT = `// @ts-nocheck
  import { createElement } from "react";
  import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";
  const face = (name) => new FontFace(name, "url(/" + name + ".ttf)");
  let text = "early";
  const Shows = () => createElement("p", null, useCurrentFrame() + " " + text);
  const Asks = () => { const [font] = [face("inside")]; delayRender("inside"); font.load(); return null; };
  const register = () => registerRoot(() => [["Shows", Shows], ["Asks", Asks]].map(([id, component]) => createElement(Composition, { key: id, id, component, width: 6, height: 4, fps: 30, durationInFrames: 9 })));
`;
const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
const loadFont = (url: string) => (url === "/bad.ttf" ? "no such file" : null);

async function withProject(code: string, use: (open: () => Promise<Host>, engine: string) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  const realms: { dispose: () => void }[] = [];
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), PROJECT + code);
    const script = await bundled(join(folder, "index.ts"));
    await use(async () => ({ ...(await load(bareRealm(), script)), loadFont }), "V8");
    await use(async () => {
      const realm = await quickJsRealm();
      realms.push(realm);
      return { ...(await load(realm, script)), loadFont };
    }, "QuickJS");
  } finally {
    for (const realm of realms) realm.dispose();
    rmSync(folder, { recursive: true, force: true });
  }
}

const LATE = '(text = "late")';
const cases: [name: string, code: string, text: string, diagnostics: string[]][] = [
  ["load()", `face("a").load().then(() => ${LATE}); register();`, "late", []],
  ["load() with delayRender()", `const h = delayRender("a"); const a = face("a"); a.load().then(() => { document.fonts.add(a); ${LATE}; continueRender(h); }); register();`, "late", []],
  ["document.fonts.ready", `document.fonts.add(face("a")); document.fonts.ready.then(() => ${LATE}); register();`, "late", []],
  ["a chain of fonts", `face("a").load().then(() => face("b").load()).then(() => face("c").load()).then(() => ${LATE}); register();`, "late", []],
  ["a timer, a font and a timer", `setTimeout(() => face("a").load().then(() => setTimeout(() => ${LATE}, 50)), 20); register();`, "late", []],
  ["a timer that never ends", `text = 0; face("a").load().then(() => setInterval(() => text++, 10)); register();`, "2000", ["warning BV3014 setInterval()"]],
  ["a font that fails", `face("bad").load().catch(() => (text = "failed")); register();`, "failed", ["error BV4002 font bad"]],
  ["a font that fails, then another", `face("bad").load().catch(() => face("a").load()).then(() => ${LATE}); register();`, "late", ["error BV4002 font bad"]],
  ["the clock and random values", `face("a").load().then(() => { text = [Date.now(), performance.now(), Math.random() === Math.random()].join(); }); register();`, "0,0,false", ["warning BV3008 Date.now()", "warning BV3008 performance.now()", "warning BV3008 Math.random()"]],
  ["a mistake that the project catches", `face("a").load().then(() => { try { document.title; } catch { ${LATE}; } }); register();`, "late", ["error BV3007 document.title"]],
  ["a timer that throws", `face("a").load().then(() => { ${LATE}; setTimeout(() => { throw new Error("no"); }, 5); }); register();`, "late", ["error BV3001 a timer of the project"]],
  ["a time limit for the font", `Promise.race([face("a").load().then(() => "in time"), new Promise((resolve) => setTimeout(resolve, 3000, "too late"))]).then((won) => (text = won)); register();`, "in time", []],
  ["registerRoot() after the font", `face("a").load().then(() => { ${LATE}; register(); });`, "late", []],
];
for (const [name, code, text, diagnostics] of cases) {
  test(`every frame and every runtime shows the same: ${name}`, () =>
    withProject(code, async (open, engine) => {
      // The single frames stand for other runtimes that share the video.
      for (const order of [[0, 1, 2], [2, 1, 0], [1], [2]]) {
        const host = await open();
        const replayer = new Replayer();
        for (const at of order) {
          const what = `${engine}, frame ${at} of ${order.join()}`;
          const result = await frame(host, "Shows", at);
          assert.equal(textOf(replayer.apply(result.bytes).tree()), `${at} ${text}`, what);
          assert.deepEqual(result.diagnostics.map(({ code, severity, feature }) => `${severity} ${code} ${feature}`), diagnostics, what);
        }
      }
    }));
}

test("a project that asks for a font lists its compositions, and the frames after that are the same", () =>
  withProject(cases[0]![1], async (open, engine) => {
    const host = await open();
    const waits: string[][] = [];
    const result = await ask(host, { kind: "list" }, waits);
    assert.deepEqual(result.status === "compositions" && result.compositions.map(({ id }) => id), ["Shows", "Asks"], engine);
    assert.deepEqual(waits[0], ["the project, which is still loading", "font a normal normal"], engine);
    assert.equal(textOf(new Replayer().apply((await frame(host, "Shows", 4)).bytes).tree()), "4 late", engine);
  }));

test("a font that is never answered fails every request, until it is answered", () =>
  withProject(`face("a").load().then(() => { Math.random(); ${LATE}; }); register();`, async (open, engine) => {
    const host = await open();
    const silent: Host = { ...host, engine: { ...host.engine, settleFont: () => {} } };
    for (const request of [{ kind: "list" }, { kind: "frame", composition: "Shows", props: "{}", frame: 1 }, { kind: "frame", composition: "Shows", props: "{}", frame: 0 }] as const) {
      const waits: string[][] = [];
      const result = await ask(silent, request, waits);
      assert.deepEqual([result.status, result.diagnostics.map(({ code, feature }) => [code, feature]), waits.length], ["failed", [["BV4002", "font a normal normal"]], 1], engine);
      assert.match(result.diagnostics[0]!.message, /\/a\.ttf.*no answer/);
    }
    const { bytes, diagnostics } = await frame(host, "Shows", 0);
    assert.deepEqual([textOf(new Replayer().apply(bytes).tree()), diagnostics.map(({ code }) => code)], ["0 late", ["BV3008"]], engine);
  }));

test("a font that a component asks for and that is never answered fails the frame", () =>
  withProject("register();", async (open, engine) => {
    const host = await open();
    const result = await ask({ ...host, engine: { ...host.engine, settleFont: () => {} } }, { kind: "frame", composition: "Asks", props: "{}", frame: 0 });
    assert.deepEqual([result.status, result.diagnostics.map(({ code }) => code)], ["failed", ["BV4002"]], engine);
  }));

test("a font can be answered while others are still loading", () =>
  withProject(`Promise.all([face("a").load(), face("b").load()]).then(() => ${LATE}); register();`, async (open, engine) => {
    const host = await open();
    const answered = new Set<number>();
    // One at a time.
    host.engine.start({ kind: "frame", composition: "Shows", props: "{}", frame: 0 });
    for (;;) {
      await host.runJobs();
      const result = host.engine.poll();
      if (result.status === "waiting") {
        const [next] = result.fonts;
        if (next) host.engine.settleFont(next.id, null), answered.add(next.id);
        continue;
      }
      assert.equal(result.status === "frame" && textOf(new Replayer().apply(result.bytes).tree()), "0 late", engine);
      break;
    }
    assert.equal(answered.size, 2);
  }));

test("the fonts of a frame are in the order in which the project added them", () => {
  const code = `
    const [a, b, c] = ["a", "b", "c"].map(face);
    const loaded = Promise.all([c, b, a].map((font) => font.load()));
    loaded.then(() => { for (const font of [a, b, c]) document.fonts.add(font); });
    const Moves = () => { useEffect(() => { document.fonts.delete(a); document.fonts.add(a); document.fonts.add(b); }, []); return createElement("p"); };
    registerRoot(() => [["Shows", Shows], ["Moves", Moves]].map(([id, component]) => createElement(Composition, { key: id, id, component, width: 6, height: 4, fps: 30, durationInFrames: 9 })));`;
  return withProject(`import { useEffect } from "react";${code}`, async (open, engine) => {
    const host = await open();
    const fonts = async (composition: string, at: number) => (await frame(host, composition, at)).fonts.map(({ url }) => url);
    assert.deepEqual(await fonts("Shows", 0), ["/a.ttf", "/b.ttf", "/c.ttf"], engine);
    // Adding a font that is already there does not move it.
    assert.deepEqual(await fonts("Moves", 0), ["/b.ttf", "/c.ttf", "/a.ttf"], engine);
    assert.deepEqual(await fonts("Shows", 1), ["/a.ttf", "/b.ttf", "/c.ttf"], engine);
    assert.deepEqual(await fonts("Moves", 1), ["/b.ttf", "/c.ttf", "/a.ttf"], engine);
  });
});

test("without a call of registerRoot() the request still says so", () =>
  withProject('face("a").load();', async (open) => {
    const host = await open();
    await assert.rejects(ask(host, { kind: "list" }), /registerRoot/);
    await assert.rejects(ask(host, { kind: "list" }), /registerRoot/);
  }));

test("a font that is answered between two requests still counts as loading", () =>
  withProject(`face("a").load().then(() => ${LATE}); register();`, async (open, engine) => {
    const host = await open();
    const silent: Host = { ...host, engine: { ...host.engine, settleFont: () => {} } };
    assert.equal((await ask(silent, { kind: "list" })).status, "failed");
    host.engine.settleFont(1, null);
    assert.equal(textOf(new Replayer().apply((await frame(host, "Shows", 0)).bytes).tree()), "0 late", engine);
  }));

test("a mistake from before an unanswered font is reported with every request", () =>
  withProject('face("a").load().then(() => { try { document.title; } catch {} face("b").load(); }); register();', async (open, engine) => {
    const host = await open();
    const answersOne: Host = { ...host, engine: { ...host.engine, settleFont: (id, error) => void (id === 1 && host.engine.settleFont(id, error)) } };
    for (const at of [0, 1]) {
      const { status, diagnostics } = await ask(answersOne, { kind: "frame", composition: "Shows", props: "{}", frame: at });
      assert.deepEqual([status, diagnostics.map(({ code }) => code)], ["failed", ["BV3007", "BV4002"]], `${engine}, frame ${at}`);
    }
  }));

test("document.fonts.load() takes the faces that a browser takes", () => {
  const { answers } = JSON.parse(readFileSync(new URL("observed-fonts-load.json", import.meta.url), "utf8")) as { answers: { places: number[]; isLoaded: boolean }[][] };
  for (const [at, { faces, asks }] of CASES.entries()) {
    const added = faces.map(([family, weight, style, unicodeRange = "U+0-10FFFF"]) => ({ family, weight, style, stretch: "normal", unicodeRange }));
    for (const [place, [font, text, expected]] of asks.entries()) {
      assert.deepEqual(answers[at]![place], { places: expected, isLoaded: true }, `the browser for ${font}`);
      const found = facesFor(added, font, text ?? " ");
      assert.deepEqual(typeof found === "string" ? found : found.map((face) => added.indexOf(face)), expected, `${font} ${text}`);
    }
  }
});

test("document.fonts.load() has a reason if it does not know the answer", () => {
  const face = { family: "A", weight: "400", style: "normal", stretch: "normal", unicodeRange: "U+0-10FFFF" };
  const reason = (font: string, ...more: object[]) => facesFor([face, ...more.map((one) => ({ ...face, ...one }))], font, " ");
  for (const [font, words] of [["1px B", "the name B"], ["1px A, B", "the name B"], ["1px 'serif'", "the name serif"], ["A", "do not read"], ["1em A", "do not read"], ["oblique 1px A", "do not read"]] as const) assert.match(String(reason(font)), new RegExp(words), font);
  for (const odd of [{ style: "oblique" }, { stretch: "50%" }, { weight: "lighter" }, { weight: "1001" }, { unicodeRange: "U+4?-5" }, { unicodeRange: "A" }, { unicodeRange: "U+110000" }]) assert.match(String(reason("1px A", odd)), /do not compare/, JSON.stringify(odd));
  assert.match(String(reason("1px A", { weight: "100 900" })), /equally near/);
  assert.match(String(reason("1px serif", { family: "serif" })), /the name serif/);
});

test("a component waits for document.fonts.load(), and a font that is not there is never there", () => {
  const code = `
    const Waits = ({ font }) => {
      const [found, setFound] = useState("none");
      useEffect(() => {
        const handle = delayRender("fonts");
        document.fonts.load(font).then((list) => setFound(list.map((one) => one.family + " " + one.status).join()), (error) => setFound("rejected")).finally(() => continueRender(handle));
      }, []);
      return createElement("p", null, found);
    };
    document.fonts.add(face("a"));
    registerRoot(() => createElement(Composition, { id: "Waits", component: Waits, width: 6, height: 4, fps: 30, durationInFrames: 9, defaultProps: { font: "" } }));`;
  return withProject(`import { useEffect, useState } from "react";${code}`, async (open, engine) => {
    const answer = async (font: string) => {
      const result = await ask(await open(), { kind: "frame", composition: "Waits", props: JSON.stringify({ font }), frame: 0 });
      return [result.status === "frame" ? textOf(new Replayer().apply(result.bytes).tree()) : result.status, result.diagnostics.map(({ code, feature }) => `${code} ${feature}`)];
    };
    assert.deepEqual(await answer("12px a"), ["a loaded", []], engine);
    assert.deepEqual(await answer("12px sans-serif"), ["", []], engine);
    assert.deepEqual(await answer("12px b"), ["rejected", ['BV3007 document.fonts.load("12px b")']], engine);
  });
});
