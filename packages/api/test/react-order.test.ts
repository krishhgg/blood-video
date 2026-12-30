// In which order promise jobs, effects, renders, timers and animation frames come, if the time follows the video. The pages are in
// fixtures/react-order.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, Replayer, type ReplayedNode } from "./engine-host.ts";

const script = `globalThis.bloodVideo = { time: "video" }; globalThis.LOG = [];\n${await bundled(join(import.meta.dirname, "fixtures/react-order/src/index.tsx"))}`;

/**
 * Recorded in Chrome 161.0.8219.4 on Linux arm64, in a plain page with createRoot(), where a timer sets the next frame: the same 20 times of 20
 * for the first frame and the two after it. r: render, l: useLayoutEffect, e: useEffect, j and m: promise jobs, t: timers, a: animation
 * frames, c: clean-ups. After the arrow is what the page shows.
 */
const CHROME: Record<string, string> = {
  LayoutJob: "r l j e => x",
  LayoutChain: "r l j1 j2 j3 e => x",
  Microtasks: "r l m1 m2 e me => x",
  TwoEffects: "r e1 e2 j1 j2 => x",
  LayoutSets: "r0 l e r1 j => 1",
  JobSets: "r0 l j e r1 => 1",
  EffectSets: "r0 l e j r1 => 1",
  TwoJobsSet: "r00 l j1 j2 e r11 => 11",
  EffectChain: "r0 l e j1 j2 j3 r1 => 1",
  AllSet: "r000 l e r101 j r111 => 111",
  Timers: "r l j tl e te => x",
  Frames: "r l j e al aj ae => x",
  TimerSets: "r0 l j e t r1 l j e => 1",
  FrameSets: "r0 l j e a r1 l j e => 1",
  TimerReads: "r0 l j e t r1 l j e r1 => late",
  TimerFlushes: "r0 l j e t r1 l e after j => 1",
  Async: "r0 l e j1 j2 j3 r1 => 1",
  JobsApart: "r00 l e j1 j2 r11 => 11",
  EffectAndJobSet: "r00 l e j r11 => 11 in 2",
  EffectReads: "r0 l j e r1 l j e r1 => late",
  TimerAndJobSet: "r00 l j t e r11 => 11",
  Family: "rp rc lc lp jc jp ec ep jec => x",
  Cleans: "r l j e => x",
};
/** After the first frame, the clean-ups come too. */
const LATER: Record<string, string> = { Cleans: "r cl l jcl j ce e jce => x" };
/**
 * Recorded in the same way, 40 times of 40. A timer comes before useEffect() if it has no wait and was set in the render or in useLayoutEffect(),
 * and after it with 1 or 4 ms. It was the same with 2000 more elements. On the clock of the video, a timer with a wait comes after the picture.
 */
const TIMERS: Record<string, string> = {
  "by-effect-0": "l t e => timer",
  "by-effect-1": "l e t => none",
  "by-effect-4": "l e t => none",
  "by-timer-0": "l t e => timer",
  "by-timer-1": "l e t => none",
  "by-timer-4": "l e t => none",
  cleared: "l e => none",
  "effect-0": "l e t => none",
  "effect-1": "l e t => none",
  "effect-4": "l e t => none",
  flush: "l e t => none",
  half: "l t e => t",
  inJob: "l j t e => t",
  interval: "l t e => t",
  "job-0": "l j t e => timer",
  "job-1": "l j e t => none",
  "job-4": "l j e t => none",
  jobOfTimer: "l t j e => j",
  "layout-0": "l t e => timer",
  "layout-1": "l e t => none",
  "layout-4": "l e t => none",
  layoutSets: "l e t => none",
  minus: "l t e => t",
  nested: "l t1 e t2 => t1",
  none: "l t e => t",
  "render-0": "l t e => timer",
  "render-1": "l e t => none",
  "render-4": "l e t => none",
  states: "r00 t e r11 => 11",
  two: "l t1 t2 e => t2",
};

const text = (node: ReplayedNode): string => node.text ?? (node.children ?? []).map(text).join("");
test("promise jobs, effects and renders come in the order of Chrome", async () => {
  for (const newRealm of [bareRealm, quickJsRealm]) {
    for (const scene of Object.keys(CHROME)) {
      const realm = await newRealm();
      const host = await load(realm, script);
      const replayer = new Replayer();
      for (const frame of [0, 1, 2]) {
        const result = await ask(host, { kind: "frame", composition: scene, props: "{}", frame });
        assert.equal(result.status, "frame", scene);
        const shown = replayer.apply((result as { bytes: Uint8Array }).bytes).tree().map(text).join("");
        assert.equal(`${realm.run(`globalThis.LOG.splice(0).join(" ")`)} => ${shown}`, (frame > 0 ? LATER[scene] : undefined) ?? CHROME[scene], `${scene} ${frame}`);
      }
    }
  }
});

test("a timer without a wait comes before useEffect(), and one with a wait after it", async () => {
  for (const [scene, chrome] of Object.entries(TIMERS)) {
    const isLate = /-[14]$/.test(scene);
    const realm = bareRealm();
    const host = await load(realm, script);
    const replayer = new Replayer();
    for (const frame of [0, 1, 2]) {
      const result = await ask(host, { kind: "frame", composition: scene, props: "{}", frame });
      assert.equal(result.status, "frame", scene);
      const shown = replayer.apply((result as { bytes: Uint8Array }).bytes).tree().map(text).join("");
      const log = realm.run(`globalThis.LOG.splice(0).join(" ")`);
      if (frame === 0 && /^(by-timer|flush)/.test(scene)) continue; // Its timer comes only after 8 ms.
      const order = (one: string) => (isLate ? one.replace(/\bt /, "").replace(/ t\b/, "") : one);
      assert.equal(order(`${log} => ${shown}`), order(chrome), `${scene} ${frame}`);
    }
  }
});

test("whatever an effect waits for can let the frame go, whether the time follows the video or not", async () => {
  const scenes = ["Promise", "Async", "Timer", "Effect", "LayoutPromise", "LayoutTimer"].map((name) => `HeldBy${name}`);
  for (const source of [script, script.slice(script.indexOf("\n"))]) {
    for (const scene of [...scenes, "HeldWithoutElement"]) {
      const result = await ask(await load(bareRealm(), source), { kind: "frame", composition: scene, props: "{}", frame: 0 });
      assert.equal(result.status, "frame", `${scene}: ${JSON.stringify(result.diagnostics)}`);
      const shown = new Replayer().apply((result as { bytes: Uint8Array }).bytes).tree().map(text).join("");
      assert.equal(shown, scene === "HeldWithoutElement" ? "" : "done", scene);
    }
  }
});

test("a component that changes its own state without end is still an error", async () => {
  const result = await ask(await load(bareRealm(), script), { kind: "frame", composition: "Endless", props: "{}", frame: 0 });
  assert.equal(result.status, "failed");
  assert.deepEqual(result.diagnostics.map(({ code, message }) => [code, message]), [["BV3013", "it changes its own state without end"]]);
});
