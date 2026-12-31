// element.animate(), Animation and KeyframeEffect, by themselves and as `motion` uses them, against Chrome. The recording says how it was made.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { before, test } from "node:test";
import { bareRealm, bundled, load } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";
import { matrixOf } from "./matrix.ts";

/** transform, opacity, filter, clip-path and the text. */
type Look = [string, number, string, string, string];
interface Recorded {
  scenes: Record<string, Look[]>;
  withItsOwnClock: { BeforeFrame: string; NextFrame: number[] };
  easings: Record<string, number[]>;
}
const { scenes, withItsOwnClock, easings } = JSON.parse(readFileSync(join(import.meta.dirname, "observed-animations.json"), "utf8")) as Recorded;
const VIDEO = `globalThis.bloodVideo = { time: "video", styles: "" };\n`;
const textOf = (node: ReplayedNode): string => ("text" in node ? (node.text ?? "") : (node.children ?? []).map(textOf).join(""));
function lookOf([node]: ReplayedNode[]): Look {
  const style = new Map(node!.style);
  return [style.get("transform") ?? "none", Number(style.get("opacity") ?? 1), style.get("filter") ?? "none", style.get("clip-path") ?? "none", textOf(node!)];
}
async function framesOf(script: string, composition: string, count: number, only: (frame: number) => boolean = () => true) {
  const host = await load(bareRealm(), script);
  const replayer = new Replayer();
  const all: Look[] = [];
  const errors: string[] = [];
  for (let frame = 0; frame < count; frame++) {
    if (!only(frame)) continue;
    const answer = await ask(host, { kind: "frame", composition, props: "{}", frame });
    errors.push(...answer.diagnostics.filter(({ severity }) => severity === "error").map(({ code, feature, message }) => `${code} ${feature}: ${message}`));
    if (answer.status !== "frame") break;
    all.push(lookOf(replayer.apply(answer.bytes).tree()));
  }
  return { all, errors: [...new Set(errors)] };
}

let script = "";
before(async () => {
  script = VIDEO + (await bundled(join(import.meta.dirname, "fixtures/animations/src/index.tsx")));
});
const numbersOf = (text: string) => (text.match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number);
/** The largest distance of two lists. */
const apart = (a: number[], b: number[]) => (a.length === b.length ? Math.max(0, ...a.map((one, i) => Math.abs(one - b[i]!))) : Infinity);

test("an animation is in each frame where Chrome has it", async () => {
  const far = { transform: 0, opacity: 0, others: 0 };
  for (const [scene, theirs] of Object.entries(scenes)) {
    const { all, errors } = await framesOf(script, scene, theirs.length);
    assert.deepEqual(errors, [], scene);
    for (const [frame, [transform, opacity, filter, clip, text]] of theirs.entries()) {
      const ours = all[frame]!;
      const found = { transform: apart(matrixOf(ours[0], 40), matrixOf(transform)), opacity: Math.abs(ours[1] - opacity), others: Math.max(...[[ours[2], filter], [ours[3], clip]].map(([a, b]) => apart(numbersOf(a!), numbersOf(b!)))) };
      // Chrome draws some microseconds after the time of the frame. The fastest spring here makes the most of that: 0.017 px.
      assert.ok(found.transform <= 0.02 && found.opacity <= 0.0003 && found.others <= 0.004, `${scene}, frame ${frame}: ${JSON.stringify(ours)} and not ${JSON.stringify(theirs[frame])}`);
      assert.equal(ours[4], text, `${scene}, frame ${frame}`);
      for (const key of ["transform", "opacity", "others"] as const) far[key] = Math.max(far[key], found[key]);
    }
  }
  assert.ok(far.transform > 0, "nothing was compared");
});

/** Scenes with `h`, the hooks and `f`, the frame. */
async function written(code: string): Promise<string> {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
      import { createElement as h, useEffect, useRef } from "react";
      import { Composition, registerRoot, useCurrentFrame } from "remotion";
      const scenes = {${code}};
      registerRoot(() => Object.entries(scenes).map(([id, component]) => h(Composition, { key: id, id, component, width: 6, height: 4, fps: 30, durationInFrames: 30 })));
    `);
    return VIDEO + (await bundled(join(folder, "index.ts")));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("linear() has its stops where Chrome has them", async () => {
  const names = Object.keys(easings);
  // Each one takes 20 frames.
  const project = await written(names.map((easing, i) => `"Ease-${i}": () => { const ref = useRef(null); useEffect(() => void ref.current.animate({ opacity: [0, 1] }, { duration: 20000 / 30, fill: "both", easing: ${JSON.stringify(easing)} }), []); return h("p", { ref }); }`).join(","));
  for (const [i, easing] of names.entries()) {
    const { all, errors } = await framesOf(project, `Ease-${i}`, 21);
    assert.deepEqual(errors, [], easing);
    for (const [at, frame] of [0, 2, 4, 7, 10, 13, 16, 19, 20].entries()) assert.ok(Math.abs(all[frame]![1] - easings[easing]![at]!) < 0.000002, `${easing}, frame ${frame}: ${all[frame]![1]} and not ${easings[easing]![at]}`);
  }
});

test("an animation says how far it is at the frame that is rendered, and the check of listeners renders again only after the picture", async () => {
  const project = await written(`
    // As a new goal in every frame. In a page that changes the frame in an animation frame, each one is 1000 / 30 ms old then.
    Ages: () => { const f = useCurrentFrame(); const ref = useRef(null); const last = useRef(null); useEffect(() => { ref.current.textContent = String(last.current && Math.round(last.current.currentTime * 100) / 100); last.current = ref.current.animate({ opacity: [0, 1] }, 900); }, [f]); return h("p", { ref }); },
    Renders: () => { const ref = useRef(null); const count = useRef(0); count.current++; useEffect(() => { addEventListener("resize", () => {}); requestAnimationFrame(() => void (ref.current.textContent = "rendered " + count.current)); }, []); return h("p", { ref }); },
  `);
  const ages = await framesOf(project, "Ages", 4);
  assert.deepEqual([ages.errors, ages.all.map((look) => look[4])], [[], ["null", "33.33", "33.33", "33.33"]]);
  const renders = await framesOf(project, "Renders", 1);
  assert.deepEqual([renders.errors, renders.all[0]![4]], [[], "rendered 1"]);
});

// Recorded in Chrome 161.0.8219.4 with its own clock, on Linux arm64: in 20 of 20 pages, a callback that was asked for in onfinish or in a
// promise job of it had the time of the event. In 20 of 20 pages, motion 12.23.24 showed no start of an animation after its end.
test("what the end of an animation asks for with requestAnimationFrame() still comes in the same animation frame", async () => {
  const project = await written(`
    Ends: () => { const ref = useRef(null); useEffect(() => { const said = []; const say = (what) => { said.push(what + Math.round(performance.now())); ref.current.textContent = said.join(" "); };
      const one = ref.current.animate({ opacity: [0, 1] }, 100);
      one.onfinish = () => { say("event"); requestAnimationFrame(() => { say("asked"); requestAnimationFrame(() => say("next")); }); Promise.resolve().then(() => requestAnimationFrame(() => say("job"))); };
      setTimeout(() => requestAnimationFrame(() => say("before")), 90); }, []); return h("p", { ref, style: { opacity: 0.5 } }); },
  `);
  const { all, errors } = await framesOf(project, "Ends", 5);
  assert.deepEqual([errors, all[3]![4], all[4]![4]], [[], "event100 before100 asked100 job100", "event100 before100 asked100 job100 next117"]);
});

test("an element says its tabIndex, and a part of .style that is no style is kept and not drawn", async () => {
  const project = await written(`
    Tab: () => { const refs = useRef([]); const text = useRef(null);
      useEffect(() => void (text.current.textContent = refs.current.map((element) => element.tabIndex).join(" ")), []);
      const parts = [["p"], ["button"], ["a"], ["input"], ["svg"], ["p", { tabIndex: 0 }], ["button", { tabIndex: -1 }], ["p", { tabIndex: "x" }]];
      return h("main", null, h("p", { ref: text }), ...parts.map(([tag, more], i) => h(tag, { key: i, ...more, ref: (element) => { if (element) refs.current[i] = element; } }))); },
    Other: () => { const ref = useRef(null); useEffect(() => { const { style } = ref.current; const before = "viewBox" in style; style.viewBox = "0 0 1 1"; style.color = "red"; ref.current.textContent = [before, "viewBox" in style, style.viewBox].join(" "); }, []); return h("p", { ref }); },
  `);
  const nodesOf = async (composition: string) => {
    const answer = await ask(await load(bareRealm(), project), { kind: "frame", composition, props: "{}", frame: 0 });
    assert.ok(answer.status === "frame" && answer.diagnostics.every(({ severity }) => severity !== "error"), JSON.stringify(answer.diagnostics));
    return new Replayer().apply(answer.bytes).tree();
  };
  // The first five as Chrome 161.0.8219.4 says them (an <svg> like its <rect>), the others from the attribute.
  assert.equal(textOf((await nodesOf("Tab"))[0]!), "-1 0 0 0 -1 0 -1 -1");
  const [other] = await nodesOf("Other");
  assert.deepEqual([other!.style, textOf(other!)], [[["color", "red"]], "false true 0 0 1 1"]);
});

test("between two frames of the video it is as in a page with its own clock", async () => {
  const { all } = await framesOf(script, "BeforeFrame", 8);
  assert.equal(all.at(-1)![4], withItsOwnClock.BeforeFrame);
  const { all: next } = await framesOf(script, "NextFrame", 7);
  for (const [i, opacity] of withItsOwnClock.NextFrame.entries()) assert.ok(Math.abs(next[4 + i]![1] - opacity) < 0.0001, `frame ${4 + i}: ${next[4 + i]![1]}`);
});

test("a frame is the same if those before it were not asked for", async () => {
  for (const scene of ["NewGoals", "Rounds", "TwoOfOne", "Order", "Late"]) {
    const { all } = await framesOf(script, scene, 24);
    const { all: some } = await framesOf(script, scene, 24, (frame) => frame === 7 || frame === 20);
    assert.deepEqual(some, [all[7], all[20]], scene);
  }
});

test("what cannot be animated here is an error with its name", async () => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  const cases: [code: string, said: string][] = [
    [`e.animate({ width: ["1px", "2px"] }, 100)`, "BV3007 width in animate(): only opacity, transform, filter, clip-path are supported in it"],
    [`e.animate({ backgroundColor: ["red", "blue"] }, 100)`, "BV3007 backgroundColor in animate(): only"],
    [`e.animate([{ opacity: 0 }, { opacity: 1 }], 100)`, "BV3007 animate() with a list of keyframes"],
    [`e.animate({ opacity: 1 }, 100)`, "BV3007 opacity in animate(): it needs a value at the start and one at the end"],
    [`e.animate({ opacity: [0, 1], offset: [0, 0.5] }, 100)`, "BV3007 opacity in animate(): it needs a value at the start and one at the end"],
    [`e.animate({ opacity: [0, 1], offset: [0.5, 0] }, 100)`, "BV3007 offset: 0.5,0: "],
    [`e.animate({ transform: ["none", "scale(2)"] }, 100)`, "BV3007 transform from none to scale(2) in animate(): only values with the same functions"],
    [`e.animate({ transform: ["translateX(0px)", "translateX(10%)"] }, 100)`, "BV3007 transform from translateX(0px) to translateX(10%) in animate()"],
    [`e.animate({ transform: ["rotate(0deg) scale(1)", "scale(2) rotate(9deg)"] }, 100)`, "BV3007 transform from rotate(0deg) scale(1)"],
    [`e.animate({ transform: ["matrix(1,0,0,1,0,0)", "matrix(2,0,0,2,0,0)"] }, 100)`, "BV3007 transform from matrix(1,0,0,1,0,0)"],
    [`e.animate({ filter: ["drop-shadow(0px 0px 1px #000000)", "drop-shadow(0px 0px 1px #111111)"] }, 100)`, "BV3007 filter from drop-shadow"],
    [`e.animate({ opacity: [0, 1] }, { duration: 100, easing: "steps(2)" })`, "BV3007 the easing steps(2)"],
    [`e.animate({ opacity: [0, 1] }, { duration: 100, easing: "linear(0, 0.2 40% 50% 60%, 1)" })`, "BV3007 the easing linear(0, 0.2 40% 50% 60%, 1)"],
    [`e.animate({ opacity: [0, 1] }, { duration: 100, easing: "linear(0, 40%, 1)" })`, "BV3007 the easing linear(0, 40%, 1)"],
    [`e.animate({ opacity: [0, 1] }, { duration: 100, easing: "linear(0.5)" })`, "BV3007 the easing linear(0.5)"],
    [`e.animate({ opacity: [0, 1] }, 100).playbackRate = 2`, "BV3007 playbackRate = 2"],
    [`e.animate({ opacity: [0, 1] }, { duration: 100, composite: "add" })`, "BV3007 composite in animate()"],
    [`e.animate({ opacity: [0, 1] }, { duration: 100, iterationStart: 0.5 })`, "BV3007 iterationStart in animate()"],
    [`e.animate({ opacity: [0, 1] }, { duration: 100, pseudoElement: "::before" })`, "BV3007 pseudoElement in animate()"],
    [`e.animate({ opacity: [0, 1] }, { duration: 100, timeline: {} })`, "BV3007 the timeline of an animation"],
    [`e.animate({ opacity: [0, 1] }, { duration: -1 })`, "BV3001 component: it threw an error: TypeError: duration is not valid: -1"],
    [`e.animate({ opacity: [0, 1] }, 100).pause()`, "BV3007 Animation.pause()"],
    [`e.animate({ opacity: [0, 1] }, 100).finished.then(() => {})`, "BV3007 Animation.finished"],
    [`e.animate({ opacity: [0, 1] }, 100).effect.getTiming()`, "BV3007 KeyframeEffect.getTiming()"],
    [`e.animate({ opacity: [0, 1] }, 100).currentTime = 5`, "TypeError"],
    [`new Animation(null)`, "BV3007 new Animation() without a KeyframeEffect"],
    [`new KeyframeEffect(null, { opacity: [0, 1] }, 100)`, "BV3007 new KeyframeEffect() without an element"],
  ];
  // Fine, as in a browser: a look at a method, a name that no browser has, and one that is not in the page.
  const fine = [
    // What versions 12 and 14 of `motion` ask for.
    `const a = e.animate({ opacity: [0, 1] }, 100); a.playbackRate = 1; if (a.playbackRate !== 1) throw new Error("another rate")`,
    `const a = new Animation(new KeyframeEffect(e, null, { duration: 300 })); a.startTime = 0; if (a.playState !== "running" || getComputedStyle(e).opacity !== "1") throw new Error(a.playState)`,
    `if (typeof e.animate({ opacity: [0, 1] }, 100).pause !== "function") throw new Error("no pause")`,
    `const a = e.animate({ opacity: [0, 1] }, 100); if (a.tracks !== undefined) throw new Error("tracks"); a.tracks = [1]; if (a.tracks[0] !== 1) throw new Error("not kept")`,
    `document.createElement("div").animate({ opacity: 0 }, { easing: "linear(0, 1)" })`,
    `if (!Object.hasOwn(Element.prototype, "animate") || e.animate !== Element.prototype.animate) throw new Error("animate is not where it is in a browser")`,
    // An animation frame has come at 50 ms, although nobody asked for one.
    `const a = e.animate({ opacity: [0, 1] }, 900); setTimeout(() => { if (Math.round(a.currentTime) !== 50) throw new Error("it is at " + a.currentTime); }, 60)`,
    `const a = e.animate({ opacity: [0.2, 0.7] }, { duration: 100, fill: "both" }); if (getComputedStyle(e).opacity !== "0.2" || e.style.opacity !== "") throw new Error(getComputedStyle(e).opacity + " " + e.style.opacity); a.cancel(); if (getComputedStyle(e).opacity !== "1" || a.playState !== "idle") throw new Error("not cancelled")`,
  ];
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
      import { createElement as h, useEffect, useRef } from "react";
      import { Composition, registerRoot } from "remotion";
      const runs = [${[...cases.map(([code]) => code), ...fine].map((code) => `(e) => { ${code}; }`).join(",\n")}];
      const Scene = (run) => () => { const ref = useRef(null); useEffect(() => run(ref.current), []); return h("p", { ref }); };
      registerRoot(() => runs.map((run, i) => h(Composition, { key: i, id: "Case-" + i, component: Scene(run), width: 6, height: 4, fps: 30, durationInFrames: 9 })));
    `);
    const project = VIDEO + (await bundled(join(folder, "index.ts")));
    for (const [i, [code, said]] of cases.entries()) {
      const { errors } = await framesOf(project, `Case-${i}`, 3);
      assert.ok(errors[0]?.includes(said), `${code}: ${errors.join(" | ")}`);
    }
    for (const [i, code] of fine.entries()) assert.deepEqual((await framesOf(project, `Case-${cases.length + i}`, 3)).errors, [], code);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
