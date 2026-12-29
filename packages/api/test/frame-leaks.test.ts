// What a frame does to the things that our environment owns must not reach another frame, of the same composition or of another one.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import type { Diagnostic } from "../src/problem.ts";
import { ask, type Host, Replayer, shuffled } from "./engine-host.ts";

const PROJECT = `// @ts-nocheck
  import { createElement as h, Fragment, useEffect, useState } from "react";
  import { cancelRender, Composition, continueRender, delayRender, registerRoot, Sequence, useCurrentFrame } from "remotion";
  const face = (name) => new FontFace(name, "url(/" + name + ".ttf)");
  const shared = face("shared");
  const added = face("added");
  document.fonts.add(added);
  const opened = delayRender("opened by a component");
  setTimeout(() => continueRender(opened), 1);
  let leaked = "clean";
  process.env.LOADED = "yes";
  const Text = () => h("p", { style: { fontFamily: "Display" } }, useCurrentFrame() + " " + leaked);
  const Hold = () => { const [handle] = useState(() => delayRender("hold")); return () => continueRender(handle); };
  /** The usual way: a component that is always there loads the font and holds the frame. */
  const Loads = ({ name }) => {
    const done = Hold();
    useEffect(() => { const font = face(name); font.load().then(() => { document.fonts.add(font); done(); }); }, []);
    return null;
  };
  const first = (component) => h(Sequence, { from: 0, durationInFrames: 1 }, h(component));
  const Throws = () => { if (useCurrentFrame() === 0) throw new Error("no"); return null; };
  const inEffect = (run) => () => { const f = useCurrentFrame(); useEffect(() => run(f), [f]); return h(Text); };
  const onlyFirst = (run) => { const One = () => { useEffect(run, []); return null; }; return () => h(Fragment, null, h(Text), first(One)); };
  const scenes = {
    Plain: Text,
    Always: () => h(Fragment, null, h(Loads, { name: "Display" }), h(Text)),
    Sometimes: () => h(Fragment, null, h(Text), first(() => h(Loads, { name: "Display" }))),
    SometimesAdds: onlyFirst(() => void document.fonts.add(face("Display"))),
    AddsTwo: onlyFirst(() => { document.fonts.add(face("Display")); document.fonts.add(face("Second")); }),
    Ready: () => { const done = Hold(); useEffect(() => void document.fonts.ready.then(done), []); return h(Text); },
    Env: () => { const [text, set] = useState(""); const f = useCurrentFrame(); useEffect(() => { set(JSON.stringify([process.env, process.mine ?? null])); if (f === 0) { process.env.SHOWN = "leaked"; delete process.env.LOADED; process.mine = 1; } if (f === 1) process.env.SHOWN = "replaced"; }, [f]); return h("p", null, text); },
    ByFrame: inEffect((f) => { if (f === 0) document.fonts.add(face("Display")); }),
    Deletes: onlyFirst(() => void document.fonts.delete(added)),
    SharedStatus: () => { const [text, set] = useState(""); useEffect(() => set(shared.status), []); const f = useCurrentFrame(); useEffect(() => { if (f === 1) shared.load(); }, [f]); return h("p", null, text); },
    Bad: onlyFirst(() => void face("bad").load().catch(() => {})),
    BadThenThrows: () => { useEffect(() => void face("bad").load().catch(() => {}), []); return h(Fragment, null, h(Text), h(Throws)); },
    Silent: () => { useEffect(() => void face("silent").load().then(() => (leaked = "polluted")), []); return h(Text); },
    AsksThenThrows: () => { const f = useCurrentFrame(); useEffect(() => { if (f === 0) face("a").load().then(() => (leaked = "polluted")); }, [f]); const [bad, set] = useState(false); useEffect(() => { if (f === 0) set(true); }, [f]); if (bad && f === 0) throw new Error("no"); return h(Text); },
    AddsThenThrows: () => { const f = useCurrentFrame(); useEffect(() => { if (f === 0) document.fonts.add(face("Display")); }, [f]); const [bad, set] = useState(false); useEffect(() => { if (f === 0) set(true); }, [f]); if (bad && f === 0) throw new Error("no"); return h(Text); },
    // A clean-up function starts work when the tree is gone.
    LateWork: onlyFirst(() => { const timer = setTimeout(() => {}, 9); return () => void Promise.resolve().then(() => { document.fonts.add(face("Display")); delayRender("late"); setTimeout(() => (leaked = "polluted"), 1); try { document.title; } catch {} }); }),
    Timer: () => { const [text, set] = useState("on time"); const f = useCurrentFrame(); useEffect(() => void setTimeout(() => set("late"), 50), []); useEffect(() => { const one = delayRender("ten"); setTimeout(() => continueRender(one), f === 0 ? 10 : 100); }, [f]); return h("p", null, text); },
    Interval: () => { const [n, set] = useState(0); const f = useCurrentFrame(); useEffect(() => void setInterval(() => set((old) => old + 1), 10), []); useEffect(() => { const one = delayRender("wait"); setTimeout(() => continueRender(one), 35 + 10 * f); }, [f]); return h("p", null, n); },
    LeavesHold: () => { const f = useCurrentFrame(); useEffect(() => { if (f === 0) delayRender("never"); }, [f]); return h(Text); },
    Cancels: () => { const f = useCurrentFrame(); useEffect(() => { if (f === 0) try { cancelRender("stop"); } catch {} }, [f]); return h(Text); },
    Defines: inEffect((f) => { if (f === 0) for (const change of [() => Object.defineProperty(document, "title", { value: "mine" }), () => (document.fonts.add(added).mine = 1), () => delete document.fonts.add]) try { change(); } catch {} }),
    Looks: () => { const [text, set] = useState(""); useEffect(() => { let title = "none"; try { title = document.title; } catch {} set(title + document.fonts.has(added) + document.fonts.has(shared)); }, []); return h("p", null, text); },
  };
  registerRoot(() => Object.entries(scenes).map(([id, component]) => h(Composition, { key: id, id, component, width: 6, height: 4, fps: 30, durationInFrames: 9 })));
`;
const SCENES = [...PROJECT.matchAll(/^    ([A-Z]\w+): /gm)].map(([, name]) => name!);
const loadFont = (url: string): string | null => (url === "/bad.ttf" ? "no such file" : null);

type Seen = { status: string; tree: unknown; fonts: string[]; asked: string[]; diagnostics: unknown };
/** One runtime. The font "silent" is never answered. "added" is asked for while loading, so only by the first request. */
function viewer(host: Host, answer = loadFont): (composition: string, at: number) => Promise<Seen> {
  const replayer = new Replayer();
  return async (composition, at) => {
    const asked: string[] = [];
    const { engine } = host;
    const watched: Host = { ...host, engine: { ...engine, settleFont: (id, error) => void (asked.at(-1) === "/silent.ttf" || engine.settleFont(id, error)) }, loadFont: (url) => (asked.push(url), answer(url)) };
    const result = await ask(watched, { kind: "frame", composition, props: "{}", frame: at });
    const drawn = result.status === "frame";
    return { status: result.status, tree: drawn ? replayer.apply(result.bytes).tree() : null, fonts: drawn ? result.fonts.map(({ url }) => url) : [], asked: asked.filter((url) => url !== "/added.ttf"), diagnostics: result.diagnostics };
  };
}

async function scriptOf(project: string): Promise<string> {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), project);
    return await bundled(join(folder, "index.ts"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}
const script = await scriptOf(PROJECT);

const FRAMES = [0, 1, 2];
const alone = new Map<string, Seen>();
for (const scene of SCENES) for (const at of FRAMES) alone.set(`${scene} ${at}`, await viewer(await load(bareRealm(), script))(scene, at));

test("the frames alone are what the cases are meant to show", () => {
  const of = (key: string) => alone.get(key)!;
  const codes = (key: string) => (of(key).diagnostics as { code: string }[]).map(({ code }) => code);
  assert.deepEqual([0, 1].map((at) => of(`Always ${at}`).fonts), [["/added.ttf", "/Display.ttf"], ["/added.ttf", "/Display.ttf"]]);
  for (const name of ["Sometimes", "SometimesAdds", "ByFrame"]) assert.deepEqual([0, 1].map((at) => of(`${name} ${at}`).fonts.length), [2, 1], name);
  assert.deepEqual([0, 1].map((at) => of(`Deletes ${at}`).fonts.length), [0, 1]);
  assert.deepEqual([0, 1].map((at) => of(`AddsTwo ${at}`).fonts.length), [3, 1]);
  for (const at of FRAMES) assert.match(JSON.stringify(of(`Env ${at}`).tree), /LOADED.{1,9}yes/);
  assert.deepEqual([codes("Bad 0"), codes("Bad 1"), codes("Silent 0"), codes("Silent 1"), codes("LeavesHold 0"), codes("Cancels 0")], [["BV4002"], [], ["BV4002"], ["BV4002"], ["BV3009"], ["BV3002"]]);
  for (const name of ["AsksThenThrows", "AddsThenThrows", "BadThenThrows"]) assert.deepEqual([of(`${name} 0`).status, of(`${name} 1`).status === "frame" || name === "BadThenThrows"], ["failed", true], name);
  assert.ok(![...alone.values()].some(({ tree }) => JSON.stringify(tree).includes("polluted")));
});

/** What a component has asked for or added by the end of a frame, if that is not obvious from the fonts of the frame alone. */
const LEFT: Record<string, string> = { "LateWork 0": "Display", "AddsThenThrows 0": "Display", "AsksThenThrows 0": "a", "Silent 0": "silent", "Silent 1": "silent", "Silent 2": "silent", "Bad 0": "bad", "BadThenThrows 1": "bad", "BadThenThrows 2": "bad" };
/** Families that BV4003 has to name: a component had them before, this frame does not have them, and text in it could use them. */
function forgotten(earlier: ReadonlySet<string>, scene: string, { status, fonts, tree }: Seen): string[] {
  if (status !== "frame") return [];
  // The text of most scenes sets "Display" itself, and the others set nothing.
  if (JSON.stringify(tree).includes("Display")) return earlier.has("Display") && !fonts.includes("/Display.ttf") ? ["Display"] : [];
  return [...earlier].filter((family) => !fonts.includes(`/${family}.ttf`) && !(scene === "Silent" && family === "silent"));
}

/**
 * The scenes are written by hand, at least one for each thing in environment.ts and delay.ts that a component can change. The first two
 * orders have every pair of neighbours in both directions, and the shuffled one has each frame three times. So this cannot find a
 * leak that needs a longer sequence that is not in here, or one through something that no scene uses.
 */
const steps = SCENES.flatMap((scene) => FRAMES.map((at) => [scene, at] as const));
const orders: Record<string, (readonly [string, number])[]> = {
  "in order": steps,
  backwards: steps.toReversed(),
  "each scene before and after the plain one": SCENES.flatMap((scene) => [[scene, 0], ["Plain", 1], ["Looks", 1], [scene, 1], [scene, 0], [scene, 2]] as const),
  shuffled: shuffled([...steps, ...steps, ...steps]),
};
for (const [name, order] of Object.entries(orders)) {
  test(`a frame is the same as alone in a new runtime: ${name}`, async (t) => {
    const quickjs = await quickJsRealm();
    t.after(() => quickjs.dispose());
    for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
      const show = viewer(await load(realm, script));
      let before = "nothing";
      const earlier = new Set<string>();
      for (const [scene, at] of order) {
        const what = `${engine}: ${scene} ${at} after ${before}`;
        const expected = alone.get(`${scene} ${at}`)!;
        const seen = await show(scene, at);
        const refusals = (seen.diagnostics as Diagnostic[]).filter(({ code }) => code === "BV4003");
        assert.deepEqual(refusals.map(({ feature }) => feature).sort(), forgotten(earlier, scene, expected).map((family) => `font ${family}`).sort(), what);
        // Apart from that refusal, everything is the same.
        assert.deepEqual({ ...seen, diagnostics: (seen.diagnostics as Diagnostic[]).filter((one) => !refusals.includes(one)) }, expected, what);
        for (const url of expected.fonts) if (url !== "/added.ttf") earlier.add(url.slice(1, -4));
        before = `${scene} ${at}`;
        if (before in LEFT) earlier.add(LEFT[before]!);
      }
    }
  });
}

test("a delayRender() from loading that a component ends is there again in the next frame", async (t) => {
  const held = await scriptOf(`// @ts-nocheck
    import { createElement as h, useEffect } from "react";
    import { Composition, continueRender, delayRender, registerRoot, Sequence } from "remotion";
    const top = delayRender("top");
    const Ends = () => { useEffect(() => continueRender(top), []); return null; };
    registerRoot(() => h(Composition, { id: "Held", component: () => h(Sequence, { from: 0, durationInFrames: 1 }, h(Ends)), width: 6, height: 4, fps: 30, durationInFrames: 9 }));
  `);
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
    const show = viewer(await load(realm, held));
    // Frame 1 alone waits for ever, so it must do so after frame 0 as well.
    for (const at of [1, 0, 1, 0]) {
      const { status, diagnostics } = await show("Held", at);
      assert.deepEqual([status, (diagnostics as { code: string; feature: string }[]).map(({ code, feature }) => [code, feature])], at === 0 ? ["frame", []] : ["failed", [["BV3009", "top"]]], `${engine}, frame ${at}`);
    }
  }
});

test("a component that sets an undeclared name fails, and no other frame sees the name", async (t) => {
  const undeclared = await scriptOf(`// @ts-nocheck
    import { createElement as h } from "react";
    import { Composition, registerRoot, useCurrentFrame } from "remotion";
    const Counts = () => {
      const frame = useCurrentFrame();
      const before = typeof seen === "undefined" ? "nothing" : seen;
      if (frame === 3) seen = "frame 3";
      return h("p", null, "sees " + before);
    };
    registerRoot(() => h(Composition, { id: "Undeclared", component: Counts, width: 6, height: 4, fps: 30, durationInFrames: 9 }));
  `);
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
    const show = viewer(await load(realm, undeclared));
    const failed = await show("Undeclared", 3);
    const [problem, ...others] = failed.diagnostics as Diagnostic[];
    assert.deepEqual([failed.status, problem?.code, others], ["failed", "BV3001", []], engine);
    assert.match(problem?.message ?? "", /ReferenceError: '?seen'? is not defined/, engine);
    const after = await show("Undeclared", 5);
    assert.deepEqual([after.status, after.diagnostics], ["frame", []], engine);
    assert.match(JSON.stringify(after.tree), /sees nothing/, engine);
  }
});

const FONT_PROJECT = (code: string) => `// @ts-nocheck
  import { createElement as h, useEffect, useState } from "react";
  import { Composition, continueRender, delayRender, registerRoot, Sequence, useCurrentFrame } from "remotion";
  const Loader = ({ load }) => { const [handle] = useState(() => delayRender("font")); useEffect(() => void load().then(() => continueRender(handle)), []); return null; };
  const addFont = async () => { const font = new FontFace("My Font", "url(/my.ttf)"); await font.load(); document.fonts.add(font); };
  const other = { style: { fontFamily: "Other" } };
  const scenes = { ${code} };
  registerRoot(() => Object.entries(scenes).map(([id, component]) => h(Composition, { key: id, id, component, width: 6, height: 4, fps: 30, durationInFrames: 9 })));
`;
/** The codes of frames in one runtime, for each engine. */
async function codesOf(project: string, scene: string, order: readonly number[]): Promise<string[][]> {
  const made = await scriptOf(project);
  const quickjs = await quickJsRealm();
  try {
    const seen: string[][][] = [];
    for (const realm of [bareRealm(), quickjs]) {
      const show = viewer(await load(realm, made));
      const codes: string[][] = [];
      for (const at of order) codes.push(((await show(scene, at)).diagnostics as Diagnostic[]).map(({ code, feature }) => `${code} ${feature}`));
      seen.push(codes);
    }
    assert.deepEqual(seen[1], seen[0]);
    return seen[0]!;
  } finally {
    quickjs.dispose();
  }
}
const REFUSED = ["BV4003 font My Font"];

test("a loader that remembers its work in a variable is refused from the second frame on, and not drawn without the font", async () => {
  const project = FONT_PROJECT(`Remembers: (() => {
    let loaded = false;
    const load = async () => { if (loaded) return; loaded = true; await addFont(); };
    return () => [h(Loader, { key: 1, load }), h("p", { key: 2, style: { fontFamily: "My Font" } }, useCurrentFrame())];
  })()`);
  assert.deepEqual(await codesOf(project, "Remembers", [3, 4, 3]), [[], REFUSED, REFUSED]);
  assert.deepEqual(await codesOf(project, "Remembers", [4]), [[]]);
  const show = viewer(await load(bareRealm(), await scriptOf(project)));
  await show("Remembers", 3);
  const [found] = (await show("Remembers", 4)).diagnostics as Diagnostic[];
  assert.match(found!.message, /added this font in frame 3 of composition "Remembers"/);
  assert.match(found!.fix, /at the top of a module/);
  assert.equal(found!.severity, "error");
});

test("a font that every frame adds again is never refused", async () => {
  const project = FONT_PROJECT(`Always: () => h("div", { className: "box" }, h(Loader, { load: addFont }), useCurrentFrame())`);
  assert.deepEqual(await codesOf(project, "Always", [0, 1, 2, 0]), [[], [], [], []]);
});

test("a font that only some frames add is refused where a frame could use it, and nowhere else", async () => {
  // Beside a title that is there in frame 0 only.
  const beside: [name: string, beside: string, refused: boolean][] = [
    ["Nothing", "null", false],
    ["OtherFont", 'h("p", other, "text")', false],
    ["LongerName", 'h("p", { style: { fontFamily: "My Font Mono, Not My Font" } }, "text")', false],
    ["Shorthand", 'h("p", { style: { font: "20px Other" } }, "text")', false],
    ["NoText", 'h("div", { style: { width: 5 } }, h("img", { src: "/a.png" }), " ")', false],
    ["Named", 'h("p", { style: { fontFamily: "Other, \\"my  FONT\\"" } }, "text")', true],
    ["NamedAround", 'h("div", { style: { fontFamily: "My Font" } }, h("p", other, "text"))', true],
    ["InShorthand", 'h("p", { style: { font: "20px My Font" } }, "text")', true],
    ["InShorthandWithoutSpace", 'h("p", { style: { font: "20px\\"My Font\\"" } }, "text")', true],
    ["InVariable", 'h("p", { style: { "--title": "My Font", fontFamily: "Other" } }, "text")', true],
    ["Attribute", 'h("svg", null, h("text", { fontFamily: "My Font", ...other }, "text"))', true],
    ["Escaped", 'h("p", { style: { fontFamily: "My\\\\20 Font" } }, "text")', true],
    ["Class", 'h("p", { className: "title", ...other }, "text")', true],
    ["ClassWithoutText", 'h("div", { className: "box" })', true],
    ["Unset", 'h("p", null, "text")', true],
    ["OnlyAround", 'h("div", other, h("b", null, "text"))', true],
    ["Inherits", 'h("p", { style: { fontFamily: "inherit" } }, "text")', true],
    ["Variable", 'h("p", { style: { fontFamily: "var(--x)" } }, "text")', true],
    ["LaterInherits", 'h("p", { style: { font: "20px Other", fontFamily: "inherit" } }, "text")', true],
    ["LaterVariable", 'h("p", { style: { font: "20px Other", fontFamily: "var(--f)" } }, "text")', true],
    ["LaterShorthandInherits", 'h("p", { style: { fontFamily: "Other", font: "inherit" } }, "text")', true],
    ["NotValid", 'h("p", { style: { font: "italic 20px" } }, "text")', true],
    ["NoSize", 'h("p", { style: { font: "italic Other" } }, "text")', true],
    ["NotValidEither", 'h("p", { style: { font: "20px 30px Other" } }, "text")', true],
    ["LaterSets", 'h("p", { style: { font: "inherit", fontFamily: "Other" } }, "text")', false],
    ["LongShorthand", 'h("p", { style: { font: "italic 700 1.5em/1.2 \\"Other One\\", sans-serif" } }, "text")', false],
    ["List", 'h("p", { style: { fontFamily: "Inter Tight, \'Other\', system-ui, -apple-system" } }, "text")', false],
  ];
  const title = 'h(Sequence, { from: 0, durationInFrames: 1, layout: "none" }, h(Loader, { load: addFont }), h("h1", { style: { fontFamily: "My Font" } }, "Title"))';
  const project = FONT_PROJECT(beside.map(([name, code]) => `${name}: () => h("main", null, ${title}, ${code})`).join(",\n"));
  for (const [name, , refused] of beside) assert.deepEqual(await codesOf(project, name, [1, 0, 1, 0, 2]), [[], [], refused ? REFUSED : [], [], refused ? REFUSED : []], name);
});

test("a font that is added and fails is reported once", async () => {
  const project = FONT_PROJECT('Fails: () => { useEffect(() => void document.fonts.add(new FontFace("Bad", "url(/bad.ttf)")), []); return h("p", null, "text"); }');
  assert.deepEqual(await codesOf(project, "Fails", [0, 1]), [["BV4002 font Bad"], ["BV4002 font Bad"]]);
});

test("a project cannot say that a font is loaded", async () => {
  const project = FONT_PROJECT('Says: () => { useEffect(() => { const font = new FontFace("Bad", "url(/bad.ttf)"); document.fonts.add(font); try { font.request = { id: 9 }; font.status = "loaded"; } catch {} }, []); return h("p", null, "text"); }');
  const show = viewer(await load(bareRealm(), await scriptOf(project)));
  const { fonts, diagnostics } = await show("Says", 0);
  assert.deepEqual([fonts, (diagnostics as Diagnostic[]).map(({ code }) => code)], [[], ["BV4002"]]);
});

test("a late answer for a font of an earlier frame is not the answer that the next one needs", async () => {
  const project = FONT_PROJECT(`Asks: () => { const f = useCurrentFrame(); const [handle] = useState(() => delayRender("font")); useEffect(() => { new FontFace("F" + f, "url(/" + f + ".ttf)").load().then(() => continueRender(handle)); }, [f]); return null; }`);
  const host = await load(bareRealm(), await scriptOf(project));
  const answers = (id: number | null): Host => ({ ...host, engine: { ...host.engine, settleFont: () => void (id !== null && host.engine.settleFont(id, null)) } });
  const ends = async (by: Host, at: number) => {
    const { status, diagnostics } = await ask(by, { kind: "frame", composition: "Asks", props: "{}", frame: at });
    return [status, ...diagnostics.map(({ code }) => code)];
  };
  assert.deepEqual(await ends(answers(null), 0), ["failed", "BV4002"]);
  assert.deepEqual(await ends(answers(1), 1), ["failed", "BV4002"], "only font 1 is answered, and the frame waits for font 2");
  assert.deepEqual(await ends(host, 1), ["frame"]);
  for (const id of [0, 1.5, 3, NaN]) assert.throws(() => host.engine.settleFont(id, null), /no font request/);
});

// What a frame does, whether it is refused, and what every frame shows.
const LOOKS = '[process.env.K, process.env.OLD, process.env.INHERITED, process.mine, Object.isFrozen(process.env), Object.isExtensible(process)]';
const FREEZING = "Object.freeze(), Object.seal() or Object.preventExtensions()";
const STAYS: [name: string, loading: string, change: string, refused: string | null][] = [
  ["Getter", "", 'Object.defineProperty(process.env, "K", { get: () => "x" })', "Object.defineProperty() without configurable: true on process.env"],
  ["FixedValue", "", 'Object.defineProperty(process.env, "OLD", { value: "x", configurable: false })', "Object.defineProperty() without configurable: true on process.env"],
  ["Prototype", "", 'Object.setPrototypeOf(process.env, { INHERITED: "x" })', "Object.setPrototypeOf() on process.env"],
  ["Freeze", "", "Object.freeze(process.env)", `${FREEZING} on process.env`],
  ["Seal", "", "Object.seal(process.env)", `${FREEZING} on process.env`],
  ["PreventExtensions", "", "Object.preventExtensions(process.env)", `${FREEZING} on process.env`],
  ["GetterOnProcess", "", 'Object.defineProperty(process, "mine", { get: () => "x" })', "Object.defineProperty() without configurable: true on process"],
  ["PrototypeOfProcess", "", 'Object.setPrototypeOf(process, { mine: "x" })', "Object.setPrototypeOf() on process"],
  ["FreezeProcess", "", "Object.freeze(process)", `${FREEZING} on process`],
  ["AfterReplacing", 'process.env = { ...process.env, SET: "1" };', 'process.env.K = "x"; Object.freeze(process.env)', `${FREEZING} on process.env`],
  ["ChangeableGetter", "", 'Object.defineProperty(process.env, "K", { get: () => "x", configurable: true })', null],
  ["Assignment", "", 'process.env.K = "x"; process.env.OLD = "y"; delete process.env.OLD; process.mine = 1', null],
  ["Replacement", "", 'process.env.OLD = "y"; process.env = { K: "z" }', "process.env ="],
  ["ReplacementOfProcess", "", 'process.env.OLD = "y"; process = { env: { K: "z" } }', "process ="],
  ["FixedWhileLoading", 'Object.defineProperty(process.env, "K", { value: "k", writable: true });', 'process.env.K = "x"', null],
  ["MadeReadOnly", 'Object.defineProperty(process.env, "K", { value: "k", writable: true });', 'Object.defineProperty(process.env, "K", { value: "x", writable: false })', "Object.defineProperty() without configurable: true on process.env"],
];
/** pkg/js brings the first two. The others are here because a later host may. */
const HOST = `
  globalThis.process = { env: Object.freeze({ NODE_ENV: "production", GIVEN: "by the host" }), platform: "host", argv: ["host"], cwd() {} };
  globalThis.FontFace = class { load() { return Promise.resolve(this); } };
  Object.defineProperty(globalThis, "document", { get: () => ({ title: "of the host", fonts: new Set() }), configurable: true });
  ""`;
for (const [name, loading, change, refused] of STAYS) for (const [host, before] of [["a bare engine", '""'], ["an engine with a process", HOST]] as const) {
  test(`what a frame does to process does not stay: ${name}, in ${host}`, async () => {
    const project = await scriptOf(`${FONT_PROJECT(`Changes: () => {
      const f = useCurrentFrame();
      const [text, set] = useState("");
      useEffect(() => { set(JSON.stringify(${LOOKS})); if (f === 0) { try { ${change}; } catch {} } }, [f]);
      return h("p", null, text);
    }`)}\nprocess.env.OLD = "old"; ${loading}`);
    const quickjs = await quickJsRealm();
    try {
      for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
        const fresh = bareRealm();
        fresh.run(before);
        realm.run(before);
        const alone = await viewer(await load(fresh, project))("Changes", 1);
        assert.deepEqual(alone.diagnostics, []);
        const show = viewer(await load(realm, project));
        for (const at of [0, 1, 0, 1]) {
          const seen = await show("Changes", at);
          assert.deepEqual((seen.diagnostics as Diagnostic[]).map(({ code, feature }) => [code, feature]), at === 0 && refused !== null ? [["BV3007", refused]] : [], `${engine}, frame ${at}`);
          assert.deepEqual(seen.tree, alone.tree, `${engine}, frame ${at}`);
        }
      }
    } finally {
      quickjs.dispose();
    }
  });
}

/** What a project may do to process and process.env while it loads, and what is refused if a frame does it. The first six change nothing. */
const DETOURS: Record<string, [code: string, refused: string | null]> = {
  itself: ["process.env = process.env", null],
  "by a name": ["const e = process.env; process.env = e", null],
  "or an empty one": ["process.env = process.env || {}", null],
  "process itself": ["process = process", null],
  "Object.assign on process": ["Object.assign(process, { env: process.env })", null],
  "Object.assign on env": ["Object.assign(process.env, process.env)", null],
  "a new process": ["globalThis.process = { ...process }", "process ="],
  "a new process with a new env, twice": ["for (let i = 0; i < 2; i++) globalThis.process = { ...process, env: { ...process.env } }", "process ="],
  "a frozen env": ['globalThis.process = { env: Object.freeze({ OLD: "old" }) }', "process ="],
  "inside another object": ['process.env = { OLD: "outer", inner: process.env }', "process.env ="],
  "as a prototype": ["process.env = Object.create(process.env)", "process.env ="],
  "a Proxy of the project": ["process.env = new Proxy({ ...process.env }, {})", "process.env ="],
  "process in a Proxy of the project": ["process = new Proxy(process, {})", "process ="],
};
for (const [name, [detour, refused]] of Object.entries(DETOURS)) for (const place of ["while loading", "in a frame"]) {
  test(`${name}, ${place}: a frame is the same as alone`, async () => {
    const project = await scriptOf(`${FONT_PROJECT(`Changes: () => {
      const f = useCurrentFrame();
      const [text, set] = useState("");
      useEffect(() => {
        const look = () => JSON.stringify([process.env, process.env.OLD, process.mine ?? null]);
        const before = look();
        if (f !== 1) {
          ${place === "in a frame" ? `try { ${detour}; } catch {}` : ""}
          for (const env of [process.env, process.env.inner ?? {}]) try { env.K = "new " + f; env.OLD = "changed"; delete env.GONE; } catch {}
          process.mine = f;
        }
        set(before + look());
      }, [f]);
      return h("p", other, text);
    }`)}\nprocess.env.OLD = "old"; process.env.GONE = "still here"; ${place === "while loading" ? detour : ""};`);
    const alone = new Map<number, Seen>();
    for (const at of [0, 1, 2]) alone.set(at, await viewer(await load(bareRealm(), project))("Changes", at));
    assert.match(JSON.stringify(alone.get(2)!.tree), /2\]"/);
    const quickjs = await quickJsRealm();
    try {
      for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
        const show = viewer(await load(realm, project));
        for (const at of [0, 1, 0, 2, 1]) {
          const seen = await show("Changes", at);
          assert.deepEqual((seen.diagnostics as Diagnostic[]).map(({ code, feature }) => `${code} ${feature}`), place === "in a frame" && refused && at !== 1 ? [`BV3007 ${refused}`] : [], `${engine}, frame ${at}`);
          assert.deepEqual(seen, alone.get(at), `${engine}, frame ${at}`);
        }
      }
    } finally {
      quickjs.dispose();
    }
  });
}

for (const place of ["while loading", "while loading and frozen", "in a frame"]) test(`the project's own objects stay as they are if one becomes process, ${place}`, async () => {
  const assign = "globalThis.process = myProc";
  const project = await scriptOf(`${FONT_PROJECT(`Looks: () => {
    const f = useCurrentFrame();
    const [text, set] = useState("");
    useEffect(() => { ${place === "in a frame" ? `if (f === 0) try { ${assign}; } catch {}` : ""}; process.env.K = "x"; set([myProc.env === myEnv, Object.isFrozen(process), "K" in process.env, "K" in myEnv].join()); }, [f]);
    return h("p", other, text);
  }`)}
    const myEnv = {};
    const myProc = { env: myEnv };
    ${place === "in a frame" ? "" : `${place.endsWith("frozen") ? "Object.freeze(myProc);" : ""} ${assign};`}`);
  const quickjs = await quickJsRealm();
  try {
    for (const realm of [bareRealm(), quickjs]) {
      const show = viewer(await load(realm, project));
      for (const at of [0, 1, 0]) {
        const { tree, diagnostics } = await show("Looks", at);
        // What a frame writes to process.env goes to the object of the project, if that is the one behind it, until the frame ends.
        assert.ok(JSON.stringify(tree).includes(`true,${place.endsWith("frozen")},true,${place !== "in a frame"}`), JSON.stringify(tree));
        assert.deepEqual((diagnostics as Diagnostic[]).map(({ feature }) => feature), place === "in a frame" && at === 0 ? ["process ="] : []);
      }
      assert.deepEqual((await show("Looks", 1)).status, "frame");
    }
  } finally {
    quickjs.dispose();
  }
});

test("process can only be replaced by an assignment", async () => {
  const attempts = `[() => Object.defineProperty(globalThis, "process", { value: { env: { K: "x" } } }), () => Object.defineProperty(globalThis, "process", { get: () => 1 }), () => { "use strict"; delete globalThis.process; }].map((run) => { try { run(); return "silent"; } catch (error) { return error.name; } })`;
  const project = await scriptOf(`${FONT_PROJECT(`Looks: () => {
    const [text, set] = useState("");
    useEffect(() => { set([...first, ...${attempts}, process === ours, process.env.K].join()); process.env.K = "written"; }, []);
    return h("p", other, text);
  }`)}\nconst ours = process;\nconst first = ${attempts};`);
  const quickjs = await quickJsRealm();
  try {
    for (const realm of [bareRealm(), quickjs]) {
      const show = viewer(await load(realm, project));
      // It is still the one that forgets what a frame writes.
      for (const at of [0, 1, 0]) assert.ok(JSON.stringify((await show("Looks", at)).tree).includes(`"${Array(6).fill("TypeError").join()},true,"`));
    }
  } finally {
    quickjs.dispose();
  }
});

test("code of the project that runs while a frame is undone cannot change anything without a word", async () => {
  // Every write to process.env goes through the Proxy, also the one that takes back what the frame wrote.
  for (const [name, code] of Object.entries({
    write: 'process.mine = "stays"',
    "write and catch the error": 'try { process.mine = "stays"; } catch {}',
    freeze: "Object.freeze(process)",
    "random number": "globalThis.number = Math.random()",
    "random number, and catch the error": "try { globalThis.number = Math.random(); } catch {}",
  })) {
    const project = await scriptOf(`${FONT_PROJECT('Writes: () => { const f = useCurrentFrame(); useEffect(() => { if (f === 0) { process.env.K = "x"; late = true; } }, [f]); return h("p", other, String(process.mine)); }')}
      let late = false;
      const act = () => { if (late) { late = false; ${code}; } };
      process.env = new Proxy({}, {
        defineProperty: (target, part, property) => (act(), Reflect.defineProperty(target, part, property)),
        deleteProperty: (target, part) => (act(), Reflect.deleteProperty(target, part)),
      });`);
    const quickjs = await quickJsRealm();
    try {
      for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
        const host = await load(realm, project);
        for (const frame of [0, 1, 0, 1]) await assert.rejects(ask(host, { kind: "frame", composition: "Writes", props: "{}", frame }), /a change to process\.mine while a frame is undone|Undoing what a frame did ran code of the project|Math\.random\(\): the value differs|Object\.freeze\(\).*on process: a frame cannot/, `${engine}: ${name}, frame ${frame}`);
        assert.equal(realm.run('String(process.mine) + ("number" in globalThis) + Object.isFrozen(process)'), "undefinedfalsefalse", `${engine}: ${name}`);
      }
    } finally {
      quickjs.dispose();
    }
  }
});

test("what the host brings is kept if it is a value, and replaced if a frame could change it", async () => {
  const project = await scriptOf(FONT_PROJECT(`Looks: () => {
    const f = useCurrentFrame();
    const [text, set] = useState("");
    useEffect(() => {
      set([process.env.GIVEN, process.env.NODE_ENV, process.platform, process.env.NEW, process.argv, process.cwd].join());
      process.env.GIVEN = "changed"; process.env.NEW = f; process.platform = "changed";
      if (f === 0) document.fonts.add(new FontFace("My Font", "url(/my.ttf)"));
      if (f === 2) try { document.title; } catch {}
    }, [f]);
    return h("p", other, text);
  }`));
  const quickjs = await quickJsRealm();
  try {
    for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
      realm.run(HOST);
      const show = viewer(await load(realm, project));
      for (const at of [0, 1, 0, 2, 1]) {
        const { tree, fonts, diagnostics } = await show("Looks", at);
        assert.match(JSON.stringify(tree), /"by the host,production,host,,,"/, `${engine}, frame ${at}`);
        assert.deepEqual([fonts, (diagnostics as Diagnostic[]).map(({ feature }) => feature)], [at === 0 ? ["/my.ttf"] : [], at === 2 ? ["document.title"] : []], `${engine}, frame ${at}`);
      }
    }
  } finally {
    quickjs.dispose();
  }
});

test("a host may have a process or an env that is null, and a getter for env is read once", async () => {
  const project = await scriptOf(FONT_PROJECT('Env: () => h("p", other, JSON.stringify([process.env, process.platform ?? null]))'));
  for (const [host, expected] of [
    ["null", '[{},null]'],
    ['{ env: null, platform: "host" }', '[{},"host"]'],
    ['{ platform: "host", get env() { globalThis.reads = (globalThis.reads ?? 0) + 1; return { READ: String(reads) }; } }', '[{"READ":"1"},"host"]'],
  ]) {
    const realm = bareRealm();
    realm.run(`globalThis.process = ${host}; ""`);
    const { tree, diagnostics } = await viewer(await load(realm, project))("Env", 0);
    assert.deepEqual([diagnostics, (tree as { children: { text: string }[] }[])[0]!.children[0]!.text], [[], expected], host);
    if (host!.includes("get env")) assert.equal(realm.run("reads"), "1");
  }
});

test("console has the usual methods, and those of the host go on working", async () => {
  const names = ["log", "info", "debug", "warn", "error", "trace", "assert", "dir", "table", "group", "groupCollapsed", "groupEnd", "count", "countReset", "time", "timeLog", "timeEnd", "clear", "dirxml"];
  const project = await scriptOf(FONT_PROJECT(`Says: () => {
    const f = useCurrentFrame();
    return h("p", other, "returned: " + ${JSON.stringify(names)}.map((name) => typeof console[name]("a", f)).join());
  }`));
  const opened: Awaited<ReturnType<typeof quickJsRealm>>[] = [];
  const quickjs = async () => (opened.push(await quickJsRealm()), opened.at(-1)!);
  try {
    for (const [engine, open] of [["V8", bareRealm], ["QuickJS", quickjs]] as const) {
      // Without a console, and with one whose methods need their object, are not its own, and return something.
      for (const [has, before] of [["", "delete globalThis.console"], ["log,time,dir", "globalThis.said = []; globalThis.console = new (class { #to = said; log(...values) { this.#to.push(values.join()); return 1; } time() { return 2; } dir() { throw new Error('full'); } })()"]] as const) {
        const realm = await open();
        realm.run(`${before}; ""`);
        const { tree, diagnostics } = await viewer(await load(realm, project))("Says", 3);
        assert.ok(JSON.stringify(tree).includes(`returned: ${names.map(() => "undefined").join()}"`), `${engine}, host has ${has || "none"}`);
        assert.deepEqual(diagnostics, []);
        if (has) assert.match(realm.run("said.join(';')"), /^a,3(;a,3)*$/, engine);
      }
    }
  } finally {
    for (const one of opened) one.dispose();
  }
});

test("the objects of the page cannot get another prototype or be frozen", async () => {
  for (const object of ["document", "document.fonts", "crypto", "Intl"]) {
    const change = (what: string) => `(() => { try { ${what}; } catch {} })()`;
    const project = FONT_PROJECT(`Changes: () => { useEffect(() => { ${change(`Object.setPrototypeOf(${object}, { title: "x" })`)}; ${change(`Object.freeze(${object})`)}; }, []); return null; }`);
    assert.deepEqual(await codesOf(project, "Changes", [0, 1]), [0, 1].map(() => [`BV3007 Object.setPrototypeOf() on ${object}`, `BV3007 ${FREEZING} on ${object}`]), object);
  }
});

test("a font that could not be read in one composition is an error in another one that could use it", async () => {
  // Alone, Other asks for the font itself. After Bad, the loader remembers that it has run.
  const loaders = {
    beforeLoading: 'let loaded = false; const load = async () => { if (loaded) return; loaded = true; const font = new FontFace("Bad", "url(/bad.ttf)"); try { await font.load(); document.fonts.add(font); } catch {} };',
    addingAnyway: 'let loaded = false; const load = async () => { if (loaded) return; loaded = true; const font = new FontFace("Bad", "url(/bad.ttf)"); await font.load().catch(() => {}); document.fonts.add(font); };',
    withoutWaiting: 'let loaded = false; const load = async () => { if (loaded) return; loaded = true; document.fonts.add(new FontFace("Bad", "url(/bad.ttf)")); };',
  };
  for (const [name, loader] of Object.entries(loaders)) {
    const scene = '() => [h(Loader, { key: 1, load }), h("p", { key: 2, style: { fontFamily: "Bad" } }, "text")]';
    const project = await scriptOf(`${FONT_PROJECT(`Bad: ${scene}, Other: ${scene}, Unrelated: () => h("p", other, "text")`)}\n${loader}`);
    const quickjs = await quickJsRealm();
    try {
      for (const realm of [bareRealm(), quickjs]) {
        const alone = (await viewer(await load(bareRealm(), project))("Other", 2)).diagnostics as Diagnostic[];
        assert.deepEqual(alone.map(({ code }) => code), ["BV4002"], name);
        const show = viewer(await load(realm, project));
        assert.deepEqual(((await show("Bad", 3)).diagnostics as Diagnostic[]).map(({ code }) => code), ["BV4002"], name);
        const after = (await show("Other", 2)).diagnostics as Diagnostic[];
        assert.deepEqual(after.map(({ code, severity }) => [code, severity]), [["BV4003", "error"]], name);
        assert.match(after[0]!.message, /could not be read in frame 3 of composition "Bad"/);
        assert.match(after[0]!.fix, /^Check that the file is in public\/.*at the top of a module/);
        assert.deepEqual((await show("Unrelated", 0)).diagnostics, [], name);
      }
    } finally {
      quickjs.dispose();
    }
  }
});

test("a font that fails in one frame and loads in a later one is only missing after that if it was added", async () => {
  const project = await scriptOf(FONT_PROJECT(`
    Adds: () => { useEffect(() => { document.fonts.add(new FontFace("Bad", "url(/bad.ttf)")); }, []); return null; },
    Asks: () => { useEffect(() => { new FontFace("Bad", "url(/bad.ttf)").load().catch(() => {}); }, []); return null; },
    Use: () => h("p", { style: { fontFamily: "Bad" } }, "text")`));
  for (const [scene, expected] of [["Adds", [/^.*a component added this font in frame 2 of composition "Adds" but not in this frame/]], ["Asks", []]] as const) {
    let answer: string | null = "no such file";
    const show = viewer(await load(bareRealm(), project), () => answer);
    const messages = async (name: string, at: number) => ((await show(name, at)).diagnostics as Diagnostic[]).map(({ code, message, fix }) => `${message} ${code} ${fix}`);
    assert.match((await messages(scene, 1)).join(), /BV4002/, scene);
    answer = null;
    assert.deepEqual(await messages(scene, 2), [], scene);
    const after = await messages("Use", 0);
    assert.equal(after.length, expected.length, `${scene}: ${after}`);
    expected.forEach((text, i) => assert.match(after[i]!, text));
    assert.doesNotMatch(after.join(), /could not be read|Check that the file/, scene);
  }
});

test("a font that one composition added is not reported as added in another one that only loaded it", async () => {
  const project = await scriptOf(FONT_PROJECT(`
    A: () => { useEffect(() => { document.fonts.add(new FontFace("Bad", "url(/bad.ttf)")); }, []); return null; },
    B: () => { useEffect(() => { new FontFace("Bad", "url(/bad.ttf)").load().catch(() => {}); }, []); return null; },
    Use: () => h("p", { style: { fontFamily: "Bad" } }, "text")`));
  let answer: string | null = "no such file";
  const show = viewer(await load(bareRealm(), project), () => answer);
  await show("A", 1);
  answer = null;
  await show("B", 2);
  const after = (await show("Use", 0)).diagnostics as Diagnostic[];
  assert.deepEqual(after.map(({ code }) => code), ["BV4003"]);
  assert.match(after[0]!.message, /a component added this font in frame 1 of composition "A" but not in this frame/);
});

test("the message names the frame in which the font could not be read, not a later one that stopped before the answer", async () => {
  const project = await scriptOf(`${FONT_PROJECT(`Ask: () => h(Loader, { load: () => face.load().catch(() => {}) }),
    Stop: () => { useEffect(() => { document.fonts.add(face); throw new Error("stopped"); }, []); return null; },
    Use: () => h("p", { style: { fontFamily: "Bad" } }, "text")`)}
    const face = new FontFace("Bad", "url(/bad.ttf)");`);
  const show = viewer(await load(bareRealm(), project));
  await show("Ask", 3);
  assert.match(JSON.stringify((await show("Stop", 2)).diagnostics), /stopped/);
  assert.match(((await show("Use", 1)).diagnostics as Diagnostic[])[0]!.message, /could not be read in frame 3 of composition "Ask"/);
});

test("after a message that is too large to send, nothing is rendered any more", async () => {
  const project = await scriptOf(FONT_PROJECT('Large: () => h("p", other, "x".repeat(useCurrentFrame() === 1 ? 64 * 1024 * 1024 : 1))'));
  const host = await load(bareRealm(), project);
  const show = (frame: number) => ask(host, { kind: "frame", composition: "Large", props: "{}", frame });
  await show(0);
  assert.match(JSON.stringify(await show(1)), /"BV9001"/);
  for (const frame of [0, 1, 0]) await assert.rejects(show(frame), /A message was too large to send/);
});

test("after a change that cannot be undone, nothing is rendered any more", async () => {
  // The project keeps the object behind process.env and changes it there, which goes around every check.
  const project = await scriptOf(`// @ts-nocheck
    import { createElement as h, useEffect, useState } from "react";
    import { Composition, delayRender, registerRoot, useCurrentFrame } from "remotion";
    const raw = { a: 1 };
    process.env = raw;
    globalThis.rendered = 0;
    const Scene = () => {
      const f = useCurrentFrame();
      globalThis.rendered++;
      useEffect(() => {
        if (f === 0) { process.env.b = 2; Object.defineProperty(raw, "b", { configurable: false }); }
        if (f === 2) { delayRender("late"); new FontFace("Late", "url(/late.ttf)").load(); }
      }, [f]);
      return h("p", null, String(process.env.b));
    };
    registerRoot(() => { globalThis.rendered++; return h(Composition, { id: "A", component: Scene, width: 6, height: 4, fps: 30, durationInFrames: 9 }); });
  `);
  const quickjs = await quickJsRealm();
  try {
    for (const [engine, realm] of [["V8", bareRealm()], ["QuickJS", quickjs]] as const) {
      const host = await load(realm, project);
      const failure = /What a frame did to process\.env\.b cannot be undone/;
      const rendered = () => realm.run("rendered");
      await assert.rejects(ask(host, { kind: "frame", composition: "A", props: "{}", frame: 0 }), failure, engine);
      const before = rendered();
      assert.notEqual(before, "0");
      for (const frame of [1, 2, 3, 2, 1]) {
        await assert.rejects(ask(host, { kind: "frame", composition: "A", props: "{}", frame }), failure, `${engine}, frame ${frame}`);
        // Also a host that goes on after start() has thrown.
        await host.runJobs();
        assert.throws(() => host.engine.poll(), failure, engine);
      }
      await assert.rejects(ask(host, { kind: "list" }), failure, engine);
      assert.throws(() => host.engine.settleFont(1, null), failure, engine);
      assert.throws(() => realm.run("bloodVideo.fireLoadTimer()"), failure, engine);
      assert.equal(rendered(), before, `${engine}: no component runs again`);
    }
  } finally {
    quickjs.dispose();
  }
});

test("a list gives the same warnings each time", async () => {
  const project = await scriptOf(`// @ts-nocheck
    import { createElement as h, useEffect } from "react";
    import { Composition, registerRoot } from "remotion";
    const Root = () => { useEffect(() => void setTimeout(() => {}, 9), []); return h(Composition, { id: "A", component: () => null, width: 6, height: 4, fps: 30, durationInFrames: 9 }); };
    registerRoot(Root);
  `);
  const quickjs = await quickJsRealm();
  try {
    for (const realm of [bareRealm(), quickjs]) {
      const host = await load(realm, project);
      const lists = [];
      for (let i = 0; i < 3; i++) lists.push(await ask(host, { kind: "list" }));
      assert.deepEqual(lists[0]!.diagnostics.map(({ code }) => code), ["BV3014"]);
      assert.deepEqual(lists.slice(1), [lists[0], lists[0]]);
    }
  } finally {
    quickjs.dispose();
  }
});
