// A project whose host lets the time follow the video. The clock alone is in video-time.test.ts.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { bareRealm, bundled, load, quickJsRealm } from "./bundle-host.ts";
import type { Diagnostic } from "../src/problem.ts";
import { ask, type Host, Replayer, type ReplayedNode } from "./engine-host.ts";

const scriptOf = async (body: string): Promise<string> => {
  const folder = mkdtempSync(join(tmpdir(), "blood-video-api-"));
  try {
    writeFileSync(join(folder, "package.json"), "{}");
    writeFileSync(join(folder, "index.ts"), `// @ts-nocheck
      import { createElement as h, memo, useEffect, useLayoutEffect, useRef, useState } from "react";
      import { Composition, continueRender, delayRender, registerRoot, useCurrentFrame } from "remotion";
      let Around = ({ children }) => children;
      ${body}
      const Root = () => h(Around, null, Object.keys(scenes).map((id) => h(Composition, { key: id, id, component: scenes[id], width: 6, height: 4, fps: 30, durationInFrames: 20000 })));
      if (typeof later === "undefined") registerRoot(Root); else setTimeout(() => registerRoot(Root), 0);
    `);
    return await bundled(join(folder, "index.ts"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
};
const SCENES = await scriptOf(`
  let ticks = 0;
  /** The root takes random numbers too, and starts a timer that it never stops. */
  let roots = 0;
  Around = ({ children }) => { const [one] = useState(() => Math.random()); useEffect(() => { setInterval(() => roots++, 100); }, []); return children; };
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
    Roots: () => h("p", null, useCurrentFrame() + " " + roots),
    /** Two problems on the way. The project catches both. */
    Caught: () => { const frame = useCurrentFrame(); try { if (frame === 2) (1).toLocaleString("de"); if (frame === 5) "a".localeCompare("b", "de"); } catch {} return h("p", null, frame); },
    /** A wait takes no time of the video. */
    Holds: () => {
      const [text, setText] = useState("waiting");
      const [handle] = useState(() => delayRender("data"));
      useEffect(() => { setTimeout(() => { setText("at " + performance.now()); continueRender(handle); }, 400); }, []);
      return h("p", null, text);
    },
    Promised: () => { const [n, set] = useState(0); useEffect(() => { (async () => { for (;;) { await new Promise((done) => setTimeout(done, 100)); set((n) => n + 1); } })(); }, []); return h("p", null, n); },
    Throws: () => { useEffect(() => { setTimeout(() => { throw new Error("from a timer"); }, 100); }, []); return h("p", null, useCurrentFrame()); },
    Endless: () => { useEffect(() => { const again = () => { for (let i = 0; i < 3000; i++) setTimeout(() => {}, 0); setTimeout(again, 0); }; again(); }, []); return h("p", null, "x"); },
    Plain: () => h("p", null, useCurrentFrame()),
  };
`);

const errors = (found: readonly Diagnostic[]) => found.filter(({ severity }) => severity === "error").map(({ code }) => code);
const FOLLOWS = `globalThis.bloodVideo = { time: "video" };\n`;
async function engines(t: TestContext) {
  const quickjs = await quickJsRealm();
  t.after(() => quickjs.dispose());
  return [["V8", bareRealm()], ["QuickJS", quickjs]] as const;
}
const open = async (script = SCENES, realm = bareRealm()): Promise<Host> => load(realm, FOLLOWS + script);
const textOf = (node: ReplayedNode): string => (node.text ?? "") + (node.children ?? []).map(textOf).join("");
/** Shows frames of one runtime. A picture is its whole tree, and not the changes. */
function viewer(host: Host, props = "{}") {
  const replayer = new Replayer();
  return async (composition: string, frame: number) => {
    const result = await ask(host, { kind: "frame", composition, props, frame });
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
  for (const scene of ["Clock", "Random", "Counter", "Module", "Roots", "Caught", "Holds", "Promised", "Plain"]) {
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
  // What was caught in a frame that nobody asked for.
  const { diagnostics } = await viewer(await open())("Caught", 9);
  assert.deepEqual(diagnostics.filter(({ code }) => code === "BV3007").map(({ feature }) => feature.replace(' for "de"', "")), ["Number.toLocaleString()", "String.localeCompare()"]);
});

test("the list of compositions changes nothing in the frames", async () => {
  for (const scene of ["Clock", "Random", "Module", "Roots"]) {
    const host = await open();
    assert.equal((await ask(host, { kind: "list" })).status, "compositions");
    assert.deepEqual(await viewer(host)(scene, 20), await viewer(await open())(scene, 20), scene);
  }
});

test("timers of the module, promises and waiting", async () => {
  const text = async (scene: string, frame: number) => (await viewer(await open())(scene, frame)).text;
  assert.equal(await text("Module", 30), "30 9"); // The one at 1000 ms runs after the frame was rendered, and does not change any state of React.
  assert.equal(await text("Promised", 30), "10");
  assert.equal(await text("Holds", 0), "at 400"); // The code that the frame waited for sees that time has passed.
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
  assert.deepEqual([long.status, long.diagnostics.at(-1)!.code], ["failed", "BV3035"]);
  assert.match(long.diagnostics.at(-1)!.message, /only for the first 18000/);
});

test("a host can ask whether a project uses the time, without a change to anything else", async () => {
  const script = await scriptOf(`
    const scenes = {
      Plain: () => h("p", null, useCurrentFrame()), Clock: () => h("p", null, Date.now()), Caught: () => { try { Math.random(); } catch {} return null; },
      Timer: () => { useEffect(() => { setTimeout(() => {}, 5); }, []); return null; }, Looks: () => h("p", null, typeof requestAnimationFrame), Calls: () => { try { requestAnimationFrame(() => {}); } catch {} return null; },
      Late: () => { if (useCurrentFrame() === 2) performance.now(); return null; }, OwnDate: () => h("p", null, new Date(5).getTime()),
    };`);
  const seen = async (scene: string, frame: number, before: string) => {
    const realm = bareRealm();
    const host = await load(realm, `globalThis.asked = 0;\n${before}\n${script}`);
    const { status, text } = await viewer(host)(scene, frame);
    return { status, text, asked: realm.run("asked") };
  };
  const ASKS = `globalThis.bloodVideo = { time: "asks", usesTime: () => void asked++ };`;
  const asked = async (scene: string, frame = 0) => (await seen(scene, frame, ASKS)).asked;
  assert.deepEqual([await asked("Plain"), await asked("OwnDate"), await asked("Late", 1)], ["0", "0", "0"]);
  assert.deepEqual([await asked("Clock"), await asked("Caught"), await asked("Timer"), await asked("Looks"), await asked("Calls"), await asked("Late", 2)], ["1", "1", "1", "1", "1", "1"]);
  for (const scene of ["Plain", "Clock", "Caught", "Timer", "Looks"]) {
    const { asked: _, ...without } = await seen(scene, 0, "");
    const { asked: __, ...withIt } = await seen(scene, 0, ASKS);
    assert.deepEqual(withIt, without, scene);
  }
  assert.equal((await seen("Looks", 0, ASKS)).text, "undefined");
  assert.equal((await seen("Looks", 0, `globalThis.bloodVideo = { time: "video", usesTime: () => void asked++ };`)).text, "function");
});

test("without the host's word, the time is an error as before", async () => {
  const host = await load(bareRealm(), await scriptOf(`const scenes = { Now: () => h("p", null, Date.now()), Random: () => h("p", null, Math.random()) };`));
  for (const scene of ["Now", "Random"]) assert.equal((await viewer(host)(scene, 0)).status, "failed", scene);
});

test("what a frame waits for sees time pass, and the video does not", async () => {
  const script = await scriptOf(`
    const debounce = (run, wait) => { let last, id; const look = () => { const left = wait - (Date.now() - last); if (left > 0) id = setTimeout(look, left); else run(); }; return () => { last = Date.now(); id ??= setTimeout(look, wait); }; };
    const Held = (work) => () => {
      const [n, setN] = useState(0);
      const [open, setOpen] = useState(true);
      const [handle] = useState(() => delayRender("work"));
      useCurrentFrame();
      useEffect(() => work(() => { setOpen(false); continueRender(handle); }, setN), []);
      return h("p", null, [open ? "open" : "done", n, performance.now()].join(" "));
    };
    const scenes = {
      Repeats: Held((done, setN) => { const f = () => { setN((n) => n + 1); setTimeout(f, 100); }; setTimeout(f, 100); setTimeout(done, 450); }),
      Interval: Held((done, setN) => { setInterval(() => setN((n) => n + 1), 100); setTimeout(done, 450); }),
      Debounce: Held((done) => { const call = debounce(done, 50); call(); setTimeout(call, 30); }),
      Looks: Held((done) => { (async () => { const start = Date.now(); while (Date.now() - start < 500) await new Promise((next) => setTimeout(next, 50)); done(); })(); }),
      Never: Held((done, setN) => { setInterval(() => setN((n) => n + 1), 100); }),
    };`);
  const at = async (scene: string, ...frames: number[]) => {
    const show = viewer(await open(script));
    const texts = [];
    for (const frame of frames) texts.push((await show(scene, frame)).text);
    return texts;
  };
  // Four calls in the wait. The next one was half way there, so it comes 50 ms later, and then one every 100 ms.
  assert.deepEqual(await at("Repeats", 0, 1, 2, 30), ["done 4 0", "done 4 33.333333333333336", "done 5 66.66666666666667", "done 14 1000"]);
  assert.deepEqual(await at("Interval", 0, 1, 2, 30), ["done 4 0", "done 4 33.333333333333336", "done 5 66.66666666666667", "done 14 1000"]);
  assert.deepEqual(await at("Debounce", 0, 30), ["done 0 0", "done 0 1000"]);
  assert.deepEqual(await at("Looks", 0, 30), ["done 0 0", "done 0 1000"]);
  const never = await viewer(await open(script))("Never", 0);
  assert.deepEqual([never.status, never.diagnostics.at(-1)!.code], ["failed", "BV3009"]);
});

test("timers from loading run early only if loading waits for them", async () => {
  const scenes = 'const scenes = { One: () => h("p", null, value + " " + useCurrentFrame()) };';
  const one = async (body: string, frame: number) => (await viewer(await open(await scriptOf(`let value = "empty"; ${body} ${scenes}`)))("One", frame)).text;
  assert.deepEqual([await one('setTimeout(() => { value = "there"; }, 50);', 0), await one('setTimeout(() => { value = "there"; }, 50);', 2)], ["empty 0", "there 2"]);
  assert.equal(await one('const top = delayRender("data"); setTimeout(() => { value = "there"; continueRender(top); }, 50);', 0), "there 0");
  assert.equal(await one("const later = true;", 0), "empty 0");
});

test("a composition without a frame rate, or with a very low one, does not run for ever", async () => {
  const with30 = await scriptOf(`const scenes = { One: () => { useEffect(() => { setInterval(() => {}, 1e9); }, []); return h("p", null, useCurrentFrame()); } };`);
  assert.equal(with30.split("fps: 30").length, 2);
  const script = (fps: string) => with30.replace("fps: 30", `fps: ${fps}`);
  for (const fps of ["0", "NaN", "undefined", "-1", "Infinity"]) {
    const [first, later] = [await viewer(await open(script(fps)))("One", 0), await viewer(await open(script(fps)))("One", 1)];
    assert.deepEqual(later.diagnostics.map(({ code }) => code), ["BV3010"], fps);
    assert.deepEqual(later.diagnostics, first.diagnostics, fps);
  }
  assert.equal((await viewer(await open(script("1e-10")))("One", 0)).text, "0");
  assert.equal((await viewer(await open(script("0.01")))("One", 2)).text, "2");
  const lowest = await viewer(await open(script("1e-10")))("One", 1);
  assert.deepEqual([lowest.status, lowest.diagnostics.at(-1)!.code], ["failed", "BV3009"]); // Ten thousand calls of the timer in one frame.
});

test("a package that gives each style rule only once in a run leaves its error in all later frames", async () => {
  const script = await scriptOf(`
    const given = new Set();
    const styled = (rule) => () => { const isNew = !given.has(rule); given.add(rule); const frame = useCurrentFrame(); return h("div", null, isNew && h("style", { dangerouslySetInnerHTML: { __html: rule } }), h("p", { className: "a" }, frame)); };
    const scenes = { Once: styled(".a { color: red }"), Never: () => h("p", { className: "a" }, useCurrentFrame()) };
  `);
  const show = await viewer(await open(script));
  // Either the text of a <style> is an error, or the renderer gets it. In both cases the later frames say what the first one said.
  const given = await show("Once", 0);
  const said = errors(given.diagnostics);
  assert.deepEqual([said, given.text], given.text!.includes("color") ? [[], ".a { color: red }0"] : [["BV3012"], "0"]);
  for (const frame of [1, 2]) assert.deepEqual(errors((await show("Once", frame)).diagnostics), said, `frame ${frame}`);
  // Also if nobody has asked for the frame that had the rule.
  assert.deepEqual(errors((await viewer(await open(script))("Once", 3)).diagnostics), said);
  assert.deepEqual(errors((await viewer(await open(script))("Never", 3)).diagnostics), []);
});

test("a component that the frame does not render again keeps its time, and one that asks for the frame is right", async () => {
  const script = await scriptOf(`const Now = () => h("i", null, new Date().toISOString().slice(17, 19)); const scenes = { Alone: () => h(Now), Asks: () => { useCurrentFrame(); return h(Now); } };`);
  const alone = await viewer(await open(script))("Alone", 60);
  assert.equal(alone.text, "00");
  assert.match(alone.diagnostics[0]!.fix, /call useCurrentFrame\(\)/);
  assert.equal((await viewer(await open(script))("Asks", 60)).text, "02");
});

test("motion draws nothing wrong without an error", async () => {
  const packages = await bundled(join(import.meta.dirname, "fixtures/packages/src/index.tsx"));
  for (const scene of ["UseSpring", "UseTime", "SetValue", "Animate"]) assert.ok(errors((await viewer(await open(packages))(scene, 20)).diagnostics).includes("BV3008"), scene);
  const debounced = await viewer(await open(packages))("Debounce", 0);
  assert.equal(debounced.text, String(1_767_225_600_050));

  // Each way of writing is as without the switch, or an error.
  const motion = await bundled(join(import.meta.dirname, "fixtures/motion/src/index.tsx"));
  const listed = await ask(await load(bareRealm(), motion), { kind: "list" });
  assert.equal(listed.status, "compositions");
  const right: string[] = [];
  // These stand still and would be right. With a window, motion starts its clock for them too, and reading the time in motion is an error.
  const STANDING = [
    "late opacity", "late, but shown only then", "late, with equal values", "late, and read anew", "late, and read anew in svg",
    "late, and read anew in path", "late handlers", "rendered again without a wait", "late, without a prototype", "layoutId",
  ];
  const stopped: string[] = [];
  const fast = await load(bareRealm(), motion); // Its frames do not depend on each other.
  const before: string[] = [];
  const replayer = new Replayer();
  const one = async (name: string) => {
    const result = await ask(fast, { kind: "frame", composition: listed.compositions.find(({ defaultProps }) => (defaultProps as { name: string }).name === name)!.id, props: JSON.stringify({ name }), frame: 20 });
    return { tree: result.status === "frame" ? replayer.apply(result.bytes).tree() : null, diagnostics: result.diagnostics };
  };
  for (const { id, defaultProps } of listed.compositions) {
    const { name } = defaultProps as { name: string };
    const props = JSON.stringify({ name });
    const [without, withIt] = [await one(name), await viewer(await open(motion), props)(id, 20)];
    if (errors(without.diagnostics).length === 0) before.push(name);
    if (STANDING.includes(name) && errors(withIt.diagnostics).join() === "BV3008") stopped.push(name);
    if (errors(withIt.diagnostics).length > 0) continue;
    right.push(name);
    assert.deepEqual([withIt.tree, errors(without.diagnostics)], [without.tree, []], name);
  }
  // The other 24 change with the frame. A component that stays may miss that, so they are errors.
  assert.deepEqual([before.length, stopped, right], [36, STANDING, ["late in isStatic", "animate in isStatic"]]);

  const keyed = await viewer(await open(packages))("MotionKeyed", 20);
  assert.deepEqual(errors(keyed.diagnostics), ["BV3008"]); // For the same reason as STANDING. It would be right too.
  const plain = await viewer(await open(packages))("MotionStyle", 20);
  assert.deepEqual(errors(plain.diagnostics), ["BV3008"]); // This one would be wrong without an error.
});

test("without the host's word, a timer that throws in a waiting frame ends it before any promise job runs", async () => {
  const script = await scriptOf(`const scenes = { One: () => { useState(() => delayRender("x")); useEffect(() => { setTimeout(() => { Promise.resolve().then(() => { try { Math.random(); } catch {} }); throw new Error("from the timer"); }, 5); }, []); return null; } };`);
  const { status, diagnostics } = await viewer(await load(bareRealm(), script))("One", 0);
  assert.deepEqual([status, diagnostics.map(({ code }) => code)], ["failed", ["BV3001"]]);
});

test("promise jobs run after each animation frame callback, and React's work after the last", async () => {
  const script = await scriptOf(`const scenes = { One: () => {
    const [n, setN] = useState(0);
    const renders = useRef(0), seen = useRef([]);
    renders.current++;
    useEffect(() => {
      for (const name of ["a", "b"]) requestAnimationFrame(() => { seen.current.push(name); setN((n) => n + 1); Promise.resolve().then(() => seen.current.push(name + "'")); });
    }, []);
    useCurrentFrame();
    return h("p", null, [n, renders.current, ...seen.current].join(" "));
  } };`);
  assert.equal((await viewer(await open(script))("One", 0)).text, "2 2 a a' b b'");
});

test("every frame hears resize, whichever frames were asked for, and what timers do is no fault of the listener", async (t) => {
  const script = await scriptOf(`
    let heard = 0;
    const useResize = (run) => useEffect(() => { window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
    const useTicks = () => { const [n, set] = useState(0); useEffect(() => { const id = setInterval(() => set((n) => n + 1), 10); return () => clearInterval(id); }, []); return n; };
    const scenes = {
      Same: () => { const [width, setWidth] = useState(0); useResize(() => { heard++; setWidth(window.innerWidth); }); return h("p", null, [useCurrentFrame(), width, useTicks()].join(" ")); },
      /** Once for each frame, as in a browser. That it is in the picture is an error. */
      Heard: () => { useResize(() => heard++); return h("p", null, useCurrentFrame() === 6 ? "heard " + heard : ""); },
      Counts: () => { const [n, set] = useState(0); useResize(() => set((n) => n + 1)); return h("p", null, useCurrentFrame() + " " + n); },
    };`);
  for (const [engine, realm] of await engines(t)) {
    const alone = await viewer(await load(realm, FOLLOWS + script))("Same", 6);
    assert.deepEqual([alone.text, errors(alone.diagnostics)], ["6 6 20", []], engine);
  }
  for (const scene of ["Same", "Counts"]) {
    const each = viewer(await open(script));
    let last;
    for (let frame = 0; frame <= 6; frame++) last = await each(scene, frame);
    assert.deepEqual(last, await viewer(await open(script))(scene, 6), scene);
    assert.deepEqual(errors(last!.diagnostics), scene === "Same" ? [] : ["BV3008"]);
  }
  const heard = await viewer(await open(script))("Heard", 6);
  assert.deepEqual([heard.text, errors(heard.diagnostics)], ["heard 7", ["BV3008"]]);
});

test("a listener for resize may put off its work with a timer, and then has to do the same each time too", async (t) => {
  const script = await scriptOf(`
    const useResize = (run) => useEffect(() => { window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
    const later = (change) => () => {
      const [n, set] = useState(0);
      const kept = useRef({ id: 0, count: 0 });
      useResize(() => change(kept.current, () => set((n) => n + 1)));
      return h("p", null, useCurrentFrame() + " " + n);
    };
    /** make gives a listener, which can have variables of its own. */
    const own = (make) => () => {
      const [n, set] = useState(0);
      const id = useRef(0);
      useEffect(() => { const run = make(set, id); window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
      return h("p", null, useCurrentFrame() + " " + n);
    };
    const size = (putOff) => () => {
      const [size, setSize] = useState({ width: 0, height: 0 });
      const id = useRef(0);
      useResize(() => putOff(id, () => setSize({ width: window.innerWidth, height: window.innerHeight })));
      return h("p", null, useCurrentFrame() + " " + size.width + "x" + size.height);
    };
    let inModule = 0;
    const scenes = {
      // At 30 frames in a second it is put off before it runs, in every frame.
      Long: later((kept, run) => { clearTimeout(kept.id); kept.id = setTimeout(run, 200); }),
      // What it does is the same each time, with the number of the timer in a ref or in a variable, and with a new function or always the same one.
      Width: own((set, id) => () => { clearTimeout(id.current); id.current = setTimeout(() => set(window.innerWidth), 10); }),
      WidthInFrame: own((set, id) => () => { cancelAnimationFrame(id.current); id.current = requestAnimationFrame(() => set(window.innerWidth)); }),
      WidthOfOwn: own((set) => { let id; const measure = () => set(window.innerWidth); return () => { clearTimeout(id); id = setTimeout(measure, 10); }; }),
      WidthNotStopped: own((set) => () => { setTimeout(() => set(window.innerWidth), 50); }),
      WidthOnce: own((set) => { let waits = false; return () => { if (waits) return; waits = true; requestAnimationFrame(() => { waits = false; set(window.innerWidth); }); }; }),
      // The usual ones: a new object with both sizes, by a timer or an animation frame, and with or without stopping the last one.
      SizeTimer: size((id, run) => { clearTimeout(id.current); id.current = setTimeout(run, 10); }),
      SizeTimerNotStopped: size((id, run) => { setTimeout(run, 100); }),
      // The next event comes after 33 ms, so this one never gets to its work.
      SizeNeverAtRest: size((id, run) => { clearTimeout(id.current); id.current = setTimeout(run, 100); }),
      SizeFrame: size((id, run) => { cancelAnimationFrame(id.current); id.current = requestAnimationFrame(run); }),
      SizeFrameNotStopped: size((id, run) => { requestAnimationFrame(run); }),
      // The same width each time, straight into the element and into a variable of a module.
      WritesWidth: () => {
        const at = useRef(null);
        useEffect(() => { let id; const run = () => { clearTimeout(id); id = setTimeout(() => { inModule = window.innerWidth; at.current.style.width = inModule + "px"; }, 10); }; window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
        return h("p", { ref: at }, useCurrentFrame() + " " + inModule);
      },
      // Starts one only if there is a reason, and later there is none.
      OnlyIfNew: own((set) => { let seen = 0; return () => { if (seen === window.innerWidth) return; seen = window.innerWidth; setTimeout(() => set(seen), 10); }; }),
      // More than the simple form: two in one call.
      Two: own((set) => { let [a, b] = [0, 0]; const got = { a: 0, b: 0 }; const show = () => set(got.a + "," + got.b); return () => { clearTimeout(a); clearTimeout(b); a = setTimeout(() => { got.a = window.innerWidth; show(); }, 10); b = setTimeout(() => { got.b = window.innerHeight; show(); }, 30); }; }),
      TwoFrames: own((set) => { let [a, b] = [0, 0]; const got = { a: 0, b: 0 }; return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); a = requestAnimationFrame(() => { got.a = window.innerWidth; }); b = requestAnimationFrame(() => { got.b = window.innerHeight; set(got.a + "," + got.b); }); }; }),
      TwoListeners: () => {
        const [a, setA] = useState(0), [b, setB] = useState(0);
        for (const [set, wait] of [[setA, 10], [setB, 30]]) useEffect(() => { let id; const run = () => { clearTimeout(id); id = setTimeout(() => set(window.innerWidth), wait); }; window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
        return h("p", null, useCurrentFrame() + " " + a + "," + b);
      },
      // More than the simple form, and each could count without a word.
      Ticks: own((set) => { let id; return () => { clearInterval(id); id = setInterval(() => set(window.innerWidth), 10); }; }),
      Chain: own((set, id) => { let k = 0; return () => { clearTimeout(id.current); id.current = setTimeout(() => { k++; setTimeout(() => set(k), 5); }, 10); }; }),
      LooksAtTheTime: own((set) => { let k = 0, last = 0, id; const wait = () => { const left = last + 20 - Date.now(); if (left > 0) id = setTimeout(wait, left); else { id = undefined; set(k); } }; return () => { k++; last = Date.now(); if (id === undefined) id = setTimeout(wait, 20); }; }),
      WorkLooksAtTheTime: own((set, id) => () => { clearTimeout(id.current); id.current = setTimeout(() => set(Math.round(performance.now())), 10); }),
      StopsAnother: () => {
        const [shown, setShown] = useState("no"), [width, setWidth] = useState(0);
        const id = useRef(0);
        useEffect(() => { id.current = setTimeout(() => setShown("yes"), 50); }, [width]);
        useResize(() => { clearTimeout(id.current); id.current = setTimeout(() => setWidth(window.innerWidth), 10); });
        return h("p", null, useCurrentFrame() + " " + width + " " + shown);
      },
      AddedAgain: () => {
        const [width, setWidth] = useState(0);
        useEffect(() => { let id; const run = () => { clearTimeout(id); inModule++; id = setTimeout(() => setWidth(inModule), 10); }; window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, [width]);
        return h("p", null, useCurrentFrame() + " " + width);
      },
      // Another call of the listener would stop what hides it again.
      Hides: () => {
        const [shown, show] = useState(false);
        const hide = useRef(0), id = useRef(0);
        useResize(() => { clearTimeout(hide.current); clearTimeout(id.current); id.current = setTimeout(() => show(true), 5); });
        useEffect(() => { if (shown) hide.current = setTimeout(() => show(false), 10); }, [shown]);
        return h("p", null, useCurrentFrame() + " " + shown);
      },
      AddedInEachRender: () => {
        const [n, set] = useState(0);
        const id = useRef(0);
        useEffect(() => { const run = () => { clearTimeout(id.current); id.current = setTimeout(() => set((n) => n + 1), 10); }; window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); });
        return h("p", null, useCurrentFrame() + " " + n);
      },
      TakesItselfAway: own((set) => { const run = () => { setTimeout(() => { window.removeEventListener("resize", run); set((n) => n + 1); }, 10); }; return run; }),
      // What these write is no state of a component: straight into the element, and into a variable that is only read.
      Writes: () => {
        const at = useRef(null);
        useEffect(() => { let id, k = 0; const run = () => { clearTimeout(id); id = setTimeout(() => { at.current.style.width = ++k + "px"; }, 10); }; window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
        return h("p", { ref: at }, useCurrentFrame());
      },
      WritesModule: () => {
        useEffect(() => { let id; const run = () => { clearTimeout(id); id = setTimeout(() => { inModule++; }, 10); }; window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
        return h("p", null, useCurrentFrame() + " " + inModule);
      },
      OtherInClosure: own((set) => { let id, k = 0; return () => { clearTimeout(id); k = 1 - k; id = setTimeout(() => set(window.innerWidth), 10 + k); }; }),
      // These count how often they were called.
      Short: later((kept, run) => { clearTimeout(kept.id); kept.id = setTimeout(run, 10); }),
      Frame: later((kept, run) => { cancelAnimationFrame(kept.id); kept.id = requestAnimationFrame(run); }),
      Stacks: later((kept, run) => { kept.id = setTimeout(run, 200); }),
      Longer: later((kept, run) => { clearTimeout(kept.id); kept.id = setTimeout(run, 200 + ++kept.count); }),
      Counts: later((kept, run) => { clearTimeout(kept.id); kept.id = setTimeout(run, 200); kept.count++; }),
      Other: later((kept, run) => { cancelAnimationFrame(kept.id); clearTimeout(kept.id); kept.id = setTimeout(run, 200 * (kept.count = 1 - kept.count)); }),
      InClosure: own((set, id) => { let k = 0; return () => { clearTimeout(id.current); const now = ++k; id.current = setTimeout(() => set(now), 10); }; }),
      InModule: own((set, id) => () => { clearTimeout(id.current); inModule++; id.current = setTimeout(() => set(inModule), 10); }),
      InClosureFrame: own((set, id) => { let k = 0; return () => { cancelAnimationFrame(id.current); const now = ++k; id.current = requestAnimationFrame(() => set(now)); }; }),
      Toggles: own((set, id) => { let on = 0; return () => { clearTimeout(id.current); on = 1 - on; id.current = setTimeout(() => set(on), 10); }; }),
      AllInClosure: own((set) => { let k = 0, id; const show = () => set(k); return () => { clearTimeout(id); k++; id = setTimeout(show, 10); }; }),
      CountsBeforeItWaits: own((set) => { let k = 0, waits = false; return () => { k++; if (waits) return; waits = true; requestAnimationFrame(() => { waits = false; set(k); }); }; }),
    };`);
  const same = { SizeTimer: "6 6x4", SizeTimerNotStopped: "6 6x4", SizeFrame: "6 6x4", SizeFrameNotStopped: "6 6x4", SizeNeverAtRest: "6 0x0", Long: "6 0", Width: "6 6", WidthInFrame: "6 6", WidthOfOwn: "6 6", WidthNotStopped: "6 6", WidthOnce: "6 6", WritesWidth: "6 6", OnlyIfNew: "6 6", TwoListeners: "6 6,6", TakesItselfAway: "6 1" };
  for (const [scene, wanted] of Object.entries(same)) {
    // A new realm for each: the time does not go back.
    for (const [engine, realm] of await engines(t)) {
      const { text, diagnostics } = await viewer(await load(realm, FOLLOWS + script))(scene, 6);
      assert.deepEqual([text, errors(diagnostics)], [wanted, []], `${scene}, ${engine}`);
    }
  }
  // The first frame with the error, and the pictures before it, which are those of a browser: one call for each event.
  const refused: Record<string, string[]> = {
    Two: [],
    TwoFrames: [],
    Ticks: [],
    Chain: ["0 0"],
    LooksAtTheTime: [],
    WorkLooksAtTheTime: ["0 0"],
    StopsAnother: [],
    AddedAgain: ["0 0", "1 1"],
    Hides: ["0 false", "1 false"],
    AddedInEachRender: ["0 0"],
    Writes: ["0", "1"],
    WritesModule: ["0 0", "1 1"],
    OtherInClosure: ["0 0"],
    Short: ["0 0", "1 1"],
    Frame: ["0 1"],
    Stacks: ["0 0", "1 0", "2 0", "3 0", "4 0", "5 0", "6 1"],
    Longer: ["0 0"],
    Counts: ["0 0"],
    Other: ["0 0"],
    InClosure: ["0 0", "1 1"],
    InModule: ["0 0", "1 1"],
    InClosureFrame: ["0 1"],
    Toggles: ["0 0", "1 1"],
    AllInClosure: ["0 0", "1 1"],
    CountsBeforeItWaits: ["0 1"],
  };
  for (const [scene, texts] of Object.entries(refused)) {
    for (const [engine, realm] of await engines(t)) {
      const show = viewer(await load(realm, FOLLOWS + script));
      for (let frame = 0; frame <= 8; frame++) {
        const { text, diagnostics } = await show(scene, frame);
        const isRight = frame < texts.length;
        assert.deepEqual(errors(diagnostics), isRight ? [] : scene === "Longer" || scene === "Other" ? ["BV3008", "BV3008"] : ["BV3008"], `${scene}, frame ${frame}, ${engine}`); // Those two do two things wrong.
        if (isRight) assert.equal(text, texts[frame], `${scene}, frame ${frame}, ${engine}`);
      }
    }
  }
});

test("a warning says that the work of a listener for resize never gets its turn, from the frame on in which that is certain", async (t) => {
  const script = await scriptOf(`
    const waits = (wait, stops = true) => () => {
      const [width, setWidth] = useState(0);
      useEffect(() => { let id; const onResize = () => { if (stops) clearTimeout(id); id = setTimeout(() => setWidth(window.innerWidth), wait); }; window.addEventListener("resize", onResize); return () => window.removeEventListener("resize", onResize); }, []);
      return h("p", null, useCurrentFrame() + " " + width);
    };
    const scenes = {
      // One frame has 33.3 ms.
      In33: waits(33),
      In34: waits(34),
      In100: waits(100),
      In100NotStopped: waits(100, false),
      InFrame: () => {
        const [width, setWidth] = useState(0);
        useEffect(() => { let id; const run = () => { cancelAnimationFrame(id); id = requestAnimationFrame(() => setWidth(window.innerWidth)); }; window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
        return h("p", null, useCurrentFrame() + " " + width);
      },
      // The component has the right width before.
      RightBefore: () => {
        const [width, setWidth] = useState(window.innerWidth);
        useEffect(() => { let id; const run = () => { clearTimeout(id); id = setTimeout(() => setWidth(window.innerWidth), 100); }; window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
        return h("p", null, useCurrentFrame() + " " + width);
      },
      // The effect stops the timer, and adds the listener again in every frame.
      AddedInEachFrame: () => {
        const frame = useCurrentFrame();
        const [width, setWidth] = useState(0);
        useEffect(() => { let id; const run = () => { clearTimeout(id); id = setTimeout(() => setWidth(window.innerWidth), 100); }; window.addEventListener("resize", run); return () => { clearTimeout(id); window.removeEventListener("resize", run); }; }, [frame]);
        return h("p", null, frame + " " + width);
      },
    };`);
  // The picture of frame 6, and the first frame with the warning.
  const wanted: Record<string, [string, number | null]> = { In33: ["6 6", null], In34: ["6 0", 2], In100: ["6 0", 3], In100NotStopped: ["6 6", null], InFrame: ["6 6", null], RightBefore: ["6 6", 3], AddedInEachFrame: ["6 0", 3] };
  const never = (found: readonly Diagnostic[]) => found.filter(({ code }) => code === "BV3014");
  for (const [scene, [text, first]] of Object.entries(wanted)) {
    for (const [engine, realm] of await engines(t)) {
      const show = viewer(await load(realm, FOLLOWS + script));
      let last;
      for (let frame = 0; frame <= 6; frame++) {
        last = await show(scene, frame);
        assert.equal(never(last.diagnostics).length, first !== null && frame >= first ? 1 : 0, `${scene}, frame ${frame}, ${engine}`);
        assert.deepEqual(errors(last.diagnostics), [], `${scene}, ${engine}`);
      }
      assert.equal(last!.text, text, `${scene}, ${engine}`);
      // The same if it is the first frame that a worker is asked for.
      const alone = await viewer(await load(bareRealm(), FOLLOWS + script))(scene, 6);
      assert.deepEqual([alone.text, never(alone.diagnostics)], [text, never(last!.diagnostics)], `${scene}, ${engine}`);
    }
  }
  const [found] = never((await viewer(await load(bareRealm(), FOLLOWS + script))("In100", 3)).diagnostics);
  assert.deepEqual([found!.severity, found!.feature], ["warning", 'a listener for "resize"']);
  assert.match(found!.message, /^onResize\(\) stops its timer of 100 ms /);
});

test("a component that shows something else when it is rendered again is an error beside a listener for resize, and not a wrong picture", async (t) => {
  const script = await scriptOf(`
    let size = 0;
    const listens = (run) => useEffect(() => { window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
    const useLast = (value) => { const last = useRef(null); useEffect(() => { last.current = value; }); return last.current; };
    const Last = () => { const frame = useCurrentFrame(); return h("p", null, String(useLast(frame))); };
    const scenes = {
      Last,
      LastBesideListener: () => { listens(() => {}); return h(Last); },
      LastOfTheSame: () => { listens(() => {}); useCurrentFrame(); return h("p", null, String(useLast("same"))); },
      CountsEffects: () => { const n = useRef(0); listens(() => {}); useEffect(() => { n.current++; }); return h("p", null, useCurrentFrame() + " " + n.current); },
      LastFromLater: () => { const frame = useCurrentFrame(); listens(() => {}); return h("p", null, frame < 3 ? "-" : h(Last)); },
      // A listener that writes the same each time is fine. As in a browser, the picture of its first event still has the value before.
      Module: () => { listens(() => { size = window.innerWidth; }); return h("p", null, useCurrentFrame() + " " + size); },
      ModuleLater: () => { const frame = useCurrentFrame(); const Late = scenes.Module; return frame < 2 ? h("p", null, "-") : h(Late); },
    };`);
  // The first frame with the error, or null.
  const wanted: Record<string, number | null> = { Last: null, LastBesideListener: 1, LastOfTheSame: null, CountsEffects: 1, LastFromLater: 3, Module: null, ModuleLater: null };
  for (const [scene, first] of Object.entries(wanted)) {
    for (const [engine, realm] of await engines(t)) {
      const show = viewer(await load(realm, FOLLOWS + script));
      const texts = [];
      for (let frame = 0; frame <= 4; frame++) {
        const { text, diagnostics } = await show(scene, frame);
        texts.push(text);
        assert.deepEqual(errors(diagnostics), first !== null && frame >= first ? ["BV3008"] : [], `${scene}, frame ${frame}, ${engine}`);
      }
      const right: Record<string, string[]> = { Last: ["null", "0", "1", "2", "3"], LastOfTheSame: ["null", "same", "same", "same", "same"], Module: ["0 0", "1 6", "2 6", "3 6", "4 6"], ModuleLater: ["-", "-", "2 0", "3 6", "4 6"] };
      if (right[scene] !== undefined) assert.deepEqual(texts, right[scene], `${scene}, ${engine}`);
    }
  }
});

test("a component in memo() keeps what it read from a variable of a module, as in a browser, whichever frames were asked for", async (t) => {
  const script = await scriptOf(`
    let width = 0, now = 0, size = { width: 0 }, count = 0, last = 0, seen = 0, page = 0, scale = 0, gap = 0, read = 0;
    const Scale = memo(() => h("i", null, scale)), Gap = memo(() => h("i", null, gap)), Read = memo(() => h("i", null, read));
    const listens = (run) => useEffect(() => { window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
    const later = (work) => { let id; return () => { clearTimeout(id); id = setTimeout(work, 10); }; };
    const Width = memo(() => h("i", null, width)), Now = memo(() => h("i", null, now)), Size = memo(() => h("i", null, size.width));
    const Count = memo(() => h("i", null, count)), Last = memo(() => h("i", null, last));
    const write = later(() => { width = window.innerWidth; });
    const from = (first, Child, run) => () => { listens(run); const frame = useCurrentFrame(); return h("p", null, frame, frame < first ? "-" : h(Child)); };
    const scenes = {
      Alone: () => { listens(write); return h(Width); },
      InParent: from(0, Width, write),
      FromLater: from(3, Width, write),
      AtOnce: from(0, Now, () => { now = window.innerWidth; }),
      AtOnceFromLater: from(3, Now, () => { now = window.innerWidth; }),
      SizeFromOne: from(1, Size, () => { size = { width: window.innerWidth }; }),
      CountFromLater: from(3, Count, later(() => { count++; })),
      LastFromOne: from(1, Last, () => { last = seen; seen = window.innerWidth; }),
      ...Object.fromEntries([1, 2].flatMap((first) => [["", (run) => run], ["Later", later]].flatMap(([name, put]) => {
        const one = put(() => { scale = page / 2; }), two = put(() => { page = window.innerWidth; });
        const on = (run, deps = []) => useEffect(() => { window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, deps);
        const Hook = () => { on(one); return null; };
        return [
          ["Chain" + first + name, () => { const frame = useCurrentFrame(); on(two); return h("p", null, frame, h(Hook), frame < first ? "-" : h(Scale)); }],
          ["OwnState" + first + name, () => { const frame = useCurrentFrame(); const [w, setW] = useState(0); on(put(() => { setW(window.innerWidth); gap = w > 0 ? 24 : 8; }), [w]); return h("p", null, frame, frame < first ? "-" : h(Gap)); }],
          ["Reads" + first + name, () => { const frame = useCurrentFrame(); const [w, setW] = useState(0); const ref = useRef(null); on(put(() => { read = ref.current.textContent.length; setW(window.innerWidth * 100); })); return h("p", null, frame, h("b", { ref, style: { width: 1 } }, w), frame < first ? "-" : h(Read)); }],
        ];
      }))),
    };`);
  // React does not render such a component again, because nothing that it knows of has changed. One that is new reads the variable.
  const observed = JSON.parse(readFileSync(join(import.meta.dirname, "observed-memo.json"), "utf8")) as Record<string, string[]>;
  const [start, late] = [observed["InParent from 0"]!, observed["FromLater from 0"]!];
  const wanted: Record<string, string[]> = { Alone: observed["Alone from 0"]!, InParent: start, FromLater: late, AtOnce: start, AtOnceFromLater: late, SizeFromOne: observed["SizeFromOne from 0"]! };
  // What only counts the calls is right too, because each event is one call.
  for (const scene of ["CountFromLater", "LastFromOne"]) wanted[scene] = observed[`${scene} from 0`]!;
  // One listener reads what another one, or its own component, wrote after the last event. At once and put off, with the component from frame 1 or 2.
  for (const scene of ["Chain", "OwnState", "Reads"]) for (const from of [1, 2]) for (const [how, put] of [["at once", ""], ["put off", "Later"]]) {
    // The recorded text leaves out the <b> whose length is read.
    wanted[scene + from + put] = observed[`${scene} ${how}, child from ${from}`]!.map((text, frame) => (scene === "Reads" ? text[0] + (put !== "" && frame === 0 ? "0" : "600") + text.slice(1) : text));
  }
  for (const [scene, texts] of Object.entries(wanted)) {
    // As one worker, as four and as eight, and frame 6 alone.
    for (const [first, step] of [[0, 1], [0, 4], [1, 4], [2, 4], [3, 4], [3, 8], [6, 1]] as const) {
      // One frame after another in both engines, and the rest in one.
      for (const [engine, realm] of step === 1 && first === 0 ? await engines(t) : [["V8", bareRealm()] as const]) {
        const show = viewer(await load(realm, FOLLOWS + script));
        for (let frame = first; frame < texts.length; frame += step) {
          const { text, diagnostics } = await show(scene, frame);
          assert.deepEqual([text, errors(diagnostics)], [texts[frame], []], `${scene}, frame ${frame} from ${first} in steps of ${step}, ${engine}`);
        }
      }
    }
  }
});

test("a listener for resize gives the same numbers or the same error for frames in order, alone and backwards, and never only once", async () => {
  const script = await scriptOf(`
    let count = 0, size = 0;
    const listens = (run) => useEffect(() => { window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
    const useCount = () => { const [n, set] = useState(0); return [n, () => set((n) => n + 1)]; };
    const later = (work) => { let id; return () => { clearTimeout(id); id = setTimeout(work, 10); }; };
    const scenes = {
      Counts: () => { const [n, add] = useCount(); listens(add); return h("p", null, useCurrentFrame() + " " + n); },
      CountsLater: () => { const [n, add] = useCount(); const [run] = useState(() => later(add)); listens(run); return h("p", null, useCurrentFrame() + " " + n); },
      CountsModule: () => { listens(() => { count++; }); return h("p", null, useCurrentFrame() + " " + count); },
      Size: () => { listens(() => { size = window.innerWidth; }); return h("p", null, useCurrentFrame() + " " + size); },
      State: () => { const [w, setW] = useState(0); listens(() => setW(window.innerWidth)); return h("p", null, useCurrentFrame() + " " + w); },
      // Something else in each frame, and the same in each call.
      OfTheFrame: () => { const [w, setW] = useState(0); const now = useRef(0); now.current = useCurrentFrame(); listens(() => setW(now.current * window.innerWidth)); return h("p", null, now.current + " " + w); },
    };`);
  // The pictures before the first error. A video that ends there is right.
  const wanted: Record<string, string[]> = { Counts: ["0 1"], CountsLater: ["0 0", "1 1"], CountsModule: ["0 0"], Size: ["0 0", "1 6", "2 6", "3 6", "4 6"], State: ["0 6", "1 6", "2 6", "3 6", "4 6"], OfTheFrame: ["0 0", "1 6", "2 12", "3 18", "4 24"] };
  for (const [scene, texts] of Object.entries(wanted)) {
    const each = viewer(await open(script));
    const inOrder = [];
    for (let frame = 0; frame <= 4; frame++) inOrder.push(await each(scene, frame));
    for (const [frame, { text, diagnostics }] of inOrder.entries()) {
      // Every frame after the first error has it too, so such a video never ends without a word.
      assert.deepEqual(errors(diagnostics), frame < texts.length ? [] : ["BV3008"], `${scene}, frame ${frame}`);
      if (frame < texts.length) assert.equal(text, texts[frame], `${scene}, frame ${frame}`);
    }
    // The time does not go back, so each step backwards is a new runtime, like a worker that starts in the middle.
    for (let frame = 4; frame >= 0; frame--) assert.deepEqual(await viewer(await open(script))(scene, frame), inOrder[frame], `${scene}, frame ${frame} alone`);
    const second = viewer(await open(script));
    for (const frame of [1, 3]) assert.deepEqual(await second(scene, frame), inOrder[frame], `${scene}, frame ${frame} of the second of two workers`);
  }
});

test("a known limit: wrong numbers without a message, see README.md", async () => {
  const script = await scriptOf(`
    let c = 0, d = 0, e = 0, k = 0;
    const Effects = memo(() => h("i", null, e)), Calls = memo(() => h("i", null, k));
    const listens = (run) => useEffect(() => { window.addEventListener("resize", run); return () => window.removeEventListener("resize", run); }, []);
    const scenes = {
      EverySecond: () => { const frame = useCurrentFrame(); const [n, set] = useState(0); listens(() => { c++; set(Math.floor(c / 2)); }); return h("p", null, frame + " " + n); },
      EveryThird: () => { const frame = useCurrentFrame(); const [n, set] = useState(0); listens(() => { if (++d % 3 === 0) set((n) => n + 1); }); return h("p", null, frame + " " + n); },
      Moves: () => { const frame = useCurrentFrame(); const now = useRef(0); now.current = frame; const [n, set] = useState(0); listens(() => { k++; set(now.current * window.innerWidth); }); return h("p", null, frame + " " + n + " ", frame < 3 ? "-" : h(Calls)); },
      EffectCounts: () => { const frame = useCurrentFrame(); listens(() => {}); useEffect(() => { e++; }); return h("p", null, frame + " ", frame < 3 ? "-" : h(Effects)); },
    };`);
  // All of these are wrong. With a repair, the first list has to become the second one, or an error.
  const ours: Record<string, string[]> = {
    EverySecond: ["0 0", "1 1", "2 2", "3 3", "4 4", "5 5", "6 6"],
    EveryThird: ["0 0", "1 0", "2 1", "3 1", "4 2", "5 2", "6 3"],
    Moves: ["0 0 -", "1 6 -", "2 12 -", "3 18 5", "4 24 5", "5 30 5", "6 36 5"],
    EffectCounts: ["0 -", "1 -", "2 -", "3 5", "4 5", "5 5", "6 5"],
  };
  const observed = JSON.parse(readFileSync(join(import.meta.dirname, "observed-memo.json"), "utf8")) as Record<string, string[]>;
  for (const [scene, texts] of Object.entries(ours)) {
    const show = viewer(await open(script));
    for (const [frame, wanted] of texts.entries()) {
      const { text, diagnostics } = await show(scene, frame);
      assert.deepEqual([text, errors(diagnostics)], [wanted, []], `${scene}, frame ${frame}`);
    }
    assert.notDeepEqual(texts, observed[scene], scene);
  }
});
