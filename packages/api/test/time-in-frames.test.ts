// A project whose host lets the time follow the video. The clock alone is in video-time.test.ts.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import { ask, type Host, Replayer, type ReplayedNode } from "./engine-host.ts";

const scriptOf = async (body: string): Promise<string> => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
      import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from "react";
      import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";
      ${body}
      registerRoot(() => Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 20000 })));
    `);
    return await bundled(join(folder, "index.ts"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};
const SCENES = await scriptOf(`
  let ticks = 0;
  setInterval(() => ticks++, 100);
  const loadedAt = Date.now();
  const scenes = {
    /** Everything at once. The state grows. */
    Clock: () => {
      const frame = useCurrentFrame();
      const [every, setEvery] = useState(0);
      const [late, setLate] = useState("not yet");
      const [drawn, setDrawn] = useState([0, 0]);
      const [first] = useState(() => Math.random());
      const renders = useRef(0);
      useEffect(() => { const id = setInterval(() => setEvery((n) => n + 1), 100); return () => clearInterval(id); }, []);
      useEffect(() => { const id = setTimeout(setLate, 500, "now"); return () => clearTimeout(id); }, []);
      useEffect(() => {
        let id, calls = 0;
        const loop = (time) => { setDrawn([++calls, time]); id = requestAnimationFrame(loop); };
        id = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(id);
      }, []);
      useEffect(() => { renders.current++; }, [frame]);
      return h("p", null, JSON.stringify({ frame, every, late, drawn, first, before: renders.current, now: performance.now(), date: new Date().toISOString(), loadedAt }));
    },
    Random: () => { useCurrentFrame(); return h("p", null, [Math.random(), Math.random(), crypto.randomUUID()].join(" ")); },
    Counter: () => { const [n, set] = useState(0); useEffect(() => { const id = setInterval(() => set((n) => n + 1), 50); return () => clearInterval(id); }, []); return h("p", null, n); },
    Module: () => h("p", null, useCurrentFrame() + " " + ticks),
    /** A wait takes no time of the video. */
    Holds: () => {
      const [text, setText] = useState("waiting");
      const [handle] = useState(() => delayRender("data"));
      useEffect(() => { setTimeout(() => { setText("at " + performance.now()); continueRender(handle); }, 400); }, []);
      return h("p", null, text);
    },
    Promised: () => { const [n, set] = useState(0); useEffect(() => { (async () => { for (;;) { await new Promise((done) => setTimeout(done, 100)); set((n) => n + 1); } })(); }, []); return h("p", null, n); },
    Throws: () => { useEffect(() => { setTimeout(() => { throw new Error("from a timer"); }, 100); }, []); return h("p", null, useCurrentFrame()); },
    Endless: () => { useEffect(() => { let on = Promise.resolve(); const again = () => { for (let i = 0; i < 3000; i++) setTimeout(() => {}, 0); setTimeout(again, 0); }; again(); }, []); return h("p", null, "x"); },
    Plain: () => h("p", null, useCurrentFrame()),
  };
`);

const FOLLOWS = `globalThis.bloodVideo = { time: "video" };\n`;
async function engines(t: TestContext) {
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  return [["V8", bareRealm()], ["QuickJS", quickjs]] as const;
}
const open = async (script = SCENES, realm = bareRealm()): Promise<Host> => load(realm, FOLLOWS + script);
const textOf = (node: ReplayedNode): string => (node.text ?? "") + (node.children ?? []).map(textOf).join("");
/** Shows frames of one runtime. A picture is its whole tree, and not the changes. */
function viewer(host: Host) {
  const replayer = new Replayer();
  return async (composition: string, frame: number) => {
    const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
    const tree = result.status === "frame" ? replayer.apply(result.bytes).tree() : null;
    return { status: result.status, tree, text: tree && tree.map(textOf).join(""), diagnostics: "diagnostics" in result ? result.diagnostics : [] };
  };
}

test("clocks, timers and animation frames all say n / fps", async (t) => {
  for (const [engine, realm] of await engines(t)) {
    const show = viewer(await load(realm, FOLLOWS + SCENES));
    const seen = async (frame: number) => JSON.parse((await show("Clock", frame)).text!) as Record<string, unknown>;
    const start = await seen(0);
    assert.deepEqual([start["every"], start["late"], start["now"], start["date"], start["loadedAt"]], [0, "not yet", 0, "2026-01-01T00:00:00.000Z", 1_767_225_600_000], engine);
    assert.deepEqual(start["drawn"], [1, 0], engine);
    const at14 = await seen(14);
    assert.deepEqual([at14["late"], at14["every"]], ["not yet", 4], engine);
    const at15 = await seen(15);
    assert.deepEqual([at15["late"], at15["every"], at15["now"], at15["drawn"]], ["now", 5, 500, [31, 500]], engine);
    const at60 = await seen(60);
    assert.deepEqual([at60["every"], at60["now"], at60["date"], at60["drawn"], at60["first"]], [20, 2000, "2026-01-01T00:00:02.000Z", [121, 2000], start["first"]], engine);
  }
});

test("a frame is the same, whichever frames were asked for before it", async (t) => {
  for (const scene of ["Clock", "Random", "Counter", "Module", "Holds", "Promised", "Plain"]) {
    const every = viewer(await open());
    const pictures = [];
    for (let frame = 0; frame < 32; frame++) pictures.push(await every(scene, frame));
    assert.ok(pictures.every(({ status }) => status === "frame"), scene);
    // Each worker of 4 has every fourth frame.
    for (const [engine, realm] of await engines(t)) {
      const fourth = viewer(await load(realm, FOLLOWS + SCENES));
      for (let frame = 3; frame < 32; frame += 4) assert.deepEqual(await fourth(scene, frame), pictures[frame], `${engine}: ${scene} ${frame}`);
    }
    for (const frame of [0, 1, 17, 31]) assert.deepEqual(await viewer(await open())(scene, frame), pictures[frame], `${scene} ${frame} alone`);
  }
});

test("the list of compositions changes nothing in the frames", async () => {
  for (const scene of ["Clock", "Random", "Module"]) {
    const host = await open();
    assert.equal((await ask(host, { kind: "list" })).status, "compositions");
    assert.deepEqual((await viewer(host)(scene, 20)).tree, (await viewer(await open())(scene, 20)).tree, scene);
  }
});

test("timers of the module, promises and waiting", async () => {
  const text = async (scene: string, frame: number) => (await viewer(await open())(scene, frame)).text;
  assert.equal(await text("Module", 30), "30 9"); // The one at 1000 ms runs after the frame was rendered, and does not change any state of React.
  assert.equal(await text("Promised", 30), "10");
  assert.equal(await text("Holds", 0), "at 0");
  assert.equal(await text("Counter", 30), "20");
});

test("random numbers differ between calls and are the same in every render", async () => {
  const numbers = (await viewer(await open())("Random", 5)).text!;
  assert.equal(new Set(numbers.split(" ")).size, 3);
  assert.equal((await viewer(await open())("Random", 5)).text, numbers);
  assert.notEqual((await viewer(await open())("Random", 6)).text, numbers);
});

test("a notice names the first call for the time, for a date and for a random number, and none is an error", async () => {
  const { diagnostics } = await viewer(await open())("Clock", 40);
  assert.deepEqual(diagnostics.map(({ code, severity, feature }) => [code, severity, feature]), [["BV3033", "warning", "setInterval()"], ["BV3033", "warning", "Date.now()"], ["BV3034", "warning", "Math.random()"]]);
  const own = async (body: string) => (await viewer(await open(await scriptOf(`const scenes = { One: () => { ${body}; return null; } };`)))("One", 0)).diagnostics.map(({ code, feature }) => `${code} ${feature}`);
  assert.deepEqual(await own("new Date(); performance.now(); Date.now()"), ["BV3033 new Date()"]);
  assert.deepEqual(await own("try { crypto.randomUUID(); } catch {}"), ["BV3034 crypto.randomUUID()"]);
  assert.deepEqual(await own("useCurrentFrame(); new Date(0)"), []);
});

test("going back, or on after an error, needs a new runtime", async () => {
  const show = viewer(await open());
  await show("Counter", 5);
  await assert.rejects(show("Counter", 5), /Load the bundle again/);
  await assert.rejects(show("Counter", 2), /Load the bundle again/);
  assert.equal((await show("Counter", 6)).text, "4");
  const failing = viewer(await open());
  assert.equal((await failing("Throws", 2)).status, "frame");
  const failed = await failing("Throws", 9);
  assert.equal(failed.status, "failed");
  assert.match(JSON.stringify(failed.diagnostics), /from a timer/);
  await assert.rejects(failing("Throws", 10), /An earlier frame has failed/);
});

test("a frame that never comes to rest, and a video that is too long, are errors", async () => {
  const endless = await viewer(await open())("Endless", 3);
  assert.deepEqual([endless.status, endless.diagnostics.at(-1)!.code], ["failed", "BV3009"]);
  const long = await viewer(await open())("Plain", 18_000);
  assert.deepEqual([long.status, long.diagnostics.at(-1)!.code], ["failed", "BV9001"]);
  assert.match(long.diagnostics.at(-1)!.message, /only the first 18000 frames/);
});

test("without the host's word, the time is an error as before", async () => {
  const host = await load(bareRealm(), await scriptOf(`const scenes = { Now: () => h("p", null, Date.now()), Random: () => h("p", null, Math.random()) };`));
  for (const scene of ["Now", "Random"]) assert.equal((await viewer(host)(scene, 0)).status, "failed", scene);
});
